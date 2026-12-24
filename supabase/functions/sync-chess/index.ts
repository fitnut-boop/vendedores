// Sincroniza Chess ERP → Supabase (clientes y listas de precios General y Mayorista).
// Se ejecuta sola con pg_cron (ver supabase/cron.sql). Solo guarda en la base si los datos cambiaron.
//
// Secretos necesarios (Edge Functions → Secrets):
//   CHESS_BASE_URL  https://fitnut.chesserp.com/AR1175/web/api/chess/v1
//   CHESS_USER      usuario de Chess con permiso de API
//   CHESS_PASS      contraseña de ese usuario
//   SYNC_TOKEN      texto largo inventado por vos; el cron lo manda en el header x-sync-token
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los provee Supabase automáticamente.
//
// Se despliega con "Verify JWT" activado; además exige el header x-sync-token.

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const MAX_LOTES = 100;
const LISTAS: any = { g: 1, m: 2 }; // General = lista 1, Mayorista/Distribuidora = lista 2. Farmacia: pendiente.

/* ---------- utilidades puras ---------- */

// La API envuelve los datos en nodos (ej. dsXxx → eXxx). Devuelve el primer arreglo de objetos, buscando por niveles.
export function rowsOf(json: any): any[] {
  const cola: any[] = [json];
  while (cola.length) {
    const x = cola.shift();
    if (Array.isArray(x)) {
      if (x.length === 0) continue;
      if (typeof x[0] === 'object' && x[0] !== null) return x;
      continue;
    }
    if (x && typeof x === 'object') cola.push(...Object.values(x));
  }
  return [];
}

const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const txt = (v: any) => (v == null ? '' : String(v).trim());

export function mapCliente(c: any) {
  // La API real manda los datos de nombre en "eClialias" (la documentación dice "clienteAlias").
  const lista = c.eClialias ?? c.clienteAlias;
  const alias: any[] = Array.isArray(lista) ? lista : [];
  const a = alias.find((x) => x.idAlias === c.idAliasVigente) ?? alias[0] ?? {};
  const personal = [a.apellidoPaterno, a.apellidoMaterno, a.nombres].map(txt).filter(Boolean).join(' ');
  const fantasia = txt(a.fantasiaSocial);
  return {
    n: num(c.idCliente),
    razon: txt(a.razonSocial) || personal || fantasia || `Cliente ${c.idCliente}`,
    fantasia,
    lista: num(c.idListaPrecio),
    subcanal: num(c.idSubcanalMkt),
    fecha_alta: txt(c.fechaAlta).slice(0, 10),   // para contar "altas" del mes
  };
}

// Devuelve { codigo, descripcion, precio, unidades } o null si el artículo no se vende (anulado o sin precio).
// La API real devuelve Precio_Base / id_articulo / des_articulo / Unidades_Bulto / Anulado (la documentación dice otros nombres: se aceptan ambos).
// Precio_Base = precio por bulto SIN IVA (Precio_Final es con IVA).
export function mapPrecio(p: any) {
  const anulado = p.Anulado ?? p.anulado;
  if (anulado === true || anulado === 'SI' || anulado === 'true') return null;
  const precio = num(p.Precio_Base ?? p.precio);
  if (!precio || precio <= 0) return null;
  return {
    codigo: String(p.id_articulo ?? p.codart),
    descripcion: txt(p.des_articulo ?? p.descrip),
    precio,
    unidades: num(p.Unidades_Bulto ?? p.resto),
  };
}

