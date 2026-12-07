/* Matinal / vespertina: Mati la arma (temas, archivos, notas) y cada vendedor la sigue con sus propios datos. */
const MAT_LOGISTICA = 'https://ruteando.advantageconsultora.com/vendedores.html';
const MAT_TEMAS = [
  { k: 'avance', ico: '📈', n: 'Avance de objetivos', ob: true },
  { k: 'pedidos', ico: '🧾', n: 'Pedidos cargados el día anterior', ob: true },
  { k: 'entregas', ico: '🚚', n: 'Pedidos entregados y no entregados del día anterior', ob: true },
  { k: 'ruta', ico: '🗺️', n: 'Análisis de la ruta del día', ob: true },
  { k: 'ejecucion', ico: '📸', n: 'Ejecución', ayuda: 'Fotos para revisar, cómo gestionar las ejecuciones y en qué hacer foco.', archivos: true, texto: true },
  { k: 'stock', ico: '📦', n: 'Stock', ayuda: 'Productos con muchos días de stock que hay que salir a vender y los de pocos días, para cuidar la venta.', archivos: true, texto: true },
  { k: 'altas', ico: '🆕', n: 'Análisis de altas', ayuda: 'Clientes dados de alta en el plazo elegido y cuántos ya compraron, de cada vendedor.', meses: true },
  { k: 'concursos', ico: '🏆', n: 'Concursos', ayuda: 'La información que va a aparecer en la reunión.', archivos: true, texto: true }
];
const matTema = k => MAT_TEMAS.find(t => t.k === k);
const mat = { lista: [], actual: null, archivos: [], notas: [], vendedores: [], vend: null, editando: false, urls: {} };

const matFecha = s => new Date(s + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const matAyer = f => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - 1); return iso(d); };
const matPlata = n => '$' + Math.round(n || 0).toLocaleString('es-AR');
const matNombreVend = id => (mat.vendedores.find(v => v.id === id) || {}).nombre_mostrar || ('Vendedor ' + id);

async function cargarMatinal() {
  const est = $('#matEstado'); est.textContent = '';
  if (!sb || !perfilActual) { est.textContent = 'Ingresá con tu usuario para ver la matinal.'; return; }
  const [m, v] = await Promise.all([
    sb.from('matinales').select('*').order('fecha', { ascending: false }).order('creada_en', { ascending: false }).limit(20),
    sb.from('vendedores_config').select('id,nombre_mostrar').eq('en_tablero', true).order('orden')
  ]);
  if (m.error) { est.textContent = msgErr(m.error); return; }
  mat.lista = m.data || []; mat.vendedores = (v.data || []).filter(x => !/supervisor/i.test(x.nombre_mostrar));
  if (!mat.vend) mat.vend = esJefe ? (mat.vendedores[0]?.id ?? null) : perfilActual.idVendedor;
  if (!mat.actual || !mat.lista.find(x => x.id === mat.actual.id)) mat.actual = mat.lista.find(x => x.estado === 'activa') || (esJefe ? null : mat.lista[0]) || null;
  else mat.actual = mat.lista.find(x => x.id === mat.actual.id);
  await matRender();
}

async function matRender() {
  const cont = $('#matCont'); cont.replaceChildren();
  if (esJefe) cont.append(matPanelJefe());
  if (!mat.actual) { if (!esJefe) cont.append(el('p', 'hint', 'Todavía no hay una matinal activa. Cuando se autorice la vas a ver acá.')); return; }
  if (mat.editando && esJefe) { cont.append(await matEditor()); return; }
  cont.append(await matReunion());
}

