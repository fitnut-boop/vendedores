/* Bees: los archivos se bajan solos a Drive y un Apps Script (BeesSync.gs) guarda el resumen por vendedor y mes; la subida manual ya no hace falta pero sigue funcionando.
   Archivos que entiende (se reconocen solos por sus columnas):
   - Visitas por PDV (xlsx): GPS > 2 min, tareas efectivas y horario de ruta.
   - GPS por vendedor (xlsx): GPS oficial = bdr_gps_ok_2_min / visitas planificadas.
   - Ventas Visión General (csv): pedidos totales, por Customer, por Force y fuera de Bees. */

const BEES_PESOS = mes => (mes < '2026-10' ? { gps: [80, 30], cust: [25, 10], ord: [80, 35], tar: [15, 25] }
  : mes < '2026-12' ? { gps: [80, 25], cust: [35, 25], ord: [85, 25], tar: [20, 25] } : { gps: [80, 25], cust: [35, 25], ord: [85, 25], tar: [25, 25] });

const beesNorm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const beesNum = v => { if (v == null || v === '') return 0; if (typeof v === 'number') return v; const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
const beesRep = nombre => { const m = /V0*(\d+)\s*$/i.exec(String(nombre || '').trim()) || /-V0*(\d+)/i.exec(String(nombre || '')); return m ? Number(m[1]) : null; };
function beesFecha(v) {
  if (v instanceof Date) return iso(v);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(v || '').trim(); let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
function beesSeg(v) { // hora a segundos del día
  if (v == null || v === '') return null;
  if (v instanceof Date) return v.getHours() * 3600 + v.getMinutes() * 60 + v.getSeconds();
  if (typeof v === 'number') return Math.round((v % 1) * 86400);
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v)); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0) : null;
}
function beesCsv(texto) {
  const filas = []; let fila = [], c = '', q = false; const t = texto.replace(/^﻿/, '');
  const sep = (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { fila.push(c); c = ''; }
    else if (ch === '\n') { fila.push(c); filas.push(fila); fila = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c !== '' || fila.length) { fila.push(c); filas.push(fila); }
  return filas;
}
async function beesLeer(file) {
  let filas;
  if (/\.csv$/i.test(file.name)) filas = beesCsv(await file.text());
  else {
    if (typeof XLSX === 'undefined') throw new Error('No se pudo cargar el lector de Excel. Recargá la página.');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const hoja = wb.Sheets.Export || wb.Sheets.Sheet1 || wb.Sheets[wb.SheetNames[0]];
    filas = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: null });
  }
  let h = filas.findIndex((f, i) => i < 6 && f.some(x => /nombre del rep/i.test(String(x || ''))));
  if (h < 0) h = 0;
  const cab = filas[h].map(beesNorm);
  return filas.slice(h + 1).filter(f => f.some(x => x != null && x !== '')).map(f => { const o = {}; cab.forEach((k, i) => { if (k) o[k] = f[i]; }); return o; });
}
const beesCol = (o, ...claves) => { for (const k of claves) { if (k in o) return o[k]; } for (const k of Object.keys(o)) { if (claves.some(c => k.startsWith(c))) return o[k]; } return undefined; };