async function sha256(texto: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- cliente de la API de Chess ---------- */

class Chess {
  base: string; user: string; pass: string; cookie = '';
  constructor(base: string, user: string, pass: string) { this.base = base.replace(/\/+$/, ''); this.user = user; this.pass = pass; }

  async login() {
    const r = await fetch(`${this.base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: this.user, password: this.pass }),
    });
    if (!r.ok) throw new Error(`Login en Chess falló (HTTP ${r.status}). Revisá CHESS_USER y CHESS_PASS.`);
    const j = await r.json();
    if (!j.sessionId) throw new Error('Chess no devolvió sessionId en el login.');
    this.cookie = j.sessionId;
  }

  async get(ruta: string, params: Record<string, string | number | boolean> = {}) {
    const url = new URL(`${this.base}${ruta}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    for (let intento = 0; intento < 2; intento++) {
      const r = await fetch(url, { headers: { Cookie: this.cookie, Accept: 'application/json' } });
      if (r.status === 401 && intento === 0) { await this.login(); continue; } // sesión vencida
      if (!r.ok) throw new Error(`Chess ${ruta} respondió HTTP ${r.status}`);
      return await r.json();
    }
  }

  // Trae todos los lotes (nroLote=1,2,3…) hasta que no aparezcan filas nuevas.
  async todos(ruta: string, clave: (x: any) => string, params: Record<string, string | number | boolean> = {}) {
    const vistos = new Map<string, any>();
    for (let lote = 1; lote <= MAX_LOTES; lote++) {
      const filas = rowsOf(await this.get(ruta, { ...params, nroLote: lote }));
      let nuevas = 0;
      for (const f of filas) { const k = clave(f); if (!vistos.has(k)) { vistos.set(k, f); nuevas++; } }
      if (nuevas === 0) break;
    }
    return [...vistos.values()];
  }
}

/* ---------- guardado (solo si cambió) ---------- */

async function guardarSiCambio(db: any, clave: string, filas: any[], rpc: string, args: any) {
  const hash = await sha256(JSON.stringify(filas));
  const { data: prev } = await db.from('sync_estado').select('hash').eq('clave', clave).maybeSingle();
  const ahora = new Date().toISOString();
  if (prev?.hash === hash) {
    await db.from('sync_estado').update({ ultimo_intento: ahora, error: null }).eq('clave', clave);
    return 'sin cambios';
  }
  const { error } = await db.rpc(rpc, args);
  if (error) throw new Error(`${rpc}: ${error.message}`);
  await db.from('sync_estado').upsert({ clave, hash, filas: filas.length, actualizado: ahora, ultimo_intento: ahora, error: null });
  return 'actualizado';
}

/* ---------- tareas ---------- */

async function syncClientes(chess: Chess, db: any) {
  const crudos = await chess.todos('/clientes/', (c) => `${c.idSucursal}-${c.idCliente}`, { anulado: false });
  const filas = crudos
    .filter((c) => c.anulado !== true && c.anulado !== 'SI')
    .map(mapCliente).filter((c) => c.n != null)
    .sort((a, b) => a.n! - b.n!);
  // si la API repite un cliente en varias sucursales, queda el primero
  const unicos = [...new Map(filas.map((f) => [f.n, f])).values()];
  if (unicos.length === 0) throw new Error('Chess devolvió 0 clientes: no se pisa la base.');
  const estado = await guardarSiCambio(db, 'clientes', unicos, 'reemplazar_clientes', { filas: unicos });
  // coordenadas (para ordenar las rutas por cercanía): la del domicilio y, si falta, la de entrega; se descartan las que están en 0 o fuera de Argentina
  let geoEstado = 'sin cambios';
  try {
    const geo = new Map<number, { n: number; lat: number; lng: number }>();
    const valida = (la: number, lo: number) => la < -21 && la > -56 && lo < -53 && lo > -74;
    for (const c of crudos) {
      const n = num(c.idCliente); if (n == null || geo.has(n)) continue;
      const cand = [[c.latitudGeo, c.longitudGeo], [c.latitudGeoEntrega, c.longitudGeoEntrega]];
      for (const [a, b] of cand) { const la = parseFloat(String(a)), lo = parseFloat(String(b)); if (valida(la, lo)) { geo.set(n, { n, lat: la, lng: lo }); break; } }
    }
    const filasGeo = [...geo.values()].sort((a, b) => a.n - b.n);
    if (filasGeo.length) geoEstado = await guardarSiCambio(db, 'clientes_geo', filasGeo, 'reemplazar_geo', { filas: filasGeo });
  } catch (e) { geoEstado = 'error: ' + (e as Error).message; }
  // categoría (canal / subcanal de marketing) y domicilio de cada cliente, para el gestor de puntos de venta
  let catEstado = 'sin cambios';
  try {
    const cat = new Map<number, any>();
    for (const c of crudos) {
      const n = num(c.idCliente); if (n == null || cat.has(n)) continue;
      cat.set(n, { n, canal: txt(c.desCanalMkt), subcanal: txt(c.desSubcanalMkt), calle: [txt(c.calle), num(c.altura) ? String(num(c.altura)) : ''].filter(Boolean).join(' '), localidad: txt(c.desLocalidad), telefono: txt(c.telefonoMovil) || txt(c.telefonoFijo) });
    }
    const filasCat = [...cat.values()].sort((x, y) => x.n - y.n);
    if (filasCat.length) catEstado = await guardarSiCambio(db, 'clientes_cat', filasCat, 'reemplazar_cliente_cat', { filas: filasCat });
  } catch (e) { catEstado = 'error: ' + (e as Error).message; }
  return { cantidad: unicos.length, estado, geo: geoEstado, cat: catEstado };
}

async function syncPrecios(chess: Chess, db: any) {
  const porCodigo = new Map<string, any>();
  const unidades = new Map<string, number>();
  for (const [seg, lista] of Object.entries(LISTAS)) {
    const crudos = rowsOf(await chess.get('/listaPrecios/', { Lista: lista as number }));
    for (const p of crudos) {
      const m = mapPrecio(p);
      if (!m) continue;
      const fila = porCodigo.get(m.codigo) ?? { codigo: m.codigo, descripcion: m.descripcion, g: 0, m: 0, f: 0 };
      fila[seg] = m.precio;
      porCodigo.set(m.codigo, fila);
      if (m.unidades && m.unidades > 0) unidades.set(m.codigo, m.unidades);
    }
  }
  const filas = [...porCodigo.values()].sort((a, b) => Number(a.codigo) - Number(b.codigo));
  if (filas.length === 0) throw new Error('Chess devolvió 0 precios: no se pisa la base.');
  const art = [...unidades.entries()].map(([codigo, u]) => ({ codigo, unidades: u }));
  const e1 = await guardarSiCambio(db, 'precios', filas, 'reemplazar_lista', { prov: 'Chess', filas });
  const e2 = await guardarSiCambio(db, 'articulos', art, 'reemplazar_articulos', { filas: art });
  return { cantidad: filas.length, estado: e1, articulos: e2 };
}

/* ---------- gestión de vendedores: vendedores, rutas y ventas ---------- */

export function mapVendedor(p: any) {
  const nombre = txt(p.desPersonal) || [p.apellido, p.nombres].map(txt).filter(Boolean).join(' ');
  return { id: num(p.idPersonal), nombre: nombre || `Personal ${p.idPersonal}`, cargo: txt(p.cargo), id_superior: num(p.idPersonalSuperior) };
}

// Fecha de hoy en Argentina (UTC-3) como YYYY-MM-DD
const hoyAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

// Rutas vigentes hoy (la API trae también versiones vencidas de cada ruta).
export function rutasVigentes(crudas: any[], hoy: string) {
  const mejor = new Map<string, any>();
  for (const r of crudas) {
    if (r.anulado === true || r.anulado === 'SI') continue;
    const desde = txt(r.fechaDesde).slice(0, 10), hasta = txt(r.fechaHasta).slice(0, 10);
    if (desde && desde > hoy) continue;
    if (hasta && hasta < hoy) continue;
    const k = [r.idSucursal, r.idFuerzaVentas, r.idModoAtencion, r.idRuta].join('|');
    const prev = mejor.get(k);
    if (!prev || desde > txt(prev.fechaDesde).slice(0, 10)) mejor.set(k, r);
  }
  const rutas: any[] = [], clientes: any[] = [];
  for (const r of mejor.values()) {
    const base = { id_sucursal: num(r.idSucursal), id_fuerza: num(r.idFuerzaVentas), id_modo: txt(r.idModoAtencion), id_ruta: num(r.idRuta) };
    rutas.push({ ...base, descripcion: txt(r.desRuta), id_vendedor: num(r.idPersonal), dias_visita: txt(r.diasVisita),
      periodicidad: num(r.periodicidadVisita), semana: num(r.semanaVisita), anulada: false });   // periodicidad 1 = semanal; 2+ = cada N semanas (semana = cuál)
    for (const c of Array.isArray(r.eClientesRutas) ? r.eClientesRutas : []) if (c.idCliente != null) clientes.push({ ...base, id_cliente: num(c.idCliente) });
  }
  return { rutas, clientes };
}

// Agrupa las líneas de comprobantes por día + vendedor + cliente + proveedor. Las notas de crédito ya vienen en negativo.
// bultos = cantidadesTotal (bultos con fracción), importe = subtotalNeto (sin IVA, ya bonificado),
// kg = bultos × peso por bulto del artículo (pesos: idArticulo → kg por bulto, de /articulos/). Si no hay peso, usa pesoTotal de la línea.
export function agruparVentas(lineas: any[], pesos: Map<string, number> = new Map()) {
  const por = new Map<string, any>();
  const docs = new Map<string, Set<string>>();
  let sinPeso = 0;
  const sinPesoArt = new Map<string, any>();
  for (const l of lineas) {
    if (l.anulado === true || l.anulado === 'SI') continue;
    const fecha = txt(l.fechaComprobate).slice(0, 10), v = num(l.idVendedor), c = num(l.idCliente);
    if (!fecha || v == null || c == null) continue;
    const proveedor = txt(l.proveedor);
    const k = `${fecha}|${v}|${c}|${proveedor}`;
    const f = por.get(k) ?? { fecha, id_vendedor: v, id_cliente: c, proveedor, comprobantes: 0, bultos: 0, kg: 0, importe: 0 };
    const bultos = num(l.cantidadesTotal) ?? 0;
    const pesoBulto = num(l.peso) || pesos.get(String(l.idArticulo));   // la línea de venta trae "peso" = kg por bulto
    // unimedtotal = cantidad en unidad de medida (kg/litros) de la línea; es la fuente más completa. Fallbacks: bultos × peso, pesoTotal.
    const um = num(l.unimedtotal);
    let kg = um != null && (um !== 0 || bultos === 0) ? um : pesoBulto ? bultos * pesoBulto : (num(l.pesoTotal) ?? 0);
    if (!(um) && !pesoBulto && !(num(l.pesoTotal)) && bultos !== 0) {
      sinPeso++;
      const d = sinPesoArt.get(String(l.idArticulo)) ?? { art: l.dsArticulo, prov: l.proveedor, lineas: 0, bultos: 0, unimedtotal: 0, ejemplo: [l.cantidadesTotal, l.unimedtotal, l.unimedcargo, l.peso, l.pesoTotal, l.unidadesSolicitadas] };
      d.lineas++; d.bultos += bultos; d.unimedtotal += num(l.unimedtotal) ?? 0; sinPesoArt.set(String(l.idArticulo), d);
    }
    f.bultos += bultos;
    f.kg += kg;
    f.importe += num(l.subtotalNeto) ?? 0;
    const d = docs.get(k) ?? new Set<string>();
    d.add([l.idDocumento, l.letra, l.serie, l.nrodoc].join('-'));
    docs.set(k, d); por.set(k, f);
  }
  const filas = [...por.entries()]
    .map(([k, f]) => ({ ...f, comprobantes: docs.get(k)!.size, bultos: Math.round(f.bultos * 1000) / 1000, kg: Math.round(f.kg * 100) / 100, importe: Math.round(f.importe * 100) / 100 }))
    .sort((a, b) => `${a.fecha}|${a.id_vendedor}|${a.id_cliente}|${a.proveedor}`.localeCompare(`${b.fecha}|${b.id_vendedor}|${b.id_cliente}|${b.proveedor}`));
  const top = [...sinPesoArt.entries()].sort((a, b) => b[1].bultos - a[1].bultos).slice(0, 12).map(([id, d]) => ({ id, ...d }));
  return Object.assign(filas, { sinPeso, top });
}

// Bultos por día + vendedor + cliente + artículo (para los concursos por segmento / SKU)
export function agruparArticulos(lineas: any[]) {
  const por = new Map<string, any>();
  for (const l of lineas) {
    if (l.anulado === true || l.anulado === 'SI') continue;
    const fecha = txt(l.fechaComprobate).slice(0, 10), v = num(l.idVendedor), c = num(l.idCliente), a = num(l.idArticulo);
    if (!fecha || v == null || c == null || a == null) continue;
    const k = fecha + '|' + v + '|' + c + '|' + a;
    const f = por.get(k) ?? { fecha, id_vendedor: v, id_cliente: c, id_articulo: a, bultos: 0 };
    f.bultos += num(l.cantidadesTotal) ?? 0; por.set(k, f);
  }
  return [...por.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([, f]) => ({ ...f, bultos: Math.round(f.bultos * 1000) / 1000 }));
}

// Neto por día, vendedor, cliente y artículo para la Fórmula N. subtotalNeto ya viene con signo: las notas de crédito restan solas. Los combos no entran (entran sus componentes).
export function agruparFormulaN(lineas: any[]) {
  const DOC = new Set(['FACTURA', 'NOTA DE CREDITO', 'FALTANTE DE LIQUIDACION', 'SOBRANTE DE LIQUIDACION']);
  const si = (v: any) => v === true || txt(v).toUpperCase() === 'SI';
  const por = new Map<string, any>(), arts = new Map<number, any>();
  for (const l of lineas) {
    if (si(l.anulado) || si(l.esCombo) || !DOC.has(txt(l.dsDocumento).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase())) continue;
    const fecha = txt(l.fechaComprobate).slice(0, 10), v = num(l.idVendedor), c = num(l.idCliente), a = num(l.idArticulo);
    if (!fecha || v == null || c == null || a == null) continue;
    const k = fecha + '|' + v + '|' + c + '|' + a, f = por.get(k) ?? { fecha, id_vendedor: v, id_cliente: c, id_articulo: a, neto: 0 };
    f.neto += num(l.subtotalNeto) ?? 0; por.set(k, f);
    arts.set(a, { id_articulo: a, descripcion: txt(l.dsArticuloEstadistico), proveedor: txt(l.proveedor) });
  }
  return {
    filas: [...por.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([, f]) => ({ ...f, neto: Math.round(f.neto * 1000) / 1000 })),
    articulos: [...arts.values()].sort((x, y) => x.id_articulo - y.id_articulo),
  };
}

// Kilos por bulto y proveedor de cada artículo, deducidos de las líneas facturadas (unimedtotal = kg de la línea).
// Sirven para estimar los kilos de los pedidos pendientes, que casi nunca traen el peso.
export function pesosArticulos(lineas: any[]) {
  const por = new Map<number, { kg: number; bultos: number; prov: string }>();
  for (const l of lineas) {
    if (l.anulado === true || l.anulado === 'SI') continue;
    const a = num(l.idArticulo), b = num(l.cantidadesTotal), kg = num(l.unimedtotal);
    if (a == null || !b || kg == null) continue;
    const x = por.get(a) ?? { kg: 0, bultos: 0, prov: '' };
    x.kg += kg; x.bultos += b; if (txt(l.proveedor)) x.prov = txt(l.proveedor); por.set(a, x);
  }
  return [...por.entries()].filter(([, x]) => x.bultos !== 0 && x.kg / x.bultos > 0).sort((p, q) => p[0] - q[0])
    .map(([id, x]) => ({ id_articulo: id, kg_bulto: Math.round(x.kg / x.bultos * 10000) / 10000, proveedor: x.prov }));
}

// Pedidos todavía sin facturar (emitido = false) hechos en el mes en curso, con sus líneas
async function syncPedidos(chess: Chess, db: any) {
  const hoy = hoyAR(), ini = hoy.slice(0, 8) + '01', filas: any[] = [];
  const dias: string[] = [];
  for (let d = new Date(ini + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= hoy; d.setUTCDate(d.getUTCDate() + 1)) dias.push(d.toISOString().slice(0, 10));
  const todas: any[] = [];
  // Para la matinal: todos los pedidos por fecha de alta de los últimos 12 días (aunque cruce de mes), facturados o no
  const desdeTodos = new Date(hoy + 'T12:00:00Z'); desdeTodos.setUTCDate(desdeTodos.getUTCDate() - 12);
  const diasTodos: string[] = [];
  for (let d = desdeTodos; d.toISOString().slice(0, 10) <= hoy; d.setUTCDate(d.getUTCDate() + 1)) diasTodos.push(d.toISOString().slice(0, 10));
  for (const dia of [...new Set([...dias, ...diasTodos])]) {
    const peds = await chess.todos('/pedidos/', (p) => String(p.idPedido), { fechaPedido: dia, detallado: true });
    for (const p of peds) {
      if (p.eliminado === true) continue;
      const fact = p.emitido === true || p.facturado === true;
      for (const it of Array.isArray(p.items) ? p.items : []) {
        if (it.anulado === true) continue;
        const bultos = num(it.cantBultos) ?? 0, unidades = num(it.cantUnidades) ?? 0;
        const fila = { id_pedido: String(p.idPedido), linea: num(it.idLineaDetalle) ?? 0, fecha_pedido: dia, fecha_entrega: txt(p.fechaEntrega).slice(0, 10),
          id_vendedor: num(p.idVendedor), id_cliente: num(p.idCliente), id_articulo: num(it.idArticulo), bultos, unidades,
          origen: /bees/i.test(txt(p.origen)) ? 'BEES' : 'Vendo', hora: txt(p.fechaHoraEmision || p.fechaHoraModificacion).slice(11, 16),
          importe: Math.round((num(it.precioUnitario) ?? 0) * bultos * (1 - (num(it.bonificacion) ?? 0) / 100) * 100) / 100 };
        if (!fact && dias.includes(dia)) filas.push(fila);
        todas.push({ ...fila, facturado: fact });
      }
    }
  }
  const ord = (a: any, b: any) => (a.id_pedido + '|' + String(a.linea).padStart(4, '0')).localeCompare(b.id_pedido + '|' + String(b.linea).padStart(4, '0'));
  filas.sort(ord); todas.sort(ord);
  return { dias: dias.length, lineas: filas.length, todas: todas.length,
    estado: await guardarSiCambio(db, 'pedidos_pend', filas, 'reemplazar_pedidos_pend', { filas }),
    estado_dia: await guardarSiCambio(db, 'pedidos_dia', todas, 'reemplazar_pedidos_dia', { filas: todas }) };
}

// CUIT de cada cliente y primera compra histórica por CUIT (para contar "altas" como el Excel del jefe).
// Las líneas de venta traen "Tipo Id" (80 = CUIT) e "Identificador". Solo cuentan compras positivas (no notas de crédito ni anuladas).
export function primerasCuit(lineas: any[]) {
  const cuitDe = new Map<number, string>(), primera = new Map<string, string>();
  for (const l of lineas) {
    if (l.anulado === true || l.anulado === 'SI') continue;
    const c = num(l.idCliente), fecha = txt(l.fechaComprobate).slice(0, 10); if (c == null || !fecha) continue;
    const ident = txt(l['Identificador']).replace(/\D/g, ''), cuit = num(l['Tipo Id']) === 80 && ident.length >= 10 ? ident : 'ID' + c;
    cuitDe.set(c, cuit);
    if ((num(l.cantidadesTotal) ?? 0) > 0 || (num(l.subtotalNeto) ?? 0) > 0) { const p = primera.get(cuit); if (!p || fecha < p) primera.set(cuit, fecha); }
  }
  return {
    cuits: [...primera.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([cuit, p]) => ({ cuit, primera: p })),
    clientes: [...cuitDe.entries()].sort((a, b) => a[0] - b[0]).map(([id_cliente, cuit]) => ({ id_cliente, cuit })),
  };
}

// Carga el historial de compras de varios meses seguidos (hacia atrás desde "hasta") solo para conocer la primera compra de cada CUIT
async function syncPrimeras(chess: Chess, db: any, hasta: string, meses: number) {
  const out: any[] = [];
  let [y, m] = hasta.split('-').map(Number);
  for (let i = 0; i < meses; i++) {
    const ini = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10), fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const crudas = await chess.todos('/ventas/', (l) => [l.idEmpresa, l.idDocumento, l.letra, l.serie, l.nrodoc, l.idLinea].join('|'), { fechaDesde: ini, fechaHasta: fin, detallado: true });
    const pr = primerasCuit(crudas);
    const { error } = await db.rpc('guardar_primeras', { p_cuits: pr.cuits, p_clientes: pr.clientes });
    if (error) throw new Error('guardar_primeras: ' + error.message);
    out.push({ mes: ini.slice(0, 7), lineas: crudas.length, cuits: pr.cuits.length });
    m--; if (m === 0) { m = 12; y--; }
  }
  return out;
}

// Stock físico del depósito principal (para avisar disponibilidad en el cotizador)
async function syncStock(chess: Chess, db: any) {
  const [y, m, d] = hoyAR().split('-');   // la API pide la fecha como DD-MM-AAAA y no pagina
  const crudos = rowsOf(await chess.get('/stock/', { idDeposito: 1, fechaStock: `${d}-${m}-${y}` }));
  const por = new Map<number, { id_articulo: number; bultos: number; unidades: number }>();   // viene una fila por lote: se suman
  for (const s of crudos) {
    const id = num(s.idArticulo); if (id == null) continue;
    const f = por.get(id) ?? { id_articulo: id, bultos: 0, unidades: 0 };
    f.bultos += num(s.cantBultos) ?? 0; f.unidades += num(s.cantUnidades) ?? 0; por.set(id, f);
  }
  const filas = [...por.values()].sort((a, b) => a.id_articulo - b.id_articulo);
  if (!filas.length) throw new Error('Chess devolvió 0 filas de stock: no se pisa la base.');
  return { articulos: filas.length, conStock: filas.filter((f) => f.bultos > 0).length, estado: await guardarSiCambio(db, 'stock', filas, 'reemplazar_stock', { filas }) };
}

// Categoría y marca de cada artículo (agrupaciones de Chess), para el detalle de las rutas
async function syncArticulosCat(chess: Chess, db: any) {
  const arts = await chess.todos('/articulos/', (a) => String(a.idArticulo));
  const grupo = (a: any, forma: string) => txt((Array.isArray(a.eAgrupaciones) ? a.eAgrupaciones : []).find((g: any) => g.idFormaAgrupar === forma)?.desAgrupacion);
  const filas = arts.filter((a) => a.anulado !== true).map((a) => ({ id_articulo: num(a.idArticulo), descripcion: txt(a.desArticulo), categoria: grupo(a, 'Categoría'), marca: grupo(a, 'Marcas'), segmento: grupo(a, 'SEGMENTO') }))
    .filter((f) => f.id_articulo != null).sort((x, y) => x.id_articulo! - y.id_articulo!);
  if (!filas.length) throw new Error('Chess devolvió 0 artículos: no se pisa la base.');
  return { articulos: filas.length, conCategoria: filas.filter((f) => f.categoria).length, estado: await guardarSiCambio(db, 'articulos_cat', filas, 'reemplazar_articulos_cat', { filas }) };
}

async function syncGestion(chess: Chess, db: any) {
  const vend = rowsOf(await chess.get('/personalComercial/')).map(mapVendedor).filter((v) => v.id != null);
  if (!vend.length) throw new Error('Chess devolvió 0 vendedores: no se pisa la base.');
  const e1 = await guardarSiCambio(db, 'vendedores', vend, 'reemplazar_vendedores', { filas: vend });
  const { rutas, clientes } = rutasVigentes(rowsOf(await chess.get('/rutasVenta/')), hoyAR());
  if (!rutas.length) throw new Error('Chess devolvió 0 rutas vigentes: no se pisa la base.');
  const e2 = await guardarSiCambio(db, 'rutas', [rutas, clientes], 'reemplazar_rutas', { rutas_json: rutas, clientes_json: clientes });
  return { vendedores: vend.length, rutas: rutas.length, clientesEnRutas: clientes.length, estado: [e1, e2] };
}

// Ventas del mes en curso (o del mes anterior con ?mes=anterior): trae las líneas de comprobantes y las agrupa.
async function syncVentas(chess: Chess, db: any, anterior: boolean) {
  const hoy = hoyAR();
  const [y, m] = hoy.split('-').map(Number);
  const ini = anterior ? new Date(Date.UTC(y, m - 2, 1)) : new Date(Date.UTC(y, m - 1, 1));
  const fin = anterior ? new Date(Date.UTC(y, m - 1, 0)) : null;
  const desde = ini.toISOString().slice(0, 10), hasta = fin ? fin.toISOString().slice(0, 10) : hoy;
  // Peso por bulto de cada artículo (para pasar bultos a kilos)
  const pesos = new Map<string, number>();   // el peso por bulto viene en cada línea de venta (campo "peso")
  const crudas = await chess.todos('/ventas/', (l) => [l.idEmpresa, l.idDocumento, l.letra, l.serie, l.nrodoc, l.idLinea].join('|'), { fechaDesde: desde, fechaHasta: hasta, detallado: true });
  const filas = agruparVentas(crudas, pesos);
  if (!filas.length) throw new Error(`Chess devolvió 0 ventas entre ${desde} y ${hasta}: no se pisa la base.`);
  const estado = await guardarSiCambio(db, `ventas_${desde.slice(0, 7)}`, filas, 'reemplazar_ventas', { desde, hasta, filas });
  const art = agruparArticulos(crudas);
  const estadoArt = await guardarSiCambio(db, 'ventas_art_' + desde.slice(0, 7), art, 'reemplazar_ventas_art', { desde, hasta, filas: art });
  const pa = pesosArticulos(crudas);
  const estadoPeso = await guardarSiCambio(db, 'articulos_peso_' + desde.slice(0, 7), pa, 'guardar_articulos_peso', { filas: pa });
  const pr = primerasCuit(crudas);
  const estadoPrim = await guardarSiCambio(db, 'primeras_' + desde.slice(0, 7), [pr], 'guardar_primeras', { p_cuits: pr.cuits, p_clientes: pr.clientes });
  // Fórmula N: si algo falla acá no corta la sincronización de ventas
  let formulaN = '';
  try {
    const fn = agruparFormulaN(crudas);
    formulaN = await guardarSiCambio(db, 'formula_n_' + desde.slice(0, 7), [fn], 'guardar_fn', { p_desde: desde, p_hasta: hasta, p_filas: fn.filas, p_articulos: fn.articulos });
    const { error } = await db.rpc('fn_padron', { p_periodo: desde }); if (error) throw new Error('fn_padron: ' + error.message);
  } catch (e) { formulaN = 'error: ' + (e instanceof Error ? e.message : String(e)); }
  const proveedores = [...new Set(filas.map((f: any) => f.proveedor))];
  return { desde, hasta, lineas: crudas.length, filas: filas.length, articulosConPeso: pesos.size, lineasSinPeso: filas.sinPeso, sinPesoTop: filas.top, proveedores, estado, articulos: art.length, estadoArt, pesos: pa.length, estadoPeso, cuits: pr.cuits.length, estadoPrim, formulaN };
}

// Kilos por artículo de uno o más meses seguidos hacia atrás desde "mes" (AAAA-MM). La categoría se resuelve en la base (articulos_cat + segmentos manuales),
// así los artículos dados de baja se pueden corregir sin volver a pedirle datos a Chess. kg de la línea = unimedtotal (igual que ventas_dia).
async function syncCategoriasMes(chess: Chess, db: any, mes: string, meses: number) {
  const out: any[] = [];
  let [y, m] = mes.split('-').map(Number);
  for (let i = 0; i < meses; i++) {
    const ini = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10), fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const crudas = await chess.todos('/ventas/', (l) => [l.idEmpresa, l.idDocumento, l.letra, l.serie, l.nrodoc, l.idLinea].join('|'), { fechaDesde: ini, fechaHasta: fin, detallado: true });
    const por = new Map<number, any>();
    for (const l of crudas) {
      if (l.anulado === true || l.anulado === 'SI') continue;
      const a = num(l.idArticulo); if (a == null) continue;
      const bultos = num(l.cantidadesTotal) ?? 0, pesoBulto = num(l.peso), um = num(l.unimedtotal);
      const kg = um != null && (um !== 0 || bultos === 0) ? um : pesoBulto ? bultos * pesoBulto : (num(l.pesoTotal) ?? 0);
      const x = por.get(a) ?? { id_articulo: a, art: txt(l.dsArticulo), kg: 0 };
      x.kg += kg; por.set(a, x);
    }
    const filas = [...por.values()].map((x) => ({ ...x, kg: Math.round(x.kg * 100) / 100 }));
    if (!filas.length) throw new Error('Chess devolvió 0 ventas entre ' + ini + ' y ' + fin + ': no se guarda nada.');
    const { error: e2 } = await db.rpc('guardar_articulo_mes', { p_periodo: ini, p_filas: filas });
    if (e2) throw new Error(e2.message);
    out.push({ mes: ini.slice(0, 7), lineas: crudas.length, articulos: filas.length, kg: Math.round(filas.reduce((s, f) => s + f.kg, 0)) });
    m--; if (m === 0) { m = 12; y--; }
  }
  return out;
}

// Clientes únicos con compra (neto positivo) por categoría de un mes pasado, para comparar con el año anterior.
// TOTAL = clientes con compra en al menos una categoría · NESTLE = igual sin HILERET ni ALIMENTO PARA MASCOTAS.
async function syncCccMes(chess: Chess, db: any, mes: string, meses: number) {
  const { data: mapa, error } = await db.rpc('mapa_categorias');
  if (error) throw new Error(error.message);
  const cat = new Map<number, string>((mapa ?? []).filter((r: any) => r.cat).map((r: any) => [Number(r.id_articulo), String(r.cat)]));
  const out: any[] = [];
  let [y, m] = mes.split('-').map(Number);
  for (let i = 0; i < meses; i++) {
    const ini = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10), fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const crudas = await chess.todos('/ventas/', (l) => [l.idEmpresa, l.idDocumento, l.letra, l.serie, l.nrodoc, l.idLinea].join('|'), { fechaDesde: ini, fechaHasta: fin, detallado: true });
    const por = new Map<string, number>();
    for (const l of crudas) {
      if (l.anulado === true || l.anulado === 'SI') continue;
      const a = num(l.idArticulo), c = num(l.idCliente); if (a == null || c == null) continue;
      const k = cat.get(a); if (!k || k === 'SIN SEGMENTO') continue;
      por.set(k + '|' + c, (por.get(k + '|' + c) ?? 0) + (num(l.cantidadesTotal) ?? 0));
    }
    const porCat = new Map<string, Set<number>>(), todos = new Set<number>(), nestle = new Set<number>();
    for (const [key, b] of por) {
      if (!(b > 0)) continue;
      const [k, c] = key.split('|'), cli = Number(c);
      (porCat.get(k) ?? porCat.set(k, new Set<number>()).get(k)!).add(cli);
      todos.add(cli); if (k !== 'HILERET' && k !== 'ALIMENTO PARA MASCOTAS') nestle.add(cli);
    }
    const filas = [...porCat.entries()].map(([clave, s]) => ({ clave, ccc: s.size })).concat([{ clave: 'TOTAL', ccc: todos.size }, { clave: 'NESTLE', ccc: nestle.size }]);
    if (todos.size === 0) throw new Error('Chess devolvió 0 clientes con compra entre ' + ini + ' y ' + fin + ': no se guarda nada.');
    const { error: e2 } = await db.rpc('guardar_ccc_mes', { p_periodo: ini, p_filas: filas });
    if (e2) throw new Error(e2.message);
    out.push({ mes: ini.slice(0, 7), lineas: crudas.length, total: todos.size, nestle: nestle.size });
    m--; if (m === 0) { m = 12; y--; }
  }
  return out;
}

