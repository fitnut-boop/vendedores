'use strict';

/* ===== Resumen comercial (público, sin contraseña) =====
   Muestra el avance del mes de cada vendedor en kilos (total, Nestlé y Purina + Hileret), clientes con compra y altas,
   con una PROYECCIÓN AL CIERRE: si siguen vendiendo a este ritmo con los días hábiles que quedan, ¿llegan al objetivo?
   proyección = acumulado ÷ días hábiles trabajados × días hábiles del mes.
   Semáforo: En ritmo ≥ 100% · Cerca ≥ 85% · Atrasado. */

const kgTxt = n => `${nf0.format(Math.round(n))} kg`;
const ETQ = { ok: 'En ritmo', med: 'Cerca', bajo: 'Atrasado', nd: '' };
const estadoDe = p => (p == null ? 'nd' : p >= 100 ? 'ok' : p >= 85 ? 'med' : 'bajo');
const NOMBRE_MES = m => MESES[m.getMonth()].charAt(0).toUpperCase() + MESES[m.getMonth()].slice(1);

let mesRes = primerDia(new Date());
// Comparaciones opcionales (casillas del Resumen, apagadas de entrada): contra el mes y el año anterior, hasta el mismo día. Se recuerda en el dispositivo.
const cmpRes = { mes: false, anio: false };
try { const g = JSON.parse(localStorage.getItem('resComparar') || '{}'); cmpRes.mes = g.mes === true; cmpRes.anio = g.anio === true; } catch (e) {}
let pendKg = false, pendCcc = false, pendTot = false;   // pendTot: sumar lo pendiente a las tarjetas generales   // solo jefes: en cada gráfico (kg / clientes con compra), ver solo lo facturado o sumar lo pendiente de facturar
let kgSel = 'total';          // 'total' | 'nestle' | 'otros'
let vistaRes = 'res';         // 'res' | 'bees'
let feriados = null;          // Set de 'YYYY-MM-DD'
let resDatos = null;          // { filas, info }

/* ---------- Días hábiles: lunes a viernes menos feriados ---------- */
async function cargarFeriados() {
  if (feriados) return;
  feriados = new Set(((window.APP_CONFIG || {}).feriados) || []);
  if (!sb) return;
  const { data } = await sb.from('feriados').select('fecha');
  if (data) data.forEach(f => feriados.add(f.fecha));
}
const esHabil = d => d.getDay() !== 0 && d.getDay() !== 6 && !feriados.has(iso(d));
function contarHabiles(desde, hasta) {
  let n = 0;
  for (let d = new Date(desde); d <= hasta; d.setDate(d.getDate() + 1)) if (esHabil(d)) n++;
  return n;
}

// Días hábiles del mes, trabajados y restantes. El día en curso, si es hábil, cuenta como trabajado desde la mañana
// ("día hábil 8 de 20"), igual que el Excel de avance del jefe.
function infoMes(m) {
  const ini = primerDia(m), fin = new Date(m.getFullYear(), m.getMonth() + 1, 0), ahora = new Date();
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const habiles = contarHabiles(ini, fin);
  let trab, estado;
  if (hoy > fin) { trab = habiles; estado = 'cerrado'; }
  else if (hoy < ini) { trab = 0; estado = 'futuro'; }
  else {
    const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
    trab = ayer >= ini ? contarHabiles(ini, ayer) : 0;
    if (esHabil(hoy)) trab += 1;
    estado = 'en curso';
  }
  return { ini, fin, habiles, trab, restantes: Math.max(0, habiles - trab), avance: habiles ? trab / habiles * 100 : 0, estado };
}
const proyectar = (acum, info) => (info.estado === 'cerrado' ? acum : info.trab > 0 ? acum / info.trab * info.habiles : null);

/* ---------- Piezas visuales ---------- */
const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; }

