'use strict';

/* ===== "¿Es cliente?": con la ubicación actual, qué clientes hay cerca (y quién los atiende) y qué potenciales todavía no están dados de alta ===== */

const esc = { radio: 200, busy: false, map: null, capa: null };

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
  for (const p of pot) {
    const ir = el('a', 'btn ghost carp-ir', '🧭 Cómo llegar'); ir.href = linkComoLlegar({ lat: p.lat, lng: p.lng }); ir.target = '_blank'; ir.rel = 'noopener';
    out.append(escCard(p.razon || p.fantasia || 'Sin nombre', p.fantasia && p.fantasia !== p.razon && p.fantasia !== '-' ? p.fantasia : '',
      [`📍 a ${p.dist} m · ${[p.domicilio, p.localidad].filter(x => x && x !== '-').join(', ')}`, [p.canal, p.subcanal].filter(Boolean).join(' · '), p.propension ? 'Propensión de compra: ' + p.propension.toLowerCase() : ''], ir));
  }
}

async function escMapa(cli, pot, pos) {
  try { await Promise.all([cargarLeaflet(), cargarGeo()]); } catch { const c = $('#escMapa'); if (c) c.textContent = 'No se pudo cargar el mapa.'; return; }
  const caja = $('#escMapa'); if (!caja || !window.L) return;
  esc.map = L.map(caja).setView([pos.lat, pos.lng], 17);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(esc.map);
  const pts = [[pos.lat, pos.lng]];
  const punto = (lat, lng, color, titulo, sub) => {
    const pop = document.createElement('div'); pop.append(el('b', null, titulo)); if (sub) pop.append(el('br'), el('small', null, sub));
    L.circleMarker([lat, lng], { radius: 9, color: '#fff', weight: 2, fillColor: color, fillOpacity: 0.95 }).bindPopup(pop).addTo(esc.map); pts.push([lat, lng]);
  };
  for (const c of cli) { const g = geoDe(c.n); if (g) punto(g.lat, g.lng, '#16a34a', c.razon, [c.vendedor ? 'Vendedor: ' + c.vendedor : '', c.dist + ' m'].filter(Boolean).join(' · ')); }
  for (const p of pot) punto(p.lat, p.lng, '#f59e0b', p.razon || p.fantasia || 'Sin nombre', [p.domicilio, p.dist + ' m'].filter(Boolean).join(' · '));
  L.circleMarker([pos.lat, pos.lng], { radius: 10, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('Vos', { permanent: false }).addTo(esc.map);
  if (pts.length > 1) esc.map.fitBounds(pts, { padding: [28, 28], maxZoom: 18 });
  setTimeout(() => esc.map && esc.map.invalidateSize(), 80);
}

async function escConsultar() {
  if (esc.busy) return; esc.busy = true;
  const b = $('#escGo'), msg = $('#escMsg');
  b.disabled = true; b.textContent = 'Buscando tu ubicación…'; msg.textContent = '';
  try {
    const pos = await ubicarVendedor();
    b.textContent = 'Consultando…';
    const { data, error } = await sb.rpc('cerca_de', { p_lat: pos.lat, p_lng: pos.lng, p_radio: esc.radio });
    if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? 'Todavía no está cargada esta función en la base. Avisá al administrador.' : error.message);
    escPintar(data || {}, pos);
  } catch (e) { msg.textContent = e.message || String(e); }
  b.disabled = false; b.textContent = '📍 Consultar acá'; esc.busy = false;
}

$('#escGo').addEventListener('click', escConsultar);
$('#escRadio').addEventListener('change', e => { esc.radio = Number(e.target.value); });