/* ---------- Mati: crear y elegir ---------- */
function matPanelJefe() {
  const caja = el('div', 'mat-jefe');
  const izq = el('section', 'card mat-crear');
  izq.append(el('h3', null, 'Nueva reunión'), el('p', 'hint', 'Elegí si es matinal o vespertina y para qué día. Después elegís los temas.'));
  const fila = el('div', 'mat-form');
  const tipo = el('select'); for (const [v, t] of [['matinal', 'Matinal'], ['vespertina', 'Vespertina']]) { const o = el('option', null, t); o.value = v; tipo.append(o); }
  const fecha = el('input'); fecha.type = 'date'; fecha.value = iso(new Date());
  const crear = el('button', 'btn', 'Crear reunión'); crear.type = 'button';
  crear.addEventListener('click', async () => {
    crear.disabled = true;
    const temas = MAT_TEMAS.map(t => ({ k: t.k, on: !!t.ob, txt: '', meses: 3 }));
    const { data, error } = await sb.from('matinales').insert({ tipo: tipo.value, fecha: fecha.value, temas }).select().single();
    crear.disabled = false;
    if (error) { alert(msgErr(error)); return; }
    mat.actual = data; mat.editando = true; await cargarMatinal();
  });
  const lt = el('label', null, 'Tipo'), lf = el('label', null, 'Fecha'); lt.append(tipo); lf.append(fecha);
  fila.append(lt, lf, crear); izq.append(fila); caja.append(izq);
  if (mat.lista.length) {
    const der = el('section', 'card mat-hist'); der.append(el('h3', null, 'Reuniones'));
    const ul = el('div', 'mat-lista');
    for (const m of mat.lista) {
      const b = el('button', 'mat-it' + (mat.actual && mat.actual.id === m.id ? ' on' : ''));
      b.type = 'button';
      b.append(el('b', null, (m.tipo === 'matinal' ? 'Matinal ' : 'Vespertina ') + matFecha(m.fecha)), el('span', 'mat-est ' + m.estado, { borrador: 'Borrador', activa: 'Activa', cerrada: 'Cerrada' }[m.estado]));
      b.addEventListener('click', () => { mat.actual = m; mat.editando = m.estado === 'borrador'; matRender(); });
      ul.append(b);
    }
    der.append(ul); caja.append(der);
  }
  return caja;
}

/* ---------- Mati: editor de temas, archivos y autorización ---------- */
async function matEditor() {
  const m = mat.actual, caja = el('section', 'card mat-ed');
  const { data: arch } = await sb.from('matinal_archivos').select('*').eq('matinal_id', m.id).order('subido_en');
  mat.archivos = arch || [];
  caja.append(el('h3', null, (m.tipo === 'matinal' ? 'Matinal ' : 'Vespertina ') + matFecha(m.fecha)));
  caja.append(el('p', 'hint', 'Los temas obligatorios ya están incluidos. Activá los opcionales que quieras tratar. Los vendedores la ven recién cuando la autorices.'));
  const gOb = el('div', 'mat-grid'), gOp = el('div', 'mat-grid');
  caja.append(el('h4', 'mat-sec', 'Obligatorios'), gOb, el('h4', 'mat-sec', 'Opcionales'), gOp);
  const temas = MAT_TEMAS.map(t => ({ ...(m.temas.find(x => x.k === t.k) || { k: t.k, on: !!t.ob, txt: '', meses: 3 }) }));
  const refs = {};
  for (const t of MAT_TEMAS) {
    const e = temas.find(x => x.k === t.k), box = el('div', 'mat-tema' + (t.ob ? ' ob' : ''));
    const lab = el('label', 'mat-chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = e.on || !!t.ob; cb.disabled = !!t.ob;
    lab.append(el('span', 'mat-ico', t.ico), el('b', null, t.n));
    if (t.ob) lab.append(el('em', 'mat-ob', 'Incluido')); else { const sw = el('span', 'mat-sw'); lab.append(cb, sw); }
    box.append(lab);
    const det = el('div', 'mat-det'); det.hidden = !cb.checked || !!t.ob; box.classList.toggle('on', cb.checked);
    cb.addEventListener('change', () => { det.hidden = !cb.checked; box.classList.toggle('on', cb.checked); });
    if (t.ayuda) det.append(el('small', 'hint', t.ayuda));
    let tx = null, me = null;
    if (t.texto) { tx = el('textarea'); tx.rows = 3; tx.placeholder = 'Lo que querés decir o mostrar en este tema'; tx.value = e.txt || ''; det.append(tx); }
    if (t.meses) { me = el('input'); me.type = 'number'; me.min = 1; me.max = 12; me.value = e.meses || 3; const l = el('label', null, 'Plazo en meses: '); l.append(me); det.append(l); }
    if (t.archivos) det.append(matArchivosBox(t.k));
    box.append(det); (t.ob ? gOb : gOp).append(box);
    refs[t.k] = { cb, tx, me };
  }
  const bees = el('div', 'mat-tema on mat-bees'), cabB = el('div', 'mat-chk');
  cabB.append(el('span', 'mat-ico', '📊'), el('b', null, 'Archivos de Bees para el análisis'));
  bees.append(cabB, el('small', 'hint', 'Descargá los archivos de Bees y subilos acá.'), matArchivosBox('bees'));
  caja.append(el('h4', 'mat-sec', 'Archivos'), bees);
  const recoger = () => MAT_TEMAS.map(t => ({ k: t.k, on: t.ob || refs[t.k].cb.checked, txt: refs[t.k].tx ? refs[t.k].tx.value : '', meses: refs[t.k].me ? Number(refs[t.k].me.value) || 3 : 3 }));
  const fila = el('div', 'mat-fila');
  const g = el('button', 'btn sec', 'Guardar'), a = el('button', 'btn', m.estado === 'activa' ? 'Guardar cambios' : 'Autorizar y activar');
  const x = el('button', 'btn sec', 'Volver'); g.type = a.type = x.type = 'button';
  const guardar = async estado => {
    const cambios = { temas: recoger() }; if (estado) { cambios.estado = estado; if (estado === 'activa' && m.estado !== 'activa') cambios.activada_en = new Date().toISOString(); }
    const { error } = await sb.from('matinales').update(cambios).eq('id', m.id);
    if (error) { alert(msgErr(error)); return false; } return true;
  };
  g.addEventListener('click', async () => { if (await guardar()) { mat.editando = false; await cargarMatinal(); } });
  a.addEventListener('click', async () => { if (await guardar('activa')) { mat.editando = false; await cargarMatinal(); } });
  x.addEventListener('click', () => { mat.editando = false; matRender(); });
  fila.append(g, a, x); caja.append(fila);
  return caja;
}

function matArchivosBox(tema) {
  const caja = el('div', 'mat-arch'), lista = el('div', 'mat-arch-l');
  const pintar = () => {
    lista.replaceChildren();
    for (const f of mat.archivos.filter(x => x.tema === tema)) {
      const r = el('div', 'mat-arch-it'), b = el('button', 'link', '✕ Quitar'); b.type = 'button';
      b.addEventListener('click', async () => {
        await sb.storage.from('matinal').remove([f.ruta]); await sb.from('matinal_archivos').delete().eq('id', f.id);
        mat.archivos = mat.archivos.filter(y => y.id !== f.id); pintar();
      });
      r.append(el('span', null, f.nombre), b); lista.append(r);
    }
  };
  const inp = el('input'); inp.type = 'file'; inp.multiple = true;
  if (tema === 'ejecucion') inp.accept = 'image/*,video/*';
  inp.addEventListener('change', async () => {
    for (const f of inp.files) {
      if (f.size > 50 * 1024 * 1024) { alert(f.name + ' pesa más de 50 MB.'); continue; }
      const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, ''), ruta = `${mat.actual.id}/${tema}-${crypto.randomUUID()}.${ext}`;
      const up = await sb.storage.from('matinal').upload(ruta, f, { contentType: f.type || 'application/octet-stream' });
      if (up.error) { alert(up.error.message); continue; }
      const { data, error } = await sb.from('matinal_archivos').insert({ matinal_id: mat.actual.id, tema, nombre: f.name, ruta, mime: f.type }).select().single();
      if (!error) mat.archivos.push(data);
    }
    inp.value = ''; pintar();
  });
  caja.append(inp, lista); pintar(); return caja;
}