function beesProcVisitas(rows) {
  const visto = new Set(), R = [];
  for (const o of rows) {
    const fecha = beesFecha(beesCol(o, 'fecha')); if (!fecha) continue;
    const rep = beesCol(o, 'nombre del rep. ventas', 'nombre del rep'); if (!rep) continue;
    const ini = beesCol(o, 'hora de inicio de la visita');
    const clave = fecha + '|' + rep + '|' + beesCol(o, 'pdv') + '|' + ini; if (visto.has(clave)) continue; visto.add(clave);
    R.push({ fecha, rep: String(rep), id: beesRep(rep), estado: beesNorm(beesCol(o, 'estado de la visita')), gps2: beesNum(beesCol(o, 'compatible con gps>2min')) > 0,
      ini: beesSeg(ini), fin: beesSeg(beesCol(o, 'hora de finalizacion de la visita')), tt: beesNum(beesCol(o, 'total de tareas')),
      ef: beesNum(beesCol(o, '% efectividad de las tareas')), fi: beesNum(beesCol(o, '% finalizacion de tareas')) });
  }
  if (!R.length) throw new Error('El archivo de visitas no tiene filas válidas.');
  // El día en curso (casi todo "no visitado") se descarta: BEES programa la ruta antes de hacerla
  const porDia = {}; for (const r of R) { const d = porDia[r.fecha] || (porDia[r.fecha] = { n: 0, nv: 0 }); d.n++; if (r.estado.startsWith('no visitado')) d.nv++; }
  const ult = Object.keys(porDia).sort().pop(); let descartado = null;
  let filas = R; if (porDia[ult].n >= 5 && porDia[ult].nv / porDia[ult].n >= 0.9) { filas = R.filter(r => r.fecha !== ult); descartado = ult; }
  const cuenta = {}; for (const r of filas) cuenta[r.fecha.slice(0, 7)] = (cuenta[r.fecha.slice(0, 7)] || 0) + 1;
  const mes = Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0];
  filas = filas.filter(r => r.fecha.slice(0, 7) === mes);
  const V = {}, H = {}, DIAS = {};
  for (const r of filas) {
    const k = r.id != null ? String(r.id) : r.rep, v = V[k] || (V[k] = { id: r.id, rep: r.rep, plan: 0, gps2: 0, vis: 0, jus: 0, nov: 0, tt: 0, tef: 0, tfi: 0 });
    v.plan++; if (r.gps2) v.gps2++;
    { const dd = DIAS[r.fecha] || (DIAS[r.fecha] = {}), kk = r.id != null ? String(r.id) : r.rep, x = dd[kk] || (dd[kk] = { plan: 0, vis: 0, jus: 0 }); x.plan++; if (r.estado.startsWith('visitado')) x.vis++; else if (r.estado.startsWith('justificado')) x.jus++; }
    if (r.estado.startsWith('visitado')) v.vis++; else if (r.estado.startsWith('justificado')) v.jus++; else if (r.estado.startsWith('no visitado')) v.nov++;
    v.tt += r.tt; v.tef += r.tt * (r.ef > 1 ? r.ef / 100 : r.ef); v.tfi += r.tt * (r.fi > 1 ? r.fi / 100 : r.fi);
    if (r.ini != null) { const d = (H[k] || (H[k] = { id: r.id, rep: r.rep, dias: {} })).dias; const x = d[r.fecha] || (d[r.fecha] = { ini: r.ini, fin: r.fin != null ? r.fin : r.ini }); x.ini = Math.min(x.ini, r.ini); if (r.fin != null) x.fin = Math.max(x.fin, r.fin); }
  }
  const horario = Object.values(H).map(h => {
    const dias = Object.entries(h.dias), tarde = dias.filter(([, x]) => x.ini > 34200), temp = dias.filter(([, x]) => x.fin < 50400);
    return { id: h.id, rep: h.rep, dias: dias.length, tarde: tarde.length, minTarde: tarde.length ? Math.round(tarde.reduce((s, [, x]) => s + (x.ini - 34200) / 60, 0) / tarde.length) : 0,
      temprano: temp.length, minTemp: temp.length ? Math.round(temp.reduce((s, [, x]) => s + (50400 - x.fin) / 60, 0) / temp.length) : 0,
      det: dias.map(([f, x]) => [f, x.ini, x.fin]).sort((p, q) => p[0] < q[0] ? -1 : 1) };
  });
  return { mes, visitas: { v: Object.values(V), dias: DIAS, filas: filas.length, hasta: filas.map(r => r.fecha).sort().pop(), descartado }, horario };
}
function beesProcGps(rows) {
  const por = {}; let mes = null;
  for (const o of rows) {
    const rep = beesCol(o, 'nombre del rep. ventas', 'nombre del rep'); if (!rep) continue;
    const f = String(beesCol(o, 'fecha') || ''); const m = /(\d{4})-(\d{2})/.exec(f); const mm = m ? `${m[1]}-${m[2]}` : (beesFecha(beesCol(o, 'fecha')) || '').slice(0, 7); if (!mm) continue;
    mes = !mes || mm > mes ? mm : mes;
    const id = beesRep(rep), k = mm + '|' + (id != null ? id : rep), v = por[k] || (por[k] = { mes: mm, id, rep: String(rep), plan: 0, ok: 0 });
    v.plan += beesNum(beesCol(o, 'visitas planificadas')); v.ok += beesNum(beesCol(o, 'bdr_gps_ok_2_min'));
  }
  const lista = Object.values(por).filter(v => v.mes === mes);
  if (!lista.length) throw new Error('No encontré visitas planificadas ni GPS en el archivo.');
  return { mes, gps: { v: lista } };
}
function beesProcVentas(rows, nombre) {
  const m = /(\d{4})-(\d{2})-\d{2}\s*a\s*\d{4}-\d{2}-\d{2}/.exec(nombre || ''); const mes = m ? `${m[1]}-${m[2]}` : null;
  const lista = [];
  for (const o of rows) {
    const rep = beesCol(o, 'nombre del rep. ventas', 'nombre del rep'); if (!rep || !/NARG/i.test(String(rep))) continue;
    lista.push({ id: beesRep(rep), rep: String(rep), pedidos: beesNum(beesCol(o, '# pedidos')), customer: beesNum(beesCol(o, '# pedidos bees customer')), force: beesNum(beesCol(o, '# pedidos bees force')), non: beesNum(beesCol(o, '# pedidos non bees')), ventas: beesNum(beesCol(o, 'total ventas')) });
  }
  if (!lista.reduce((s, x) => s + x.pedidos, 0)) throw new Error('SIN DATOS: la Visión General viene vacía (Bees tarda unos días en cargar las ventas al inicio del mes).');
  return { mes, ventas: { v: lista } };
}

