'use strict';
/* Tema de la matinal "Análisis de rechazos": cada vendedor ve el suyo (estadísticas, clientes y motivos) y Mati ve el de todos, más los clientes con más rechazos de los últimos 3 meses. Análisis de los pedidos que se rechazaron (parcial o total) o que no salieron, según la app de logística.
   2 gráficos (rechazos por vendedor, motivos) y el top 10 de clientes con más rechazos y, por vendedor, sus clientes con más rechazos y los motivos asociados a él. */

const RECH_MOT = [[/no pid[ií]o/i, 'No pidió', 'v'], [/sin dinero/i, 'Sin dinero', 'v'], [/duplicad/i, 'Pedido duplicado', 'v'], [/deuda/i, 'Posee deuda', 'v'], [/cerrado/i, 'Cliente cerrado', 'v'], [/precio/i, 'Disconformidad con precios', 'v'],
  [/otro/i, 'Otro', 'p'], [/picking/i, 'Mal picking del depósito', 'l'], [/stock/i, 'Sin stock', 'l'], [/vencido|mal estado/i, 'Vencido / mal estado', 'l'], [/cruzada/i, 'Entrega cruzada', 'l']];
const RECH_GRUPO = { v: ['Asociado al vendedor', '#dc2626'], p: ['A confirmar con el vendedor', '#f59e0b'], l: ['Depósito o logística', '#94a3b8'] };
let rechDias = 30;

function rechClasif(x) {
  if (x.estado === 'noSalio') return { t: 'No salió (no se facturó)', g: 'p' };
  const hit = RECH_MOT.filter(m => m[0].test(x.detalle || '')), m = hit.find(h => h[2] === 'v') || hit.find(h => h[2] === 'p') || hit[0];
  return m ? { t: m[1], g: m[2] } : { t: x.detalle || 'Sin motivo', g: 'p' };
}
const rechNom = s => String(s || 'Sin vendedor').trim().toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());