/* ---------- La reunión (vendedor y Mati) ---------- */
async function matReunion() {
  const m = mat.actual, caja = el('div', 'mat-reu');
  const cab = el('section', 'card mat-cab');
  cab.append(el('h2', null, (m.tipo === 'matinal' ? 'Matinal' : 'Vespertina') + ' · ' + matFecha(m.fecha)));
  if (esJefe) {
    const fila = el('div', 'mat-fila'), sel = el('select');
    for (const v of mat.vendedores) { const o = el('option', null, v.nombre_mostrar); o.value = v.id; if (v.id === mat.vend) o.selected = true; sel.append(o); }
    sel.addEventListener('change', () => { mat.vend = Number(sel.value); matRender(); });
    const l = el('label', null, 'Ver los datos de: '); l.append(sel); fila.append(l);
    const ed = el('button', 'btn sec', 'Editar temas'); ed.type = 'button'; ed.addEventListener('click', () => { mat.editando = true; matRender(); });
    fila.append(ed);
    if (m.estado === 'activa') { const c = el('button', 'btn sec', 'Cerrar matinal'); c.type = 'button'; c.addEventListener('click', async () => { await sb.from('matinales').update({ estado: 'cerrada' }).eq('id', m.id); await cargarMatinal(); }); fila.append(c); }
    if (m.estado === 'borrador') cab.append(el('p', 'hint', 'Está en borrador: los vendedores todavía no la ven.'));
    cab.append(fila);
  } else cab.append(el('p', 'hint', 'Tus datos de la reunión. Seguila con Mati.'));
  caja.append(cab);

  const ayer = matAyer(m.fecha);
  let datos = null, err = '';
  if (mat.vend) {
    const r = await sb.rpc('matinal_datos', { p_vendedor: mat.vend, p_dia: ayer, p_fecha: m.fecha, p_meses: (m.temas.find(t => t.k === 'altas') || {}).meses || 3 });
    if (r.error) err = msgErr(r.error); else datos = r.data;
  } else err = 'Tu usuario no tiene un vendedor asignado: pedile a Mati que lo vincule.';
  const [arch, nts] = await Promise.all([
    sb.from('matinal_archivos').select('*').eq('matinal_id', m.id).order('subido_en'),
    esJefe ? sb.from('matinal_notas').select('*').eq('matinal_id', m.id).order('creada_en') : Promise.resolve({ data: [] })
  ]);
  mat.archivos = arch.data || []; mat.notas = nts.data || [];
  await matFirmar();

  for (const t of MAT_TEMAS) {
    const e = m.temas.find(x => x.k === t.k);
    if (!t.ob && !(e && e.on)) continue;
    const card = el('section', 'card mat-card'); card.append(el('h3', null, t.n));
    if (err && ['pedidos', 'entregas', 'ruta', 'altas'].includes(t.k)) card.append(el('p', 'hint', err));
    else matCuerpo(card, t, e || {}, datos, ayer);
    if (esJefe) card.append(matNotaBox(t.k));
    caja.append(card);
  }
  if (esJefe) {
    const bees = mat.archivos.filter(a => a.tema === 'bees');
    if (bees.length) { const c = el('section', 'card'); c.append(el('h3', null, 'Archivos de Bees')); c.append(matArchivosLinks(bees)); caja.append(c); }
    caja.append(matPendientes());
  }
  return caja;
}

