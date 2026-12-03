'use strict';

/* ===== Gestor de puntos de venta (supervisor y jefes, dentro de Vendedores) ===== */

const PDV_CATS = ['Kiosco', 'Almacén', 'Autoservicio', 'Supermercado', 'Bar / Restaurante', 'Panadería', 'Carnicería', 'Farmacia', 'Petit distribuidor', 'Otros'];

// Productos cuyo precio se relevó en cada categoría (la competencia y los nuestros). Se completa con la lista que pase el equipo comercial.
const PDV_PRECIOS = {
  'Kiosco': [],
  'Almacén': [],
  'Autoservicio': [],
  'Supermercado': [],
  'Bar / Restaurante': [],
  'Panadería': [],
  'Carnicería': [],
  'Farmacia': [],
  'Petit distribuidor': [],
  'Otros': []
};

// Color de cada categoría (para que se note de un vistazo)
const PDV_COLOR = { 'Kiosco': '#d97706', 'Almacén': '#15803d', 'Autoservicio': '#1d4ed8', 'Supermercado': '#7e22ce', 'Bar / Restaurante': '#be185d', 'Panadería': '#92400e', 'Carnicería': '#b91c1c', 'Farmacia': '#0e7490', 'Petit distribuidor': '#334155', 'Otros': '#52525b' };
const PDV_MAX_MB = 50;

const pdv = { cats: null, cliente: null, pos: null, manual: new Map(), foto: null, media: [] };

function pdvCatDeChess(sub, canal) {
  const t = `${sub || ''} ${canal || ''}`.toUpperCase();
  if (/KIOSC/.test(t)) return t.includes('PETIT') ? 'Petit distribuidor' : 'Kiosco';
  if (/PETIT/.test(t)) return 'Petit distribuidor';
  if (/AUTOSERV|SELF/.test(t)) return 'Autoservicio';
  if (/SUPER/.test(t)) return 'Supermercado';
  if (/ALMAC/.test(t)) return 'Almacén';
  if (/FARM/.test(t)) return 'Farmacia';
  if (/PANAD/.test(t)) return 'Panadería';
  if (/CARNIC|POLLER/.test(t)) return 'Carnicería';
  if (/BAR|REST|ROTIS/.test(t)) return 'Bar / Restaurante';
  return 'Otros';
}

async function pdvCargarBase() {
  if (pdv.cats) return;
  const [cat, man] = await Promise.all([fetchAll('cliente_cat', 'n,canal,subcanal,calle,localidad,telefono', ['n']), fetchAll('pdv_categoria', 'n,categoria', ['n'])]);
  pdv.cats = new Map(cat.map(c => [c.n, c]));
  pdv.manual = new Map(man.map(m => [m.n, m.categoria]));
}
const pdvCategoria = n => pdv.manual.get(n) || pdvCatDeChess(pdv.cats.get(n)?.subcanal, pdv.cats.get(n)?.canal);

/* ---------- buscador ---------- */
function pdvBuscar() {
  const q = norm($('#pdvBus').value), caja = $('#pdvRes'); caja.replaceChildren();
  let lista = [];
  if (pdv.pos) {
    lista = clientes.map(c => ({ c, g: geoDe(c.n) })).filter(x => x.g).map(x => ({ ...x, km: kmEntre(pdv.pos, x.g) }))
      .filter(x => !q || x.c._n.includes(q) || String(x.c.n) === q).sort((a, b) => a.km - b.km).slice(0, 12);
  } else if (q) {
    lista = clientes.filter(c => c._n.includes(q) || String(c.n).startsWith(q)).slice(0, 12).map(c => ({ c, km: null }));
  } else { caja.append(el('p', 'hint', 'Buscá por nombre o número, o tocá "Cerca mío".')); return; }
  if (!lista.length) { caja.append(el('p', 'hint', 'No encontré puntos de venta.')); return; }
  for (const x of lista) {
    const b = el('button', 'pdv-op'); b.type = 'button';
    const cd = pdv.cats?.get(x.c.n);
    b.append(el('b', null, x.c.rs), el('small', null, `N° ${x.c.n}${x.c.nf && x.c.nf !== x.c.rs ? ' · ' + x.c.nf : ''}${cd?.localidad ? ' · ' + cd.localidad : ''}${x.km != null ? ' · ' + distTxt(x.km) : ''}`));
    b.addEventListener('click', () => pdvAbrir(x.c));
    caja.append(b);
  }
}