function rechPintar(caja, d) {
  const propio = !esJefe;
  const L = (d.detalle || []).filter(x => !/supervisor/i.test(x.vendedor || '')).map(x => { const c = rechClasif(x); return { ...x, motivo: c.t, g: c.g, vend: rechNom(x.vendedor) }; });
  const ped = new Map((d.pedidos || []).filter(x => !/supervisor/i.test(x.vendedor || '')).map(x => [rechNom(x.vendedor), Number(x.n) || 0])), totPed = [...ped.values()].reduce((a, b) => a + b, 0);
  if (!totPed) { caja.append(el('p', 'hint', 'No hay pedidos de la app de logística en este período.')); return; }
  const cnt = g => L.filter(x => x.g === g).length;
  caja.append(matChips([['Pedidos del período', nf0.format(totPed)], ['Con rechazo o sin salir', nf0.format(L.length) + ' (' + nf1.format(L.length / totPed * 100) + '%)'],
    ['Asociados al vendedor', nf0.format(cnt('v'))], ['A confirmar', nf0.format(cnt('p'))], ['Depósito o logística', nf0.format(cnt('l'))]]));
  if (!L.length) { caja.append(el('p', 'ped-ok', '✅ No hubo rechazos ni pedidos sin salir en el período.')); return; }

  const graf = el('div', 'ped-graf rech-graf');
  // 1) Por vendedor: % de sus pedidos con problema (solo causas que no son del depósito)
  const vend = new Map([...ped.keys(), ...L.map(x => x.vend)].map(k => [k, { nom: k, ped: ped.get(k) || 0, v: 0, p: 0, l: 0, items: [] }]));
  for (const x of L) { const o = vend.get(x.vend); o[x.g]++; o.items.push(x); }
  const lista = [...vend.values()].filter(o => o.ped || o.items.length).sort((a, b) => (b.v + b.p) - (a.v + a.p));
  const topCl = items => { const m = new Map(); for (const x of items) { const k = x.cod || x.cliente; if (!m.has(k)) m.set(k, { cod: x.cod, cliente: x.cliente, n: 0, imp: 0, mot: new Map(), ult: x.dia, vend: new Set() }); const c = m.get(k); c.n++; c.imp += Number(x.rechazado ?? x.importe) || 0; c.vend.add(x.vend); c.mot.set(x.motivo, (c.mot.get(x.motivo) || 0) + 1); if (x.dia > c.ult) c.ult = x.dia; } return [...m.values()].sort((a, b) => b.n - a.n || b.imp - a.imp); };
  if (propio) graf.append(matPanel('Tus clientes con más rechazos', 'Pedidos con rechazo o sin salir, por cliente.', matBarras(topCl(L).slice(0, 8).map(c => ({ et: clienteN(c.cod, c.cliente), v: c.n, c: '#dc2626' })))));
  else {
    const filasV = lista.filter(o => o.v + o.p > 0), bv = matBarras(filasV.map(o => ({ et: o.nom, v: o.v + o.p, c: '#dc2626', sub: o.ped ? nf1.format((o.v + o.p) / o.ped * 100) + '%' : '' })));
    const pv = el('div'); pv.append(bv);
    const cerrar = () => { const m = document.querySelector('.rech-modal'); if (m) m.remove(); bv.querySelectorAll('.mat-barra').forEach(x => x.classList.remove('on')); };
    bv.querySelectorAll('.mat-barra').forEach((fila, i) => {
      const o = filasV[i]; fila.classList.add('rech-click'); fila.tabIndex = 0; fila.setAttribute('role', 'button'); fila.title = 'Tocá para ver los motivos de ' + o.nom;
      const abrir = () => {
        cerrar(); fila.classList.add('on');
        const mv = new Map(); for (const x of o.items) { const k = x.motivo + '|' + x.g; mv.set(k, (mv.get(k) || 0) + 1); }
        const fondo = el('div', 'rech-modal'), cajaM = el('div', 'rech-modal-caja'), x = el('button', 'rech-modal-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
        const chip = (g, n) => { const c = el('div', 'rech-chip'); c.style.borderTopColor = RECH_GRUPO[g][1]; c.append(el('strong', null, String(n)), el('small', null, RECH_GRUPO[g][0])); return c; };
        cajaM.append(x, el('h3', null, o.nom), el('p', 'hint', `${o.items.length} pedidos con rechazo o sin salir, de ${nf0.format(o.ped)} del período`),
          Object.assign(el('div', 'rech-chips'), {}), el('h5', null, 'Motivos'));
        cajaM.querySelector('.rech-chips').append(chip('v', o.v), chip('p', o.p), chip('l', o.l));
        cajaM.append(matBarras([...mv].map(([k, n]) => { const [t, g] = k.split('|'); return { et: t, v: n, c: RECH_GRUPO[g][1], sub: nf0.format(n / o.items.length * 100) + '%' }; }).sort((a, b) => b.v - a.v)));
        fondo.append(cajaM); document.body.append(fondo);
        x.addEventListener('click', cerrar); fondo.addEventListener('click', e => { if (e.target === fondo) cerrar(); });
        document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', esc); } });
      };
      fila.addEventListener('click', abrir); fila.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } });
    });
    graf.append(matPanel('Rechazos por vendedor', 'Pedidos con rechazo o sin salir, sin contar los que son culpa del depósito. Al lado, el % de sus pedidos. Tocá un vendedor para ver sus motivos.', pv));
  }
  // Torta de los últimos 30 días: qué parte de los rechazos es del vendedor y cuál del depósito o la logística
  { const d30 = new Date(); d30.setDate(d30.getDate() - 29); const L30 = L.filter(x => x.dia >= iso(d30)), c30 = g => L30.filter(x => x.g === g).length;
    const pt30 = el('div'); if (!L30.length) pt30.append(el('p', 'ped-ok', '✅ No hubo rechazos en los últimos 30 días.'));
    else pt30.append(matTorta(Object.entries(RECH_GRUPO).map(([g, [t, c]]) => ({ et: t, v: c30(g), color: c }))));
    graf.append(matPanel('De quién son los rechazos · últimos 30 días', 'Porcentaje de los pedidos rechazados o que no salieron según a quién se asocia: al vendedor, a confirmar con el vendedor o al depósito y la logística.', pt30)); }
  // 2) Motivos
  const mot = new Map(); for (const x of L) { const k = x.motivo + '|' + x.g; mot.set(k, (mot.get(k) || 0) + 1); }
  const motArr = [...mot].map(([k, n]) => { const [t, g] = k.split('|'); return { et: t, v: n, c: RECH_GRUPO[g][1], sub: nf0.format(n / L.length * 100) + '%' }; }).sort((a, b) => b.v - a.v).slice(0, 10);
  const pm = el('div'); pm.append(matBarras(motArr), matLeyenda(Object.values(RECH_GRUPO).map(([t, c]) => [c, t])));
  graf.append(matPanel('Principales motivos', 'Por qué se rechazaron los pedidos (todos los vendedores).', pm));
  // Top 3 de vendedores con menos rechazos asociados al vendedor
  if (!propio) {
    const cand = lista.filter(o => o.ped > 0).sort((a, b) => a.v - b.v || a.v / a.ped - b.v / b.ped).slice(0, 3);
    if (cand.length) {
      const g3 = el('div', 'mat-podio');
      [[1, 'p2', '🥈'], [0, 'p1', '🥇'], [2, 'p3', '🥉']].forEach(([i, cls, medalla]) => {
        const o = cand[i], c = el('div', 'mat-pod ' + cls);
        if (o) c.append(el('span', 'mat-pod-med', medalla), el('b', null, o.nom), el('strong', null, String(o.v)), el('small', null, `${o.v === 1 ? 'rechazo' : 'rechazos'} · ${nf1.format(o.v / o.ped * 100)}% de ${nf0.format(o.ped)} pedidos`));
        c.append(el('div', 'mat-pod-base', String(i + 1))); g3.append(c);
      });
      const p3 = matPanel('🏅 Menos rechazos asociados al vendedor', 'Los 3 vendedores con menos pedidos rechazados por causas propias en el período (si empatan, el de menor % sobre sus pedidos).', g3);
      p3.style.gridColumn = '1 / -1'; graf.append(p3);
    }
  }
  // 3) Los 10 clientes con más pedidos rechazados (si todos tienen uno solo, van primero los de mayor monto)
  const top = topCl(L).slice(0, 10), pt = el('div');
  if (!top.length) pt.append(el('p', 'ped-ok', '✅ No hubo pedidos rechazados en el período.'));
  else pt.append(matTabla(['#', 'Cliente', ...(propio ? [] : ['Vendedor']), 'Pedidos', 'Monto rechazado', 'Motivos'], top.map((c, i) => [String(i + 1), clienteN(c.cod, c.cliente), ...(propio ? [] : [[...c.vend].join(', ')]),
    { t: String(c.n), c: c.n > 1 ? 'mat-est2 est-mal' : '' }, matPlata(c.imp), [...c.mot].sort((a, b) => b[1] - a[1]).map(([t, n]) => n > 1 ? `${t} ×${n}` : t).join(', ')]), 'cards'));
  const pc = matPanel('Los 10 clientes con más pedidos rechazados', 'Ordenados por cantidad de pedidos rechazados o que no salieron; si empatan, por monto. Monto rechazado = lo que se rechazó de esos pedidos (en un rechazo parcial, solo la parte rechazada).', pt);
  pc.style.gridColumn = '1 / -1'; graf.append(pc);
  caja.append(graf);

  // Detalle: motivos y clientes con más rechazos (cada vendedor ve solo el suyo; Mati, uno por vendedor)
  const detalle = (o, dentro) => {
    const mv = new Map(); for (const x of o.items) if (x.g !== 'l') mv.set(x.motivo, (mv.get(x.motivo) || 0) + 1);
    if (mv.size) dentro.append(el('h5', null, propio ? 'Tus motivos de rechazo' : 'Motivos asociados al vendedor'), matBarras([...mv].sort((a, b) => b[1] - a[1]).map(([et, v]) => ({ et, v, c: '#dc2626' }))));
    else dentro.append(el('p', 'hint', 'Todos los rechazos fueron por causas del depósito o logística.'));
    dentro.append(el('h5', null, 'Clientes con más pedidos rechazados'));
    dentro.append(matTabla(['Cliente', 'Pedidos', 'Monto rechazado', 'Motivos', 'Último'], topCl(o.items).slice(0, 10).map(c => [clienteN(c.cod, c.cliente), { t: String(c.n), c: c.n > 1 ? 'mat-est2 est-mal' : '' }, matPlata(c.imp),
      [...c.mot].sort((a, b) => b[1] - a[1]).map(([t, n]) => n > 1 ? `${t} ×${n}` : t).join(', '), c.ult.split('-').reverse().slice(0, 2).join('/')]), 'cards'));
  };
  if (propio) { const o = lista[0]; if (o) { caja.append(el('h4', 'mat-sub-t', 'Tu detalle')); detalle(o, caja); } return; }
  caja.append(el('h4', 'mat-sub-t', 'Detalle por vendedor'), el('small', 'hint', 'Tocá un vendedor para ver los clientes que más rechazaron y los motivos asociados a él.'));
  for (const o of lista.filter(o => o.items.length)) {
    const det = el('details', 'res-det rech-vend'), sm = el('summary');
    sm.append(el('b', null, o.nom), el('span', 'rech-res', ` · ${o.v + o.p} con causa del vendedor o a confirmar${o.l ? ` · ${o.l} del depósito` : ''}${o.ped ? ` · ${nf1.format((o.v + o.p) / o.ped * 100)}% de ${nf0.format(o.ped)} pedidos` : ''}`));
    det.append(sm); detalle(o, det); caja.append(det);
  }
}