// Medidor semicircular (escala 0–125%, con marca en el 100%)
function medidor(pct, estado) {
  const svg = svgEl('svg', { viewBox: '0 0 100 62', class: 'medidor', 'aria-hidden': 'true' });
  const R = 36, cx = 50, cy = 52, largo = Math.PI * R, arco = `M${cx - R} ${cy} A${R} ${R} 0 0 1 ${cx + R} ${cy}`;
  svg.append(svgEl('path', { d: arco, class: 'm-base' }));
  if (pct != null) {
    const p = Math.min(Math.max(pct, 0), 125) / 125;
    svg.append(svgEl('path', { d: arco, class: 'm-prog ' + (estado || estadoDe(pct)), 'stroke-dasharray': `${(largo * p).toFixed(1)} ${largo.toFixed(1)}` }));
  }
  const ang = Math.PI * (100 / 125), x = f => (cx - f * Math.cos(ang)).toFixed(1), y = f => (cy - f * Math.sin(ang)).toFixed(1);
  svg.append(svgEl('line', { x1: x(R - 7), y1: y(R - 7), x2: x(R + 7), y2: y(R + 7), class: 'm-marca' }));
  const t = svgEl('text', { x: cx, y: cy - 2, class: 'm-txt ' + (estado || estadoDe(pct)), 'text-anchor': 'middle' });
  t.textContent = pct == null ? '—' : `${nf0.format(pct)}%`;
  svg.append(t);
  return svg;
}

