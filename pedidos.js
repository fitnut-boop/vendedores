/* ---------- Pedidos cargados (Vendedores > Pedidos cargados) ----------
   El supervisor ve los de todos (y puede filtrar por vendedor); cada vendedor ve solo los suyos.
   Por defecto aparece el día de hoy. Se muestran kilos, nunca importes. */
const ped = { fecha: null, vend: '', datos: [], cargando: false };
const pedHoyIso = () => iso(new Date());
const pedSumaDia = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const pedTituloDia = f => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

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
  est.textContent = 'Cargando…'; lista.replaceChildren(); kp.replaceChildren(); document.querySelectorAll('#sub-ped .ped-graf').forEach(g => g.remove());
  const q = await sb.rpc('pedidos_cargados', { p_fecha: ped.fecha, p_vendedor: esJefe && ped.vend ? Number(ped.vend) : null });
  if (q.error) { est.textContent = msgErr(q.error); return; }
  // Un vendedor ve solo lo suyo (también cuando el administrador mira la app "como vendedor", donde la base devolvería todo)
  const filas = (q.data || []).filter(x => esJefe || x.id_vendedor === perfilActual.idVendedor);
  est.textContent = '';
  const kg = filas.reduce((s, x) => s + (Number(x.kg) || 0), 0), clientes = new Set(filas.map(x => x.id_cliente)).size;
  const bees = filas.filter(x => /bees/i.test(x.origen || '')).length;
  kp.append(...[['Pedidos', nf0.format(filas.length)], ['Clientes', nf0.format(clientes)], ['Kg', nf0.format(kg)], ['Bees · Vendo', `${bees} · ${filas.length - bees}`]]
    .map(([t, v]) => { const c = el('div', 'kcard'); c.append(el('small', null, t), el('b', null, v)); return c; }));
  if (!filas.length) { lista.append(el('p', 'hint', `No hay pedidos cargados el ${pedTituloDia(ped.fecha)}.`)); return; }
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
  kp.after(pedGraficos(filas)); 
  const porV = new Map();
  filas.forEach(x => { if (!porV.has(x.id_vendedor)) porV.set(x.id_vendedor, { nombre: x.vendedor, f: [] }); porV.get(x.id_vendedor).f.push(x); });
  const una = porV.size === 1 && !esJefe;
  for (const g of porV.values()) {
    const box = el('details', 'mat-vend');   // todo cerrado: se abre el que se quiere consultar
    box.append(el('summary', null, `${una ? 'Mis pedidos' : g.nombre} · ${g.f.length} pedidos · ${nf0.format(g.f.reduce((s, x) => s + (Number(x.kg) || 0), 0))} kg`));
    const filasT = g.f.map(x => [x.hora || '—', x.id_cliente, x.cliente || '', { t: /bees/i.test(x.origen || '') ? 'BEES' : 'Vendo', c: 'mat-est2 ' + (/bees/i.test(x.origen || '') ? 'est-pend' : 'est-ok') }, nf1.format(Number(x.kg) || 0), x.facturado ? { t: 'Facturado', c: 'mat-si' } : 'Sin facturar']);
    const tot = t => ({ t, c: 'mat-tot' });
    filasT.push([tot('TOTAL'), tot(''), tot(`${g.f.length} pedidos`), tot(''), tot(nf1.format(g.f.reduce((s, x) => s + (Number(x.kg) || 0), 0))), tot('')]);
    box.append(matTabla(['Hora', 'N° cliente', 'Razón social', 'Origen', 'Kg', 'Estado'], filasT, 'cards'));
    lista.append(box);
  }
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

  // Estado de la entrega
  const estado = x => !x.estado_log ? 'Sin dato de logística' : x.estado_log === 'entregado' ? (x.tarde ? 'Entregado, cargado fuera de hora' : 'Entregado') : x.estado_log === 'parcial' ? 'Rechazo parcial' : x.estado_log === 'total' ? 'Rechazo total' : 'Pendiente de entrega';
  const mE = cuenta(estado), colE = { 'Entregado': '#16a34a', 'Entregado, cargado fuera de hora': '#f59e0b', 'Rechazo parcial': '#f97316', 'Rechazo total': '#dc2626', 'Pendiente de entrega': '#3b82f6', 'Sin dato de logística': '#cbd5e1' };
  g.append(matPanel('Estado de los pedidos', 'Cómo terminó cada pedido en la entrega.', matBarras(Object.keys(colE).filter(k => mE.get(k)).map(et => ({ et, v: mE.get(et), c: colE[et], sub: nf0.format(mE.get(et) / filas.length * 100) + '%' })))));

  // Rechazos
  const rech = (mE.get('Rechazo parcial') || 0) + (mE.get('Rechazo total') || 0), cerrados = rech + (mE.get('Entregado') || 0) + (mE.get('Entregado, cargado fuera de hora') || 0);
  const pr = el('div'); pr.append(el('p', 'ped-pct' + (rech ? '' : ' ok'), cerrados ? `${nf1.format(rech / cerrados * 100)}% de rechazos` : 'Todavía no hay entregas cerradas'), el('small', 'hint', cerrados ? `${rech} pedidos rechazados (parcial o total) de ${cerrados} con entrega cerrada.` : 'Los pedidos de hoy suelen entregarse al día siguiente.'));
  const mot = new Map(); for (const x of filas) if (['parcial', 'total'].includes(x.estado_log)) { const k = x.detalle_log || 'Sin motivo'; mot.set(k, (mot.get(k) || 0) + 1); }
  if (mot.size) pr.append(el('h5', null, 'Motivos'), matBarras([...mot].sort((a, b) => b[1] - a[1]).map(([et, v]) => ({ et, v, c: '#dc2626' }))));
  g.append(matPanel('Rechazos', null, pr));

  // Forma de pago
  const mP = cuenta(x => /cta|cuenta/i.test(x.pago || '') ? 'Cuenta corriente' : x.pago ? 'Contado' : 'Sin dato'), colP = { 'Contado': '#16a34a', 'Cuenta corriente': '#2456c8', 'Sin dato': '#cbd5e1' };
  g.append(matPanel('Forma de pago', 'Cantidad de pedidos según cómo paga el cliente.', matTorta(items(mP, Object.keys(colP), colP))));

  // Origen
  const mO = cuenta(x => /bees/i.test(x.origen || '') ? 'BEES' : 'Vendo');
  g.append(matPanel('Origen del pedido', 'BEES o cargado por el vendedor.', matTorta(items(mO, ['BEES', 'Vendo'], MAT_ORIGEN_COL))));

  // Horario de carga
  const mH = cuenta(x => { const h = parseInt(String(x.hora || '').slice(0, 2), 10); return isNaN(h) ? 'Sin hora' : h < 10 ? 'Antes de las 10' : h < 12 ? '10 a 12' : h < 14 ? '12 a 14' : h < 17 ? '14 a 17' : 'Después de las 17'; });
  g.append(matPanel('Horario de carga', 'A qué hora entraron los pedidos.', matBarras(['Antes de las 10', '10 a 12', '12 a 14', '14 a 17', 'Después de las 17', 'Sin hora'].filter(k => mH.get(k)).map(et => ({ et, v: mH.get(et), c: '#14306f' })))));

  // Kg por vendedor (solo si hay más de uno: el supervisor sin filtro)
  const kgV = new Map(); for (const x of filas) kgV.set(x.vendedor, (kgV.get(x.vendedor) || 0) + (Number(x.kg) || 0));
  if (kgV.size > 1) g.append(matPanel('Kilos por vendedor', null, matBarras([...kgV].sort((a, b) => b[1] - a[1]).map(([et, v]) => ({ et, v: Math.round(v), c: '#16a34a' })), n => nf0.format(n) + ' kg')));
  return g;
}
