'use strict';

/* ================= utilidades ================= */
const IVA = 0.21;
const SEGS = { g: 'General', m: 'Mayorista / Distribuidora', f: 'Farmacia' };
const $ = (s, r = document) => r.querySelector(s);
const money = n => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);
// Cliente siempre con su número: "1234 · RAZON SOCIAL"
const clienteN = (id, nombre) => (id == null || id === '' ? String(nombre || '') : nombre ? `${id} · ${nombre}` : String(id));
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

// Acepta número o texto ("32,585.66" / "32.585,66" / "32585.66")
function parseNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc > -1) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  return parseFloat(s);
}

/* ================= almacenamiento local (IndexedDB) ================= */
const DB = {
  _db: null,
  open() {
    return this._db || (this._db = new Promise((res, rej) => {
      const r = indexedDB.open('vendedores', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  },
  async get(k) {
    try {
      const db = await this.open();
      return await new Promise((res, rej) => {
        const q = db.transaction('kv').objectStore('kv').get(k);
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
      });
    } catch { return undefined; }
  },
  async set(k, v) {
    try {
      const db = await this.open();
      await new Promise((res, rej) => {
        const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k);
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
    } catch { /* sin almacenamiento: la app sigue funcionando con lo cargado en memoria */ }
  }
};

/* ================= datos ================= */
// datos = { generado, listas:{proveedor:{generado, items:[[codigo,desc,g,m,f]]}}, unidades:{codigo:uxb}, clientes:[[n,razon,fantasia,lista,subcanal]] }
let datos = { generado: 0, listas: {}, unidades: {}, clientes: [] };
let catalogo = [];   // [{c,d,g,m,f,u,ug,prov,_n}]
let clientes = [];   // [{n,rs,nf,l,s,_n}]

function guessUnits(desc) {
  const m = /(\d+)\s*x\s*\d/i.exec(desc);
  return m ? parseInt(m[1], 10) : 1;
}

function rebuild() {
  const map = new Map();
  for (const [prov, l] of Object.entries(datos.listas)) {
    for (const [c, d, g, m, f] of l.items) map.set(String(c), { c: String(c), d, g, m, f, prov });
  }
  catalogo = [...map.values()].map(it => {
    const u = datos.unidades[it.c];
    it.u = u > 0 ? u : guessUnits(it.d);
    it.ug = !(u > 0); // unidades por bulto estimadas desde la descripción
    it._n = norm(it.d);
    return it;
  });
  clientes = datos.clientes.map(([n, rs, nf, l, s]) => ({ n, rs, nf, l, s, _n: norm(`${rs} ${nf || ''}`) }));
  renderStatus();
  rows.forEach(r => r.refresh());
}

async function persist() { datos.generado = Date.now(); await DB.set('datos', datos); }

/* ---- Supabase: datos compartidos con login ---- */
const CFG = window.APP_CONFIG || {};
// Sin configurar (valores de ejemplo en config.js) → modo local: los datos quedan solo en este dispositivo.
const sb = (window.supabase && CFG.url && CFG.key && !/TU-PROYECTO|TU-ANON/.test(CFG.url + CFG.key))
  ? window.supabase.createClient(CFG.url, CFG.key) : null;
let esAdmin = !sb;
let esJefe = !sb;   // el jefe carga objetivos
let logueado = !sb; // true si hay una sesión de usuario aprobado (en modo local siempre)
let perfilActual = null; // { nombre, rol }
let sinConexion = false;

// DECISIÓN TEMPORAL: todos los usuarios aprobados ven todas las secciones del detalle. Para volver a limitarlas a jefes y administradores:
// poner false acá y ejecutar supabase/acceso_solo_jefes.sql en Supabase.
const ACCESO_GENERAL = true;

// Sin ingresar se ven el Resumen y el Cotizador. El detalle (con candado) pide usuario. "Datos" es solo del administrador.
function aplicarRol() {
  const detalle = logueado && (ACCESO_GENERAL || esJefe);
  for (const t of ['vend', 'mat', 'obj', 'cal']) $(`[data-tab="${t}"]`).classList.toggle('bloqueada', !detalle);
  $('[data-tab="datos"]').hidden = !esAdmin;
  document.body.classList.toggle('anon', !logueado);
  $('#btnIngresar').hidden = !!perfilActual;
  $('#btnSalir').hidden = !perfilActual;
  $('#chip').hidden = !perfilActual;
  if (perfilActual) {
    const etiqueta = { admin: 'Administrador', jefe: 'Jefe de ventas', vendedor: 'Vendedor', pendiente: 'Pendiente de aprobación' };
    $('#chipNombre').textContent = perfilActual.nombre || '';
    $('#chipRol').textContent = etiqueta[perfilActual.rol] || '';
    $('#chipIni').textContent = (perfilActual.nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('');
  }
  if (typeof resExtraVis === 'function') resExtraVis();
}

// PostgREST devuelve máx. 1000 filas por consulta: se pagina.
async function fetchAll(table, cols, orderBy) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(cols);
    for (const o of orderBy) q = q.order(o);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

async function loadData(force = false) {
  const vacio = { generado: 0, listas: {}, unidades: {}, clientes: [] };
  const local = await DB.get('datos');
  if (!sb) {
    if (local) datos = { ...vacio, ...local };
    return rebuild();
  }
  try {
    // Primero se consulta solo el número de versión: si no cambió, se usa lo guardado en el celular (carga instantánea).
    const { data: ver, error } = await sb.from('version').select('v').eq('id', 1).single();
    if (error) throw error;
    sinConexion = false;
    // Sin sesión solo se guardan precios y unidades (los clientes requieren ingresar): si cambió el tipo de sesión, se vuelve a descargar.
    if (!force && local && local.version === ver.v && !!local.conClientes === logueado) datos = { ...vacio, ...local };
    else {
      const [cl, pr, ar] = await Promise.all([
        logueado ? fetchAll('clientes', 'n,razon,fantasia,lista,subcanal', ['n']) : Promise.resolve([]),
        fetchAll('precios', 'proveedor,codigo,descripcion,g,m,f', ['proveedor', 'codigo']),
        fetchAll('articulos', 'codigo,unidades', ['codigo'])
      ]);
      datos = {
        ...vacio, generado: Date.now(), version: ver.v, conClientes: logueado,
        clientes: cl.map(c => [c.n, c.razon, c.fantasia || '', c.lista, c.subcanal]),
        unidades: Object.fromEntries(ar.map(a => [a.codigo, a.unidades]))
      };
      for (const p of pr) {
        (datos.listas[p.proveedor] ??= { generado: Date.now(), items: [] }).items.push([p.codigo, p.descripcion, +p.g, +p.m, +p.f]);
      }
      await DB.set('datos', datos);
    }
  } catch {
    sinConexion = true; // sin internet: se usa lo último guardado
    if (local) datos = { ...vacio, ...local };
  }
  rebuild();
  cargarSync();
}

// Estado de la sincronización automática con Chess (solo lo ven los administradores).
async function cargarSync() {
  const el = $('#sync');
  if (!sb || !esAdmin) return;
  const { data, error } = await sb.from('sync_estado').select('clave,actualizado,ultimo_intento,error');
  if (error || !data?.length) { el.textContent = 'Sincronización con Chess: todavía no corrió.'; return; }
  const f = s => s ? new Date(s).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const ult = Math.max(...data.map(d => Date.parse(d.ultimo_intento || 0)));
  const cambio = Math.max(...data.map(d => Date.parse(d.actualizado || 0)));
  const err = data.find(d => d.clave === 'ultimo_error' && d.error && Date.parse(d.ultimo_intento || 0) >= ult);
  el.textContent = `Sincronización con Chess: última revisión ${f(ult)} · últimos cambios ${f(cambio)}` +
    (err ? ` · ERROR: ${err.error}` : '');
}

/* ---- Login ---- */
// El ingreso es opcional: se muestra como ventana sobre la app cuando alguien toca "Ingresar" o algo del detalle.
// vista: 'login' | 'pendiente' | null (cerrada). aviso: texto opcional arriba del formulario.
function showLogin(vista, aviso) {
  let v = vista === true ? 'login' : vista;
  // Sin sesión aprobada no hay nada para ver: el ingreso no se puede cerrar
  if (!v && document.body.classList.contains('bloqueo')) v = perfilActual && perfilActual.rol === 'pendiente' ? 'pendiente' : 'login';
  $('#login').hidden = !v;
  $('#loginForm').hidden = v !== 'login';
  $('#pendiente').hidden = v !== 'pendiente';
  const av = $('#lAviso'); av.hidden = !aviso; av.textContent = aviso || '';
  if (v === 'login') setTimeout(() => $('#lEmail').focus(), 50);
}
$('#btnIngresar').addEventListener('click', () => showLogin('login'));
$('#lCerrar').addEventListener('click', () => showLogin(null));
$('#pCerrar').addEventListener('click', () => showLogin(null));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#login').hidden) showLogin(null); });

async function initAuth() {
  if (!sb) { aplicarRol(); return true; }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { logueado = false; aplicarRol(); return true; }   // sin ingresar: Resumen y Cotizador
  const { data: p } = await sb.from('perfiles').select('rol,nombre,email_contacto,cuenta_lista,id_vendedor').eq('id', session.user.id).maybeSingle();
  perfilActual = { nombre: p?.nombre || session.user.email, rol: p?.rol || 'vendedor', emailContacto: p?.email_contacto || '', cuentaLista: p ? p.cuenta_lista !== false : true, authEmail: session.user.email, idVendedor: p?.id_vendedor ?? null };
  if (p?.rol === 'pendiente') {            // cuenta creada pero todavía no aprobada: ve solo lo público
    logueado = false; aplicarRol(); showLogin('pendiente'); return true;
  }
  logueado = true;
  esAdmin = p?.rol === 'admin';
  esJefe = esAdmin || p?.rol === 'jefe';
  // Administración: "ver como vendedor" (sin crear usuarios ni tocar contraseñas). Solo cambia lo que se muestra: los datos siguen siendo los de administración.
  let comoId = 0; try { comoId = esAdmin ? Number(sessionStorage.getItem('verComoVend')) || 0 : 0; } catch { /* sin sessionStorage */ }
  if (comoId) {
    const { data: cv } = await sb.from('vendedores_config').select('nombre_mostrar').eq('id', comoId).maybeSingle();
    esAdmin = false; esJefe = false;
    Object.assign(perfilActual, { rol: 'vendedor', idVendedor: comoId, nombre: cv?.nombre_mostrar || ('Vendedor ' + comoId) });
    const bn = document.createElement('div'); bn.id = 'comoBanner';
    const tx = document.createElement('span'); tx.textContent = `Estás viendo la app como ${perfilActual.nombre} (vista de vendedor)`;
    const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Volver a administración';
    bt.addEventListener('click', () => { try { sessionStorage.removeItem('verComoVend'); } catch { /* nada */ } location.reload(); });
    bn.append(tx, bt); document.body.prepend(bn); document.body.classList.add('con-como');
  }
  aplicarRol();
  setTimeout(() => { if (typeof cargarCumples === 'function') cargarCumples(); }, 0);
  if (esAdmin) cargarVendedores();
  if (!perfilActual.cuentaLista) setTimeout(() => { if (typeof abrirCuenta === 'function') abrirCuenta(true); }, 300);   // primer ingreso: mail asociado y contraseña propia
  return true;
}

/* ---- Crear cuenta (queda pendiente hasta que un administrador la apruebe) ---- */
let modoRegistro = false;
function setModoRegistro(v) {
  modoRegistro = v;
  $('#lTitulo').textContent = v ? 'Crear cuenta' : 'Ingresar';
  $('#lNombreBox').hidden = !v;
  $('#lNombre').required = v;
  $('#lAyuda').hidden = !v;
  $('#lPass').autocomplete = v ? 'new-password' : 'current-password';
  $('#lBtn').textContent = v ? 'Crear cuenta' : 'Entrar';
  $('#lToggle').textContent = v ? 'Ya tengo cuenta. Ingresar' : '¿Sos vendedor y todavía no tenés cuenta? Crear cuenta';
  $('#lMsg').textContent = '';
}
$('#lToggle').addEventListener('click', () => setModoRegistro(!modoRegistro));

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const m = $('#lMsg'), password = $('#lPass').value;
  let email = $('#lEmail').value.trim();
  // Ingreso con usuario (sin mail): "Matías Cuello" → matiascuello@usuarios.fitnut.app
  if (!modoRegistro && !email.includes('@')) email = email.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').toLowerCase() + '@usuarios.fitnut.app';
  const fallo = t => { m.className = 'msg err'; m.textContent = t; };
  m.className = 'msg';

  if (modoRegistro) {
    const nombre = $('#lNombre').value.trim();
    if (nombre.length < 3) return fallo('Escribí tu nombre y apellido.');
    if (password.length < 8) return fallo('La contraseña necesita al menos 8 caracteres.');
    m.textContent = 'Creando cuenta…';
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { nombre } } });
    if (error) {
      return fallo(/already|registered/i.test(error.message) ? 'Ese email ya tiene cuenta. Tocá "Ya tengo cuenta" para ingresar.'
        : /password/i.test(error.message) ? 'La contraseña es muy débil: usá 8 caracteres o más, con letras y números.'
        : error.status === 429 ? 'Demasiados intentos. Esperá unos minutos y probá de nuevo.'
        : 'No se pudo crear la cuenta. Revisá tu internet e intentá de nuevo.');
    }
    if (data.session) return location.reload(); // entra directo y ve "pendiente de aprobación"
    setModoRegistro(false);
    m.className = 'msg';
    m.textContent = 'Cuenta creada. Si te llegó un email, abrilo para confirmarla; después ingresá. El administrador tiene que aprobarte para que veas los datos.';
    return;
  }

  m.textContent = 'Ingresando…';
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    return fallo(error.status === 400 ? 'Email o contraseña incorrectos.' : 'No se pudo conectar. Revisá tu internet e intentá de nuevo.');
  }
  location.reload();
});

