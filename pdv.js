'use strict';

/* ===== Gestor de puntos de venta (supervisor y jefes, dentro de Vendedores) ===== */

const PDV_CATS = ['Kiosco', 'Almacén', 'Autoservicio'];

// Productos cuyo precio se relevó en cada categoría (catálogo FitNut Nov 2026 + lista de Nestlé). Tipos de renglón:
//  { n, cod, f }              producto nuestro: cod = código SAP de la lista de Nestlé (compara con el precio sugerido), f = foto del catálogo (código Chess)
//  { n, opciones: [{n, cod, f}] }  producto nuestro con variantes: el supervisor elige cuál relevó
//  { n }                      competencia con producto fijo
//  { n, libre: 'texto' }      competencia: el supervisor escribe cuál relevó (marca / variedad)
const DG = [['Café au lait', '12574622', 490], ['Espresso', '12574631', 489], ['Americano', '12614098', 698], ['Espresso intenso', '12614285', 703], ['Café au lait skinny', '12614273', 696], ['Cappuccino', '12614215', 697], ['Cappuccino dulce de leche', '12614274', 713], ['Cortado', '12614288', 693], ['Lungo', '12614287', 694], ['Latte macchiato', '12614310', 695], ['Frappé', '12600119', 659], ['Espresso Milano', '13769105', 859], ['Chococino Galak', '12600159', 658], ['Chococino Kit Kat', '12595493', 677], ['Chococino Alpino', '12600175', 657], ['Chococino Frutilla', '12618526', 745], ['Chococino Nestlé', '13306198', 780]];
const P_NESQUIK = { n: 'Nesquik polvo 180g', cod: '12578443', f: 441 };
const P_KITKAT = { n: 'KitKat Milk', cod: '12342686', f: 461 };
const P_PURE = { n: 'Puré Maggi 125g', cod: '12571646', f: 204 };
const P_LECHERA = { n: 'La Lechera 400g', cod: '12554849', f: 146 };
const PDV_PRECIOS = {
  'Almacén': [
    P_NESQUIK,
    { n: 'Dolca frasco 100g', opciones: [{ n: 'Suave', cod: '12589756', f: 560 }, { n: 'Equilibrado', cod: '12589762', f: 564 }] },
    P_KITKAT, P_PURE, P_LECHERA,
    { n: 'La Serenísima 400g' },
    { n: 'Café Cabral', libre: '¿Qué café relevaste?' },
    { n: 'Café La Virginia', libre: '¿Qué café relevaste?' }
  ],
  'Kiosco': [
    { n: 'Tableta impulsiva 45g', opciones: [{ n: 'Nestlé chocolate con leche 45g', cod: '12603976', f: 741 }, { n: 'Crunch 45g', cod: '14022528', f: 845 }] },
    { n: 'Bananita Dolca 14g', cod: '12553686', f: 473 },
    P_KITKAT,
    { n: 'Nesquik RTD', opciones: [{ n: 'Regular 200ml', cod: '12594513', f: 567 }, { n: 'Menos azúcar 200ml', cod: '12595504', f: 803 }] },
    { n: 'Tableta impulsiva', libre: '¿Cuál relevaste? (marca y variedad)' },
    { n: 'Leche chocolatada', libre: '¿Cuál relevaste? (marca y variedad)' }
  ],
  'Autoservicio': [
    { n: 'Cápsulas Dolce Gusto', opciones: DG.map(x => ({ n: x[0], cod: x[1], f: x[2] })) },
    { n: 'Dolca doypack', opciones: [{ n: 'Suave 8x100g', cod: '12589613', f: 550 }, { n: 'Suave 12x160g', cod: '14510356', f: 851 }, { n: 'Equilibrado 12x160g', cod: '14510355', f: 850 }] },
    P_NESQUIK, P_KITKAT,
    { n: 'Garoto bombones 250g', cod: '12577174', f: 444 },
    P_PURE, P_LECHERA
  ]
};
// Un precio está "en precio" si queda entre el de oferta y el sugerido de la lista de Nestlé, con esta tolerancia.
const PDV_TOLERANCIA = 0.05;

const PDV_COLOR = { 'Kiosco': '#d97706', 'Almacén': '#15803d', 'Autoservicio': '#1d4ed8' };
const PDV_MAX_MB = 50;

