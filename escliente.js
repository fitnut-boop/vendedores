'use strict';

/* ===== "¿Es cliente?": con la ubicación actual, qué clientes hay cerca (y quién los atiende) y qué potenciales todavía no están dados de alta ===== */

const esc = { radio: 200, busy: false, map: null, capa: null, pos: null };
const ESC_RES = { compra: ['✅ Va a comprar', 'ok'], volver: ['🔁 Volver a visitar', 'mid'], no_compra: ['⛔ No va a comprar', 'no'] };
const linkMapa = (lat, lng) => 'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lng;

function escCard(titulo, sub, datos, extra) {
  const c = el('div', 'esc-card');
  c.append(el('b', null, titulo));
  if (sub) c.append(el('small', null, sub));
  for (const t of datos) if (t) c.append(el('span', null, t));
  if (extra) c.append(extra);
  return c;
}

function escPintar(res, pos) {
  const out = $('#escOut'); out.replaceChildren();
  if (res.demo) out.append(el('div', 'esc-demo', '🧪 MODO PRUEBA: datos inventados cerca tuyo. Nada de esto se guarda.'));
  const cli = res.clientes || [], pot = res.potenciales || [];
  const cerca = cli[0];
  const banner = el('div', 'esc-res ' + (cerca && cerca.dist <= 60 ? 'si' : 'no'));
  banner.textContent = cerca && cerca.dist <= 60
    ? `✓ Es cliente: ${cerca.razon} (a ${cerca.dist} m)${cerca.vendedor ? ' · lo atiende ' + cerca.vendedor : ''}`
    : cli.length ? `Hay ${cli.length} cliente${cli.length === 1 ? '' : 's'} en ${esc.radio} m, pero ninguno pegado a vos.` : `No hay clientes dados de alta en ${esc.radio} m.`;
  out.append(banner);
  const caja = el('div', 'esc-mapa'); caja.id = 'escMapa'; out.append(caja);
  out.append(el('p', 'esc-ley', '🔵 Vos · 🟢 Clientes · 🟠 Potenciales sin alta'));
  if (esc.map) { esc.map.remove(); esc.map = null; }
  escMapa(cli, pot, pos);

  out.append(el('h3', null, `Clientes cerca (${cli.length})`));
  if (!cli.length) out.append(el('p', 'hint', 'Ninguno en este radio.'));
  for (const c of cli) out.append(escCard(c.razon, `N° ${c.n}${c.fantasia && c.fantasia !== c.razon ? ' · ' + c.fantasia : ''}`, [`📍 a ${c.dist} m`, c.vendedor ? '👤 Vendedor: ' + c.vendedor : '👤 Sin vendedor asignado']));

  out.append(el('h3', null, `Potenciales sin alta (${pot.length})`));
  if (!pot.length) out.append(el('p', 'hint', 'No hay potenciales sin alta en este radio.'));
  for (const p of pot) out.append(escPotencial(p));
}