/* ---------- ficha y preguntas ---------- */
function pdvSiNo(nombre, valor, alCambiar) {
  const g = el('div', 'pdv-sn');
  for (const [v, t] of [[true, 'Sí'], [false, 'No']]) {
    const b = el('button', valor === v ? 'on' : '', t); b.type = 'button';
    b.addEventListener('click', () => { alCambiar(v); }); g.append(b);
  }
  g.setAttribute('aria-label', nombre);
  return g;
}

function pdvAbrir(c) {
  pdv.cliente = c; pdv.foto = null; pdv.media = [];
  pdv.estado = { categoria: pdvCategoria(c.n), situacion: '', pop: null, secundaria: null, primaria_ok: null, comentario: '', precios: {} };
  $('#pdvBuscador').hidden = true; $('#pdvFicha').hidden = false;
  pdvPintar();
}

function pdvPintar() {
  const c = pdv.cliente, e = pdv.estado, f = $('#pdvFicha'), cd = pdv.cats.get(c.n) || {};
  f.replaceChildren();
  const top = el('div', 'pdv-top');
  const cambiar = el('button', 'link', '‹ Elegir otro punto de venta'); cambiar.type = 'button';
  cambiar.addEventListener('click', () => { $('#pdvFicha').hidden = true; $('#pdvBuscador').hidden = false; pdv.cliente = null; });
  top.append(cambiar, el('h3', null, c.rs), el('p', 'hint', [`N° ${c.n}`, c.nf && c.nf !== c.rs ? c.nf : '', cd.calle, cd.localidad, cd.telefono].filter(Boolean).join(' · ')));
  f.append(top);

  // categoría
  const catBox = el('div', 'pdv-blq pdv-cat'); catBox.style.setProperty('--c', PDV_COLOR[e.categoria] || '#52525b');
  const catNom = el('div', 'pdv-cat-nom', e.categoria);
  catBox.append(el('small', 'pdv-cat-et', 'CATEGORÍA DEL PUNTO DE VENTA'), catNom);
  const sel = el('select'); for (const k of PDV_CATS) { const o = el('option', null, k); o.value = k; if (k === e.categoria) o.selected = true; sel.append(o); }
  const chess = pdvCatDeChess(cd.subcanal, cd.canal);
  catBox.append(sel, el('small', 'pdv-nota', `Chess lo tiene como: ${cd.subcanal || cd.canal || 'sin dato'}${pdv.manual.has(c.n) ? ' · corregido por el supervisor' : ''}`));
  const gcat = el('button', 'btn ghost', 'Guardar esta categoría'); gcat.type = 'button'; gcat.hidden = true;
  sel.addEventListener('change', () => { e.categoria = sel.value; catNom.textContent = e.categoria; catBox.style.setProperty('--c', PDV_COLOR[e.categoria] || '#52525b'); gcat.hidden = e.categoria === pdvCategoria(c.n); pdvPrecios(); pdvAuto(); });
  gcat.addEventListener('click', async () => {
    gcat.disabled = true;
    const { error } = await sb.from('pdv_categoria').upsert({ n: c.n, categoria: e.categoria, actualizado: new Date().toISOString() });
    gcat.disabled = false;
    if (error) { alert('No se pudo guardar: ' + error.message); return; }
    pdv.manual.set(c.n, e.categoria); gcat.hidden = true; catBox.querySelector('.pdv-nota').textContent = `Categoría corregida por el supervisor (Chess: ${chess}).`;
  });
  catBox.append(gcat); f.append(catBox);

  // situación
  const sit = el('div', 'pdv-blq'); sit.id = 'pdvSit'; f.append(sit);

  // POP
  const pop = el('div', 'pdv-blq'); pop.id = 'pdvPop'; f.append(pop);
  // precios
  const pre = el('div', 'pdv-blq'); pre.id = 'pdvPrecios'; f.append(pre);
  // autoservicio
  const au = el('div', 'pdv-blq'); au.id = 'pdvAuto'; f.append(au);

  const com = el('div', 'pdv-blq'); com.append(el('h4', null, 'Comentario'));
  const tc = el('textarea'); tc.rows = 2; tc.placeholder = 'Acuerdos, próximos pasos…'; tc.value = e.comentario; tc.addEventListener('input', () => { e.comentario = tc.value; });
  com.append(tc); f.append(com);

  const guardar = el('button', 'btn', 'Guardar gestión'); guardar.type = 'button'; guardar.id = 'pdvGuardar';
  const msg = el('p', 'msg', ''); msg.id = 'pdvMsg'; msg.setAttribute('role', 'status');
  guardar.addEventListener('click', pdvGuardar);
  f.append(guardar, msg, el('div', null)); const hist = el('div', 'pdv-hist'); hist.id = 'pdvHist'; f.append(hist);
  pdvSituacion(); pdvPop(); pdvPrecios(); pdvAuto(); pdvHistorial();
}

