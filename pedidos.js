/* ---------- Pedidos cargados (Vendedores > Pedidos cargados) ----------
   El supervisor ve los de todos (y puede filtrar por vendedor); cada vendedor ve solo los suyos.
   Por defecto aparece el día de hoy. Se muestran kilos, nunca importes. */
const ped = { fecha: null, vend: '', datos: [], cargando: false };
const pedHoyIso = () => iso(new Date());
const pedSumaDia = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const pedTituloDia = f => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

// Kilos de un grupo de pedidos: Nestlé, Purina + Hileret (todo lo que no es Nestlé, igual que en el Resumen) y total
function pedKg(l) {
  const tot = l.reduce((s, x) => s + (Number(x.kg) || 0), 0), nes = l.reduce((s, x) => s + (Number(x.kg_nestle) || 0), 0);
  return { tot, nes, otr: Math.max(0, tot - nes) };
}
const pedCuantos = n => `${nf0.format(n)} pedido${n === 1 ? '' : 's'}`;
// Los pedidos de un vendedor, con su total
function pedDetalle(l) {
  const filasT = l.map(x => [x.hora || '—', x.id_cliente, x.cliente || '', { t: /bees/i.test(x.origen || '') ? 'BEES' : 'Vendo', c: 'mat-est2 ' + (/bees/i.test(x.origen || '') ? 'est-pend' : 'est-ok') }, nf1.format(Number(x.kg) || 0), x.facturado ? { t: 'Facturado', c: 'mat-si' } : 'Sin facturar']);
  const tot = t => ({ t, c: 'mat-tot' });
  filasT.push([tot('TOTAL'), tot(''), tot(pedCuantos(l.length)), tot(''), tot(nf1.format(pedKg(l).tot)), tot('')]);
  return matTabla(['Hora', 'N° cliente', 'Razón social', 'Origen', 'Kg', 'Estado'], filasT, 'cards');
}
// Una sola tabla: kilos de cada vendedor y, al tocar la fila, sus pedidos
function pedTablaKg(filas) {
  const porV = new Map(); for (const x of filas) { if (!porV.has(x.id_vendedor)) porV.set(x.id_vendedor, { n: x.vendedor, f: [] }); porV.get(x.id_vendedor).f.push(x); }
  const caja = el('section', 'ped-kg'), t = el('table'), cab = el('tr');
  for (const h of ['Vendedor', 'Nestlé', 'Purina + Hileret', 'Total']) cab.append(el('th', null, h));
  const th = el('thead'), tb = el('tbody'); th.append(cab); t.append(th, tb);
  const celdas = l => { const k = pedKg(l); return [k.nes, k.otr, k.tot].map(v => el('td', null, nf0.format(v) + ' kg')); };
  const orden = [...porV.values()].sort((a, b) => pedKg(b.f).tot - pedKg(a.f).tot);
  for (const g of orden) {
    const r = el('tr', 'ped-v'), c = el('th'), b = el('button', 'ped-abrir'), tx = el('span'); b.type = 'button'; b.setAttribute('aria-expanded', 'false');
    tx.append(el('b', null, esJefe ? g.n : 'Mis pedidos'), el('small', null, pedCuantos(g.f.length))); b.append(el('i', null, '›'), tx); c.append(b); r.append(c, ...celdas(g.f)); tb.append(r);
    let det = null;
    r.addEventListener('click', () => {
      if (!det) { det = el('tr', 'ped-det'); const d = el('td'); d.colSpan = 4; d.append(pedDetalle(g.f)); det.append(d); det.hidden = true; r.after(det); }
      det.hidden = !det.hidden; r.classList.toggle('abierta', !det.hidden); b.setAttribute('aria-expanded', String(!det.hidden));
    });
  }
  if (orden.length > 1) { const r = el('tr', 'tot'); r.append(el('th', null, 'Total'), ...celdas(filas)); tb.append(r); }
  caja.append(el('h3', null, esJefe ? 'Kilos vendidos por vendedor' : 'Mis kilos vendidos'), el('small', 'hint', esJefe ? 'Tocá un vendedor para ver sus pedidos.' : 'Tocá la fila para ver tus pedidos.'), t);
  return caja;
}
async function pedCargar() {
  if (!sb || !perfilActual) { $('#pedEstado').textContent = 'Ingresá con tu usuario para ver los pedidos.'; return; }
  const est = $('#pedEstado'), lista = $('#pedLista'), kp = $('#pedKpis');
  const sel = $('#pedVend');
  sel.hidden = !esJefe;
  if (esJefe && !sel.options.length) {
    sel.append(new Option('Todos los vendedores', ''));
    const v = await sb.from('vendedores_config').select('id,nombre_mostrar').eq('en_tablero', true).order('orden');
    (v.data || []).forEach(x => sel.append(new Option(x.nombre_mostrar, String(x.id))));
    sel.value = ped.vend;
  }
  $('#pedFecha').value = ped.fecha;
  $('#pedSig').disabled = ped.fecha >= pedHoyIso();
  est.textContent = 'Cargando…'; lista.replaceChildren(); kp.replaceChildren(); document.querySelectorAll('#sub-ped .ped-graf, #sub-ped .ped-kg').forEach(g => g.remove());
  const q = await sb.rpc('pedidos_cargados', { p_fecha: ped.fecha, p_vendedor: esJefe && ped.vend ? Number(ped.vend) : null });
  if (q.error) { est.textContent = msgErr(q.error); return; }
  // Un vendedor ve solo lo suyo (también cuando el administrador mira la app "como vendedor", donde la base devolvería todo)
  const filas = (q.data || []).filter(x => esJefe || x.id_vendedor === perfilActual.idVendedor);
  est.textContent = '';
  const kg = pedKg(filas), clientes = new Set(filas.map(x => x.id_cliente)).size;
  const bees = filas.filter(x => /bees/i.test(x.origen || '')).length;
  kp.append(...[['Pedidos', nf0.format(filas.length)], ['Clientes', nf0.format(clientes)], ['Kg total', nf0.format(kg.tot)], ['Bees · Vendo', `${bees} · ${filas.length - bees}`]]
    .map(([t, v]) => { const c = el('div', 'kcard'); c.append(el('small', null, t), el('b', null, v)); return c; }));
  if (!filas.length) { lista.append(el('p', 'hint', `No hay pedidos cargados el ${pedTituloDia(ped.fecha)}.`)); return; }
  const tablaKg = pedTablaKg(filas); kp.after(tablaKg);   // lo primero: kg de cada vendedor, separados por proveedor
  // Alerta arriba de todo: pedidos que pueden estar duplicados (mismo cliente y productos en común)
  const du = await sb.rpc('pedidos_duplicados', { p_fecha: ped.fecha, p_vendedor: esJefe && ped.vend ? Number(ped.vend) : null });
  const dups = (du.data || []).filter(x => esJefe || x.id_vendedor === perfilActual.idVendedor);
  if (dups.length) {
    const al = el('div', 'ped-dup');
    al.append(el('b', null, `⚠️ Posibles pedidos duplicados (${dups.length})`), el('small', null, 'Mismo cliente y productos repetidos con menos de 2 días de diferencia. Revisá si hay que anular alguno.'));
    for (const d of dups) {
      const it = el('div', 'ped-dup-it');
      it.append(el('b', null, `${esJefe ? d.vendedor + ' · ' : ''}${d.id_cliente} ${d.cliente || ''}`), el('span', d.identico ? 'ped-dup-id' : 'ped-dup-par', d.identico ? 'Mismos productos' : 'Productos parcialmente iguales'));
      it.append(el('small', null, (d.pedidos || []).map(p => `${p.fecha ? p.fecha.slice(8, 10) + '/' + p.fecha.slice(5, 7) + ' ' : ''}${p.hora || '—'} ${/bees/i.test(p.origen || '') ? 'BEES' : 'Vendo'} ${nf1.format(Number(p.kg) || 0)} kg`).join('  ·  ')));
      it.append(el('small', null, 'En común: ' + (d.comunes || []).join(', ')));
      al.append(it);
    }
    lista.append(al);
  }
  // Alerta: cantidades de chocolates fuera de lo habitual del cliente
  const inu = await sb.rpc('pedidos_inusuales', { p_fecha: ped.fecha, p_vendedor: esJefe && ped.vend ? Number(ped.vend) : null });
  const raros = (inu.data || []).filter(x => esJefe || x.id_vendedor === perfilActual.idVendedor);
  if (raros.length) {
    const al = el('div', 'ped-dup');
    al.append(el('b', null, `⚠️ Cantidad inusual de chocolates (${raros.length})`), el('small', null, 'Pedidos con muchos más bultos de lo que el cliente suele comprar. Confirmá que no sea un error de carga.'));
    for (const d of raros) {
      const it = el('div', 'ped-dup-it');
      it.append(el('b', null, `${esJefe ? d.vendedor + ' · ' : ''}${d.id_cliente} ${d.cliente || ''}`), el('span', 'ped-dup-id', `${nf1.format(Number(d.total))} bultos de chocolates`));
      for (const x of d.items || []) {
        const hab = Number(x.habitual) > 0 ? `lo máximo que compró: ${nf1.format(Number(x.habitual))}` : 'nunca lo compró';
        it.append(el('small', null, `${x.rara ? '⚠ ' : ''}${x.articulo}: ${nf1.format(Number(x.bultos))} ${Number(x.bultos) === 1 ? 'bulto' : 'bultos'}${x.rara ? ' (' + hab + ')' : ''}`));
      }
      al.append(it);
    }
    lista.append(al);
  }
  tablaKg.after(pedGraficos(filas));
}
function pedIr(f) { ped.fecha = f; pedCargar(); }
document.querySelectorAll('[data-sub="ped"]').forEach(b => b.addEventListener('click', () => { ped.fecha = pedHoyIso(); ped.vend = ''; const s = $('#pedVend'); if (s) s.value = ''; pedCargar(); }));
$('#pedAnt').addEventListener('click', () => pedIr(pedSumaDia(ped.fecha, -1)));
$('#pedSig').addEventListener('click', () => { if (ped.fecha < pedHoyIso()) pedIr(pedSumaDia(ped.fecha, 1)); });
$('#pedHoy').addEventListener('click', () => pedIr(pedHoyIso()));
$('#pedFecha').addEventListener('change', e => { if (e.target.value) pedIr(e.target.value); });
$('#pedVend').addEventListener('change', e => { ped.vend = e.target.value; pedCargar(); });