// Ventas por día, vendedor y cliente de meses viejos (hacia atrás desde "mes"), para comparar el Resumen contra el año anterior. Va a ventas_hist, no a ventas_dia.
async function syncHistorico(chess: Chess, db: any, mes: string, meses: number) {
  const out: any[] = [];
  let [y, m] = mes.split('-').map(Number);
  for (let i = 0; i < meses; i++) {
    const ini = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10), fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const crudas = await chess.todos('/ventas/', (l) => [l.idEmpresa, l.idDocumento, l.letra, l.serie, l.nrodoc, l.idLinea].join('|'), { fechaDesde: ini, fechaHasta: fin, detallado: true });
    const filas = agruparVentas(crudas);
    if (!filas.length) throw new Error('Chess devolvió 0 ventas entre ' + ini + ' y ' + fin + ': no se guarda nada.');
    const { error } = await db.rpc('guardar_ventas_hist', { p_desde: ini, p_hasta: fin, p_filas: filas });
    if (error) throw new Error('guardar_ventas_hist: ' + error.message);
    const vendedores: Record<string, string> = {};
    for (const l of crudas) if (l.idVendedor != null) vendedores[String(l.idVendedor)] = txt(l.dsVendedor);
    out.push({ mes: ini.slice(0, 7), lineas: crudas.length, filas: filas.length, kg: Math.round(filas.reduce((t: number, f: any) => t + f.kg, 0)), vendedores });
    m--; if (m === 0) { m = 12; y--; }
  }
  return out;
}