async function matFirmar() {
  const rutas = mat.archivos.map(a => a.ruta); if (!rutas.length) return;
  const { data } = await sb.storage.from('matinal').createSignedUrls(rutas, 3600);
  for (const d of data || []) if (d.signedUrl) mat.urls[d.path] = d.signedUrl;
}

function matArchivosLinks(lista) {
  const g = el('div', 'mat-galeria');
  for (const a of lista) {
    const u = mat.urls[a.ruta]; if (!u) continue;
    if ((a.mime || '').startsWith('image/')) { const im = el('img'); im.src = u; im.alt = a.nombre; im.loading = 'lazy'; im.addEventListener('click', () => pdvAmpliar(u)); g.append(im); }
    else if ((a.mime || '').startsWith('video/')) { const v = el('video'); v.src = u; v.controls = true; v.preload = 'metadata'; g.append(v); }
    else { const l = el('a', 'mat-doc', '📄 ' + a.nombre); l.href = u; l.target = '_blank'; l.rel = 'noopener noreferrer'; g.append(l); }
  }
  return g;
}

function matTabla(cols, filas) {
  const t = el('table', 'mat-tabla'), h = el('tr');
  for (const c of cols) h.append(el('th', null, c));
  t.append(h);
  for (const f of filas) { const r = el('tr'); for (const c of f) r.append(el('td', null, String(c ?? ''))); t.append(r); }
  const w = el('div', 'mat-scroll'); w.append(t); return w;
}

