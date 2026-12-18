'use strict';

/* ===== Segmentos de clientes =====
   Componente compartido (matinal y apartado "Segmentos" de Vendedores): una tarjeta por cliente con tres botones (Kiosco · Almacén · Autoservicio).
   El segmento actual viene marcado; si el vendedor toca otro, la tarjeta se resalta y queda como cambio a enviar.
   Los cambios le llegan por mail a Administración (Vico) y Comercial, que los hacen en Chess. */

const SEG_OPC = ['Kiosco', 'Almacén', 'Autoservicio'];
const SEG_ICO = { Kiosco: '🏪', 'Almacén': '🛒', Autoservicio: '🏬' };

// opts: { inicial(x) → segmento elegido al empezar, verVendedor, alCambiar() }
function segTarjetas(filas, opts = {}) {
  const nodo = el('div', 'sg-lista'), estado = new Map(), tarjetas = [];
  for (const x of filas) {
    const s = { sel: (opts.inicial && opts.inicial(x)) || x.segmento_actual };
    estado.set(x.id_cliente, s);
    const card = el('div', 'sg-card'), cab = el('div', 'sg-cab'), nom = el('div', 'sg-nom');
    nom.append(el('b', null, x.razon || ('Cliente ' + x.id_cliente)));
    if (opts.verVendedor && x.vendedor) nom.append(el('small', null, x.vendedor));
    cab.append(nom, el('span', 'sg-hoy', 'Hoy: ' + x.segmento_actual));
    const grupo = el('div', 'sg-opc'); grupo.setAttribute('role', 'group'); grupo.setAttribute('aria-label', 'Segmento de ' + (x.razon || x.id_cliente));
    const nota = el('p', 'sg-nota');
    const botones = SEG_OPC.map(k => {
      const b = el('button', 'sg-op', `${SEG_ICO[k]} ${k}`); b.type = 'button';
      b.addEventListener('click', () => { s.sel = k; pintar(); if (opts.alCambiar) opts.alCambiar(); });
      grupo.append(b); return [k, b];
    });
    function pintar() {
      for (const [k, b] of botones) { b.classList.toggle('on', s.sel === k); b.setAttribute('aria-pressed', String(s.sel === k)); }
      const cambia = s.sel !== x.segmento_actual;
      card.classList.toggle('cambia', cambia);
      nota.textContent = cambia ? `Cambia de ${x.segmento_actual} a ${s.sel}`
        : (x.pendiente && x.pendiente !== x.segmento_actual ? `⏳ Ya se pidió pasarlo a ${x.pendiente}: Administración lo está cargando en Chess` : '');
      nota.hidden = !nota.textContent;
    }
    pintar(); card.append(cab, grupo, nota); nodo.append(card);
    tarjetas.push({ x, s, card, texto: norm((x.razon || '') + ' ' + (x.vendedor || '') + ' ' + x.id_cliente) });
  }
  return {
    nodo, estado,
    cambios: () => tarjetas.filter(t => t.s.sel !== t.x.segmento_actual).map(t => ({ id_cliente: t.x.id_cliente, id_vendedor: t.x.id_vendedor, segmento_nuevo: t.s.sel })),
    filtrar(q, soloCambios, vend) {
      const n = norm(q || ''); let vis = 0;
      for (const t of tarjetas) {
        const ok = (!n || t.texto.includes(n)) && (!soloCambios || t.s.sel !== t.x.segmento_actual) && (!vend || t.x.vendedor === vend);
        t.card.hidden = !ok; if (ok) vis++;
      }
      return vis;
    }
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
  const filas = q.data || [];
  if (!filas.length) { est.textContent = 'No tenés clientes asignados todavía.'; return; }
  est.textContent = '';
  const varios = new Set(filas.map(f => f.id_vendedor)).size > 1;
  let L;
  const resumen = el('p', 'sg-resumen'), btn = el('button', 'btn sg-enviar', 'Enviar cambios'); btn.type = 'button';
  const msg = el('p', 'msg', ''); msg.setAttribute('role', 'status');
  const buscar = el('input', 'sg-buscar'); buscar.type = 'search'; buscar.placeholder = 'Buscar cliente por nombre o número'; buscar.setAttribute('aria-label', 'Buscar cliente');
  const soloLbl = el('label', 'sg-solo'), solo = el('input'); solo.type = 'checkbox'; soloLbl.append(solo, document.createTextNode(' Ver solo los que voy a cambiar'));
  let vend = '';
  const selV = el('select', 'sg-vend'); selV.hidden = !varios; selV.setAttribute('aria-label', 'Vendedor');
  selV.append(new Option('Todos los vendedores', '')); [...new Set(filas.map(f => f.vendedor))].forEach(v => selV.append(new Option(v, v)));
  const refrescar = () => {
    const n = L.cambios().length, vis = L.filtrar(buscar.value, solo.checked, selV.value);
    resumen.textContent = n ? `${n} cliente${n === 1 ? '' : 's'} para cambiar de segmento` : `${filas.length} clientes · ninguno para cambiar`;
    resumen.classList.toggle('hay', n > 0); btn.disabled = !n; btn.textContent = n ? `Enviar ${n} cambio${n === 1 ? '' : 's'}` : 'Enviar cambios';
    vacio.hidden = vis > 0;
  };
  L = segTarjetas(filas, { verVendedor: varios, alCambiar: refrescar });
  const vacio = el('p', 'hint', 'No hay clientes con esa búsqueda.'); vacio.hidden = true;
  buscar.addEventListener('input', refrescar); solo.addEventListener('change', refrescar); selV.addEventListener('change', refrescar);
  btn.addEventListener('click', async () => {
    const cambios = L.cambios(); if (!cambios.length) return;
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Enviando…';
    try {
      const porV = new Map(); cambios.forEach(c => { if (!porV.has(c.id_vendedor)) porV.set(c.id_vendedor, []); porV.get(c.id_vendedor).push({ id_cliente: c.id_cliente, segmento_nuevo: c.segmento_nuevo }); });
      let total = 0;
      for (const [idv, items] of porV) {
        const r = await sb.rpc('segmento_cambiar', { p_items: items, p_vendedor: idv });
        if (r.error) throw r.error; total += Number(r.data) || 0;
      }
      msg.className = 'msg ok'; msg.textContent = `✅ Listo: se pidió el cambio de ${total} cliente${total === 1 ? '' : 's'}. Le llega por mail a Administración y Comercial para hacerlo en Chess.`;
      await segCargar(); $('#segMsgOk').textContent = msg.textContent; return;
    } catch (e) { msg.className = 'msg err'; msg.textContent = msgErr(e); btn.disabled = false; }
  });
  const barra = el('div', 'sg-barra'); barra.append(buscar, selV, soloLbl);
  const pie = el('div', 'sg-pie'); pie.append(resumen, btn);
  out.append(barra, L.nodo, vacio, pie, msg);
  refrescar();
}
document.querySelector('[data-sub="seg"]')?.addEventListener('click', segCargar);