const pdv = { pvp: new Map(), cats: null, cliente: null, pos: null, manual: new Map(), foto: null, media: [] };

function pdvCatDeChess(sub, canal) {
  const t = `${sub || ''} ${canal || ''}`.toUpperCase();
  if (/KIOSC/.test(t)) return 'Kiosco';
  if (/AUTOSERV|SELF|SUPER/.test(t)) return 'Autoservicio';
  return 'Almacén';
}

async function pdvCargarBase() {
  if (pdv.cats) return;
  if (!esJefe) { pdv.cats = new Map(); pdv.manual = new Map(); pdv.pvp = new Map(); return; }   // el vendedor solo contesta el relevamiento corto
  const [cat, man, pv] = await Promise.all([fetchAll('cliente_cat', 'n,canal,subcanal,calle,localidad,telefono', ['n']), fetchAll('pdv_categoria', 'n,categoria', ['n']), fetchAll('pvp_sugerido', 'codigo,ean,descripcion,sugerido,oferta', ['codigo']).catch(() => [])]);
  pdv.pvp = new Map(); for (const x of pv) { pdv.pvp.set(String(x.codigo), x); if (x.ean) pdv.pvp.set(String(x.ean), x); }
  pdv.cats = new Map(cat.map(c => [c.n, c]));
  pdv.manual = new Map(man.map(m => [m.n, m.categoria]));
}
const pdvCategoria = n => (PDV_CATS.includes(pdv.manual.get(n)) ? pdv.manual.get(n) : '') || pdvCatDeChess(pdv.cats.get(n)?.subcanal, pdv.cats.get(n)?.canal);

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
  pdv.estado = { categoria: pdvCategoria(c.n), situacion: '', afiche: null, liviano: null, pesado: null, secundaria: null, primaria_ok: null, comentario: '', precios: {}, extra: {} };
  $('#pdvBuscador').hidden = true; $('#pdvFicha').hidden = false;
  if (esJefe) { pdvPintar(); return; }
  pdvPintarVend();   // el vendedor ve la categoría que tiene el punto de venta (la trae la base, que él no puede leer directo)
  sb.rpc('pdv_cat_cliente', { p_n: c.n }).then(r => {
    if (pdv.cliente !== c || r.error || !r.data) return;
    const ok = PDV_CATS.includes(r.data.manual) ? r.data.manual : pdvCatDeChess(r.data.subcanal, r.data.canal);
    pdv.estado.categoria = ok; pdvPintarVend();
  });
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
  const afi = el('div', 'pdv-blq'); afi.id = 'pdvAfiche'; f.append(afi);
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
  pdvSituacion(); pdvAfiche(); pdvPop(); pdvPrecios(); pdvAuto(); pdvHistorial();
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
  mk('📷 Sacar foto', 'image/*', true, false); mk('🎥 Grabar video', 'video/*', true, false); mk('🖼️ Fotos de galería', 'image/*', false, true); mk('🎞️ Videos de galería', 'video/*', false, true);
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

function pdvAfiche() {
  const e = pdv.estado, b = $('#pdvAfiche'); b.replaceChildren(el('h4', null, '¿Tiene afiche en la puerta?'));
  b.append(pdvSiNo('Afiche en puerta', e.afiche, v => { e.afiche = v; pdvAfiche(); }));
}

function pdvPop() {
  const e = pdv.estado, b = $('#pdvPop'); b.replaceChildren(el('h4', null, 'Material POP'));
  b.append(el('small', 'pdv-nota', '¿Tiene POP liviano? (afiches, stickers, colgantes, cartelería chica)'));
  b.append(pdvSiNo('POP liviano', e.liviano, v => { e.liviano = v; if (!e.liviano && !e.pesado) pdv.foto = null; pdvPop(); }));
  b.append(el('small', 'pdv-nota', '¿Tiene POP pesado? (exhibidores, heladera, muebles, cartel luminoso)'));
  b.append(pdvSiNo('POP pesado', e.pesado, v => { e.pesado = v; if (!e.liviano && !e.pesado) pdv.foto = null; pdvPop(); }));
  if (e.liviano || e.pesado) {
    const lab = el('label', 'pdv-foto');
    const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*';   // sin capture: el celular ofrece cámara o galería
    inp.addEventListener('change', async () => { if (inp.files[0]) { pdv.foto = await pdvComprimir(inp.files[0]); pdvPop(); } });
    lab.append(el('span', null, pdv.foto ? '📷 Cambiar foto del POP' : '📷 Sacar o elegir foto del POP *'), inp); b.append(lab);
    if (pdv.foto) { const im = el('img', 'pdv-img'); im.src = URL.createObjectURL(pdv.foto); b.append(im); }
  }
}