/* Reconoce el archivo, lo procesa y lo suma al resumen del mes. Devuelve un texto para mostrar. */
async function beesProcesar(file, mesPorDefecto) {
  const rows = await beesLeer(file); if (!rows.length) throw new Error('El archivo está vacío.');
  const cols = Object.keys(rows[0]);
  let tipo, res;
  if (cols.some(c => c.includes('bdr_gps_ok_2_min'))) { tipo = 'gps'; res = beesProcGps(rows); }
  else if (cols.some(c => c.includes('estado de la visita')) && cols.some(c => c.includes('gps>2min'))) { tipo = 'visitas'; res = beesProcVisitas(rows); }
  else if (cols.some(c => c.includes('# pedidos'))) { tipo = 'ventas'; res = beesProcVentas(rows, file.name); }
  else throw new Error('No reconozco este archivo de Bees (Visitas por PDV, GPS por vendedor o Ventas Visión General).');
  const mes = res.mes || mesPorDefecto; if (!mes) throw new Error('No pude saber de qué mes es el archivo.');
  const { data: ex } = await sb.from('bees_datos').select('datos').eq('mes', mes).maybeSingle();
  const datos = { ...((ex && ex.datos) || {}) }; datos[tipo] = { ...res[tipo], archivo: file.name, cargado: new Date().toISOString() };
  let q = await sb.from('bees_datos').upsert({ mes, datos, actualizado_en: new Date().toISOString() }); if (q.error) throw new Error(msgErr(q.error));
  if (res.horario) { q = await sb.from('bees_horario').upsert({ mes, datos: res.horario, actualizado_en: new Date().toISOString() }); if (q.error) throw new Error(msgErr(q.error)); }
  const T = { visitas: 'Visitas por PDV', gps: 'GPS por vendedor', ventas: 'Ventas Visión General' }[tipo];
  const extra = tipo === 'visitas' && res.visitas.descartado ? ` (dejé afuera el ${res.visitas.descartado.split('-').reverse().join('/')} porque es el día en curso)` : '';
  return `✔ ${T} de ${beesMesNombre(mes)} leído${extra}.`;
}
const beesMesNombre = mes => { const [a, m] = mes.split('-').map(Number); return NOMBRE_MES(new Date(a, m - 1, 1)) + ' ' + a; };