/* Situación actual: fotos y videos (cámara o galería) + nota opcional */
function pdvSituacion() {
  const e = pdv.estado, b = $('#pdvSit'); b.replaceChildren(el('h4', null, 'Situación actual del punto de venta'));
  b.append(el('small', 'pdv-nota', 'Sacá fotos o grabá videos del local (frente, góndola, exhibición, heladera…). También podés elegirlos de la galería. Videos cortos, hasta ' + PDV_MAX_MB + ' MB.'));
  const botones = el('div', 'pdv-media-bt');
  const mk = (txt, accept, capture, multiple) => {
    const lab = el('label', 'btn ghost pdv-mb'); const inp = el('input'); inp.type = 'file'; inp.accept = accept; inp.hidden = true;
    if (capture) inp.setAttribute('capture', 'environment'); if (multiple) inp.multiple = true;
    inp.addEventListener('change', async () => { await pdvAgregarMedia([...inp.files]); inp.value = ''; });
    lab.append(el('span', null, txt), inp); botones.append(lab);
  };
  mk('📷 Sacar foto', 'image/*', true, false); mk('🎥 Grabar video', 'video/*', true, false); mk('🖼️ Galería', 'image/*,video/*', false, true);
  b.append(botones);
  if (pdv.media.length) {
    const g = el('div', 'pdv-gal');
    pdv.media.forEach((m, k) => {
      const w = el('figure', 'pdv-mw');
      const v = el(m.tipo === 'video' ? 'video' : 'img', 'pdv-th'); v.src = m.url; if (m.tipo === 'video') { v.muted = true; v.preload = 'metadata'; v.setAttribute('playsinline', ''); v.controls = true; }
      const q = el('button', 'pdv-x', '✕'); q.type = 'button'; q.setAttribute('aria-label', 'Quitar'); q.addEventListener('click', () => { URL.revokeObjectURL(m.url); pdv.media.splice(k, 1); pdvSituacion(); });
      w.append(v, q); g.append(w);
    });
    b.append(g);
  }
  const ta = el('textarea'); ta.rows = 2; ta.placeholder = 'Nota (opcional): cómo está el local, rotación, qué se vio…'; ta.value = e.situacion;
  ta.addEventListener('input', () => { e.situacion = ta.value; }); b.append(ta);
}

async function pdvAgregarMedia(archivos) {
  for (const f of archivos) {
    const video = /^video\//.test(f.type), foto = /^image\//.test(f.type);
    if (!video && !foto) continue;
    if (video && f.size > PDV_MAX_MB * 1048576) { alert(`El video "${f.name}" pesa más de ${PDV_MAX_MB} MB. Grabá uno más corto.`); continue; }
    const blob = foto ? await pdvComprimir(f) : f;
    pdv.media.push({ tipo: video ? 'video' : 'foto', blob, url: URL.createObjectURL(blob), mime: blob.type || (video ? 'video/mp4' : 'image/jpeg') });
  }
  pdvSituacion();
}