const salir = async () => {
  await sb.auth.signOut();
  await DB.set('datos', null); // no dejar datos de clientes guardados en un dispositivo sin sesión
  localStorage.removeItem('cot_draft');
  location.reload();
};
$('#btnSalir').addEventListener('click', salir);
$('#pSalir').addEventListener('click', salir);
$('#pRevisar').addEventListener('click', () => location.reload());

/* ---- Administrador: aprobar o rechazar vendedores ---- */
async function cargarVendedores() {
  if (!sb || !esAdmin) return;
  const cont = $('#listaVend');
  const { data, error } = await sb.from('perfiles').select('id,nombre,email,rol,creado,id_vendedor').order('creado', { ascending: false });
  if (error) { cont.textContent = 'No se pudo cargar la lista de vendedores.'; return; }
  const { data: cfgV } = await sb.from('vendedores_config').select('id,nombre_mostrar').order('id');   // códigos de vendedor de Chess
  $('#cardVend').hidden = false;
  const selComo = $('#comoSel');
  if (selComo && !selComo.options.length) {
    for (const v of cfgV || []) selComo.append(new Option(`${v.nombre_mostrar || 'Vendedor'} (código ${v.id})`, String(v.id)));
    $('#comoGo').onclick = () => { try { sessionStorage.setItem('verComoVend', selComo.value); } catch { /* nada */ } location.reload(); };
  }
  const pend = data.filter(u => u.rol === 'pendiente'), resto = data.filter(u => u.rol !== 'pendiente');
  const insignia = $('[data-tab="datos"] .badge'); insignia.textContent = pend.length; insignia.hidden = !pend.length;

  const accion = async (rpc, uid, texto) => {
    if (!confirm(texto)) return;
    const { error: err } = await sb.rpc(rpc, { uid });
    if (err) { alert('No se pudo completar: ' + err.message); return; }
    cargarVendedores();
  };
  const cambiarRol = async (u, nuevo, texto) => {
    if (!confirm(texto)) return;
    const { error: err } = await sb.rpc('cambiar_rol', { uid: u.id, nuevo });
    if (err) { alert('No se pudo completar: ' + err.message); return; }
    cargarVendedores();
  };
  const fila = (u, botones) => {
    const d = document.createElement('div'); d.className = 'v';
    const t = document.createElement('div');
    const b = document.createElement('b'); b.textContent = u.nombre || u.email; // textContent: el nombre lo escribe el usuario
    const s = document.createElement('small'); s.textContent = u.email + (u.rol === 'admin' ? ' · administrador' : u.rol === 'jefe' ? ' · jefe' : '');
    t.append(b, s); d.append(t);
    if (botones.length) { const a = document.createElement('div'); a.className = 'acc'; a.append(...botones); d.append(a); }
    return d;
  };
  const boton = (txt, cls, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'btn ' + cls; x.textContent = txt; x.onclick = fn; return x; };

  cont.replaceChildren();
  const h1 = document.createElement('h3'); h1.textContent = pend.length ? `Pendientes de aprobación (${pend.length})` : 'No hay cuentas pendientes';
  cont.append(h1);
  for (const u of pend) cont.append(fila(u, [
    boton('Aprobar', '', () => accion('aprobar_usuario', u.id, `¿Aprobar a ${u.nombre || u.email}? Va a poder ver clientes y precios.`)),
    boton('Rechazar', 'ghost danger', () => accion('eliminar_usuario', u.id, `¿Rechazar y eliminar la cuenta de ${u.email}?`)),
  ]));
  const h2 = document.createElement('h3'); h2.textContent = 'Con acceso'; cont.append(h2);
  // Selector del vendedor de Chess al que corresponde la cuenta: define qué cuentas corrientes ve (jefes y admin ven todas)
  const selVend = u => {
    const s = document.createElement('select'); s.className = 'sel-vend'; s.title = 'Vendedor de Chess de esta cuenta';
    s.append(new Option('Sin vendedor asignado', ''));
    for (const v of cfgV || []) s.append(new Option(v.nombre_mostrar, v.id));
    s.value = u.id_vendedor ?? '';
    s.onchange = async () => {
      const { error: err } = await sb.rpc('asignar_vendedor', { uid: u.id, vendedor: s.value === '' ? null : Number(s.value) });
      if (err) { alert('No se pudo asignar: ' + err.message); cargarVendedores(); }
    };
    return s;
  };
  for (const u of resto) cont.append(fila(u, u.rol === 'admin' ? [] : [
    selVend(u),
    u.rol === 'jefe'
      ? boton('Quitar jefe', 'ghost', () => cambiarRol(u, 'vendedor', `¿Dejar a ${u.nombre || u.email} como vendedor común?`))
      : boton('Hacer jefe', 'ghost', () => cambiarRol(u, 'jefe', `¿Dar a ${u.nombre || u.email} permiso de jefe? Podrá cargar los objetivos de los vendedores.`)),
    boton('Quitar', 'ghost danger', () => accion('eliminar_usuario', u.id, `¿Quitar el acceso y eliminar la cuenta de ${u.email}?`)),
  ]));
}