// Ícono de cada tarjeta según lo que mide (trazos simples, sin dependencias)
const K_ICONOS = [
  [/no vencida/i, 'k-ic-ve', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 7v5l3 2'],
  [/vencida/i, 'k-ic-ro', 'M12 3 2 20h20L12 3Z M12 10v5 M12 18h.01'],
  [/deuda/i, 'k-ic-az', 'M3 7a2 2 0 0 1 2-2h13v4 M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2Z M16 14h.01'],
  [/a favor/i, 'k-ic-ve', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M9 12l2 2 4-4'],
  [/atraso/i, 'k-ic-ro', 'M12 3 2 20h20L12 3Z M12 10v5 M12 18h.01'],
  [/altas/i, 'k-ic-ve', 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M19 8v6 M22 11h-6'],
  [/clientes|ccc/i, 'k-ic-am', 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8'],
  [/purina|hileret/i, 'k-ic-vi', 'M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 5.5-7 10-7 10Z'],
  [/nestl/i, 'k-ic-te', 'M5 19c0-9 6-15 15-15 0 9-6 15-15 15Z M5 19 13 11'],
  [/total|kg/i, 'k-ic-az', 'M21 8 12 3 3 8v8l9 5 9-5V8Z M3 8l9 5 9-5 M12 13v8']
];
function iconoTarjeta(etiqueta) {
  const m = K_ICONOS.find(x => x[0].test(etiqueta));
  if (!m) return null;
  const s = el('span', 'k-ic ' + m[1]); s.setAttribute('aria-hidden', 'true');
  const svg = svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  for (const d of m[2].split(' M')) svg.append(svgEl('path', { d: d.startsWith('M') ? d : 'M' + d }));
  s.append(svg); return s;
}

// Tarjeta de indicador: ícono, etiqueta, valor grande, medidor, barra fina con marca del 100% y dos líneas de detalle
function tarjeta(etiqueta, valor, pct, lineas, tono, estado) {
  const c = el('div', 'kcard' + (tono ? ' ' + tono : ''));
  const sup = el('div', 'k-sup');
  const izq = el('div'); const ic = iconoTarjeta(etiqueta);
  const cab = el('div', 'k-cab'); if (ic) cab.append(ic); cab.append(el('small', 'k-et', etiqueta));
  izq.append(cab, el('div', 'k-val', valor));
  sup.append(izq, medidor(pct, estado));
  c.append(sup);
  if (pct != null) c.append(barraFina(pct, estado));
  if (estado && ETQ[estado]) c.append(el('span', 'k-estado ' + estado, ETQ[estado]));
  for (const l of lineas) c.append(typeof l === 'string' ? el('div', 'k-lin', l) : l);
  return c;
}
function barraFina(pct, estado) {
  const b = el('div', 'bfina'), i = el('i', estado || estadoDe(pct)), m = el('u');
  i.style.width = Math.min(100, Math.max(0, pct) / 130 * 100) + '%';
  m.style.left = (100 / 130 * 100) + '%';
  b.append(i, m); return b;
}

// Texto de la derecha de una fila: el estado (En ritmo / Cerca / Atrasado) y debajo el dato real hasta la fecha
function valorFila(est, real) {
  const s = el('span', 'tb-val'); s.append(el('span', 'tb-est', est ? ETQ[est] : 'Sin objetivo'), el('small', null, real)); return s;
}

// Una fila de la lista de barras: nombre, barra con la línea del 100% y porcentaje con color de semáforo.
function filaBarra(nombre, pct, valorTxt, detalle, anchoSinObj, estado) {
  const est = estado || (pct == null ? 'nd' : estadoDe(pct));
  const w = el('div', 'tb-w'), f = el('button', 'tb'); f.type = 'button';
  const barra = el('div', 'tb-barra'), rel = el('i', est), marca = el('u');
  rel.style.width = (pct == null ? Math.max(3, anchoSinObj ?? 0) : Math.min(100, Math.max(0, pct) / 130 * 100)) + '%';
  barra.append(rel); if (pct != null) { marca.style.left = (100 / 130 * 100) + '%'; barra.append(marca); }
  const val = el('b', 'tb-pct ' + est); if (typeof valorTxt === 'object') val.append(valorTxt); else val.textContent = valorTxt;
  f.append(el('span', 'tb-nom', nombre), barra, val);
  const det = el('div', 'tb-det', detalle); det.hidden = true;
  f.addEventListener('click', () => { det.hidden = !det.hidden; w.classList.toggle('abierto', !det.hidden); });
  w.append(f, det); return w;
}

/* ---------- Carga ---------- */
async function cargarResumen() {
  const est = $('#resEstado');
  await cargarFeriados();
  const info = infoMes(mesRes);
  renderPills(); renderEncabezado(info);
  if (!sb) { est.textContent = 'Disponible al conectar con Supabase.'; return; }
  est.textContent = 'Cargando…';
  const [r, ua, ov] = await Promise.all([
    sb.rpc('tablero_publico', { desde: iso(info.ini), hasta: iso(info.fin) }),
    sb.rpc('ultima_actualizacion'),
    sb.rpc('objetivos_vigente', { p_mes: iso(info.ini) })
  ]);
  if (ua?.data) {
    const f = new Date(ua.data);
    $('#datosAl').innerHTML = 'Dashboard comercial · datos al <b>' + f.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + '</b> ' + f.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  }
  if (r.error) { est.textContent = msgErr(r.error); return; }
  // Una nota de crédito de una venta del mes anterior no debe dejar al vendedor con kilos negativos: el avance mínimo es 0
  const sinNeg = v => (Number(v) < 0 ? 0 : v);
  let filas = (r.data || []).map(f => ({ ...f, kg_total: sinNeg(f.kg_total), kg_nestle: sinNeg(f.kg_nestle), kg_otros: sinNeg(f.kg_otros) })), pend = null;
  // Solo supervisor y jefes: lo pedido que todavía no se facturó (solo tiene sentido en el mes en curso); se puede sumar en cada gráfico
  const puede = esJefe && info.estado === 'en curso';
  if (puede) {
    const rp = await sb.rpc('tablero_pendiente', { desde: iso(info.ini), hasta: iso(info.fin) });
    if (!rp.error) pend = new Map((rp.data || []).map(x => [x.id_vendedor, x]));
  }
  if (!pend) pendKg = pendCcc = pendTot = false;
  let cmps, tildes;
  do { tildes = JSON.stringify(cmpRes); cmps = await traerComparaciones(info); } while (tildes !== JSON.stringify(cmpRes));   // por si tildó algo mientras cargaba
  if (iso(info.ini) !== iso(mesRes)) return;   // cambió de mes mientras cargaba
  resDatos = { filas, info, pend, cmps, objDe: ov?.data && ov.data !== iso(info.ini) ? ov.data : null };
  syncModo();
  renderResumen();
}

// Trae lo tildado en "Comparar con". Mes en curso: hasta el mismo día del mes; mes cerrado: el mes completo.
async function traerComparaciones(info) {
  const n = v => Number(v) || 0, base = info.ini;
  const una = async meses => {
    const pi = new Date(base.getFullYear(), base.getMonth() - meses, 1), ult = new Date(pi.getFullYear(), pi.getMonth() + 1, 0).getDate();
    const completo = info.estado !== 'en curso', dia = completo ? ult : Math.min(new Date().getDate(), ult);
    const c = { et: `${NOMBRE_MES(pi).slice(0, 3)} ${pi.getFullYear()}${completo ? '' : ' al día ' + dia}`, tot: { kg: 0, nes: 0, otr: 0, ccc: 0, altas: 0 }, porId: new Map(), hay: false };
    const r = sb ? await sb.rpc('tablero_comparar', { desde: iso(pi), hasta: iso(new Date(pi.getFullYear(), pi.getMonth(), dia)) }) : { error: true };
    for (const f of r.error ? [] : r.data || []) { c.hay = true; c.tot.kg += n(f.kg_total); c.tot.nes += n(f.kg_nestle); c.tot.otr += n(f.kg_otros); c.tot.ccc += n(f.clientes_con_compra); c.tot.altas += n(f.altas); c.porId.set(f.id_vendedor, f); }
    return c;
  };
  return Promise.all([...(cmpRes.mes ? [una(1)] : []), ...(cmpRes.anio ? [una(12)] : [])]);
}
// Una línea por comparación tildada: "Nov 2026 al día 24: 4.980 kg  ▲ +10%"
function lineasCmp(actual, valorDe, fmt) {
  return resDatos.cmps.map(c => {
    const d = el('div', 'k-cmp'), ant = c.hay ? valorDe(c) : null, cambio = ant > 0 ? (actual - ant) / ant * 100 : null;
    d.append(el('span', null, `${c.et}: ${!c.hay ? 'sin datos' : ant == null ? 'sin ventas' : fmt(ant)}`));
    if (cambio != null) d.append(el('b', cambio >= 0 ? 'sube' : 'baja', `${cambio >= 0 ? '▲ +' : '▼ '}${nf0.format(cambio)}%`));
    return d;
  });
}

// Marca el botón activo y explica qué se está viendo
function syncModo() {
  const hay = !!(resDatos && resDatos.pend);
  for (const [id, on] of [['#segPendKg', pendKg], ['#segPendCcc', pendCcc], ['#segPendTot', pendTot]]) {
    const g = $(id); g.hidden = !hay;
    g.querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.p === '1') === on));
  }
}

function renderPills() {
  const cont = $('#mesPills'), hoy = new Date(), anio = mesRes.getFullYear();
  cont.replaceChildren();
  for (let m = 0; m < 12; m++) {
    const d = new Date(anio, m, 1), futuro = d > primerDia(hoy), actual = d.getTime() === primerDia(hoy).getTime();
    const b = el('button', 'pill-mes' + (d.getTime() === mesRes.getTime() ? ' on' : '')); b.type = 'button'; b.disabled = futuro;
    b.append(el('span', null, (actual ? '● ' : '') + NOMBRE_MES(d)));
    if (actual) b.append(el('small', null, 'Avance · cierre pendiente'));
    b.addEventListener('click', () => { mesRes = d; cargarResumen(); });
    cont.append(b);
  }
  const on = cont.querySelector('.on');
  if (on) cont.scrollLeft = Math.max(0, on.offsetLeft - (cont.clientWidth - on.offsetWidth) / 2);
}

function renderEncabezado(info) {
  const k = $('#kpiMes'); k.replaceChildren();
  const caja = (et, val, cls) => { const c = el('div', 'ks' + (cls ? ' ' + cls : '')); c.append(el('small', null, et), el('b', null, val)); return c; };
  k.append(
    caja('Mes', `${NOMBRE_MES(mesRes)} ${mesRes.getFullYear()}`, 'ks-mes'),
    caja('Días hábiles', String(info.habiles)),
    caja('Días trabajados', String(info.trab)),
    caja('Avance del mes', `${nf0.format(info.avance)}%`),
    caja('Días restantes de venta', String(info.restantes), info.restantes > 0 ? 'ks-alerta' : '')
  );
  $('#resTitulo').textContent = `${NOMBRE_MES(mesRes)} ${mesRes.getFullYear()} · Total Fitnut`;
}

/* ---------- Resumen ---------- */
function renderResumen() {
  const { filas, info } = resDatos, est = $('#resEstado');
  const num = v => Number(v) || 0;
  const tot = { kg: 0, nes: 0, otr: 0, ccc: 0, altas: 0, objKg: 0, objNes: 0, objOtr: 0, objCcc: 0 };
  for (const f of filas) {
    tot.kg += num(f.kg_total); tot.nes += num(f.kg_nestle); tot.otr += num(f.kg_otros); tot.ccc += num(f.clientes_con_compra); tot.altas += num(f.altas);
    tot.objKg += num(f.obj_kg); tot.objNes += num(f.obj_kg_nestle); tot.objOtr += num(f.obj_kg_otros); if (!esSupervisor(f)) tot.objCcc += objetivoClientes(f);   // lo vendido por el supervisor suma al total, pero no tiene objetivo individual
  }
  // Simulación general (solo jefes): suma lo pendiente de facturar a las tarjetas
  const conPend = !!(resDatos.pend && pendTot);
  if (conPend) for (const q of resDatos.pend.values()) { tot.kg += num(q.kg_total); tot.nes += num(q.kg_nestle); tot.otr += num(q.kg_otros); tot.ccc += num(q.clientes_nuevos); }
  // Se muestran los datos reales hasta la fecha (% = real ÷ objetivo). El estado (en ritmo / cerca / atrasado) se calcula
  // internamente con el ritmo de venta, pero la proyección no se muestra.
  const pr = (acum, obj) => {
    const p = proyectar(acum, info);
    return { pct: obj > 0 ? acum / obj * 100 : null, est: p != null && obj > 0 ? estadoDe(p / obj * 100) : null };
  };
  const T = pr(tot.kg, tot.objKg), N = pr(tot.nes, tot.objNes), O = pr(tot.otr, tot.objOtr);
  const cccPct = tot.objCcc > 0 ? tot.ccc / tot.objCcc * 100 : null, cccEst = cccPct == null ? null : proyectar(tot.ccc, info) == null ? null : estadoDe(proyectar(tot.ccc, info) / tot.objCcc * 100);

  // Frase de situación
  const frase = $('#resFrase');
  if (!filas.length || tot.kg === 0) frase.textContent = 'Todavía no hay ventas registradas para este mes.';
  else {
    frase.replaceChildren(document.createTextNode(conPend ? `Entre lo facturado y lo pendiente de facturar, Fitnut suma ${kgTxt(tot.kg)} en el mes` : `Fitnut lleva vendidos ${kgTxt(tot.kg)} en el mes`));
    if (tot.objKg > 0 && T.est) {
      frase.append(` de un objetivo de ${kgTxt(tot.objKg)} (${nf0.format(T.pct)}%): `, el('b', 'f-' + T.est, ETQ[T.est].toLowerCase()), '.');
    } else if (tot.objKg > 0) frase.append(` de un objetivo de ${kgTxt(tot.objKg)} (${nf0.format(T.pct)}%).`);
    else frase.append('. Todavía no hay objetivos de kilos cargados para este mes.');
  }

  // Tarjetas
  const cm = (act, k, fmt) => lineasCmp(act, c => c.tot[k], fmt);
  const lin = (obj, act, ant) => [obj > 0 ? `Objetivo ${kgTxt(obj)}` : 'Sin objetivo cargado', ...cm(act, ant, kgTxt)];
  const K = $('#kCards'); K.replaceChildren(
    tarjeta('Total kg', kgTxt(tot.kg), T.pct, lin(tot.objKg, tot.kg, 'kg'), '', T.est),
    tarjeta('Nestlé · kg', kgTxt(tot.nes), N.pct, lin(tot.objNes, tot.nes, 'nes'), '', N.est),
    tarjeta('Purina + Hileret · kg', kgTxt(tot.otr), O.pct, lin(tot.objOtr, tot.otr, 'otr'), '', O.est),
    tarjeta('Clientes con compra', nf0.format(tot.ccc), cccPct, [tot.objCcc > 0 ? `Objetivo ${nf0.format(tot.objCcc)} clientes` : 'Sin objetivo', ...cm(tot.ccc, 'ccc', nf0.format)], '', cccEst),
    tarjeta('Altas', nf0.format(tot.altas), null, ['Clientes nuevos: alta en el mes y con compra', ...cm(tot.altas, 'altas', nf0.format)], 'sin-medidor')
  );
  est.textContent = (conPend ? 'Simulación: las tarjetas suman lo facturado más los pedidos pendientes de facturar; lo oficial es lo facturado. ' : '') + (info.estado === 'en curso' ? `Mes en curso: ${info.trab} de ${info.habiles} días hábiles trabajados. Los números son lo vendido hasta hoy; el estado indica si van en ritmo de llegar al objetivo. ` : '') +
    (resDatos.objDe ? `Los objetivos de ${NOMBRE_MES(mesRes)} todavía no están cargados: se usan los de ${NOMBRE_MES(new Date(resDatos.objDe + 'T12:00:00'))} hasta que aparezcan. ` : '') +
    (tot.objKg > 0 ? '' : 'Los objetivos se cargan en la solapa Objetivos (hay que ingresar).');

  renderBarrasKg(); renderBarrasCcc();
}

// Objetivo de clientes con compra de un vendedor: el cargado a mano o su % del padrón activo (cartera)
const esSupervisor = f => /^supervisor/i.test(f.nombre || '');
const objetivoClientes = f => (Number(f.obj_clientes) > 0 ? Number(f.obj_clientes) : Math.round(Number(f.pct_cobertura) / 100 * Number(f.cartera)));

function renderBarrasKg() {
  const { filas, info } = resDatos, cont = $('#barrasKg');
  const pm = resDatos.pend && pendKg ? resDatos.pend : null, campo = kgSel === 'total' ? 'kg_total' : kgSel === 'nestle' ? 'kg_nestle' : 'kg_otros';
  const acum = f => Number(f[campo]) + (pm && pm.get(f.id_vendedor) ? Number(pm.get(f.id_vendedor)[campo]) || 0 : 0);
  $('#notaKg').textContent = pm ? 'Facturado + pedidos pendientes de facturar (simulación; lo oficial es lo facturado) · la línea marca el 100%' : 'Real facturado ÷ objetivo · la línea marca el 100%';
  const obj = f => Number(kgSel === 'total' ? f.obj_kg : kgSel === 'nestle' ? f.obj_kg_nestle : f.obj_kg_otros) || 0;
  // % = real ÷ objetivo (datos hasta hoy). El estado sale del ritmo de venta, sin mostrar la proyección.
  const items = filas.filter(f => !esSupervisor(f)).map(f => {
    const a = acum(f), p = proyectar(a, info), o = obj(f);
    return { f, a, o, pct: o > 0 ? a / o * 100 : null, est: p != null && o > 0 ? estadoDe(p / o * 100) : null };
  }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1) || y.a - x.a);
  const maxA = Math.max(1, ...items.map(i => i.a));
  cont.replaceChildren();
  for (const i of items) {
    const detalle = `${pm ? 'Facturado + pendiente' : 'Real'} ${kgTxt(i.a)} · ${i.o > 0 ? `Objetivo ${kgTxt(i.o)} (${nf0.format(i.pct)}% logrado)` : 'sin objetivo cargado'}`;
    const fb = filaBarra(i.f.nombre, i.pct, valorFila(i.est, kgTxt(i.a)), detalle, i.a / maxA * 100, i.est || undefined);
    fb.append(...lineasCmp(i.a, c => { const v = c.porId.get(i.f.id_vendedor); return v ? Number(v[campo]) || 0 : null; }, kgTxt)); cont.append(fb);
  }
  if (!items.length) cont.append(el('p', 'hint', 'Sin datos para este mes.'));
}