function pdvPop() {
  const e = pdv.estado, b = $('#pdvPop'); b.replaceChildren(el('h4', null, '¿Tiene material POP?'));
  b.append(pdvSiNo('POP', e.pop, v => { e.pop = v; if (!v) pdv.foto = null; pdvPop(); }));
  if (e.pop) {
    const lab = el('label', 'pdv-foto');
    const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
    inp.addEventListener('change', async () => { if (inp.files[0]) { pdv.foto = await pdvComprimir(inp.files[0]); pdvPop(); } });
    lab.append(el('span', null, pdv.foto ? '📷 Cambiar foto' : '📷 Sacar o elegir foto'), inp); b.append(lab);
    if (pdv.foto) { const im = el('img', 'pdv-img'); im.src = URL.createObjectURL(pdv.foto); b.append(im); }
  }
}

function pdvBase64(blob) {
  return new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => mal(new Error('No se pudo leer la foto')); r.readAsDataURL(blob); });
}

function pdvComprimir(file) {
  return new Promise(ok => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1100 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); c.toBlob(b => ok(b || file), 'image/jpeg', 0.68);
    };
    img.onerror = () => ok(file); img.src = url;
  });
}

function pdvPrecios() {
  const e = pdv.estado, b = $('#pdvPrecios'); b.replaceChildren(el('h4', null, 'Precios de la competencia'));
  const items = PDV_PRECIOS[e.categoria] || [];
  if (!items.length) { b.append(el('small', 'pdv-nota', 'Todavía no se cargó la lista de productos a relevar para esta categoría.')); return; }
  b.append(el('small', 'pdv-nota', 'Completá los precios que puedas; los que no relevaste dejalos vacíos.'));
  for (const it of items) {
    const fila = el('label', 'pdv-pr'); fila.append(el('span', null, it));
    const i = el('input'); i.type = 'text'; i.inputMode = 'decimal'; i.placeholder = '$'; i.value = e.precios[it] || '';
    i.addEventListener('input', () => { e.precios[it] = i.value; }); fila.append(i); b.append(fila);
  }
}

function pdvAuto() {
  const e = pdv.estado, b = $('#pdvAuto'); b.replaceChildren(); b.hidden = e.categoria !== 'Autoservicio';
  if (b.hidden) { e.secundaria = null; e.primaria_ok = null; return; }
  b.append(el('h4', null, '¿Tiene secundaria con nuestros productos? *'));
  b.append(pdvSiNo('Secundaria', e.secundaria, v => { e.secundaria = v; pdvAuto(); }));
  b.append(el('h4', null, 'Verificá: ¿estamos en la exhibición primaria (góndola)? *'));
  b.append(pdvSiNo('Primaria', e.primaria_ok, v => { e.primaria_ok = v; pdvAuto(); }));
  if (e.primaria_ok === false) b.append(el('p', 'pdv-alerta', e.secundaria ? '⚠ Estamos solo en la secundaria: hay que pelear el lugar en la góndola primaria.' : '⚠ No estamos en la góndola primaria: hay que conseguir el lugar.'));
}