/* ================= lectura de Excel ================= */
async function readSheet(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
}
const findHeader = (rows, ...names) =>
  rows.findIndex(r => names.every(n => r.some(c => norm(c) === n)));
const colOf = (hdr, name, fallback) => {
  const i = hdr.findIndex(c => norm(c) === name);
  return i >= 0 ? i : fallback;
};

function parseClientes(rows) {
  const h = findHeader(rows, 'razon social', 'subcanal mkt');
  const hdr = h >= 0 ? rows[h] : [];
  // Fallback a las posiciones indicadas: D, F, AQ, AR
  const iN = colOf(hdr, 'cliente', 3), iR = colOf(hdr, 'razon social', 5), iF = colOf(hdr, 'nombre de fantasia', 6),
        iL = colOf(hdr, 'lista de precios', 42), iS = colOf(hdr, 'subcanal mkt', 43);
  const out = [];
  for (const r of rows.slice(h + 1)) {
    const n = parseInt(r[iN], 10);
    if (!Number.isFinite(n) || !/^\d+$/.test(String(r[iN]).trim())) continue; // salta fila de tipos de dato
    out.push([n, String(r[iR] ?? '').trim(), String(r[iF] ?? '').trim(), parseNum(r[iL]), parseNum(r[iS])]);
  }
  return out;
}