/* ---------- entrada ---------- */

Deno.serve(async (req: Request) => {
  const token = Deno.env.get('SYNC_TOKEN');
  if (!token || req.headers.get('x-sync-token') !== token) return new Response('No autorizado', { status: 401 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const chess = new Chess(Deno.env.get('CHESS_BASE_URL')!, Deno.env.get('CHESS_USER')!, Deno.env.get('CHESS_PASS')!);
  const url = new URL(req.url);
  const solo = url.searchParams.get('tarea'); // ?tarea=clientes | precios (por defecto, ambas)

  // ?probe=/clientes/ → devuelve la forma cruda de la primera página, para verificar la API (no guarda nada)
  const probe = url.searchParams.get('probe');
  try {
    await chess.login();
    if (probe) {
      // el resto de los parámetros de la URL se reenvían a Chess (ej. &Lista=1 o &nroLote=1)
      const extra = Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'probe' && k !== 'tarea'));
      const j = await chess.get(probe, extra);
      const filas = rowsOf(j);
      return Response.json({ filas: filas.length, claves: Object.keys(j ?? {}), primera: filas[0] ?? null });
    }
    const out: any = {};
    if (!solo || solo === 'clientes') out.clientes = await syncClientes(chess, db);
    if (!solo || solo === 'precios') out.precios = await syncPrecios(chess, db);
    if (solo === 'gestion') out.gestion = await syncGestion(chess, db);
    if (solo === 'pedidos') out.pedidos = await syncPedidos(chess, db);
    if (solo === 'articulos') out.articulos = await syncArticulosCat(chess, db);
    if (solo === 'stock') out.stock = await syncStock(chess, db);
    if (solo === 'primeras') out.primeras = await syncPrimeras(chess, db, url.searchParams.get('hasta') || hoyAR().slice(0, 7), Math.min(Number(url.searchParams.get('meses')) || 1, 6));
    if (solo === 'ventas') out.ventas = await syncVentas(chess, db, url.searchParams.get('mes') === 'anterior');
    if (solo === 'categorias') out.categorias = await syncCategoriasMes(chess, db, url.searchParams.get('mes') || hoyAR().slice(0, 7), Math.min(Number(url.searchParams.get('meses')) || 1, 3));
    if (solo === 'ccc') out.ccc = await syncCccMes(chess, db, url.searchParams.get('mes') || hoyAR().slice(0, 7), Math.min(Number(url.searchParams.get('meses')) || 1, 3));
    if (solo === 'historico') out.historico = await syncHistorico(chess, db, url.searchParams.get('mes') || hoyAR().slice(0, 7), Math.min(Number(url.searchParams.get('meses')) || 1, 3));
    return Response.json({ ok: true, ...out });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.from('sync_estado').upsert({ clave: 'ultimo_error', error: msg, ultimo_intento: new Date().toISOString() });
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
});