async function pdvGuardar() {
  const e = pdv.estado, c = pdv.cliente, msg = $('#pdvMsg'), btn = $('#pdvGuardar');
  if (e.categoria === 'Autoservicio' && (e.secundaria == null || e.primaria_ok == null)) { msg.className = 'msg err'; msg.textContent = e.secundaria == null ? 'Falta responder si tiene secundaria.' : 'Falta verificar si estamos en la góndola primaria.'; return; }
  if (e.pop === true && !pdv.foto) { msg.className = 'msg err'; msg.textContent = 'Tiene POP: falta la foto.'; return; }
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Guardando…';
  try {
    let ruta = null;
    if (e.pop && pdv.foto) {
      const b64 = await pdvBase64(pdv.foto);
      const r = await sb.from('pdv_fotos').insert({ n: c.n, foto: b64 }).select('id').single();
      if (r.error) throw new Error('No se pudo guardar la foto: ' + r.error.message);
      ruta = r.data.id;
    }
    const gid = crypto.randomUUID(), subidos = [];
    for (const [k, m] of pdv.media.entries()) {
      msg.textContent = `Subiendo archivo ${k + 1} de ${pdv.media.length}…`;
      const ext = m.tipo === 'video' ? (/quicktime/.test(m.mime) ? 'mov' : /webm/.test(m.mime) ? 'webm' : 'mp4') : 'jpg';
      const path = `${c.n}/${gid}-${k + 1}.${ext}`;
      const up = await sb.storage.from('pdv-fotos').upload(path, m.blob, { contentType: m.mime, upsert: false });
      if (up.error) throw new Error('No se pudo subir un archivo: ' + up.error.message);
      subidos.push({ gestion_id: gid, n: c.n, tipo: m.tipo, ruta: path, orden: k + 1 });
    }
    msg.textContent = 'Guardando…';
    const precios = { fijos: Object.entries(e.precios).filter(([, v]) => String(v).trim()).map(([producto, precio]) => ({ producto, precio })), otros: [] };
    const { error } = await sb.from('pdv_gestiones').insert({ id: gid, n: c.n, categoria: e.categoria, situacion: e.situacion || null, pop: e.pop, pop_foto: ruta, precios, secundaria: e.secundaria, primaria_ok: e.primaria_ok, comentario: e.comentario || null });
    if (error) throw new Error(error.message);
    if (subidos.length) { const r2 = await sb.from('pdv_media').insert(subidos); if (r2.error) throw new Error(r2.error.message); }
    msg.textContent = '✓ Gestión guardada.';
    pdv.estado = { categoria: e.categoria, situacion: '', pop: null, secundaria: null, primaria_ok: null, comentario: '', precios: {} }; pdv.foto = null; pdv.media = [];
    pdvPintar(); $('#pdvMsg').textContent = '✓ Gestión guardada.';
  } catch (err) { msg.className = 'msg err'; msg.textContent = /does not exist|schema cache/i.test(err.message) ? 'Todavía no está creada la tabla en la base. Avisá al administrador.' : err.message; }
  btn.disabled = false;
}

function pdvVerFoto(src) {
  const o = el('div', 'pdv-visor'); const im = el('img'); im.src = src; o.append(im, el('span', null, '✕'));
  o.addEventListener('click', () => { o.hidden = true; o.style.display = 'none'; }); document.body.append(o);
}