function matCuerpo(card, t, e, d, ayer) {
  if (t.k === 'avance') {
    card.append(el('p', 'hint', 'Cómo venís en el mes: bultos, kilos y clientes contra el objetivo.'));
    const b = el('button', 'btn', 'Ver el avance en Resumen'); b.type = 'button'; b.addEventListener('click', () => irA('res')); card.append(b);
  } else if (t.k === 'pedidos' && d) {
    const tot = d.pedidos.reduce((s, x) => s + Number(x.importe || 0), 0);
    card.append(el('p', 'hint', `Pedidos cargados el ${matFecha(ayer)}${d.pedidos.length ? ` · ${d.pedidos.length} pedidos · ${matPlata(tot)}` : ''}`));
    if (!d.pedidos.length) card.append(el('p', null, 'No hay pedidos pendientes cargados ese día.'));
    else card.append(matTabla(['Cliente', 'Bultos', 'Importe', 'Entrega'], d.pedidos.map(x => [x.cliente || x.id_cliente, x.bultos, matPlata(x.importe), x.fecha_entrega || ''])));
  } else if (t.k === 'entregas' && d) {
    card.append(el('p', 'hint', 'Lo entregado y lo no entregado lo ves en la app de logística.'));
    const a = el('a', 'btn', 'Abrir la app de logística'); a.href = MAT_LOGISTICA; a.target = '_blank'; a.rel = 'noopener noreferrer'; card.append(a);
    card.append(el('h4', null, `Facturado el ${matFecha(ayer)}`));
    if (!d.facturado.length) card.append(el('p', null, 'No hay facturación ese día.'));
    else card.append(matTabla(['Cliente', 'Bultos', 'Importe'], d.facturado.map(x => [x.cliente || x.id_cliente, x.bultos, matPlata(x.importe)])));
  } else if (t.k === 'ruta' && d) {
    if (!d.ruta.length) card.append(el('p', null, 'No hay clientes en tu ruta de hoy.'));
    else {
      card.append(el('p', 'hint', `${d.ruta.length} clientes para visitar · primero los que hace más que no compran`));
      const orden = [...d.ruta].sort((a, b) => (b.dias_sin_comprar ?? 9999) - (a.dias_sin_comprar ?? 9999));
      card.append(matTabla(['Cliente', 'Ruta', 'Última compra', 'Días sin comprar'], orden.map(x => [x.cliente || x.id_cliente, x.descripcion || '', x.ultima_compra || 'sin compras (últimos 2 meses)', x.dias_sin_comprar ?? ''])));
    }
  } else if (t.k === 'altas' && d) {
    const a = d.altas;
    card.append(el('p', 'hint', `Altas desde ${a.desde}: ${a.altas} · ya compraron ${a.compraron}`));
    if (a.detalle.length) card.append(matTabla(['Cliente', 'Alta', 'Compró'], a.detalle.map(x => [x.cliente, x.alta, x.compro ? 'Sí' : 'No'])));
  } else {
    if (e.txt) card.append(el('p', 'mat-txt', e.txt));
    const fs = mat.archivos.filter(a => a.tema === t.k);
    if (fs.length) card.append(matArchivosLinks(fs));
    if (!e.txt && !fs.length) card.append(el('p', 'hint', 'Mati no cargó nada para este tema.'));
  }
}

/* ---------- Notas de Mati ---------- */
function matNotaBox(tema) {
  const caja = el('div', 'mat-notas');
  for (const n of mat.notas.filter(x => x.tema === tema && x.id_vendedor === mat.vend)) caja.append(matNotaFila(n, false));
  const f = el('div', 'mat-fila'), t = el('input'); t.type = 'text'; t.placeholder = `Anotar algo de ${matNombreVend(mat.vend)} para hablar después`;
  const b = el('button', 'btn sec', '＋ Anotar'); b.type = 'button';
  b.addEventListener('click', async () => {
    if (!t.value.trim()) return;
    const { error } = await sb.from('matinal_notas').insert({ matinal_id: mat.actual.id, id_vendedor: mat.vend, tema, texto: t.value.trim() });
    if (error) { alert(msgErr(error)); return; } await matRender();
  });
  f.append(t, b); caja.append(f); return caja;
}

function matNotaFila(n, conNombre) {
  const r = el('label', 'mat-nota' + (n.resuelta ? ' ok' : '')), cb = el('input'); cb.type = 'checkbox'; cb.checked = n.resuelta;
  cb.addEventListener('change', async () => { await sb.from('matinal_notas').update({ resuelta: cb.checked }).eq('id', n.id); n.resuelta = cb.checked; r.classList.toggle('ok', cb.checked); });
  const tema = (matTema(n.tema) || {}).n || '';
  r.append(cb, el('span', null, (conNombre ? matNombreVend(n.id_vendedor) + ' · ' : '') + (conNombre && tema ? tema + ': ' : '') + n.texto));
  const x = el('button', 'link', '✕'); x.type = 'button'; x.title = 'Borrar';
  x.addEventListener('click', async e => { e.preventDefault(); await sb.from('matinal_notas').delete().eq('id', n.id); mat.notas = mat.notas.filter(y => y.id !== n.id); r.remove(); });
  r.append(x); return r;
}

function matPendientes() {
  const card = el('section', 'card mat-pend'); card.append(el('h3', null, 'Pendientes para comunicar'));
  if (!mat.notas.length) { card.append(el('p', 'hint', 'No anotaste nada en esta reunión.')); return card; }
  const por = new Map();
  for (const n of mat.notas) { if (!por.has(n.id_vendedor)) por.set(n.id_vendedor, []); por.get(n.id_vendedor).push(n); }
  for (const [id, ns] of por) { card.append(el('h4', null, matNombreVend(id))); for (const n of ns) card.append(matNotaFila(n, false)); }
  return card;
}

document.addEventListener('tabcambio', e => { if (e.detail === 'mat') cargarMatinal(); });