function renderBarrasCcc() {
  const { filas } = resDatos, cont = $('#barrasCcc'), pc = resDatos.pend && pendCcc ? resDatos.pend : null;
  const items = filas.filter(f => !esSupervisor(f) && (Number(f.cartera) > 0 || Number(f.clientes_con_compra) > 0)).map(f => {
    const o = objetivoClientes(f), real = Number(f.clientes_con_compra) + (pc && pc.get(f.id_vendedor) ? Number(pc.get(f.id_vendedor).clientes_nuevos) || 0 : 0);
    return { f, o, real, pct: o > 0 ? real / o * 100 : null };
  }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1));
  cont.replaceChildren();
  for (const i of items) {
    const p = proyectar(i.real, resDatos.info), est = i.pct == null || p == null ? null : estadoDe(p / i.o * 100);
    const fb = filaBarra(i.f.nombre, i.pct, valorFila(est, `${nf0.format(i.real)} clientes`),
      `${nf0.format(i.real)} clientes con compra${pc ? ' (facturado + pendiente)' : ''} de ${nf0.format(i.o)} de objetivo (${nf0.format(i.f.pct_cobertura)}% de su padrón activo de ${nf0.format(i.f.cartera)})`, 0, est || undefined);
    fb.append(...lineasCmp(i.real, c => { const v = c.porId.get(i.f.id_vendedor); return v ? Number(v.clientes_con_compra) || 0 : null; }, n => `${nf0.format(n)} clientes`)); cont.append(fb);
  }
  if (!items.length) cont.append(el('p', 'hint', 'Sin datos para este mes.'));
  // nota con la regla del objetivo
  const grupos = new Map();
  for (const f of filas) { const k = Number(f.pct_cobertura); (grupos.get(k) || grupos.set(k, []).get(k)).push(f.nombre); }
  const base = [...grupos.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  const otros = [...grupos.entries()].filter(g => g[0] !== base[0]).map(([p, n]) => `${n.join(' y ')} ${nf0.format(p)}%`);
  if (pc) { $('#notaCcc').textContent = 'Facturado + clientes con pedido pendiente de facturar (simulación; lo oficial es lo facturado) · la línea marca el 100%'; return; }
  $('#notaCcc').textContent = base ? `Real ÷ objetivo (${nf0.format(base[0])}% del padrón activo${otros.length ? '; ' + otros.join('; ') : ''}) · la línea marca el 100%` : 'Real ÷ objetivo · la línea marca el 100%';
}