function parseArticulos(rows) {
  const h = findHeader(rows, 'codigo', 'descripcion', 'unidad x bulto');
  if (h < 0) throw new Error('No encontré las columnas Código / Descripción / Unidad x Bulto.');
  const hdr = rows[h], iC = colOf(hdr, 'codigo', 0), iU = colOf(hdr, 'unidad x bulto', 2);
  const out = {};
  for (const r of rows.slice(h + 1)) {
    const c = String(r[iC]).trim(), u = parseNum(r[iU]);
    if (/^\d+$/.test(c) && u > 0) out[c] = u;
  }
  return out;
}

function parseLista(rows) {
  // El encabezado del código puede ser "Código", "Carga Código Chess", etc.
  const isCode = c => /c[oó]digo|^cod\b/i.test(String(c).trim());
  const h = rows.findIndex(r => r.some(isCode) && ['general', 'mayorista', 'farmacia'].every(n => r.some(c => norm(c) === n)));
  if (h < 0) throw new Error('No encontré las columnas Código / Descripción / General / Mayorista / Farmacia.');
  const hdr = rows[h];
  const iC = hdr.findIndex(isCode);
  const iD = colOf(hdr, 'descripcion', iC + 1), iG = colOf(hdr, 'general', iC + 2),
        iM = colOf(hdr, 'mayorista', iC + 3), iF = colOf(hdr, 'farmacia', iC + 4);
  const out = [];
  for (const r of rows.slice(h + 1)) {
    const c = String(r[iC]).trim();
    if (!/^\d+$/.test(c)) continue;
    const p = i => { const v = parseNum(r[i]); return Number.isFinite(v) ? v : 0; };
    out.push([c, String(r[iD]).trim(), p(iG), p(iM), p(iF)]);
  }
  return out;
}

/* ================= buscadores ================= */
function searchProducts(q, by) {
  q = norm(q);
  if (!q) return [];
  if (by === 'code') {
    return catalogo.filter(i => i.c.startsWith(q))
      .sort((a, b) => (a.c === q ? -1 : b.c === q ? 1 : a.c.length - b.c.length || a.c.localeCompare(b.c))).slice(0, 8);
  }
  const t = q.split(/\s+/);
  return catalogo.filter(i => t.every(w => i._n.includes(w)))
    .sort((a, b) => (b._n.startsWith(q) - a._n.startsWith(q)) || a._n.length - b._n.length).slice(0, 8);
}

function searchClients(q) {
  q = norm(q);
  if (!q) return [];
  if (/^\d+$/.test(q)) {
    return clientes.filter(c => String(c.n).startsWith(q))
      .sort((a, b) => (String(a.n) === q ? -1 : String(b.n) === q ? 1 : a.n - b.n)).slice(0, 8);
  }
  const t = q.split(/\s+/);
  return clientes.filter(c => t.every(w => c._n.includes(w)))
    .sort((a, b) => (b._n.startsWith(q) - a._n.startsWith(q)) || a._n.length - b._n.length).slice(0, 8);
}

function segmentOf(c) {
  if (c.l === 2) return 'm';
  if (c.l === 1 && c.s === 10) return 'f';
  return 'g';
}

/* ================= desplegable de sugerencias ================= */
const dd = document.createElement('div');
dd.id = 'dd'; dd.hidden = true; document.body.append(dd);
let ddS = null; // {input, results, idx, render, pick}

function ddPlace() {
  if (!ddS) return;
  const r = ddS.input.getBoundingClientRect();
  const w = Math.min(Math.max(r.width, 300), innerWidth - 16);
  dd.style.width = w + 'px';
  dd.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  dd.style.top = (r.bottom + 2) + 'px';
}
function ddHide() { dd.hidden = true; ddS = null; }
// Al sacar el foco del campo se cierra con una pequeña demora: en el celu tocar una sugerencia quita el foco antes de que llegue el toque
function ddHideLater(input) { setTimeout(() => { if (ddS && ddS.input === input) ddHide(); }, 350); }
function ddShow(input, results, render, pick) {
  if (!results.length) return ddHide();
  ddS = { input, results, idx: 0, render, pick };
  dd.replaceChildren(...results.map((it, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    if (i === 0) b.className = 'on';
    render(b, it);
    const elegir = () => { const p = ddS; if (!p) return; ddHide(); p.pick(it); };
    // mouse: al apretar (no saca el foco del campo); celular: al soltar el dedo sin haber deslizado, así se puede scrollear la lista
    b.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { e.preventDefault(); elegir(); } });
    b.addEventListener('click', elegir);
    return b;
  }));
  dd.hidden = false;
  ddPlace();
}
function ddKey(e) {
  if (!ddS) return;
  const n = ddS.results.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    ddS.idx = (ddS.idx + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    [...dd.children].forEach((b, i) => b.classList.toggle('on', i === ddS.idx));
    dd.children[ddS.idx].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const p = ddS; ddHide(); p.pick(p.results[p.idx]);
  } else if (e.key === 'Escape') ddHide();
}
addEventListener('resize', ddPlace);
addEventListener('scroll', ddPlace, true);
document.addEventListener('pointerdown', e => { if (ddS && e.target !== ddS.input && !dd.contains(e.target)) ddHide(); });

/* ================= cabecera: fecha, cliente, segmento ================= */
const elCli = $('#cliente'), elSeg = $('#segmento'), elInfo = $('#cliInfo'), elClear = $('#cliClear');
let cliente = null; // cliente elegido o null = "General"
$('#fecha').value = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

const cliLabel = c => `${c.n} – ${c.rs}`;

function setCliente(c) {
  cliente = c;
  if (c) {
    elCli.value = cliLabel(c);
    elSeg.value = segmentOf(c);
    elSeg.disabled = true;
    elInfo.textContent = segmentOf(c) === 'f'
      ? 'Farmacia: todavía no hay lista de precios cargada, los productos aparecen "Sin precio".'
      : `Segmento automático · Lista ${c.l} · Subcanal ${c.s}`;
    elClear.hidden = false;
  } else {
    elCli.value = 'General';
    elSeg.disabled = false;
    elInfo.textContent = '';
    elClear.hidden = true;
  }
  rows.forEach(r => r.refresh());
  save();
}

elCli.addEventListener('focus', () => elCli.select());
elCli.addEventListener('input', () => {
  if (!clientes.length) {   // sin ingresar no se cargan los clientes: se cotiza con el segmento elegido a mano
    elInfo.textContent = logueado ? 'Todavía no hay clientes cargados.' : 'Para buscar un cliente tenés que ingresar. Mientras tanto elegí el segmento.';
    return;
  }
  ddShow(elCli, searchClients(elCli.value), (b, c) => {
    b.innerHTML = '<span></span><b></b>';
    b.firstChild.textContent = c.n; b.lastChild.textContent = c.rs + (c.nf && c.nf !== c.rs ? ` (${c.nf})` : '');
  }, setCliente);
});
elCli.addEventListener('keydown', ddKey);
elCli.addEventListener('blur', () => { ddHideLater(elCli); elCli.value = cliente ? cliLabel(cliente) : 'General'; });
elClear.addEventListener('click', () => setCliente(null));
elSeg.addEventListener('change', () => { rows.forEach(r => r.refresh()); save(); });