/* Gráficos del día: forma de pago, estado de la entrega, rechazos, origen y horario de carga */
function pedGraficos(filas) {
  const g = el('div', 'ped-graf mat-gpanels');
  const cuenta = (f, k) => { const m = new Map(); for (const x of filas) { const c = f(x); m.set(c, (m.get(c) || 0) + 1); } return m; };
  const items = (m, orden, colores) => orden.map(et => ({ et, v: m.get(et) || 0, color: colores[et] || '#94a3b8' }));

  // Origen
  const mO = cuenta(x => /bees/i.test(x.origen || '') ? 'BEES' : 'Vendo');
  g.append(matPanel('Origen del pedido', 'BEES o cargado por el vendedor.', matTorta(items(mO, ['BEES', 'Vendo'], MAT_ORIGEN_COL))));

  // Horario de carga
  const mH = cuenta(x => { const h = parseInt(String(x.hora || '').slice(0, 2), 10); return isNaN(h) ? 'Sin hora' : h < 10 ? 'Antes de las 10' : h < 12 ? '10 a 12' : h < 14 ? '12 a 14' : h < 17 ? '14 a 17' : 'Después de las 17'; });
  g.append(matPanel('Horario de carga', 'A qué hora entraron los pedidos.', matBarras(['Antes de las 10', '10 a 12', '12 a 14', '14 a 17', 'Después de las 17', 'Sin hora'].filter(k => mH.get(k)).map(et => ({ et, v: mH.get(et), c: '#14306f' })))));

  return g;
}