/* ---------- Bees (se bajan solos desde Drive) ---------- */
async function renderBees() {
  const cont = $('#vistaBees'); cont.replaceChildren(el('p', 'hint', 'Cargando Bees…'));
  const p = await beesPanel(iso(mesRes).slice(0, 7), { ultimo: true });
  cont.replaceChildren(p);
}

/* ---------- Eventos ---------- */
for (const [id, k] of [['#cmpMes', 'mes'], ['#cmpAnio', 'anio']]) {
  const ch = $(id); ch.checked = cmpRes[k];
  ch.addEventListener('change', async () => {
    cmpRes[k] = ch.checked; try { localStorage.setItem('resComparar', JSON.stringify(cmpRes)); } catch (e) {}
    const d = resDatos; if (!d) return;
    const t = JSON.stringify(cmpRes), c = await traerComparaciones(d.info); if (resDatos !== d || t !== JSON.stringify(cmpRes)) return;
    d.cmps = c; renderResumen();
  });
}
document.querySelectorAll('.seg button[data-k]').forEach(b => b.addEventListener('click', () => {
  kgSel = b.dataset.k;
  document.querySelectorAll('.seg button[data-k]').forEach(x => x.classList.toggle('on', x === b));
  if (resDatos) renderBarrasKg();
}));
$('#segPendTot').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !resDatos) return; pendTot = b.dataset.p === '1'; syncModo(); renderResumen(); });
for (const [id, set, render] of [['#segPendKg', v => { pendKg = v; }, () => renderBarrasKg()], ['#segPendCcc', v => { pendCcc = v; }, () => renderBarrasCcc()]]) $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !resDatos) return; set(b.dataset.p === '1'); syncModo(); render(); });
document.querySelectorAll('.subtabs button[data-v]').forEach(b => b.addEventListener('click', () => {
  vistaRes = b.dataset.v;
  document.querySelectorAll('.subtabs button[data-v]').forEach(x => x.classList.toggle('on', x === b));
  $('#vistaRes').hidden = vistaRes !== 'res'; $('#vistaBees').hidden = vistaRes !== 'bees'; $('#vistaCat').hidden = vistaRes !== 'cat'; $('#vistaFn').hidden = vistaRes !== 'fn';
  if (vistaRes === 'bees') renderBees();
  if (vistaRes === 'fn') renderFormulaN();
  if (vistaRes === 'cat') { $('#catMes').textContent = `${NOMBRE_MES(mesRes)} ${mesRes.getFullYear()}`; cargarCategorias(); }
}));
document.addEventListener('tabcambio', e => { if (e.detail === 'res') cargarResumen(); });
setInterval(() => { if (!$('#tab-res').hidden && document.visibilityState === 'visible') cargarResumen(); }, 5 * 60 * 1000);
if (!$('#tab-res').hidden) cargarResumen();