// Solo Mati: clientes con más rechazos en los últimos 3 meses (de todos los vendedores) y por qué
async function rechClientes3m(body) {
  const det = el('details', 'res-det'), sm = el('summary', null, '🔎 Clientes con más rechazos · últimos 3 meses (solo Mati)'); det.append(sm); body.append(det);
  const cont = el('div'); det.append(cont);
  let cargado = false;
  det.addEventListener('toggle', async () => {
    if (!det.open || cargado) return; cargado = true; cont.append(el('p', 'hint', 'Cargando…'));
    const h = new Date(), d = new Date(); d.setMonth(d.getMonth() - 3);
    const r = await sb.rpc('analisis_rechazos', { p_desde: iso(d), p_hasta: iso(h) });
    cont.replaceChildren(); if (r.error) { cont.append(el('p', 'hint', msgErr(r.error))); return; }
    const L = (r.data.detalle || []).filter(x => !/supervisor/i.test(x.vendedor || '')).map(x => { const c = rechClasif(x); return { ...x, motivo: c.t, g: c.g, vend: rechNom(x.vendedor) }; });
    const m = new Map(); for (const x of L) { const k = x.cod || x.cliente; if (!m.has(k)) m.set(k, { cod: x.cod, cliente: x.cliente, n: 0, imp: 0, mot: new Map(), vend: new Set(), ult: x.dia }); const c = m.get(k); c.n++; c.imp += Number(x.rechazado ?? x.importe) || 0; c.vend.add(x.vend); c.mot.set(x.motivo, (c.mot.get(x.motivo) || 0) + 1); if (x.dia > c.ult) c.ult = x.dia; }
    const top = [...m.values()].sort((a, b) => b.n - a.n || b.imp - a.imp).slice(0, 25);
    const primero = L.length ? L[L.length - 1].dia : null;
    cont.append(el('small', 'hint', `Del ${iso(d).split('-').reverse().join('/')} al ${iso(h).split('-').reverse().join('/')}${primero ? ` (hay datos de logística desde el ${primero.split('-').reverse().join('/')})` : ''}. Los 25 clientes con más pedidos rechazados o que no salieron.`));
    if (!top.length) { cont.append(el('p', 'ped-ok', '✅ No hubo rechazos en el período.')); return; }
    cont.append(matTabla(['Cliente', 'Vendedor', 'Pedidos', 'Monto rechazado', 'Motivos', 'Último'], top.map(c => [clienteN(c.cod, c.cliente), [...c.vend].join(', '), { t: String(c.n), c: c.n > 1 ? 'mat-est2 est-mal' : '' }, matPlata(c.imp),
      [...c.mot].sort((a, b) => b[1] - a[1]).map(([t, n]) => n > 1 ? `${t} ×${n}` : t).join(', '), c.ult.split('-').reverse().slice(0, 2).join('/')]), 'cards'));
  });
}

