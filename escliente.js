'use strict';

/* ===== "¿Es cliente?": con la ubicación actual, qué clientes hay cerca (y quién los atiende) y qué potenciales todavía no están dados de alta ===== */

const esc = { radio: 200, busy: false };

function escCard(titulo, sub, datos, extra) {
  const c = el('div', 'esc-card');
  c.append(el('b', null, titulo));
  if (sub) c.append(el('small', null, sub));
  for (const t of datos) if (t) c.append(el('span', null, t));
  if (extra) c.append(extra);
  return c;
}

function escPintar(res) {
  const out = $('#escOut'); out.replaceChildren();
  const cli = res.clientes || [], pot = res.potenciales || [];
  const cerca = cli[0];
  const banner = el('div', 'esc-res ' + (cerca && cerca.dist <= 60 ? 'si' : 'no'));
  banner.textContent = cerca && cerca.dist <= 60
    ? `✓ Es cliente: ${cerca.razon} (a ${cerca.dist} m)${cerca.vendedor ? ' · lo atiende ' + cerca.vendedor : ''}`
    : cli.length ? `Hay ${cli.length} cliente${cli.length === 1 ? '' : 's'} en ${esc.radio} m, pero ninguno pegado a vos.` : `No hay clientes dados de alta en ${esc.radio} m.`;
  out.append(banner);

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

async function escConsultar() {
  if (esc.busy) return; esc.busy = true;
  const b = $('#escGo'), msg = $('#escMsg');
  b.disabled = true; b.textContent = 'Buscando tu ubicación…'; msg.textContent = '';
  try {
    const pos = await ubicarVendedor();
    b.textContent = 'Consultando…';
    const { data, error } = await sb.rpc('cerca_de', { p_lat: pos.lat, p_lng: pos.lng, p_radio: esc.radio });
    if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? 'Todavía no está cargada esta función en la base. Avisá al administrador.' : error.message);
    escPintar(data || {});
  } catch (e) { msg.textContent = e.message || String(e); }
  b.disabled = false; b.textContent = '📍 Consultar acá'; esc.busy = false;
}

$('#escGo').addEventListener('click', escConsultar);
$('#escRadio').addEventListener('change', e => { esc.radio = Number(e.target.value); });