/* ---------- Cálculo por vendedor ---------- */
const beesPct = (a, b) => (b > 0 ? a / b * 100 : null);
function beesCalc(datos, vendo) {
  const filas = {}; const get = (id, rep) => { const k = id != null ? id : rep; return filas[k] || (filas[k] = { id, rep }); };
  const vis = (datos.visitas && datos.visitas.v) || [], gps = (datos.gps && datos.gps.v) || [], ven = (datos.ventas && datos.ventas.v) || [];
  for (const v of vis) Object.assign(get(v.id, v.rep), { plan: v.plan, gps2: v.gps2, vis: v.vis, jus: v.jus, nov: v.nov, tareas: beesPct(v.tef, v.tt), finalizacion: beesPct(v.tfi, v.tt), tt: v.tt, tef: v.tef });
  for (const v of gps) Object.assign(get(v.id, v.rep), { gplan: v.plan, gok: v.ok });
  for (const v of ven) Object.assign(get(v.id, v.rep), { pedidos: v.pedidos, customer: v.customer, force: v.force, non: v.non });
  const L = Object.values(filas).map(f => {
    const gp = f.gplan > 0 ? beesPct(f.gok, f.gplan) : beesPct(f.gps2, f.plan);
    // Órdenes BEES = pedidos que entraron por Bees ÷ (esos mismos + los que cargó el vendedor a mano por Vendo, según Chess)
    const nv = vendo && f.id != null && vendo.has(f.id) ? vendo.get(f.id) : null, pb = (f.pedidos || 0) - (f.non || 0);
    return { ...f, gpsPct: gp, pedBees: pb, pedVendo: nv, ordenes: f.pedidos > 0 && nv != null ? beesPct(pb, pb + nv) : null, custPed: f.pedidos > 0 ? beesPct(f.customer || 0, f.pedidos) : null };
  });
  const S = (k, ...c) => L.reduce((s, f) => s + (f[k] || 0), 0);
  const tot = { gpsPct: S('gplan') > 0 ? beesPct(S('gok'), S('gplan')) : beesPct(S('gps2'), S('plan')), tareas: beesPct(S('tef'), S('tt')),
    ordenes: L.some(f => f.pedVendo != null) ? beesPct(L.reduce((x, f) => x + (f.pedVendo != null ? f.pedBees : 0), 0), L.reduce((x, f) => x + (f.pedVendo != null ? f.pedBees + f.pedVendo : 0), 0)) : null, custPed: S('pedidos') > 0 ? beesPct(S('customer'), S('pedidos')) : null, plan: S('plan'), pedidos: S('pedidos') };
  return { filas: L, tot };
}