/* ================= filas del cotizador ================= */
const rows = [];
const elRows = $('#rows');
const qty = v => { const n = parseFloat(String(v).replace(',', '.')); return n > 0 ? n : 0; };

/* ================= stock (de Chess, se actualiza cada 30 minutos) ================= */
let stockMap = {};   // { codigo: { estado: 'ok'|'poco'|'sin', bultos: n|null (sin sesión no se ven los bultos) } }
async function cargarStock() {
  if (!sb) return;
  const { data, error } = await sb.rpc('stock_cotizador');
  if (error || !data) return;
  stockMap = Object.fromEntries(data.map(x => [x.codigo, { estado: x.estado, bultos: x.bultos == null ? null : Number(x.bultos) }]));
  try {   // lo pedido al proveedor y el lead time (si todavía no existe en la base, el cotizador sigue mostrando solo el stock)
    const p = await sb.rpc('pedidos_proveedor_cotizador');
    if (!p.error && Array.isArray(p.data)) pedidoMap = Object.fromEntries(p.data.map(x => [x.codigo, { bultos: Number(x.bultos) || 0, ultimo: x.ultimo_pedido, fact: Number(x.facturado_bultos) || 0, fechaFact: x.fecha_factura, dias: x.dias == null ? null : Number(x.dias) }]));
  } catch (e) { /* sin datos de pedidos */ }
  rows.forEach(r => r.refresh());
}
let pedidoMap = {};   // { codigo: { bultos pedidos sin recibir, ultimo pedido, bultos facturados, fecha de factura, lead time en días } }
const fFecha = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
const sumarDiasIso = (iso, d) => { const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
// Qué se le pidió al proveedor (solo Nestlé por ahora): se muestra debajo del estado del stock
function infoPedido(it, sinStock) {
  const p0 = pedidoMap[it.c];   // solo están los artículos de Nestlé (los que figuran en el punto de pedido)
  if (!p0) return '';
  const d = new Date(), hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Pedidos cargados = solo los del mes corriente: un pedido con fecha de otro mes no cuenta (ni su cantidad ni su fecha)
  const p = p0.ultimo && String(p0.ultimo).slice(0, 7) === hoy.slice(0, 7) ? p0 : { ...p0, bultos: 0, ultimo: '' };
  const llega = p.ultimo && p.dias ? sumarDiasIso(p.ultimo, p.dias) : '';
  const aprox = llega ? (llega >= hoy ? ` · llega aprox. el ${fFecha(llega)}` : ' · ya debería haber llegado, consultá') : '';
  if (sinStock) {
    if (p.fact > 0) return `Pedido y facturado (${bul(p.fact)})${p.fechaFact ? ' el ' + fFecha(p.fechaFact) : ''}: ingresa en hasta 1 semana`;
    if (p.bultos > 0) return `Pedido a Nestlé: ${bul(p.bultos)}${p.ultimo ? ' · último pedido el ' + fFecha(p.ultimo) : ''}${aprox}`;
    return 'No pedido a Nestlé';
  }
  if (p.bultos > 0 || p.fact > 0) return `Pedido a Nestlé: ${bul(Math.max(p.bultos, p.fact))} más${p.fact > 0 ? ` (ya facturado${p.fechaFact ? ' el ' + fFecha(p.fechaFact) : ''})` : aprox}`;
  return 'Sin pedido adicional';
}
function infoStock(it, pedidos) {
  const s = stockMap[it.c];
  if (!s) return null;
  const hay = s.bultos != null;
  if (s.estado === 'sin') return { est: 'sin', txt: '✗ Sin stock', ped: infoPedido(it, true) };
  const ped = infoPedido(it, false);
  if (hay && pedidos > s.bultos + 0.0001) return { est: 'poco', txt: `⚠ Pedís ${nf2(pedidos)} y hay ${bul(s.bultos)}`, ped };
  if (s.estado === 'poco') return { est: 'poco', txt: hay ? `⚠ Pocas unidades: ${bul(s.bultos)}` : '⚠ Pocas unidades', ped };
  return { est: 'ok', txt: hay ? `✓ Hay stock (${bul(s.bultos)})` : '✓ Disponible', ped };
}
const nf2 = n => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(n);
const bul = n => `${nf2(n)} ${Math.abs(n - 1) < 0.001 ? 'bulto' : 'bultos'}`;

function addRow(init = {}) {
  const el = document.createElement('div');
  el.className = 'row row-grid';
  el.innerHTML = `
    <div class="c-code" data-l="Código"><input class="i-code" inputmode="numeric" autocomplete="off" aria-label="Código"></div>
    <div class="c-desc" data-l="Descripción"><input class="i-desc" autocomplete="off" aria-label="Código o descripción" placeholder="Código o nombre del producto"></div>
    <div data-l="Bultos"><input class="i-bul" type="number" inputmode="decimal" min="0" step="any" aria-label="Bultos"></div>
    <div data-l="Unidades"><input class="i-uni" type="number" inputmode="decimal" min="0" step="any" aria-label="Unidades"></div>
    <div class="c-bon" data-l="Bonif. %"><input class="i-bon" type="number" inputmode="decimal" min="0" max="100" step="any" placeholder="0" aria-label="Bonificación %"></div>
    <div class="c-price" data-l="Precio lista (fijo)"><span><span class="o-price">—</span><small class="o-unit"></small><small class="o-stock"></small></span></div>
    <div class="c-total" data-l="Precio c/IVA"><b class="o-total">—</b></div>
    <div class="c-del"><button type="button" aria-label="Quitar fila">×</button></div>
    <div class="c-ped" hidden><span class="o-ped"></span></div>`;
  const q = s => $(s, el);
  const iCode = q('.i-code'), iDesc = q('.i-desc'), iBul = q('.i-bul'), iUni = q('.i-uni'), iBon = q('.i-bon');

  const r = {
    el, item: null,
    calc() {
      const it = this.item, seg = elSeg.value;
      if (!it || !(it[seg] > 0)) return { price: 0, total: 0, sub: 0, bon: 0 };
      const eq = qty(iBul.value) + qty(iUni.value) / it.u;      // bultos equivalentes
      const sub = round2(it[seg] * eq);
      const bon = round2(sub * Math.min(qty(iBon.value), 100) / 100);
      return { price: it[seg], sub, bon, total: round2((sub - bon) * (1 + IVA)) };
    },
    refresh() {
      const it = this.item, seg = elSeg.value, c = this.calc();
      el.classList.toggle('warn', !!it && !(it[seg] > 0));
      q('.o-price').textContent = it ? (it[seg] > 0 ? money(it[seg]) : 'Sin precio') : '—';
      q('.o-unit').textContent = it && it[seg] > 0
        ? `Unidad: ${money(it[seg] / it.u)} (${it.u} u/bulto${it.ug ? ' – estimado' : ''})` : '';
      q('.o-total').textContent = it && it[seg] > 0 ? money(c.total) : '—';
      const st = q('.o-stock'), info = it ? infoStock(it, qty(iBul.value) + qty(iUni.value) / it.u) : null;
      st.textContent = info ? info.txt : ''; st.className = 'o-stock' + (info ? ' st-' + info.est : '');
      const pd = q('.o-ped'), cp = q('.c-ped'); pd.textContent = info && info.ped ? info.ped : ''; cp.hidden = !(info && info.ped); cp.className = 'c-ped' + (info && info.ped ? ' st-' + info.est : '');
      totals(); save();
    }
  };

  const pick = it => {
    r.item = it; iCode.value = it.c; iDesc.value = it.d;
    r.refresh(); iBul.focus();
  };
  const renderItem = (b, it) => {
    b.innerHTML = '<span></span><b></b><i class="st-dot"></i>';
    b.firstChild.textContent = it.c; b.children[1].textContent = it.d;
    const sk = stockMap[it.c]; b.lastChild.className = 'st-dot' + (sk ? ' st-' + sk.estado : ''); b.lastChild.title = sk ? ({ ok: 'Hay stock', poco: 'Pocas unidades', sin: 'Sin stock' })[sk.estado] : '';
  };

  iCode.addEventListener('input', () => {
    r.item = null; iDesc.value = ''; r.refresh();
    ddShow(iCode, searchProducts(iCode.value, 'code'), renderItem, pick);
  });
  // Un solo campo sirve para ambas búsquedas: si se escriben solo números busca por código, si no por nombre.
  const modo = v => (/^\d+$/.test(v.trim()) ? 'code' : 'desc');
  iDesc.addEventListener('input', () => {
    r.item = null; iCode.value = ''; r.refresh();
    ddShow(iDesc, searchProducts(iDesc.value, modo(iDesc.value)), renderItem, pick);
  });
  for (const i of [iCode, iDesc]) i.addEventListener('keydown', ddKey);
  iCode.addEventListener('blur', () => {
    ddHideLater(iCode);
    const m = catalogo.find(i => i.c === iCode.value.trim());
    if (m && r.item !== m) pick(m);
  });
  iDesc.addEventListener('blur', () => {
    ddHideLater(iDesc);
    const m = !r.item && /^\d+$/.test(iDesc.value.trim()) && catalogo.find(i => i.c === iDesc.value.trim());
    if (m) pick(m);
  });
  for (const i of [iBul, iUni, iBon]) i.addEventListener('input', () => r.refresh());
  q('.c-del button').addEventListener('click', () => {
    rows.splice(rows.indexOf(r), 1); el.remove(); if (!rows.length) addRow(); totals(); save();
  });

  rows.push(r); elRows.append(el);
  if (init.c) {
    const it = catalogo.find(i => i.c === init.c);
    if (it) { r.item = it; iCode.value = it.c; iDesc.value = it.d; }
    iBul.value = init.b ?? ''; iUni.value = init.u ?? ''; iBon.value = init.bo ?? '';
    r.refresh();
  }
  r.inputs = { iBul, iUni, iBon };
  return r;
}

function totals() {
  let sub = 0, bon = 0, tot = 0;
  for (const r of rows) { const c = r.calc(); sub += c.sub; bon += c.bon; tot += c.total; }
  const neto = round2(sub - bon);
  $('#tSub').textContent = money(sub);
  $('#tBon').textContent = money(bon);
  $('#tNeto').textContent = money(neto);
  $('#tIva').textContent = money(round2(tot - neto));
  $('#tTot').textContent = money(tot);
  $('#bTot').textContent = money(tot);
  return { sub, bon, neto, tot };
}

$('#addRow').addEventListener('click', () => addRow().el.querySelector('.i-desc').focus());

/* ================= borrador (se conserva al cerrar la página) ================= */
function save() {
  try {
    localStorage.setItem('cot_draft', JSON.stringify({
      cli: cliente && cliente.n, seg: elSeg.value,
      rows: rows.filter(r => r.item).map(r => ({
        c: r.item.c, b: r.inputs.iBul.value, u: r.inputs.iUni.value, bo: r.inputs.iBon.value
      }))
    }));
  } catch { /* sin almacenamiento */ }
}
function restore() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem('cot_draft') || 'null'); } catch { /* ignorar */ }
  rows.splice(0).forEach(r => r.el.remove());
  if (d) {
    const c = d.cli && clientes.find(x => x.n === d.cli);
    if (c) setCliente(c); else { setCliente(null); if (SEGS[d.seg]) elSeg.value = d.seg; }
    (d.rows || []).forEach(addRow);
  }
  if (!rows.length) addRow();
  totals();
}