function pdvBase64(blob) {
  return new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => mal(new Error('No se pudo leer la foto')); r.readAsDataURL(blob); });
}

async function pdvComprimir(file) {
  if (typeof esHeic === 'function' && esHeic(file)) { try { file = await heicAJpeg(file); } catch (e) { /* sigue con el original */ } }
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

// Precio sugerido (y de oferta) por unidad de un artículo de la lista de Nestlé, o null si no está cargado
function pdvPrecioLista(cod) {
  const x = pdv.pvp.get(String(cod)); if (!x || !(Number(x.sugerido) > 0)) return null;
  return { sug: Number(x.sugerido), ofe: Number(x.oferta) > 0 ? Number(x.oferta) : null };
}
const pdvNum = v => { const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? null : n; };
const pdvPlata = n => '$' + Math.round(n).toLocaleString('es-AR');
// Compara el precio relevado con el de la lista: 'barato' | 'en precio' | 'caro'
function pdvVeredicto(precio, ref) {
  if (!(precio > 0) || !ref) return null;
  const piso = Math.min(ref.sug, ref.ofe || ref.sug);
  return precio < piso * (1 - PDV_TOLERANCIA) ? 'barato' : precio > ref.sug * (1 + PDV_TOLERANCIA) ? 'caro' : 'en precio';
}

function pdvAmpliar(src) {
  const f = el('div', 'pdv-zoom'), im = el('img'); im.src = src; im.alt = '';
  f.append(im, el('span', null, '✕'));
  f.addEventListener('click', () => f.remove());
  document.body.append(f);
}

function pdvPrecios() {
  const e = pdv.estado, b = $('#pdvPrecios'); b.replaceChildren(el('h4', null, 'Relevamiento de precios'));
  const items = PDV_PRECIOS[e.categoria] || [];
  if (!items.length) { b.append(el('small', 'pdv-nota', 'Todavía no se cargó la lista de productos a relevar para esta categoría.')); return; }
  b.append(el('small', 'pdv-nota', 'Completá los precios que puedas; los que no relevaste dejalos vacíos. En los productos nuestros, la app te dice si está barato, en precio o caro.'));
  for (const it of items) {
    const propio = !!(it.cod || it.opciones), libre = !!it.libre;
    const fila = el('div', 'pdv-it' + (propio ? ' propio' : ''));
    const foto = el('img', 'pdv-pf'); foto.alt = ''; foto.hidden = true; foto.loading = 'lazy'; foto.addEventListener('click', () => pdvAmpliar(foto.src)); fila.append(foto);
    const cuerpo = el('div', 'pdv-ic');
    cuerpo.append(el('b', null, it.n));
    const ex = (e.extra[it.n] ??= { sel: '', det: '' });
    const nota = el('small', 'pdv-nota'), tag = el('em', 'pdv-ver');
    const inp = el('input'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.placeholder = '$ precio'; inp.value = e.precios[it.n] || '';
    const actual = () => (it.opciones ? it.opciones[Number(ex.sel)] : it);
    const pintar = () => {
      const o = actual(), ref = o && o.cod ? pdvPrecioLista(o.cod) : null;
      if (o && o.f) { foto.src = 'fotos-pdv/' + o.f + '.jpg'; foto.hidden = false; } else foto.hidden = true;
      const v = ref ? pdvVeredicto(pdvNum(inp.value), ref) : null;
      tag.textContent = v ? (v === 'barato' ? '⬇ Barato' : v === 'caro' ? '⬆ Caro' : '✅ En precio') : ''; tag.className = 'pdv-ver ' + (v ? v.replace(' ', '-') : '');
      nota.textContent = !o ? '' : !o.cod ? '' : ref ? `Lista Nestlé: sugerido ${pdvPlata(ref.sug)}${ref.ofe ? ' · oferta ' + pdvPlata(ref.ofe) : ''} por unidad.` : 'Este producto no está en la lista de Nestlé cargada: no se puede comparar.';
    };
    if (it.opciones) {
      const sel = el('select'); const o0 = el('option', null, '¿Cuál relevaste?'); o0.value = ''; sel.append(o0);
      it.opciones.forEach((o, k) => { const op = el('option', null, o.n); op.value = String(k); if (String(k) === ex.sel) op.selected = true; sel.append(op); });
      sel.addEventListener('change', () => { ex.sel = sel.value; inp.disabled = ex.sel === ''; pintar(); });
      cuerpo.append(sel); inp.disabled = ex.sel === '';
      if (ex.sel === '') { foto.src = 'fotos-pdv/' + it.opciones[0].f + '.jpg'; foto.hidden = false; }
    }
    if (libre) {
      const t = el('input'); t.type = 'text'; t.placeholder = it.libre; t.value = ex.det; t.addEventListener('input', () => { ex.det = t.value; }); cuerpo.append(t);
    }
    inp.addEventListener('input', () => { e.precios[it.n] = inp.value; pintar(); });
    const pr = el('div', 'pdv-pp'); pr.append(inp, tag); cuerpo.append(pr, nota); fila.append(cuerpo); b.append(fila);
    if (!it.opciones) pintar(); else if (ex.sel !== '') pintar();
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
  if ((e.liviano || e.pesado) && !pdv.foto) { msg.className = 'msg err'; msg.textContent = 'Tiene POP: falta la foto.'; return; }
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Guardando…';
  try {
    let ruta = null;
    if ((e.liviano || e.pesado) && pdv.foto) {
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
    const precios = { fijos: [], otros: [] };
    for (const it of PDV_PRECIOS[e.categoria] || []) {
      const precio = e.precios[it.n]; if (!String(precio || '').trim()) continue;
      const ex = e.extra[it.n] || {}, o = it.opciones ? it.opciones[Number(ex.sel)] : it;
      if (it.opciones && !o) continue;
      const fila = { producto: it.opciones ? `${it.n} · ${o.n}` : it.n, precio };
      if (it.libre) fila.detalle = ex.det || '';
      if (o && o.cod) { const ref = pdvPrecioLista(o.cod); Object.assign(fila, { propio: true, ref: ref ? ref.sug : null, ref_oferta: ref ? ref.ofe : null, veredicto: pdvVeredicto(pdvNum(precio), ref) }); }
      precios.fijos.push(fila);
    }
    const { error } = await sb.from('pdv_gestiones').insert({ id: gid, n: c.n, categoria: e.categoria, situacion: e.situacion || null, pop: (e.liviano == null && e.pesado == null) ? null : !!(e.liviano || e.pesado), pop_liviano: e.liviano, pop_pesado: e.pesado, afiche_puerta: e.afiche, pop_foto: ruta, precios, secundaria: e.secundaria, primaria_ok: e.primaria_ok, comentario: e.comentario || null });
    if (error) throw new Error(error.message);
    if (subidos.length) { const r2 = await sb.from('pdv_media').insert(subidos); if (r2.error) throw new Error(r2.error.message); }
    msg.textContent = '✓ Gestión guardada.';
    pdv.estado = { categoria: e.categoria, situacion: '', afiche: null, liviano: null, pesado: null, secundaria: null, primaria_ok: null, comentario: '', precios: {}, extra: {} }; pdv.foto = null; pdv.media = [];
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
    const sn = v => (v == null ? '—' : v ? 'sí' : 'no');
    d.append(el('span', null, `Afiche en puerta: ${sn(g.afiche_puerta)} · POP liviano: ${sn(g.pop_liviano)} · POP pesado: ${sn(g.pop_pesado)}`));
    const pr = [...(g.precios?.fijos || []).map(x => `${x.producto}${x.detalle ? ' (' + x.detalle + ')' : ''} $${x.precio}${x.veredicto ? ' (' + x.veredicto + ')' : ''}`), ...(g.precios?.otros || []).map(x => `${x.prod || ''} ${x.marca || ''} $${x.precio || ''}`.trim())];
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


/* ---------- Vendedor: relevamiento corto ---------- */
const PDV_MAX_FOTOS = 10;
function pdvPintarVend() {
  const c = pdv.cliente, e = pdv.estado, f = $('#pdvFicha'); f.replaceChildren();
  const top = el('div', 'pdv-top');
  const cambiar = el('button', 'link', '‹ Elegir otro punto de venta'); cambiar.type = 'button';
  cambiar.addEventListener('click', () => { $('#pdvFicha').hidden = true; $('#pdvBuscador').hidden = false; pdv.cliente = null; });
  top.append(cambiar, el('h3', null, c.rs), el('p', 'hint', `N° ${c.n}${c.nf && c.nf !== c.rs ? ' · ' + c.nf : ''}`)); f.append(top);
  const catBox = el('div', 'pdv-blq pdv-cat'); catBox.style.setProperty('--c', PDV_COLOR[e.categoria] || '#52525b');
  catBox.append(el('small', 'pdv-cat-et', 'CATEGORÍA DEL PUNTO DE VENTA'), el('div', 'pdv-cat-nom', e.categoria || 'Cargando…')); f.append(catBox);
  const auto = e.categoria === 'Autoservicio';
  const pregunta = (tit, clave, nota) => {
    const b = el('div', 'pdv-blq'); b.append(el('h4', null, tit)); if (nota) b.append(el('small', 'pdv-nota', nota));
    b.append(pdvSiNo(tit, e[clave], v => { e[clave] = v; pdvPintarVend(); })); f.append(b);
  };
  pregunta('¿Tiene afiche en la puerta? *', 'afiche');
  const pop = el('div', 'pdv-blq'); pop.append(el('h4', null, 'Material POP *'));
  pop.append(el('small', 'pdv-nota', '¿Tiene POP liviano? (afiches, stickers, colgantes, cartelería chica)'), pdvSiNo('POP liviano', e.liviano, v => { e.liviano = v; pdvPintarVend(); }));
  pop.append(el('small', 'pdv-nota', '¿Tiene POP pesado? (exhibidores, heladera, muebles, cartel luminoso)'), pdvSiNo('POP pesado', e.pesado, v => { e.pesado = v; pdvPintarVend(); }));
  f.append(pop);
  if (auto) pregunta('¿Tiene secundaria con nuestros productos? *', 'secundaria');
  if (auto) pregunta('Verificá: ¿estamos en la exhibición primaria (góndola)? *', 'primaria_ok');
  if (auto && e.primaria_ok === false) f.append(el('p', 'pdv-alerta', '⚠ No estamos en la góndola primaria: hay que conseguir el lugar.'));
  // fotos de ejecución final: una o varias
  const fb = el('div', 'pdv-blq'), hay = pdv.media.length; fb.append(el('h4', null, 'Fotos de ejecución final del punto de venta *'));
  fb.append(el('small', 'pdv-nota', `Podés cargar más de una (hasta ${PDV_MAX_FOTOS}).`));
  if (hay < PDV_MAX_FOTOS) {
    const lab = el('label', 'btn ghost pdv-mb'), inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.hidden = true;   // sin capture: cámara o galería
    inp.addEventListener('change', async () => {
      const elegidas = [...inp.files].filter(a => !a.type || /^image\//.test(a.type)); if (!elegidas.length) return;
      const lugar = PDV_MAX_FOTOS - pdv.media.length; inp.disabled = true;
      for (const a of elegidas.slice(0, lugar)) {
        let blob; try { blob = await pdvComprimir(a); } catch (err) { alert(`No se pudo leer la foto "${a.name}".`); continue; }
        if (pdv.cliente !== c) return;   // cambió de punto de venta mientras se preparaban
        pdv.media.push({ tipo: 'foto', blob, url: URL.createObjectURL(blob), mime: blob.type || 'image/jpeg' });
      }
      pdvPintarVend();
      if (elegidas.length > lugar) alert(`Se pueden cargar hasta ${PDV_MAX_FOTOS} fotos: quedaron las primeras.`);
    });
    lab.append(el('span', null, hay ? '📷 Agregar otra foto' : '📷 Sacar o elegir fotos'), inp); fb.append(lab);
  }
  if (hay) {
    const gal = el('div', 'pdv-gal');
    pdv.media.forEach((m, k) => {
      const w = el('figure', 'pdv-mw'), im = el('img', 'pdv-th'), q = el('button', 'pdv-x', '✕'); im.src = m.url; im.alt = `Foto ${k + 1}`; im.addEventListener('click', () => pdvVerFoto(m.url));
      q.type = 'button'; q.setAttribute('aria-label', `Quitar foto ${k + 1}`); q.addEventListener('click', () => { URL.revokeObjectURL(m.url); pdv.media.splice(pdv.media.indexOf(m), 1); pdvPintarVend(); });
      w.append(im, q); gal.append(w);
    });
    fb.append(el('small', 'pdv-nota', `${hay} foto${hay === 1 ? '' : 's'} para guardar`), gal);
  }
  f.append(fb);
  const g = el('button', 'btn', 'Guardar'); g.type = 'button'; g.id = 'pdvGuardar';
  const msg = el('p', 'msg', ''); msg.id = 'pdvMsg'; msg.setAttribute('role', 'status');
  g.addEventListener('click', pdvGuardarVend); f.append(g, msg);
}

async function pdvGuardarVend() {
  const e = pdv.estado, c = pdv.cliente, msg = $('#pdvMsg'), btn = $('#pdvGuardar');
  const auto = e.categoria === 'Autoservicio';
  const falta = !e.categoria ? 'la categoría (esperá un segundo y probá de nuevo)' : e.afiche == null ? 'el afiche en la puerta' : (e.liviano == null || e.pesado == null) ? 'el material POP' : auto && e.secundaria == null ? 'la secundaria' : auto && e.primaria_ok == null ? 'la exhibición primaria' : !pdv.media.length ? 'al menos una foto de ejecución final' : '';
  if (falta) { msg.className = 'msg err'; msg.textContent = 'Falta completar: ' + falta + '.'; return; }
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Guardando…';
  try {
    const gid = crypto.randomUUID(), fotos = [...pdv.media], subidas = [];
    for (const [k, m] of fotos.entries()) {
      if (fotos.length > 1) msg.textContent = `Subiendo foto ${k + 1} de ${fotos.length}…`;
      const path = `${c.n}/${gid}-${k + 1}.jpg`, up = await sb.storage.from('pdv-fotos').upload(path, m.blob, { contentType: m.mime, upsert: false });
      if (up.error) throw new Error(`No se pudo subir la foto ${k + 1}: ${up.error.message}`);
      subidas.push({ gestion_id: gid, n: c.n, tipo: 'foto', ruta: path, orden: k + 1 });
    }
    msg.textContent = 'Guardando…';
    const r = await sb.from('pdv_gestiones').insert({ id: gid, n: c.n, categoria: e.categoria, afiche_puerta: e.afiche, pop_liviano: e.liviano, pop_pesado: e.pesado, pop: !!(e.liviano || e.pesado), secundaria: auto ? e.secundaria : null, primaria_ok: auto ? e.primaria_ok : null });
    if (r.error) throw new Error(r.error.message);
    const r2 = await sb.from('pdv_media').insert(subidas);
    if (r2.error) throw new Error(r2.error.message);
    pdv.estado = { categoria: e.categoria, situacion: '', afiche: null, liviano: null, pesado: null, secundaria: null, primaria_ok: null, comentario: '', precios: {}, extra: {} }; pdv.media = [];
    pdvPintarVend(); $('#pdvMsg').textContent = fotos.length > 1 ? `✓ Guardado. Las ${fotos.length} fotos ya están en el repositorio del mes.` : '✓ Guardado. La foto ya está en el repositorio del mes.';
    pdvRepositorio();
  } catch (err) { msg.className = 'msg err'; msg.textContent = /does not exist|schema cache|row-level security/i.test(err.message) ? 'No se pudo guardar (permisos). Avisá al administrador.' : err.message; btn.disabled = false; }
}

/* ---------- Repositorio de fotos del mes (abajo del buscador) ---------- */
const pdvMesIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
async function pdvRepositorio() {
  const sec = $('#pdvRepo'); if (!sec) return;
  const mes = $('#pdvRepoMes'), lista = $('#pdvRepoLista'), est = $('#pdvRepoEstado');
  if (!mes.value) mes.value = pdvMesIso();
  est.textContent = 'Cargando…'; lista.replaceChildren();
  const q = await sb.rpc('pdv_repositorio', { p_mes: mes.value + '-01' });
  if (q.error) { est.textContent = /does not exist|schema cache/i.test(q.error.message) ? 'Todavía no está creado el repositorio. Avisá al administrador.' : msgErr(q.error); return; }
  const filas = q.data || [];
  est.textContent = filas.length ? `${filas.length} ${filas.length === 1 ? 'archivo' : 'archivos'} en el mes.` : 'No hay fotos cargadas en este mes.';
  // Agrupado por día (el más nuevo primero): cada foto es una tarjeta con la imagen arriba y los datos abajo
  const dia = m => String(m.fecha).slice(0, 10), grupos = new Map();
  for (const m of [...filas].sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)))) { if (!grupos.has(dia(m))) grupos.set(dia(m), []); grupos.get(dia(m)).push(m); }
  for (const [d, ms] of grupos) {
    const f = new Date(d + 'T12:00:00'), tit = f.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    const cab = el('h4', 'pdv-repo-dia', tit.charAt(0).toUpperCase() + tit.slice(1)); cab.append(el('small', null, `${ms.length} ${ms.length === 1 ? 'archivo' : 'archivos'}`));
    const grid = el('div', 'pdv-repo-grid'); lista.append(cab, grid);
    for (const m of ms) {
      const src = sb.storage.from('pdv-fotos').getPublicUrl(m.ruta).data.publicUrl, card = el('figure', 'pdv-card'), marco = el('div', 'pdv-card-img');
      if (m.tipo === 'video') { const v = el('video', 'pdv-th'); v.src = src; v.controls = true; v.preload = 'metadata'; v.setAttribute('playsinline', ''); marco.append(v, el('span', 'pdv-card-tag', '🎥 Video')); }
      else { const im = el('img', 'pdv-th'); im.src = src; im.alt = 'Foto de ' + (m.cliente || 'punto de venta'); im.loading = 'lazy'; im.addEventListener('click', () => pdvVerFoto(src)); marco.append(im); }
      const info = el('figcaption', 'pdv-card-info');
      info.append(el('b', null, clienteN(m.n, m.cliente)));
      const fila = el('div', 'pdv-card-meta');
      if (m.categoria) fila.append(el('span', 'pdv-chip', m.categoria));
      if (m.cargo) fila.append(el('span', 'pdv-card-quien', '👤 ' + pdvQuien(m.cargo)));
      info.append(fila); card.append(marco, info); grid.append(card);
    }
  }
}

/* ---------- arranque ---------- */
function puedeVerPdv() { return !!perfilActual; }
function menuPdv() { const b = $('#menuPdv'); if (b) b.hidden = !puedeVerPdv(); }
document.addEventListener('tabcambio', e => { if (e.detail === 'vend') menuPdv(); });
menuPdv();

let pdvIniciado = false;
async function pdvIniciar() {
  const msg = $('#pdvEstado'); msg.textContent = 'Cargando puntos de venta…';
  try {
    await Promise.all([pdvCargarBase(), cargarGeo()]);
    msg.textContent = (pdv.cats.size || !esJefe) ? '' : 'Todavía no se cargaron las categorías de Chess (se sincronizan solas cada media hora).';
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
  pdvBuscar(); $('#pdvRepoMes').value = pdvMesIso(); pdvRepositorio();
}
document.querySelector('[data-sub="pdv"]')?.addEventListener('click', pdvIniciar);

$('#pdvRepoMes')?.addEventListener('change', pdvRepositorio);

// Las cuentas viejas se llaman "Vendedor05": se muestra el nombre del vendedor
function pdvQuien(n) { const q = /^vendedor\s*0*(\d+)$/i.exec(String(n || '').trim()), v = q && typeof mat !== 'undefined' && mat.vendedores.find(x => x.id === Number(q[1])); return v ? v.nombre_mostrar : n; }