let rechDiasSel = 30;
async function matRechazos(body) {
  const cont = el('div'); body.append(cont);
  const seg = el('div', 'seg'), est = el('p', 'hint'), caja = el('div');
  seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Período');
  for (const n of [30, 60, 90]) { const b = el('button', n === rechDiasSel ? 'on' : '', `Últimos ${n} días`); b.type = 'button'; b.addEventListener('click', () => { rechDiasSel = n; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); cargar(); }); seg.append(b); }
  cont.append(el('p', 'mat-lead', esJefe ? 'Pedidos rechazados (parcial o total) o que no salieron, de todos los vendedores' : 'Tus pedidos rechazados (parcial o total) o que no salieron'), seg, est, caja);
  const cargar = async () => {
    est.textContent = 'Cargando…'; caja.replaceChildren();
    const hasta = new Date(), desde = new Date(); desde.setDate(desde.getDate() - rechDiasSel + 1);
    const r = await sb.rpc('analisis_rechazos', { p_desde: iso(desde), p_hasta: iso(hasta) });
    if (r.error) { est.textContent = msgErr(r.error); return; }
    est.textContent = `Del ${iso(desde).split('-').reverse().join('/')} al ${iso(hasta).split('-').reverse().join('/')} · pedidos de la app de logística; los motivos los carga el repartidor.`;
    rechPintar(caja, r.data || {});
  };
  await cargar();
  if (esJefe) rechClientes3m(body);
}