async function pdvHistorial() {
  const h = $('#pdvHist'); if (!h) return;
  const { data, error } = await sb.from('pdv_gestiones').select('*').eq('n', pdv.cliente.n).order('fecha', { ascending: false }).limit(30);
  if (error || !data?.length) return;
  const ids = data.map(g => g.pop_foto).filter(Boolean);
  let fotos = new Map();
  if (ids.length) {
    const f = await sb.from('pdv_fotos').select('id,foto').in('id', ids.slice(0, 12));
    fotos = new Map((f.data || []).map(x => [x.id, 'data:image/jpeg;base64,' + x.foto]));
  }
  h.append(el('h4', null, 'Gestiones anteriores'));
  for (const g of data.slice(0, 8)) {
    const d = el('div', 'pdv-g');
    d.append(el('b', null, new Date(g.fecha).toLocaleDateString('es-AR') + ' · ' + (g.categoria || '')));
    if (g.situacion) d.append(el('span', null, g.situacion));
    d.append(el('span', null, 'POP: ' + (g.pop == null ? '—' : g.pop ? 'sí' : 'no')));
    const pr = [...(g.precios?.fijos || []).map(x => `${x.producto} $${x.precio}`), ...(g.precios?.otros || []).map(x => `${x.prod || ''} ${x.marca || ''} $${x.precio || ''}`.trim())];
    if (pr.length) d.append(el('span', null, 'Precios: ' + pr.join(' · ')));
    if (g.secundaria != null) d.append(el('span', null, `Secundaria: ${g.secundaria ? 'sí' : 'no'}${g.secundaria ? ' · primaria: ' + (g.primaria_ok ? 'sí' : 'NO') : ''}`));
    if (g.comentario) d.append(el('span', null, g.comentario));
    h.append(d);
  }
  const md = await sb.from('pdv_media').select('gestion_id,tipo,ruta,orden').eq('n', pdv.cliente.n).order('orden');
  const fechaDe = new Map(data.map(g => [g.id, g.fecha]));
  const medios = (md.data || []).filter(m => fechaDe.has(m.gestion_id)).sort((a, b) => new Date(fechaDe.get(b.gestion_id)) - new Date(fechaDe.get(a.gestion_id)));
  if (medios.length) {
    const gal = el('div', 'pdv-blq'); gal.append(el('h4', null, 'Situación del punto de venta en visitas anteriores'));
    const fila = el('div', 'pdv-gal');
    for (const m of medios.slice(0, 24)) {
      const src = sb.storage.from('pdv-fotos').getPublicUrl(m.ruta).data.publicUrl, w = el('figure');
      if (m.tipo === 'video') { const v = el('video', 'pdv-th'); v.src = src; v.controls = true; v.preload = 'metadata'; v.setAttribute('playsinline', ''); w.append(v); }
      else { const im = el('img', 'pdv-th'); im.src = src; im.alt = 'Foto'; im.loading = 'lazy'; im.addEventListener('click', () => pdvVerFoto(src)); w.append(im); }
      w.append(el('figcaption', null, new Date(fechaDe.get(m.gestion_id)).toLocaleDateString('es-AR'))); fila.append(w);
    }
    gal.append(fila); h.append(gal);
  }
  const conFoto = data.filter(g => fotos.has(g.pop_foto));
  if (conFoto.length) {
    const gal = el('div', 'pdv-blq'); gal.append(el('h4', null, 'Fotos del punto de venta en visitas anteriores'));
    const fila = el('div', 'pdv-gal');
    for (const g of conFoto) {
      const src = fotos.get(g.pop_foto), w = el('figure'), im = el('img', 'pdv-th');
      im.src = src; im.alt = 'Foto POP'; im.addEventListener('click', () => pdvVerFoto(src));
      w.append(im, el('figcaption', null, new Date(g.fecha).toLocaleDateString('es-AR'))); fila.append(w);
    }
    gal.append(fila); h.append(gal);
  }
}

/* ---------- arranque ---------- */
function puedeVerPdv() { return !!perfilActual && esJefe; }
function menuPdv() { const b = $('#menuPdv'); if (b) b.hidden = !puedeVerPdv(); }
document.addEventListener('tabcambio', e => { if (e.detail === 'vend') menuPdv(); });
menuPdv();

let pdvIniciado = false;
async function pdvIniciar() {
  const msg = $('#pdvEstado'); msg.textContent = 'Cargando puntos de venta…';
  try {
    await Promise.all([pdvCargarBase(), cargarGeo()]);
    msg.textContent = pdv.cats.size ? '' : 'Todavía no se cargaron las categorías de Chess (se sincronizan solas cada media hora).';
  } catch (e) { msg.textContent = /does not exist|schema cache/i.test(e.message || '') ? 'Todavía no está creada la tabla en la base. Avisá al administrador.' : 'No se pudo cargar: ' + (e.message || e); return; }
  if (!pdvIniciado) {
    pdvIniciado = true;
    $('#pdvBus').addEventListener('input', () => pdvBuscar());
    $('#pdvCerca').addEventListener('click', async () => {
      const b = $('#pdvCerca');
      if (pdv.pos) { pdv.pos = null; b.textContent = '📍 Cerca mío'; pdvBuscar(); return; }
      b.disabled = true; b.textContent = 'Buscando tu ubicación…';
      try { pdv.pos = await ubicarVendedor(); b.textContent = '📍 Ordenado por cercanía · tocá para quitar'; }
      catch (e) { pdv.pos = null; b.textContent = '📍 Cerca mío'; $('#pdvEstado').textContent = e.message; }
      b.disabled = false; pdvBuscar();
    });
  }
  pdvBuscar();
}
document.querySelector('[data-sub="pdv"]')?.addEventListener('click', pdvIniciar);
