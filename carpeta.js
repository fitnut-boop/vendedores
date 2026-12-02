/* "Carpeta del día": detalle de una ruta (día + semana) con sus clientes, qué compraron, qué categorías faltan y recomendaciones.
   El supervisor y los jefes ven todas las rutas; cada vendedor solo las suyas (lo controla la base de datos). */
const CAT_EXCLUIR = /^(no aplicable|pop gen|nhscience|professional|)$/i;
const plata2 = n => (n < 0 ? '-' : '') + '$ ' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.abs(Number(n) || 0));
const fechaCorta = s => (s ? new Date(s + 'T12:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) : '—');

let carp = null;   // { data, r, tituloDia, opc, filtro, busca, abierto, tab, universo, top, orden, pos, mapa, map }
let geoCli = null, geoError = null;   // coordenadas de los clientes (tabla cliente_geo), se piden la primera vez que se usan
let posVend = null;                   // última ubicación del vendedor (se mantiene al cambiar de ruta)

function cerrarCarpeta() { const m = $('#carpeta'); if (m) m.hidden = true; document.body.classList.remove('sin-scroll'); if (carp?.map) { carp.map.remove(); } carp = null; }

async function cargarGeo() {
  if (geoCli || geoError) return;
  try {
    const filas = await fetchAll('cliente_geo', 'n,lat,lng', ['n']);
    geoCli = new Map(filas.map(f => [f.n, { lat: Number(f.lat), lng: Number(f.lng) }]));
  } catch (e) { geoError = e; }
}
const kmEntre = (a, b) => {
  const R = 6371, rad = x => x * Math.PI / 180, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const distTxt = km => (km < 1 ? `a ${nf0.format(km * 1000)} m` : `a ${nf1.format(km)} km`);
const geoDe = id => geoCli?.get(id) || null;
const linkComoLlegar = g => `https://www.google.com/maps/dir/?api=1&destination=${g.lat},${g.lng}&travelmode=driving`;
function ubicarVendedor() {
  return new Promise((ok, mal) => {
    if (!navigator.geolocation) return mal(new Error('Este dispositivo no permite ver la ubicación.'));
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
      e => mal(new Error(e.code === 1 ? 'No diste permiso para usar la ubicación. Habilitala en el navegador y volvé a probar.' : 'No se pudo obtener tu ubicación. Probá de nuevo al aire libre o con el GPS activado.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}
function cargarLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((ok, mal) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.append(css);
    const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    sc.onload = ok; sc.onerror = () => mal(new Error('No se pudo cargar el mapa. Revisá tu conexión.')); document.head.append(sc);
  });
}

async function abrirCarpeta(r, tituloDia, opc) {
  const m = $('#carpeta'), cont = $('#carpCont');
  m.hidden = false; document.body.classList.add('sin-scroll'); cargarGeo();
  cont.replaceChildren(el('p', 'hint carp-carga', 'Cargando el detalle de la ruta…'));
  const fin = new Date(mesRut.getFullYear(), mesRut.getMonth() + 1, 0);
  const { data, error } = await sb.rpc('ruta_carpeta', { p_suc: r.id_sucursal, p_fza: r.id_fuerza, p_modo: r.id_modo, p_ruta: r.id_ruta, desde: iso(mesRut), hasta: iso(fin) });
  if (error) {
    const x = el('button', 'carp-x', '✕'); x.type = 'button'; x.addEventListener('click', cerrarCarpeta);
    cont.replaceChildren(x, el('p', 'msg err carp-carga', /propias rutas/i.test(error.message) ? 'Solo podés ver el detalle de tus propias rutas.' : msgErr(error)));
    return;
  }
  if (carp?.map) carp.map.remove();
  carp = { data, r, tituloDia, opc: opc || null, filtro: 'todos', busca: '', abierto: null, tab: 'sum', orden: posVend && carp?.orden === 'cerca' ? 'cerca' : 'vol', pos: posVend, mapa: false, map: null,
    universo: (data.universo || []).filter(u => !CAT_EXCLUIR.test(u.categoria)).sort((a, b) => b.clientes - a.clientes).slice(0, 9).map(u => u.categoria) };
  carp.top = new Set((data.clientes || []).filter(c => c.compro).slice(0, 4).map(c => c.id));
  pintarCarpeta();
}

function pintarCarpeta() {
  const { data, tituloDia } = carp, cont = $('#carpCont'), cl = data.clientes || [];
  if (carp.map) { carp.map.remove(); carp.map = null; }
  cont.replaceChildren();
  const ruta = data.ruta;
  // ----- cabecera -----
  const cab = el('div', 'carp-cab');
  const tit = el('div', 'carp-tit'); tit.append(el('small', null, 'CARPETA DEL DÍA'), el('h2', null, `${ruta.vendedor} · ${tituloDia}`), el('span', null, `Ruta ${ruta.id} · ${ruta.descripcion || ''}`));
  const x = el('button', 'carp-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.addEventListener('click', cerrarCarpeta);
  cab.append(el('i', 'avatar-sm', iniciales(ruta.vendedor)), tit, x); cont.append(cab);
  // cambiar de ruta sin salir de la carpeta
  if (carp.opc && carp.opc.length > 1) {
    const cam = el('div', 'carp-cambiar'); cam.append(el('label', null, 'Cambiar de ruta'));
    const sel = el('select');
    carp.opc.forEach((o, i) => sel.append(new Option(o.titulo, String(i))));
    sel.value = String(Math.max(0, carp.opc.findIndex(o => o.r === carp.r && o.titulo === carp.tituloDia)));
    sel.addEventListener('change', () => { const o = carp.opc[Number(sel.value)]; abrirCarpeta(o.r, o.titulo, carp.opc); });
    cam.append(sel); cont.append(cam);
  }

  const cuerpo = el('div', 'carp-cuerpo'); cont.append(cuerpo);
  const compraron = cl.filter(c => c.compro), sin = cl.filter(c => !c.compro), venc = cl.filter(c => Number(c.vencido) > 0), ped = cl.filter(c => c.pedido);
  // ----- indicadores -----
  const kp = el('div', 'carp-kpis');
  const k = (et, val, sub, cls) => { const d = el('div', 'carp-k ' + (cls || '')); d.append(el('small', null, et), el('b', null, String(val)), el('span', null, sub)); return d; };
  kp.append(
    k('Clientes activos', nf0.format(cl.length), 'en la ruta', 'gris'),
    k('Compraron', nf0.format(compraron.length), `${cl.length ? nf0.format(compraron.length / cl.length * 100) : 0}% del total`, 'verde'),
    k('Sin compra', nf0.format(sin.length), 'a recuperar', 'rojo'),
    k('Con deuda vencida', nf0.format(venc.length), 'ver cuenta cte.', 'amarillo'),
    k('Con pedido pendiente', nf0.format(ped.length), 'sin facturar', 'azul'),
    k('Anulados', nf0.format(data.anulados || 0), 'fuera del padrón', 'gris'));
  cuerpo.append(kp);

  // ----- mejores clientes -----
  const top4 = compraron.slice(0, 4);
  if (top4.length) {
    const t = el('div', 'carp-top'); t.append(el('h3', null, '★ Los 4 mejores clientes del día · volumen y facturación'));
    const g = el('div', 'carp-top-grid');
    top4.forEach((c, i) => {
      const d = el('button', 'carp-topc'); d.type = 'button';
      d.append(el('small', null, '★ ' + (i + 1)), el('b', null, c.razon), el('span', null, `${nf1.format(c.kg)} kg · ${(c.categorias || []).length} categ. · ${plata2(c.importe)}`));
      d.addEventListener('click', () => { carp.abierto = c.id; carp.filtro = 'todos'; carp.busca = ''; pintarCarpeta(); document.getElementById('cli-' + c.id)?.scrollIntoView({ block: 'center' }); });
      g.append(d);
    });
    t.append(g); cuerpo.append(t);
  }

  // ----- filtros y búsqueda -----
  const filtros = [['todos', 'Todos', cl.length], ['sin', 'No compraron', sin.length], ['venc', 'Con deuda vencida', venc.length], ['ped', 'Con pedido pendiente', ped.length], ['top', '★ Top 4', top4.length]];
  const barra = el('div', 'carp-filtros' + (carp.verFiltros ? ' abiertos' : ''));
  const chips = el('div', 'carp-chips');
  for (const [key, nom, n] of filtros) {
    const b = el('button', 'cc-chip' + (carp.filtro === key ? ' on' : ''), `${nom} · ${n}`); b.type = 'button';
    b.addEventListener('click', () => { carp.filtro = key; carp.verFiltros = false; pintarCarpeta(); }); chips.append(b);
  }
  const fila1 = el('div', 'carp-bus-fila');
  const bus = el('input', 'carp-bus'); bus.type = 'search'; bus.placeholder = 'Buscar cliente o N°'; bus.value = carp.busca;
  bus.addEventListener('input', () => { carp.busca = bus.value; pintarLista(); });
  const act = filtros.find(f => f[0] === carp.filtro);
  const fbtn = el('button', 'carp-fbtn' + (carp.filtro !== 'todos' ? ' on' : ''), carp.filtro !== 'todos' ? `Filtro: ${act[1]} · ${act[2]}` : 'Filtros'); fbtn.type = 'button';
  fbtn.addEventListener('click', () => { carp.verFiltros = !carp.verFiltros; barra.classList.toggle('abiertos', carp.verFiltros); });
  fila1.append(bus, fbtn); barra.append(fila1, chips); cuerpo.append(barra);
  // ubicación: ordenar por cercanía y ver el mapa
  const geo = el('div', 'carp-geo');
  const bCerca = el('button', 'btn carp-geo-b' + (carp.orden === 'cerca' ? ' on' : ''), carp.orden === 'cerca' ? '📍 Ordenados por cercanía · volver al volumen' : '📍 Ordenar por cercanía'); bCerca.type = 'button';
  const bMapa = el('button', 'btn ghost carp-geo-b' + (carp.mapa ? ' on' : ''), carp.mapa ? '🗺️ Ocultar mapa' : '🗺️ Ver mapa'); bMapa.type = 'button';
  const aviso = el('p', 'hint carp-geo-msg'); aviso.hidden = true;
  const falla = m => { aviso.textContent = m; aviso.hidden = false; };
  bCerca.addEventListener('click', async () => {
    if (carp.orden === 'cerca') { carp.orden = 'vol'; pintarCarpeta(); return; }
    bCerca.disabled = true; bCerca.textContent = 'Buscando tu ubicación…';
    try {
      await cargarGeo();
      if (geoError || !geoCli?.size) throw new Error('Todavía no están cargadas las coordenadas de los clientes. Avisá al administrador.');
      carp.pos = posVend = await ubicarVendedor(); carp.orden = 'cerca'; pintarCarpeta();
    } catch (e) { bCerca.disabled = false; bCerca.textContent = '📍 Ordenar por cercanía'; falla(e.message); }
  });
  bMapa.addEventListener('click', async () => {
    if (carp.mapa) { carp.mapa = false; pintarCarpeta(); return; }
    bMapa.disabled = true; bMapa.textContent = 'Abriendo el mapa…';
    try {
      await Promise.all([cargarGeo(), cargarLeaflet()]);
      if (geoError || !geoCli?.size) throw new Error('Todavía no están cargadas las coordenadas de los clientes. Avisá al administrador.');
      carp.mapa = true;
      if (!carp.pos) { try { carp.pos = posVend = await ubicarVendedor(); } catch { /* el mapa se ve igual, sin tu punto */ } }
      pintarCarpeta();
    } catch (e) { bMapa.disabled = false; bMapa.textContent = '🗺️ Ver mapa'; falla(e.message); }
  });
  geo.append(bCerca, bMapa); cuerpo.append(geo, aviso);
  if (carp.mapa) { const mp = el('div', 'carp-mapa'); mp.id = 'carpMapa'; cuerpo.append(mp); }
  cuerpo.append(el('p', 'hint carp-ley', `${cl.length} clientes ${carp.orden === 'cerca' ? 'del más cercano al más lejano (según tu ubicación)' : 'en orden de volumen'}. Tocá uno para abrir su sumario. ✓ compró en el mes · ✗ todavía no compró.`));
  const lista = el('div', 'carp-lista'); lista.id = 'carpLista'; cuerpo.append(lista);
  pintarLista();
}

function pintarLista() {
  const { data, universo } = carp, lista = $('#carpLista'); lista.replaceChildren();
  const q = carp.busca.trim().toLowerCase();
  const cl = (data.clientes || []).filter(c => {
    if (carp.filtro === 'sin' && c.compro) return false;
    if (carp.filtro === 'venc' && !(Number(c.vencido) > 0)) return false;
    if (carp.filtro === 'ped' && !c.pedido) return false;
    if (carp.filtro === 'top' && !carp.top.has(c.id)) return false;
    return !q || String(c.razon).toLowerCase().includes(q) || String(c.fantasia || '').toLowerCase().includes(q) || String(c.id).includes(q);
  });
  const dist = new Map();
  if (carp.pos && geoCli) for (const c of cl) { const g = geoDe(c.id); if (g) dist.set(c.id, kmEntre(carp.pos, g)); }
  if (carp.orden === 'cerca' && carp.pos) cl.sort((a, b) => (dist.has(a.id) ? dist.get(a.id) : 1e9) - (dist.has(b.id) ? dist.get(b.id) : 1e9));
  if (carp.mapa) dibujarMapa(cl, dist);
  if (!cl.length) { lista.append(el('p', 'hint', 'No hay clientes con ese filtro.')); return; }
  let n = 0;
  for (const c of cl) {
    n++;
    const w = el('div', 'carp-cli' + (carp.abierto === c.id ? ' abierto' : '')); w.id = 'cli-' + c.id;
    const fila = el('button', 'carp-fila'); fila.type = 'button';
    const nom = el('div', 'carp-nom'); nom.append(el('b', null, c.razon), el('small', null, `N° ${c.id}${c.fantasia && c.fantasia !== c.razon ? ' · ' + c.fantasia : ''}`));
    const comp = (c.categorias || []).filter(x => universo.includes(x)).length;
    fila.append(el('i', 'carp-mk ' + (c.compro ? 'si' : 'no'), carp.orden === 'cerca' ? String(n) : c.compro ? '✓' : '✗'), nom, el('span', 'carp-monto', c.compro ? plata2(c.importe) : '—'));
    const extra = el('div', 'carp-extra');
    extra.append(el('span', 'carp-cat', `${comp} de ${universo.length} categ.`));
    if (dist.has(c.id)) extra.append(el('span', 'carp-dist', distTxt(dist.get(c.id))));
    else if (carp.orden === 'cerca') extra.append(el('span', 'carp-dist sin', 'sin ubicación'));
    if (Number(c.vencido) > 0) extra.append(el('span', 'tag mal', 'deuda vencida'));
    if (c.pedido) extra.append(el('span', 'tag', 'pedido pendiente'));
    fila.append(extra);
    fila.addEventListener('click', () => { carp.abierto = carp.abierto === c.id ? null : c.id; carp.tab = 'sum'; pintarLista(); });
    w.append(fila);
    if (carp.abierto === c.id) w.append(detalleCliente(c, universo));
    lista.append(w);
  }
}

// Panel del cliente con pestañas: Sumario · Compras · Categorías · Pedidos · Cuenta cte.
function detalleCliente(c, universo) {
  const panel = el('div', 'carp-det');
  const barra = el('div', 'carp-tabs');
  for (const [k, n] of [['sum', 'Sumario'], ['comp', 'Compras'], ['cat', 'Categorías'], ['ped', 'Pedidos'], ['cc', 'Cuenta cte.']]) {
    const b = el('button', carp.tab === k ? 'on' : '', n); b.type = 'button';
    b.addEventListener('click', () => { carp.tab = k; pintarLista(); }); barra.append(b);
  }
  panel.append(barra);
  const cuerpo = el('div', 'carp-det-cuerpo'); panel.append(cuerpo);
  const compradas = new Set(c.categorias || []), faltan = universo.filter(u => !compradas.has(u));
  const tarj = (et, val, sub, cls) => { const d = el('div', 'carp-k2 ' + (cls || '')); d.append(el('small', null, et), el('b', null, val), el('span', null, sub || '')); return d; };
  const venc = Number(c.vencido) > 0;

  if (carp.tab === 'sum') {
    const g = el('div', 'carp-k2s');
    g.append(
      tarj('Compró en el mes', c.compro ? 'Sí' : 'No', c.compro ? `Última compra: ${fechaCorta(c.ultima)}` : 'A recuperar en la próxima visita', c.compro ? 'verde' : 'rojo'),
      tarj('Kilos del mes', `${nf1.format(c.kg)} kg`, `${plata2(c.importe)} facturados`, 'gris'),
      tarj('Categorías', `${universo.length - faltan.length} de ${universo.length}`, faltan.length ? `Le faltan ${faltan.length}` : 'Mix completo', faltan.length ? 'amarillo' : 'verde'),
      tarj('Pedido pendiente', c.pedido ? `${nf1.format(c.pedido.kg)} kg` : 'No', c.pedido ? `Entrega ${fechaCorta(c.pedido.entrega)}` : 'Sin pedidos sin facturar', c.pedido ? 'azul' : 'gris'),
      tarj('Deuda vencida', venc ? plata2(c.vencido) : 'No', venc ? `${c.antiguedad} días de atraso` : 'Al día', venc ? 'rojo' : 'verde'));
    cuerpo.append(g);
    const gl = geoDe(c.id);
    if (gl) { const ir = el('a', 'btn ghost carp-ir', '🧭 Cómo llegar'); ir.href = linkComoLlegar(gl); ir.target = '_blank'; ir.rel = 'noopener'; cuerpo.append(ir); }
    const rec = el('div', 'carp-rec'); rec.append(el('h4', null, 'PARA ESTA VISITA'));
    const li = [];
    if (!c.compro) li.push('Recuperar la compra del mes en esta visita.');
    if (faltan.length) li.push(`Ofrecer lo que todavía no compró: ${faltan.slice(0, 4).join(', ')}.`);
    if (c.pedido) li.push(`Tiene un pedido pendiente de facturar (${c.pedido.lineas} línea${c.pedido.lineas === 1 ? '' : 's'}, unos ${nf1.format(c.pedido.kg)} kg) con entrega ${fechaCorta(c.pedido.entrega)}: confirmarlo.`);
    if (venc) li.push(`Gestionar el cobro de ${plata2(c.vencido)} vencidos hace ${c.antiguedad} días.`);
    if (!li.length) li.push('Cliente al día y con el mix completo: mantener el ritmo de compra.');
    const ul = el('ul'); li.forEach(t => ul.append(el('li', null, t))); rec.append(ul); cuerpo.append(rec);
  } else if (carp.tab === 'comp') {
    if (!(c.compras || []).length) cuerpo.append(el('p', 'hint', 'Todavía no compró en este mes.'));
    for (const x of c.compras || []) { const f = el('div', 'carp-linea'); f.append(el('span', null, x.desc), el('small', null, x.cat || ''), el('b', null, `${nf1.format(x.bultos)} bultos`)); cuerpo.append(f); }
  } else if (carp.tab === 'cat') {
    cuerpo.append(el('p', 'hint', 'En verde, las categorías que compró este mes; en rojo, las que le faltan (de las más vendidas a las menos).'));
    const g = el('div', 'carp-cats');
    for (const u of universo) g.append(el('span', 'carp-cat-chip ' + (compradas.has(u) ? 'si' : 'no'), (compradas.has(u) ? '✓ ' : '✗ ') + u));
    cuerpo.append(g);
  } else if (carp.tab === 'ped') {
    cuerpo.append(el('p', c.pedido ? null : 'hint', c.pedido
      ? `Pedido sin facturar: ${c.pedido.lineas} línea${c.pedido.lineas === 1 ? '' : 's'}, unos ${nf1.format(c.pedido.kg)} kg estimados. Entrega prevista: ${fechaCorta(c.pedido.entrega)}.`
      : 'No tiene pedidos pendientes de facturar.'));
  } else if (c.saldo == null) {
    cuerpo.append(el('p', 'hint', 'Sin deuda registrada en el último Excel de cobranzas.'));
  } else {
    const g = el('div', 'carp-k2s');
    g.append(tarj('Saldo', plata2(c.saldo), Number(c.saldo) < 0 ? 'Saldo a favor' : 'Deuda total', Number(c.saldo) < 0 ? 'verde' : 'gris'),
      tarj('Vencido', plata2(c.vencido), venc ? `${c.antiguedad} días de atraso` : 'Al día', venc ? 'rojo' : 'verde'));
    cuerpo.append(g);
  }
  return panel;
}

// Mapa de la ruta: tu posición (punto azul) y los clientes numerados en el orden de la lista
function dibujarMapa(cl, dist) {
  const caja = document.getElementById('carpMapa'); if (!caja || !window.L) return;
  if (!carp.map) {
    carp.map = L.map(caja, { zoomControl: true, attributionControl: true }).setView([-31.42, -64.18], 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(carp.map);
    carp.capa = L.layerGroup().addTo(carp.map);
  }
  carp.capa.clearLayers();
  const pts = [];
  cl.forEach((c, i) => {
    const g = geoDe(c.id); if (!g) return;
    const ic = L.divIcon({ className: 'mk-wrap', html: `<span class="mk-pin ${c.compro ? 'si' : 'no'}">${i + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
    const pop = document.createElement('div');
    pop.append(el('b', null, c.razon), el('br'), el('small', null, `N° ${c.id}${dist.has(c.id) ? ' · ' + distTxt(dist.get(c.id)) : ''}`), el('br'));
    const a = el('a', null, 'Cómo llegar'); a.href = linkComoLlegar(g); a.target = '_blank'; a.rel = 'noopener'; pop.append(a);
    L.marker([g.lat, g.lng], { icon: ic }).bindPopup(pop).addTo(carp.capa); pts.push([g.lat, g.lng]);
  });
  if (carp.pos) { L.circleMarker([carp.pos.lat, carp.pos.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('Vos').addTo(carp.capa); pts.push([carp.pos.lat, carp.pos.lng]); }
  if (pts.length) carp.map.fitBounds(pts, { padding: [28, 28], maxZoom: 16 });
  setTimeout(() => carp.map && carp.map.invalidateSize(), 80);
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && carp) cerrarCarpeta(); });
document.addEventListener('click', e => { if (e.target.id === 'carpeta') cerrarCarpeta(); });
