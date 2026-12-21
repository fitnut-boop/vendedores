'use strict';

/* ===== Segmentos de clientes =====
   Componente compartido (matinal y apartado "Segmentos" de Vendedores): una tarjeta por cliente con tres botones (Kiosco · Almacén · Autoservicio).
   El segmento actual viene marcado; si el vendedor toca otro, la tarjeta se resalta y queda como cambio a enviar.
   Los cambios le llegan por mail a Administración (Vico) y Comercial, que los hacen en Chess. */

const SEG_OPC = ['Kiosco', 'Almacén', 'Autoservicio'];
const SEG_ICO = { Kiosco: '🏪', 'Almacén': '🛒', Autoservicio: '🏬', Otros: '➕' };
// "Otros": hay que decir qué es. Se guarda como "Otros - Pollería", etc.
const SEG_OTROS = ['Pollería', 'Verdulería', 'Farmacia', 'Cantina', 'Peluquería', 'Panadería', 'Oficina', 'Varios'];
const segEsOtros = v => /^Otros/.test(v || '');

const SEG_DIAS = { 2: 'Lunes', 3: 'Martes', 4: 'Miércoles', 5: 'Jueves', 6: 'Viernes', 7: 'Sábado' };
const segDiaDe = x => String(x.dias || '').split(/[,\s]+/).find(d => /^[2-7]$/.test(d)) || 'x';
const segSemDe = x => (Number(x.periodicidad) > 1 ? 's' + (Number(x.semana) || 1) : 'w');
const segFechaCorta = f => { const d = new Date(f); return isNaN(d) ? '' : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }); };