$('#btnNew').addEventListener('click', () => {
  if (rows.some(r => r.item) && !confirm('¿Empezar una cotización nueva? Se borra la actual.')) return;
  rows.splice(0).forEach(r => r.el.remove());
  setCliente(null); elSeg.value = 'g'; addRow(); totals(); save();
});

/* ================= compartir ================= */
function quoteText() {
  const t = totals(), seg = elSeg.value;
  const lines = [
    `*Cotización* – ${$('#fecha').value}`,
    `Cliente: ${cliente ? cliLabel(cliente) : 'General'} (${SEGS[seg]})`, ''
  ];
  for (const r of rows.filter(r => r.item && r.item[seg] > 0)) {
    const b = qty(r.inputs.iBul.value), u = qty(r.inputs.iUni.value), bo = qty(r.inputs.iBon.value);
    const cant = [b && `${b} bulto${b === 1 ? '' : 's'}`, u && `${u} un.`].filter(Boolean).join(' + ') || 'sin cantidad';
    lines.push(`• ${r.item.d}\n   ${cant}${bo ? ` – bonif. ${bo}%` : ''} → ${money(r.calc().total)}${stockMap[r.item.c]?.estado === 'sin' ? ' ⚠ sin stock' : ''}`);
  }
  lines.push('', `Neto: ${money(t.neto)}`, `*Total con IVA: ${money(t.tot)}*`);
  return lines.join('\n');
}
const enviarWa = () => open('https://wa.me/?text=' + encodeURIComponent(quoteText()), '_blank');
$('#btnWa').addEventListener('click', enviarWa);
$('#btnWa2').addEventListener('click', enviarWa);
$('#btnCopy').addEventListener('click', async e => {
  try { await navigator.clipboard.writeText(quoteText()); e.target.textContent = '¡Copiado!'; }
  catch { e.target.textContent = 'No se pudo copiar'; }
  setTimeout(() => e.target.textContent = 'Copiar', 1500);
});
// PDF de la cotización (armado con jsPDF, no con la impresión del navegador)
function cotizacionPdf() {
  if (!window.jspdf || !window.jspdf.jsPDF) { alert('No se pudo cargar el generador de PDF. Revisá tu conexión e intentá de nuevo.'); return; }
  const seg = elSeg.value, t = totals();
  const filas = rows.filter(r => r.item && r.item[seg] > 0);
  if (!filas.length) { alert('Agregá al menos un producto para generar el PDF.'); return; }
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(20, 48, 111); doc.text('FitNut · Cotización', 40, 48);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(70);
  doc.text(`Fecha: ${$('#fecha').value}`, 40, 68);
  doc.text(`Cliente: ${cliente ? cliLabel(cliente) : 'General'}`, 40, 83);
  doc.text(`Lista: ${SEGS[seg]} · Precios por bulto · IVA ${Math.round(IVA * 100)}%`, 40, 98);
  doc.autoTable({
    startY: 112,
    head: [['Cód.', 'Producto', 'Cantidad', 'Precio lista (bulto)', 'Bonif.', 'Total c/IVA']],
    body: filas.map(r => {
      const b = qty(r.inputs.iBul.value), u = qty(r.inputs.iUni.value), bo = qty(r.inputs.iBon.value), c = r.calc();
      const cant = [b && `${b} bulto${b === 1 ? '' : 's'}`, u && `${u} un.`].filter(Boolean).join(' + ') || '—';
      return [r.item.c, r.item.d, cant, money(c.price), bo ? `${bo}%` : '—', money(c.total)];
    }),
    styles: { fontSize: 9, cellPadding: 4, valign: 'middle' },
    headStyles: { fillColor: [20, 48, 111], textColor: 255 },
    alternateRowStyles: { fillColor: [244, 246, 251] },
    columnStyles: { 0: { cellWidth: 50 }, 2: { cellWidth: 70 }, 3: { halign: 'right', cellWidth: 84 }, 4: { halign: 'right', cellWidth: 38 }, 5: { halign: 'right', cellWidth: 84 } },
    margin: { left: 40, right: 40, bottom: 40 }
  });
  let y = doc.lastAutoTable.finalY + 18;
  if (y > doc.internal.pageSize.getHeight() - 130) { doc.addPage(); y = 50; }
  const fila = (et, v, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 12 : 10); doc.setTextColor(bold ? 20 : 70, bold ? 48 : 70, bold ? 111 : 70); doc.text(et, W - 230, y); doc.text(v, W - 40, y, { align: 'right' }); y += bold ? 20 : 16; };
  fila('Subtotal', money(t.sub)); fila('Bonificación', money(t.bon)); fila('Neto', money(t.neto)); fila('IVA ' + Math.round(IVA * 100) + '%', money(round2(t.tot - t.neto)));
  doc.setDrawColor(190); doc.line(W - 230, y - 8, W - 40, y - 8); y += 4;
  fila('Total con IVA', money(t.tot), true);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(130);
  doc.text('Cotización sujeta a disponibilidad y a cambios de precio. Documento no válido como factura.', 40, doc.internal.pageSize.getHeight() - 24);
  const quien = (cliente ? cliLabel(cliente) : 'General').replace(/[^\w\s-]/g, '').trim().slice(0, 30);
  doc.save(`Cotizacion ${quien} ${$('#fecha').value.replace(/\//g, '-')}.pdf`);
}
$('#btnPrint').addEventListener('click', cotizacionPdf);

