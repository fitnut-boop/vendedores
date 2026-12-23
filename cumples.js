/* Cumpleaños del equipo en el Resumen: cartel el día que toca y, si no, los próximos. Solo con sesión iniciada (tabla cumpleanios). */
let cumples = null, cumplesCargando = false;
const CUM_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const cumUnir = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a.at(-1);
// Cada cumpleaños con los días que faltan (0 = hoy), del más cercano al más lejano
function cumplesOrden(lista, hoy) {
  const h = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return lista.map(c => {
    let f = Date.UTC(hoy.getFullYear(), c.mes - 1, c.dia);
    if (f < h) f = Date.UTC(hoy.getFullYear() + 1, c.mes - 1, c.dia);
    return { ...c, faltan: Math.round((f - h) / 864e5), sem: new Date(f).getUTCDay() };
  }).sort((a, b) => a.faltan - b.faltan);
}
function pintarCumples() {
  const caja = $('#resCumple'); if (!caja) return;
  if (!cumples?.length) { caja.replaceChildren(); return; }
  const o = cumplesOrden(cumples, new Date()), hoy = o.filter(c => !c.faltan), prox = o.filter(c => c.faltan).slice(0, 3), out = [];
  if (hoy.length) {
    const d = el('div', 'cum-hoy'), t = el('div', 'cum-tx');
    t.append(el('b', null, `¡Feliz cumple, ${cumUnir(hoy.map(c => c.nombre))}!`), el('span', null, hoy.length > 1 ? 'Hoy cumplen años. No se olviden de saludarlos.' : 'Hoy es su cumpleaños. Que no falte el saludo.'));
    d.append(el('span', 'cum-ic', '🎂'), t, el('span', 'cum-ic cum-fin', '🎉')); out.push(d);
  }
  const p = el('div', 'cum-prox'); p.append(el('span', 'cum-tit', '🎂 Próximos cumpleaños'));
  for (const c of prox) {
    const x = el('span', 'cum-it' + (c.faltan <= 7 ? ' cerca' : ''));
    x.append(el('b', null, c.nombre), ' ', el('span', null, c.faltan === 1 ? 'mañana' : c.faltan <= 7 ? `el ${['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][c.sem]} ${c.dia}` : `${c.dia} de ${CUM_MES[c.mes - 1]}`));
    p.append(x);
  }
  if (prox.length) out.push(p);
  caja.replaceChildren(...out);
}
async function cargarCumples() {
  if (!sb || !logueado) { cumples = null; pintarCumples(); return; }
  if (cumples) { pintarCumples(); return; }
  if (cumplesCargando) return;
  cumplesCargando = true;
  try {
    const { data, error } = await sb.from('cumpleanios').select('nombre,dia,mes');
    if (!error) { cumples = data; pintarCumples(); }   // si falla, el Resumen sigue igual sin el cartel
  } catch { /* sin conexión */ } finally { cumplesCargando = false; }
}
document.addEventListener('tabcambio', e => { if (e.detail === 'res') cargarCumples(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) cargarCumples(); });