// opts: { inicial(x) → segmento elegido al empezar, verVendedor, confirmar (botón "Está bien"), alCambiar() }
// Cada fila: { id_cliente, razon, segmento_actual, vendedor?, marca?: 'cambio' | 'confirmado', marca_seg?, marca_fecha? }  (marca = ya se envió en los últimos 7 días: queda tildada y no se puede tocar)
function segTarjetas(filas, opts = {}) {
  const nodo = el('div', 'sg-lista'), estado = new Map(), tarjetas = [];
  for (const x of filas) {
    const hecho = !!x.marca;
    const s = { sel: (opts.inicial && opts.inicial(x)) || x.segmento_actual, conf: false, at: 0 };
    estado.set(x.id_cliente, s);
    const card = el('div', 'sg-card' + (hecho ? ' hecho' : '')), cab = el('div', 'sg-cab'), nom = el('div', 'sg-nom');
    nom.append(el('b', null, x.razon || ('Cliente ' + x.id_cliente)));
    nom.append(el('small', null, `N° ${x.id_cliente}${opts.verVendedor && x.vendedor ? ' · ' + x.vendedor : ''}`));
    cab.append(nom, el('span', 'sg-hoy', 'Hoy: ' + x.segmento_actual));
    const grupo = el('div', 'sg-opc'); grupo.setAttribute('role', 'group'); grupo.setAttribute('aria-label', `Segmento del cliente ${x.id_cliente}`);
    const nota = el('p', 'sg-nota');
    const selOtro = el('select', 'sg-otro'); selOtro.setAttribute('aria-label', `Qué tipo de comercio es el cliente ${x.id_cliente}`); selOtro.disabled = hecho;
    selOtro.append(new Option('¿Qué es?', '')); SEG_OTROS.forEach(o => selOtro.append(new Option(o, o)));
    if (segEsOtros(s.sel)) selOtro.value = s.sel.replace(/^Otros( - )?/, '');
    selOtro.addEventListener('change', () => { s.sel = selOtro.value ? 'Otros - ' + selOtro.value : 'Otros'; s.conf = false; s.at = Date.now(); pintar(); ordenar(); if (opts.alCambiar) opts.alCambiar(); });
    const botones = [...SEG_OPC, 'Otros'].map(k => {
      const b = el('button', 'sg-op', `${SEG_ICO[k]} ${k}`); b.type = 'button'; b.disabled = hecho;
      b.addEventListener('click', () => { s.sel = k; if (k === 'Otros') selOtro.value = ''; s.conf = false; s.at = k !== x.segmento_actual ? Date.now() : 0; pintar(); ordenar(); if (opts.alCambiar) opts.alCambiar(); });
      grupo.append(b); return [k, b];
    });
    let bien = null;
    if (opts.confirmar && !hecho) {
      bien = el('button', 'sg-bien', '✓ El segmento está bien'); bien.type = 'button';
      bien.addEventListener('click', () => { s.sel = x.segmento_actual; s.conf = !s.conf; s.at = s.conf ? Date.now() : 0; pintar(); ordenar(); if (opts.alCambiar) opts.alCambiar(); });
    }
    function pintar() {
      for (const [k, b] of botones) { const on = k === 'Otros' ? segEsOtros(s.sel) : s.sel === k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
      selOtro.hidden = !segEsOtros(s.sel);
      const cambia = s.sel !== x.segmento_actual && s.sel !== 'Otros';
      card.classList.toggle('cambia', cambia); card.classList.toggle('conf', s.conf && !cambia);
      if (bien) { bien.classList.toggle('on', s.conf && !cambia); bien.textContent = s.conf && !cambia ? '✓ Confirmado: está bien' : '✓ El segmento está bien'; }
      if (hecho) nota.textContent = x.marca === 'cambio' ? `✅ Ya se mandó la modificación${x.marca_seg ? ' a ' + x.marca_seg : ''} · ${segFechaCorta(x.marca_fecha)}` : `✅ Confirmado como bien · ${segFechaCorta(x.marca_fecha)}`;
      else nota.textContent = s.sel === 'Otros' ? 'Elegí qué tipo de comercio es (pollería, farmacia, etc.); mientras tanto no se envía.' : cambia ? `Cambia de ${x.segmento_actual} a ${s.sel}` : (s.conf ? 'Queda confirmado que está bien' : '');
      nota.hidden = !nota.textContent;
    }
    card.addEventListener('sgrepintar', () => { pintar(); });
    pintar(); card.append(cab, grupo, selOtro); if (bien) card.append(bien); card.append(nota); nodo.append(card);
    tarjetas.push({ x, s, card, hecho, texto: norm((x.razon || '') + ' ' + (x.vendedor || '') + ' ' + x.id_cliente) });
  }
  const cambia = t => t.s.sel !== t.x.segmento_actual && t.s.sel !== 'Otros';
  // Lo que ya se marcó (bien o cambio) se va pasando al fondo, antes de lo ya enviado; si se desmarca, vuelve a su lugar
  const grupo = t => (t.hecho ? 2 : 0);   // lo que se va marcando mantiene su lugar; solo lo ya enviado va al final
  function ordenar() {
    if (!opts.ordenar) return;
    const orden = tarjetas.map((t, i) => ({ t, i })).sort((a, b) => grupo(a.t) - grupo(b.t) || (grupo(a.t) === 1 ? a.t.s.at - b.t.s.at : a.i - b.i));
    for (const o of orden) nodo.append(o.t.card);
  }
  return {
    nodo, estado,
    cambios: () => tarjetas.filter(t => cambia(t) || t.s.conf).map(t => ({ id_cliente: t.x.id_cliente, id_vendedor: t.x.id_vendedor, segmento_nuevo: t.s.sel, confirmado: !cambia(t) && t.s.conf })),
    // f: { q, soloPend, vend, dia, sem } → cantidad visible
    filtrar(f = {}) {
      const n = norm(f.q || ''); let vis = 0;
      for (const t of tarjetas) {
        const ok = (!n || t.texto.includes(n)) && (!f.soloPend || (!t.hecho)) && (!f.vend || t.x.vendedor === f.vend)
          && (!f.dia || segDiaDe(t.x) === f.dia) && (!f.sem || segSemDe(t.x) === f.sem);
        t.card.hidden = !ok; if (ok) vis++;
      }
      return vis;
    },
    confirmarVisibles() { let k = 0; for (const t of tarjetas) if (!t.card.hidden && !t.hecho && !cambia(t) && !t.s.conf) { t.s.conf = true; t.s.at = Date.now() + (k++); t.card.dispatchEvent(new Event('sgrepintar')); } ordenar(); },
    tarjetas
  };
}

/* ===== Apartado "Segmentos" en Vendedores ===== */
let segIniciado = false;
function menuSeg() { const b = $('#menuSeg'); if (b) b.hidden = !perfilActual; }
document.addEventListener('tabcambio', e => { if (e.detail === 'vend') menuSeg(); });
menuSeg();

async function segCargar() {
  const out = $('#segOut'), est = $('#segEstado');
  out.replaceChildren(); $('#segMsgOk').textContent = ''; est.textContent = 'Cargando tus clientes…';
  const miId = perfilActual && perfilActual.idVendedor != null ? perfilActual.idVendedor : null;
  const q = await sb.rpc('segmento_mis_clientes', { p_vendedor: miId });
  if (q.error) { est.textContent = /does not exist|schema cache/i.test(q.error.message) ? 'Todavía no está creado este apartado en la base. Avisá al administrador.' : msgErr(q.error); return; }
  // Los que ya se confirmaron o ya se mandó el cambio (última semana) van al final; el resto, ordenado por razón social
  const filas = (q.data || []).slice().sort((a, b) => (a.marca ? 1 : 0) - (b.marca ? 1 : 0) || String(a.razon).localeCompare(String(b.razon), 'es'));
  if (!filas.length) { est.textContent = 'No tenés clientes activos asignados todavía.'; return; }
  est.textContent = '';
  const varios = new Set(filas.map(f => f.id_vendedor)).size > 1;
  const F = { q: '', soloPend: false, vend: '', dia: '', sem: '' };
  let L;
  const resumen = el('p', 'sg-resumen'), btn = el('button', 'btn sg-enviar', 'Enviar'); btn.type = 'button';
  const msg = el('p', 'msg', ''); msg.setAttribute('role', 'status');
  const buscar = el('input', 'sg-buscar'); buscar.type = 'search'; buscar.placeholder = 'Buscar por razón social o N° de cliente'; buscar.setAttribute('aria-label', 'Buscar cliente');
  const soloLbl = el('label', 'sg-solo'), solo = el('input'); solo.type = 'checkbox'; soloLbl.append(solo, document.createTextNode(' Ocultar los ya enviados'));
  const selV = el('select', 'sg-vend'); selV.hidden = !varios; selV.setAttribute('aria-label', 'Vendedor');
  selV.append(new Option('Todos los vendedores', '')); [...new Set(filas.map(f => f.vendedor))].forEach(v => selV.append(new Option(v, v)));
  // Filtros por día de visita y por semana (como en la ruta de cada cliente)
  const chips = (titulo, opciones, clave) => {
    const w = el('div', 'sg-chips'); w.append(el('span', 'sg-chips-t', titulo));
    for (const [v, t] of opciones) {
      const b = el('button', 'sg-chip' + (F[clave] === v ? ' on' : ''), t); b.type = 'button';
      b.addEventListener('click', () => { F[clave] = v; w.querySelectorAll('.sg-chip').forEach(c => c.classList.toggle('on', c === b)); refrescar(); });
      w.append(b);
    }
    return w;
  };
  const dias = [...new Set(filas.map(segDiaDe))].sort(), sems = [...new Set(filas.map(segSemDe))].sort((a, b) => (a === 'w' ? 0 : Number(a.slice(1))) - (b === 'w' ? 0 : Number(b.slice(1))));
  const cuenta = (fn) => filas.filter(fn).length;
  const barraDia = chips('Día', [['', `Todos (${filas.length})`], ...dias.map(d => [d, `${d === 'x' ? 'Sin día' : SEG_DIAS[d]} (${cuenta(f => segDiaDe(f) === d)})`])], 'dia');
  const barraSem = sems.length > 1 || sems[0] !== 'w' ? chips('Semana', [['', 'Todas'], ...sems.map(k => [k, `${k === 'w' ? 'Semanal' : 'Semana ' + k.slice(1)} (${cuenta(f => segSemDe(f) === k)})`])], 'sem') : null;
  const vacio = el('p', 'hint', 'No hay clientes con esos filtros.'); vacio.hidden = true;
  const refrescar = () => {
    F.q = buscar.value; F.soloPend = solo.checked; F.vend = selV.value;
    const cam = L.cambios(), nc = cam.filter(c => !c.confirmado).length, nk = cam.filter(c => c.confirmado).length, vis = L.filtrar(F);
    const partes = []; if (nc) partes.push(`${nc} para cambiar`); if (nk) partes.push(`${nk} confirmado${nk === 1 ? '' : 's'} como bien`);
    resumen.textContent = partes.length ? partes.join(' · ') : `${vis} cliente${vis === 1 ? '' : 's'} a la vista · nada para enviar todavía`;
    resumen.classList.toggle('hay', nc > 0); btn.disabled = !cam.length; btn.textContent = cam.length ? `Enviar (${cam.length})` : 'Enviar';
    vacio.hidden = vis > 0;
  };
  L = segTarjetas(filas, { verVendedor: varios, confirmar: true, ordenar: true, alCambiar: refrescar });
  L.tarjetas.forEach(t => t.card.addEventListener('sgrepintar', refrescar));
  buscar.addEventListener('input', refrescar); solo.addEventListener('change', refrescar); selV.addEventListener('change', refrescar);
  const todos = el('button', 'btn ghost sg-todos', '✓ Marcar como bien los que veo'); todos.type = 'button';
  todos.addEventListener('click', () => { L.confirmarVisibles(); refrescar(); });
  btn.addEventListener('click', async () => {
    const cambios = L.cambios(); if (!cambios.length) return;
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Enviando…';
    try {
      const porV = new Map(); cambios.forEach(c => { if (!porV.has(c.id_vendedor)) porV.set(c.id_vendedor, []); porV.get(c.id_vendedor).push({ id_cliente: c.id_cliente, segmento_nuevo: c.segmento_nuevo, confirmado: c.confirmado }); });
      let total = 0;
      for (const [idv, items] of porV) { const r = await sb.rpc('segmento_cambiar', { p_items: items, p_vendedor: idv }); if (r.error) throw r.error; total += Number(r.data) || 0; }
      const nc = cambios.filter(c => !c.confirmado).length;
      await segCargar();
      $('#segMsgOk').textContent = `✅ Listo: ${nc ? nc + ' cambio' + (nc === 1 ? '' : 's') + ' enviado' + (nc === 1 ? '' : 's') + ' por mail a Administración y Comercial (para hacerlos en Chess)' : ''}${nc && cambios.length > nc ? ' y ' : ''}${cambios.length > nc ? (cambios.length - nc) + ' confirmado' + (cambios.length - nc === 1 ? '' : 's') + ' como bien' : ''}. Pasaron al final de la lista y quedan marcados una semana.`;
    } catch (e) { msg.className = 'msg err'; msg.textContent = msgErr(e); btn.disabled = false; }
  });
  const barra = el('div', 'sg-barra'); barra.append(buscar, selV, soloLbl);
  const pie = el('div', 'sg-pie'); pie.append(resumen, btn);
  out.append(barra, barraDia); if (barraSem) out.append(barraSem);
  out.append(todos, L.nodo, vacio, pie, msg);
  refrescar();
}
document.querySelector('[data-sub="seg"]')?.addEventListener('click', segCargar);