/* ================= pestañas y carga de datos ================= */
// Cambia de solapa y avisa a los demás módulos (evento "tabcambio") para que carguen sus datos.
function irA(clave) {
  document.querySelectorAll('#tabs button[data-tab]').forEach(x => { x.classList.toggle('on', x.dataset.tab === clave); x.toggleAttribute('aria-current', x.dataset.tab === clave); });
  document.querySelectorAll('main[id^="tab-"]').forEach(m => { m.hidden = m.id !== 'tab-' + clave; });
  scrollTo(0, 0);
  try { sessionStorage.setItem('tabActual', clave); } catch (e) {}
  document.dispatchEvent(new CustomEvent('tabcambio', { detail: clave }));
}
document.querySelectorAll('#tabs button[data-tab]').forEach(b => b.addEventListener('click', () => {
  if (b.classList.contains('bloqueada')) { showLogin('login', 'Para ver el detalle ingresá con tu usuario.'); return; }
  irA(b.dataset.tab);
}));

// Apartado "Vendedores" (detalle): menú de secciones y botón Volver
const verSub = id => {
  $('#vMenu').hidden = !!id;
  document.querySelectorAll('.sub').forEach(s => { s.hidden = s.id !== 'sub-' + id; });
  scrollTo(0, 0);
};
document.querySelectorAll('[data-sub]').forEach(b => b.addEventListener('click', () => verSub(b.dataset.sub)));