/* ---------- Pantalla ---------- */
let beesNombres = null;
async function beesCargarNombres() {
  if (beesNombres) return beesNombres;
  const { data } = await sb.from('vendedores_config').select('id,nombre_mostrar'); beesNombres = {}; (data || []).forEach(v => { beesNombres[v.id] = v.nombre_mostrar; }); return beesNombres;
}
async function beesPanel(mes, opciones) {
  const o = opciones || {}, caja = el('div', 'bees-panel');
  if (!sb || !perfilActual) { caja.append(el('p', 'hint', 'Ingresá con tu usuario para ver Bees.')); return caja; }
  const [r, nom] = await Promise.all([sb.from('bees_datos').select('mes,datos,actualizado_en').order('mes', { ascending: false }).limit(12), beesCargarNombres()]);
  if (r.error) { caja.append(el('p', 'hint', msgErr(r.error))); return caja; }
  const lista = r.data || [], fila = lista.find(x => x.mes === mes) || (o.ultimo ? lista[0] : null);
  if (!fila) { caja.append(el('p', 'hint', `Todavía no hay archivos de Bees de ${beesMesNombre(mes)}. Se bajan solos desde Drive (lunes y jueves).`)); return caja; }
  const rv = await sb.rpc('bees_pedidos_vendo', { p_mes: fila.mes }), vendo = rv.error || !rv.data ? null : new Map((rv.data || []).map(x => [x.id, Number(x.vendo) || 0]));
  const d = fila.datos, c = beesCalc(d, vendo), P = BEES_PESOS(fila.mes), t = c.tot;
  const archivos = [['visitas', 'Visitas por PDV'], ['gps', 'GPS por vendedor'], ['ventas', 'Ventas Visión General']];
  const hasta = d.visitas && d.visitas.hasta ? ` · visitas hasta el ${d.visitas.hasta.split('-').reverse().join('/')}` : '';
  const corr = (d.visitas && d.visitas.corrida) || (d.gps && d.gps.corrida) || (d.ventas && d.ventas.corrida);
  caja.append(el('p', 'mat-lead', `${beesMesNombre(fila.mes)}${hasta}${corr ? ' · datos de Bees al ' + corr : ''}`));
  const estado = (v, obj) => (v == null ? null : v >= obj ? 'ok' : v >= obj - 5 ? 'med' : 'bajo');
  const K = el('section', 'kcards uno-k'), pc = v => (v == null ? '—' : nf0.format(v) + '%');
  K.append(
    tarjeta('GPS > 2 min', pc(t.gpsPct), t.gpsPct == null ? null : t.gpsPct / P.gps[0] * 100, [`Objetivo ${P.gps[0]}% · pesa ${P.gps[1]}%`], '', estado(t.gpsPct, P.gps[0])),
    tarjeta('Tareas (efectividad)', pc(t.tareas), t.tareas == null ? null : t.tareas / P.tar[0] * 100, [`Objetivo ${P.tar[0]}% · pesa ${P.tar[1]}%`], '', estado(t.tareas, P.tar[0])),
    tarjeta('Órdenes BEES', pc(t.ordenes), t.ordenes == null ? null : t.ordenes / P.ord[0] * 100, [`Objetivo ${P.ord[0]}% · pesa ${P.ord[1]}%`, 'Pedidos por Bees ÷ (Bees + cargados por Vendo)'], '', estado(t.ordenes, P.ord[0])),
    tarjeta('CCC Customer', pc(t.custPed), t.custPed == null ? null : t.custPed / P.cust[0] * 100, [`Objetivo ${P.cust[0]}% · pesa ${P.cust[1]}%`, 'Pedidos que hacen los clientes solos por la app Customer ÷ pedidos totales de Bees', 'Nestlé mide clientes distintos; acá se mide por pedidos'], '', estado(t.custPed, P.cust[0])));
  caja.append(K);
  const col = (v, obj) => (v == null ? '—' : { t: nf0.format(v) + '%', c: 'mat-est2 ' + (v >= obj ? 'est-ok' : v >= obj - 5 ? 'est-parc' : 'est-mal') });
  const nombre = f => (f.id != null && nom[f.id]) || f.rep;
  const orden = [...c.filas].sort((a, b) => (b.gpsPct == null ? -1 : b.gpsPct) - (a.gpsPct == null ? -1 : a.gpsPct));
  caja.append(el('h4', 'mat-sub-t', 'Por vendedor'));
  caja.append(matTabla(['Vendedor', 'GPS > 2 min', 'Tareas', 'Órdenes BEES', 'Pedidos Bees / Vendo', 'CCC Customer', 'Pedidos Customer / Force', 'Visitas planificadas', 'Justificadas'], orden.map(f => [nombre(f), col(f.gpsPct, P.gps[0]), col(f.tareas, P.tar[0]), col(f.ordenes, P.ord[0]), f.pedVendo != null ? `${nf0.format(f.pedBees)} / ${nf0.format(f.pedVendo)}` : '—', col(f.custPed, P.cust[0]), f.pedidos != null ? `${nf0.format(f.customer || 0)} / ${nf0.format(f.force || 0)}` : '—', f.plan != null ? nf0.format(f.plan) : (f.gplan != null ? nf0.format(f.gplan) : '—'), f.jus != null ? nf0.format(f.jus) : '—'])));
  const faltan = archivos.filter(([k]) => !d[k]).map(([, n]) => n);
  caja.append(el('small', 'hint', 'Verde = cumple el objetivo · amarillo = a menos de 5 puntos · rojo = lejos. Nestlé liquida con sus propios números: esto sirve para seguir el mes.' + (faltan.length ? ` Faltan cargar: ${faltan.join(', ')}.` : '')));
  if (esJefe && o.horario !== false) {
    const hr = await sb.from('bees_horario').select('datos').eq('mes', fila.mes).maybeSingle();
    const H = (hr.data && hr.data.datos) || [];
    if (H.length) {
      const det = el('details', 'bees-hor'); det.append(el('summary', null, '🕘 Horario de ruta (solo supervisión)'));
      det.append(el('small', 'hint', 'Cuántos días del mes el vendedor arrancó la ruta después de las 9:30 o la terminó antes de las 14:00. Entre paréntesis, cuántos minutos fueron en promedio. Es información para vos y Gonzalo: no se comparte con el equipo.'));
      const cel = (n, dias, min, txt) => (!n ? { t: '✓ Ningún día', c: 'mat-est2 est-ok' } : { t: `${n} de ${dias} días (${min} min ${txt})`, c: 'mat-est2 ' + (n / Math.max(1, dias) >= 0.3 ? 'est-mal' : 'est-parc') });
      const hhmm = sg => { const m = Math.round(sg / 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
      const dia = f => { const d = new Date(f + 'T12:00:00'); return ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()] + ' ' + f.split('-').reverse().slice(0, 2).join('/'); };
      for (const h of [...H].sort((a, b) => (b.tarde + b.temprano) - (a.tarde + a.temprano))) {
        const dv = el('details', 'mat-vend'), sm = el('summary'), c = el('div', 'mat-vend-c');
        sm.append(el('b', null, nombre(h)), el('span', null, `Empezó tarde ${h.tarde} de ${h.dias} días${h.tarde ? ` (${h.minTarde} min en promedio)` : ''} · Terminó temprano ${h.temprano}${h.temprano ? ` (${h.minTemp} min)` : ''}`));
        dv.append(sm);
        if (h.det && h.det.length) {
          c.append(matTabla(['Fecha', 'Llegó a la ruta', 'Terminó la ruta', 'Observación'], h.det.map(([f, ini, fin]) => {
            const tarde = ini > 34200, temp = fin < 50400, obs = [];
            if (tarde) obs.push(`Llegó ${Math.round((ini - 34200) / 60)} min tarde`);
            if (temp) obs.push(`Terminó ${Math.round((50400 - fin) / 60)} min antes`);
            return [dia(f), { t: 'Llegó ' + hhmm(ini), c: 'mat-est2 ' + (tarde ? 'est-mal' : 'est-ok') }, { t: 'Terminó ' + hhmm(fin), c: 'mat-est2 ' + (temp ? 'est-parc' : 'est-ok') }, obs.length ? obs.join(' · ') : '✓ En horario'];
          }), 'cards'));
          c.append(el('small', 'hint', 'Llegó = hora de inicio de la primera visita del día. Terminó = hora de fin de la última visita. En horario: entre las 9:30 y las 14:00.'));
        } else c.append(el('p', 'hint', 'El detalle por día aparece en la próxima actualización de Bees desde Drive.'));
        dv.append(c); det.append(dv);
      }
      caja.append(det);
    }
  }
  return caja;
}
