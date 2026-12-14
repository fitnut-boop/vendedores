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
  est.textContent = 'Cargando…'; lista.replaceChildren(); kp.replaceChildren();
  const q = await sb.rpc('pedidos_cargados', { p_fecha: ped.fecha, p_vendedor: esJefe && ped.vend ? Number(ped.vend) : null });
  if (q.error) { est.textContent = msgErr(q.error); return; }
  const filas = q.data || [];
  est.textContent = '';
  const kg = filas.reduce((s, x) => s + (Number(x.kg) || 0), 0), clientes = new Set(filas.map(x => x.id_cliente)).size;
  const bees = filas.filter(x => /bees/i.test(x.origen || '')).length;
  kp.append(...[['Pedidos', nf0.format(filas.length)], ['Clientes', nf0.format(clientes)], ['Kg', nf0.format(kg)], ['Bees · Vendo', `${bees} · ${filas.length - bees}`]]
    .map(([t, v]) => { const c = el('div', 'kcard'); c.append(el('small', null, t), el('b', null, v)); return c; }));
  if (!filas.length) { lista.append(el('p', 'hint', `No hay pedidos cargados el ${pedTituloDia(ped.fecha)}.`)); return; }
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