function escPotencial(p) {
  const ver = el('a', 'btn ghost carp-ir', '🗺️ Ver en Google Maps'); ver.href = linkMapa(p.lat, p.lng); ver.target = '_blank'; ver.rel = 'noopener';
  const ir = el('a', 'btn ghost carp-ir', '🧭 Cómo llegar'); ir.href = linkComoLlegar({ lat: p.lat, lng: p.lng }); ir.target = '_blank'; ir.rel = 'noopener';
  const accion = el('div', 'esc-acc'); accion.append(ver, ir);
  const form = el('div', 'esc-form'); form.hidden = true;
  const abrir = el('button', 'btn', '📝 Registrar visita'); abrir.type = 'button';
  abrir.addEventListener('click', () => { form.hidden = !form.hidden; });
  accion.append(abrir);
  const card = escCard(p.razon || p.fantasia || 'Sin nombre', p.fantasia && p.fantasia !== p.razon && p.fantasia !== '-' ? p.fantasia : '',
    [`📍 a ${p.dist} m · ${[p.domicilio, p.localidad].filter(x => x && x !== '-').join(', ')}`, [p.canal, p.subcanal].filter(Boolean).join(' · '), p.propension ? 'Propensión de compra: ' + p.propension.toLowerCase() : ''], accion);
  if (p.visita) {
    const [t, k] = ESC_RES[p.visita.resultado] || ['', ''];
    const v = el('div', 'esc-vis ' + k); v.append(el('b', null, t), el('small', null, `${new Date(p.visita.fecha).toLocaleDateString('es-AR')}${p.visita.usuario ? ' · ' + p.visita.usuario : ''}`));
    if (p.visita.obs) v.append(el('span', null, p.visita.obs));
    card.insertBefore(v, accion);
  }
  // formulario
  let sel = null;
  const ops = el('div', 'esc-ops');
  for (const k of ['compra', 'volver', 'no_compra']) {
    const b = el('button', 'esc-op ' + ESC_RES[k][1], ESC_RES[k][0]); b.type = 'button';
    b.addEventListener('click', () => { sel = k; ops.querySelectorAll('.esc-op').forEach(x => x.classList.toggle('on', x === b)); });
    ops.append(b);
  }
  const ta = el('textarea'); ta.rows = 2; ta.placeholder = 'Observación (por qué, qué dijo, cuándo volver…)';
  const gu = el('button', 'btn', 'Guardar visita'); gu.type = 'button';
  const msg = el('p', 'msg', ''); msg.setAttribute('role', 'status');
  gu.addEventListener('click', async () => {
    if (!sel) { msg.className = 'msg err'; msg.textContent = 'Elegí si va a comprar o no.'; return; }
    if (sel === 'no_compra' && !ta.value.trim() && !confirm('Este potencial va a dejar de aparecer. ¿Guardar sin observación?')) return;
    gu.disabled = true; msg.className = 'msg'; msg.textContent = 'Guardando…';
    if (p.demo) {
      gu.disabled = false; p.visita = { resultado: sel, obs: ta.value.trim(), fecha: new Date().toISOString(), usuario: 'Vos (prueba)' };
      if (sel === 'no_compra') esc.demo.potenciales = esc.demo.potenciales.filter(x => x.id !== p.id);
      msg.textContent = '✓ Visita guardada (prueba).'; setTimeout(() => escPintar(esc.demo, esc.pos), 600); return;
    }
    const { error } = await sb.rpc('registrar_visita_potencial', { p_id: p.id, p_resultado: sel, p_obs: ta.value, p_lat: esc.pos?.lat ?? null, p_lng: esc.pos?.lng ?? null });
    gu.disabled = false;
    if (error) { msg.className = 'msg err'; msg.textContent = /does not exist|schema cache/i.test(error.message) ? 'Todavía no está cargada esta función en la base. Avisá al administrador.' : error.message; return; }
    msg.textContent = '✓ Visita guardada.'; setTimeout(escConsultar, 700);
  });
  form.append(ops, ta, gu, msg); card.append(form);
  return card;
}