/* ---------- Contactos de la empresa para emergencias (solo con usuario ingresado: los teléfonos están en la base) ---------- */
async function contactosEmpresa(caja) {
  if (!sb || !logueado) return;
  const { data, error } = await sb.from('contactos_empresa').select('nombre,cargo,telefono,nota').order('orden');
  if (error) { caja.replaceChildren(el('p', 'hint', 'No se pudieron cargar los contactos de la empresa.')); return; }
  if (!data.length) { caja.replaceChildren(); return; }
  const g = el('div', 'emp-lista');
  for (const c of data) {
    const a = el('a', 'emp-it'), t = el('span', 'emp-t'); a.href = 'tel:+549' + c.telefono;
    t.append(el('b', null, c.nombre), el('small', null, c.cargo));
    a.append(el('span', 'emp-ini', c.nombre.split(/\s+/).map(x => x[0]).slice(0, 2).join('')), t, el('span', 'emp-n', c.telefono.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3')));
    if (c.nota) a.append(el('small', 'emp-nota', c.nota));
    g.append(a);
  }
  caja.replaceChildren(el('h3', 'emp-tit', 'Empresa'), g);
}
$('#menuEmerg').addEventListener('click', () => contactosEmpresa($('#emergEmpresa')));
document.querySelectorAll('.sub .volver').forEach(b => b.addEventListener('click', () => verSub(b.dataset.back || null)));

function renderStatus() {
  const provs = Object.entries(datos.listas).map(([p, l]) => `${p}: ${l.items.length} productos`).join(' · ');
  const base = catalogo.length || clientes.length
    ? `${clientes.length} clientes · ${Object.keys(datos.unidades).length} artículos con unidades por bulto · ${provs || 'sin listas de precios'}`
    : 'Todavía no hay datos cargados. Subí los archivos de abajo.';
  $('#status').textContent = base + (sinConexion ? ' · Sin conexión: usando los últimos datos guardados.' : '');
}
const msg = (t, err) => { const m = $('#msg'); m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); };

// Cada carga devuelve { texto, rpc: [función, argumentos] }: con Supabase se sube a la base (solo admin);
// en modo local queda guardado en este dispositivo.
async function onFile(input, handler) {
  const f = input.files[0];
  if (!f) return;
  try {
    msg('Procesando…');
    const res = await handler(await readSheet(f), f);
    if (sb) {
      msg('Subiendo a la base de datos…');
      const { error } = await sb.rpc(res.rpc[0], res.rpc[1]);
      if (error) throw new Error(error.message);
      await loadData(true);
    } else { await persist(); rebuild(); }
    msg(res.texto);
  } catch (e) {
    msg(e.message || String(e), true);
    if (sb) await loadData();
  }
  input.value = '';
}
$('#fClientes').addEventListener('change', e => onFile(e.target, rows_ => {
  datos.clientes = parseClientes(rows_);
  if (!datos.clientes.length) throw new Error('No encontré clientes en el archivo.');
  return {
    texto: `Padrón cargado: ${datos.clientes.length} clientes.`,
    rpc: ['reemplazar_clientes', { filas: datos.clientes.map(([n, razon, fantasia, lista, subcanal]) => ({ n, razon, fantasia, lista, subcanal })) }]
  };
}));
$('#fArticulos').addEventListener('change', e => onFile(e.target, rows_ => {
  datos.unidades = parseArticulos(rows_);
  return {
    texto: `Artículos cargados: ${Object.keys(datos.unidades).length} con unidades por bulto.`,
    rpc: ['reemplazar_articulos', { filas: Object.entries(datos.unidades).map(([codigo, unidades]) => ({ codigo, unidades })) }]
  };
}));
$('#fLista').addEventListener('change', e => onFile(e.target, rows_ => {
  const prov = $('#provNombre').value.trim() || 'Proveedor';
  const items = parseLista(rows_);
  if (!items.length) throw new Error('No encontré productos en la lista.');
  datos.listas[prov] = { generado: Date.now(), items };
  return {
    texto: `Lista de ${prov} cargada: ${items.length} productos.`,
    rpc: ['reemplazar_lista', { prov, filas: items.map(([codigo, descripcion, g, m, f]) => ({ codigo, descripcion, g, m, f })) }]
  };
}));

// ---- Cuentas corrientes: Excel de gestión de cobranzas (columnas: Prioridad, Sucursal, Tipo, Código, Nombre, Comprobantes,
// Saldo, Vencido, No vencido, Vendedor, Descripción, Ultima gestión, Antiguedad deuda, Pend. Conciliar) ----
function fechaIso(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400 * 1000)).toISOString().slice(0, 10);   // número de serie de Excel
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;                                     // M/D/AAAA, como viene en el Excel
  const d = new Date(v); return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}
function parseCuentas(rows) {
  const h = rows.findIndex(r => r.some(c => norm(c) === 'prioridad') && r.some(c => norm(c) === 'saldo'));
  if (h < 0) throw new Error('No encontré las columnas Prioridad y Saldo del Excel de cobranzas.');
  const hdr = rows[h].map(norm), col = (n, alt) => (hdr.indexOf(n) >= 0 ? hdr.indexOf(n) : alt);
  const c = { p: col('prioridad', 0), suc: col('sucursal', 1), t: col('tipo', 2), cod: col('codigo', 3), nom: col('nombre', 4), comp: col('comprobantes', 5),
    sal: col('saldo', 6), ven: col('vencido', 7), nov: col('no vencido', 8), vend: col('vendedor', 9), desc: col('descripcion', 10),
    ult: col('ultima gestion', 11), ant: col('antiguedad deuda', 12), pc: col('pend. conciliar', 13) };
  const n = v => { const x = parseNum(v); return Number.isFinite(x) ? x : 0; };
  const out = [];
  for (const r of rows.slice(h + 1)) {
    const cod = parseInt(r[c.cod], 10);
    if (!Number.isFinite(cod) || !Number.isFinite(parseInt(r[c.p], 10))) continue;
    out.push({ prioridad: parseInt(r[c.p], 10), sucursal: String(r[c.suc] ?? '').trim(), tipo: String(r[c.t] ?? '').trim(), codigo: cod,
      nombre: String(r[c.nom] ?? '').trim(), comprobantes: parseInt(r[c.comp], 10) || 0, saldo: n(r[c.sal]), vencido: n(r[c.ven]), no_vencido: n(r[c.nov]),
      id_vendedor: parseInt(r[c.vend], 10) || 0, vendedor: String(r[c.desc] ?? '').trim(), ultima_gestion: fechaIso(r[c.ult]),
      antiguedad: parseInt(r[c.ant], 10) || 0, pend_conciliar: n(r[c.pc]) });
  }
  return out;
}
$('#fCuentas').addEventListener('change', e => onFile(e.target, (rows_, f) => {
  const filas = parseCuentas(rows_);
  if (!filas.length) throw new Error('No encontré cuentas en el archivo.');
  const nom = f.name.match(/(\d{2})-(\d{2})-(\d{4})/);
  const fecha = nom ? `${nom[3]}-${nom[2]}-${nom[1]}` : new Date(f.lastModified).toISOString().slice(0, 10);
  return { texto: `Cuentas corrientes cargadas: ${filas.length} cuentas (archivo ${f.name}, al ${fecha}).`, rpc: ['cargar_cuentas', { archivo: f.name, fecha, filas }] };
}));

/* ================= inicio ================= */
(async () => {
  // Una sesión vencida o dañada ("Invalid Refresh Token") no puede dejar la app sin pantalla de ingreso: se limpia y se pide ingresar de nuevo
  try { await initAuth(); } catch (e) {
    logueado = false; perfilActual = null;
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e2) { /* nada que limpiar */ }
    try { aplicarRol(); } catch (e3) { /* sin rol */ }
  }
  // Toda la app requiere usuario y contraseña (y cuenta aprobada): sin eso solo se ve el ingreso
  if (sb && !logueado) {
    document.body.classList.add('bloqueo');
    if (!(perfilActual && perfilActual.rol === 'pendiente')) showLogin('login');
    return;
  }
  // Al refrescar vuelve a la solapa donde estabas (si tiene acceso); si no, en la compu abre el resumen y en el celular el cotizador
  let guardada = null; try { guardada = sessionStorage.getItem('tabActual'); } catch (e) {}
  const btnG = guardada && document.querySelector(`#tabs button[data-tab="${guardada}"]`);
  irA(btnG && !btnG.hidden && !btnG.classList.contains('bloqueada') ? guardada : (innerWidth >= 1024 ? 'res' : 'cot'));
  await loadData();
  restore();
  cargarStock(); setInterval(cargarStock, 5 * 60 * 1000);
})();