async function escMapa(cli, pot, pos) {
  try { await Promise.all([cargarLeaflet(), cargarGeo()]); } catch { const c = $('#escMapa'); if (c) c.textContent = 'No se pudo cargar el mapa.'; return; }
  const caja = $('#escMapa'); if (!caja || !window.L) return;
  esc.map = L.map(caja).setView([pos.lat, pos.lng], 17);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(esc.map);
  const pts = [[pos.lat, pos.lng]];
  const punto = (lat, lng, color, titulo, sub, mapa) => {
    const pop = document.createElement('div'); pop.append(el('b', null, titulo)); if (sub) pop.append(el('br'), el('small', null, sub));
    if (mapa) { const a = el('a', null, '🗺️ Abrir en Google Maps'); a.href = linkMapa(lat, lng); a.target = '_blank'; a.rel = 'noopener'; pop.append(el('br'), a); }
    L.circleMarker([lat, lng], { radius: 9, color: '#fff', weight: 2, fillColor: color, fillOpacity: 0.95 }).bindPopup(pop).addTo(esc.map); pts.push([lat, lng]);
  };
  for (const c of cli) { const g = geoDe(c.n); if (g) punto(g.lat, g.lng, '#16a34a', c.razon, [c.vendedor ? 'Vendedor: ' + c.vendedor : '', c.dist + ' m'].filter(Boolean).join(' · ')); }
  for (const p of pot) punto(p.lat, p.lng, '#f59e0b', p.razon || p.fantasia || 'Sin nombre', [p.domicilio, p.dist + ' m', p.visita ? (ESC_RES[p.visita.resultado] || [''])[0] : ''].filter(Boolean).join(' · '), true);
  L.circleMarker([pos.lat, pos.lng], { radius: 10, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('Vos', { permanent: false }).addTo(esc.map);
  if (pts.length > 1) esc.map.fitBounds(pts, { padding: [28, 28], maxZoom: 18 });
  setTimeout(() => esc.map && esc.map.invalidateSize(), 80);
}

async function escConsultar() {
  if (esc.busy) return; esc.busy = true;
  const b = $('#escGo'), msg = $('#escMsg');
  b.disabled = true; b.textContent = 'Buscando tu ubicación…'; msg.textContent = '';
  try {
    const pos = await ubicarVendedor(); esc.pos = pos;
    b.textContent = 'Consultando…';
    const { data, error } = await sb.rpc('cerca_de', { p_lat: pos.lat, p_lng: pos.lng, p_radio: esc.radio });
    if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? 'Todavía no está cargada esta función en la base. Avisá al administrador.' : error.message);
    escPintar(data || {}, pos);
  } catch (e) { msg.textContent = e.message || String(e); }
  b.disabled = false; b.textContent = '📍 Consultar acá'; esc.busy = false;
}

$('#escGo').addEventListener('click', escConsultar);
$('#escRadio').addEventListener('change', e => { esc.radio = Number(e.target.value); });

/* Ejemplo con datos inventados alrededor de tu ubicación (no toca la base) */
function escDemoDatos(pos) {
  const mover = (m, grados) => { const r = grados * Math.PI / 180; return { lat: pos.lat + (m * Math.cos(r)) / 111000, lng: pos.lng + (m * Math.sin(r)) / (111000 * Math.cos(pos.lat * Math.PI / 180)) }; };
  const pot = (id, razon, fan, m, g, canal, sub, prop, dom) => ({ id, razon, fantasia: fan, domicilio: dom, localidad: 'Tu zona', canal, subcanal: sub, propension: prop, dist: m, demo: true, visita: null, ...mover(m, g) });
  return {
    demo: true,
    clientes: [{ n: 99001, razon: 'KIOSCO EL SOL (PRUEBA)', fantasia: 'Kiosco El Sol', dist: 35, vendedor: 'Vendedor de ejemplo' }],
    potenciales: [
      pot(-1, 'PEREZ JUAN CARLOS (PRUEBA)', 'Almacén Don Juan', 60, 40, 'Tradicional', 'Almacén', 'Alta', 'Calle Ejemplo 123'),
      pot(-2, 'GOMEZ MARIA (PRUEBA)', 'Kiosco La Esquina', 110, 130, 'Tradicional', 'Kiosco', 'Media', 'Av. Prueba 456'),
      pot(-3, 'SUPER LOS ARCOS SRL (PRUEBA)', 'Autoservicio Los Arcos', 150, 250, 'Moderno', 'Autoservicio', 'Alta', 'Calle Falsa 789'),
      pot(-4, 'LOPEZ ANA (PRUEBA)', 'Panadería Dulce Hogar', 185, 320, 'Tradicional', 'Panadería', 'Baja', 'Pasaje Test 12')
    ]
  };
}

(function () {
  const a = el('button', 'link esc-demo-bt', '🧪 Ver un ejemplo con potenciales (modo prueba)'); a.type = 'button';
  a.addEventListener('click', async () => {
    a.disabled = true; const t = a.textContent; a.textContent = 'Buscando tu ubicación…';
    try { const pos = await ubicarVendedor(); esc.pos = pos; esc.demo = escDemoDatos(pos); escPintar(esc.demo, pos); }
    catch (e) { $('#escMsg').textContent = e.message || String(e); }
    a.disabled = false; a.textContent = t;
  });
  $('#escOut').before(a);
})();
