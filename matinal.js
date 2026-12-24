/* Matinal / vespertina: Mati la arma (temas, archivos, notas) y cada vendedor la sigue con sus propios datos. */
const MAT_MAX_LISTA = 6;
const MAT_LOGISTICA = 'https://ruteando.advantageconsultora.com/vendedores.html';
const MAT_TEMAS = [
  { k: 'seguridad', ico: '🚨', n: 'Contactos de seguridad', ob: true },
  { k: 'avance', ico: '📈', n: 'Avance de objetivos', ob: true },
  { k: 'reconocimientos', ico: '🏅', n: 'Reconocimientos', ayuda: 'Dos reconocimientos para hacer seguimiento y empujar a los vendedores: el de la semana anterior y el del mes anterior. El del mes va el primer lunes de semana completa; el de la semana, los viernes.', texto: true },
  { k: 'pedidos', ico: '🧾', n: 'Pedidos cargados', ob: true },
  { k: 'entregas', ico: '🚚', n: 'Pedidos entregados y no entregados', ob: true },
  { k: 'rechazos', ico: '🚫', n: 'Análisis de rechazos', ayuda: 'Cada vendedor ve sus rechazos (clientes, motivos y evolución) y Mati ve los de todos, más los clientes con más rechazos de los últimos 3 meses.' },
  { k: 'ruta', ico: '🗺️', n: 'Análisis de la ruta del día (en la vespertina, la de mañana)', ob: true },
  { k: 'compromiso', ico: '🎯', n: 'Compromiso del día', ob: true },
  { k: 'agenda', ico: '🗓️', n: 'Agenda de Mati', ayuda: 'Lo que hace Mati en el día: salidas con los vendedores, reuniones y otras actividades, ordenadas por horario. Los vendedores la ven para saber dónde está.' },
  { k: 'ctasctes', ico: '💳', n: 'Ctas ctes', ayuda: 'Cómo viene cada vendedor con sus cuentas corrientes (cantidad contra la semana anterior, importe contra el mes anterior). Cada vendedor ve las suyas; el estado y los comentarios los carga solo el supervisor.' },
  { k: 'ejecucion', ico: '📸', n: 'Ejecución', ayuda: 'Cómo gestionar las ejecuciones y en qué hacer foco. Las fotos nuevas se cargan desde el Gestor de PDV.', texto: true },
  { k: 'stock', ico: '📦', n: 'Stock', ayuda: 'Productos con muchos días de stock que hay que salir a vender y los de pocos días, para cuidar la venta.', archivos: true, texto: true },
  { k: 'altas', ico: '🆕', n: 'Análisis ABM', ayuda: 'Altas, bajas y reactivaciones de clientes por vendedor: quiénes entraron, quiénes dejaron de comprar y quiénes volvieron. El plazo es para el detalle de altas.', meses: true },
  { k: 'concursos', ico: '🏆', n: 'Fórmula N', ayuda: 'Cómo viene el equipo en el concurso de Nestlé: puntos, premio y los clientes de la ruta donde todavía se puede sumar. Se calcula solo; si querés, agregá un texto o archivos.', archivos: true, texto: true },
  { k: 'segmentos', ico: '🏷️', n: 'Revisión de segmentos', ayuda: 'Cada semana los vendedores revisan el segmento de los clientes de un día de su ruta (en 5 semanas pasan por todos). Lo que haya que cambiar le llega por mail a Administración y a Comercial.' },
  { k: 'nuevos', ico: '✨', n: 'Nuevos productos', ayuda: 'Subí la foto de cada producto nuevo y, si querés, un comentario debajo de cada una.', archivos: true }
];

// Calendario de temas (desde enero de 2027): la semana 1 es la primera semana completa del mes y cada semana pertenece al mes de su lunes.
const MAT_PLAN_DESDE = '2027-01-01';
function matPlan(f) {
  const d = new Date(f + 'T12:00:00'), dow = d.getDay(), lun = new Date(d); lun.setDate(d.getDate() - ((dow + 6) % 7));
  const semana = Math.ceil(lun.getDate() / 7), mes = iso(lun).slice(0, 7), r = { semana, dow, mes, lunes: iso(lun), temas: [], rec: null, cierre: false, pendientes: [], virtual: dow === 2 || dow === 4 };
  if (dow === 1) {
    r.temas.push('agenda');
    if (semana === 1) { r.rec = 'mes'; r.cierre = true; } else if (semana === 3) r.temas.push('altas'); else if (semana === 2 || semana === 4) r.temas.push('stock', 'rechazos');
  } else if (dow === 3) r.temas.push('ejecucion', 'ctasctes');
  else if (dow === 5) { r.rec = 'sem'; r.temas.push('concursos'); }
  if (r.rec) r.temas.push('reconocimientos');
  return r;
}
const matConPlan = m => !!m && m.tipo === 'matinal' && m.fecha >= MAT_PLAN_DESDE;
// ¿Es la primera reunión del mes? (la que se hace con el cierre del mes anterior)
const matEsPrimera = m => matConPlan(m) ? matPlan(m.fecha).cierre : !mat.lista.some(x => x.id !== m.id && x.fecha.slice(0, 7) === m.fecha.slice(0, 7) && (x.fecha < m.fecha || (x.fecha === m.fecha && x.creada_en < m.creada_en)));
// Fecha con la que se calcula el avance: la primera reunión del mes muestra el cierre del mes anterior
const matFechaAvance = m => (matEsPrimera(m) ? iso(new Date(Number(m.fecha.slice(0, 4)), Number(m.fecha.slice(5, 7)) - 1, 0)) : m.fecha);
// Obligatorio: los fijos y, en la primera reunión del mes, los reconocimientos
// En la vespertina la ruta (la de mañana) es opcional: se puede destildar
const matOb = (t, m) => !!t.ob && !(t.k === 'ruta' && m && m.tipo === 'vespertina');
// Sugerido: opcional que queda ya marcado (los reconocimientos en la primera reunión del mes)
const matSug = (t, m) => matConPlan(m) ? matPlan(m.fecha).temas.includes(t.k) && !matOb(t, m) : t.k === 'reconocimientos' && matEsPrimera(m);
// Nombre corto para la botonera y el título del panel
const matNombreTema = (t, m) => (t.k === 'ruta' ? (m && m.tipo === 'vespertina' ? 'Ruta de mañana' : 'Ruta del día') : t.k === 'entregas' ? 'Entregas y rechazos' : t.n);
const matTema = k => MAT_TEMAS.find(t => t.k === k);
// Áreas a las que Mati deriva cada comentario (máximo 2). Al cerrar la matinal cada una recibe por mail lo suyo.
const MAT_AREAS = [
  { k: 'comercial', n: 'Comercial', p: 'Mati' }, { k: 'gerencia', n: 'Gerencia', p: 'Gonzalo' }, { k: 'administracion', n: 'Administración y Cobranzas', p: 'Vico' },
  { k: 'logistica', n: 'Logística y depósito', p: 'Facu' }, { k: 'sistema', n: 'Mejora y sistema', p: 'Cata' }];
const matAreaTxt = ks => (ks || []).map(k => (MAT_AREAS.find(a => a.k === k) || { p: k }).p).join(' · ');
const mat = { lista: [], uno: [], virt: [], actual: null, archivos: [], notas: [], vendedores: [], vend: null, editando: false, urls: {} };

const matFecha = s => new Date(s + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const matAyer = f => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - 1); return iso(d); };
const matHora = t => (t ? new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }) : '');
// Reuniones 1 a 1: ocultas por ahora (no se borró nada). Para volver a mostrarlas, poner true
const MAT_UNO_VISIBLE = false;
// ¿El compromiso se cargó tarde? (después del día, o el mismo día pasada la hora límite; cargarlo un día antes no es tarde)
const matTarde = (creado, fecha, limite) => { if (!limite || !creado) return false; const d = new Date(creado).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }); return d > fecha || (d === fecha && matHora(creado) > limite); };
// Una matinal virtual no se cierra a mano: pasado su día queda cerrada
const matEstado = m => (m.tipo === 'virtual' && m.fecha < iso(new Date()) ? 'cerrada' : m.estado);
const matPlata = n => '$' + Math.round(n || 0).toLocaleString('es-AR');
const matNombreVend = id => id == null ? 'General' : (mat.vendedores.find(v => v.id === id) || {}).nombre_mostrar || ('Vendedor ' + id);

async function cargarMatinal() {
  const est = $('#matEstado'); est.textContent = '';
  if (!sb || !perfilActual) { est.textContent = 'Ingresá con tu usuario para ver la matinal.'; return; }
  try { await sb.rpc('matinal_virtual_crear'); } catch (e) {}   // la matinal virtual se crea sola desde las 7:30; si todavía no se creó, la crea el primero que entra
  const [m, v] = await Promise.all([
    sb.from('matinales').select('id,tipo,fecha,estado,temas,creada_por,creada_en,activada_en,snapshot_en,id_vendedor,pagina_liberada,participantes').order('fecha', { ascending: false }).order('creada_en', { ascending: false }).limit(80),
    sb.from('vendedores_config').select('id,nombre_mostrar').eq('en_tablero', true).order('orden')
  ]);
  if (m.error) { est.textContent = msgErr(m.error); return; }
  mat.uno = MAT_UNO_VISIBLE ? (m.data || []).filter(x => x.tipo === 'uno_a_uno') : []; mat.virt = (m.data || []).filter(x => x.tipo === 'virtual'); mat.lista = (m.data || []).filter(x => x.tipo !== 'uno_a_uno' && x.tipo !== 'virtual'); mat.vendedores = (v.data || []).filter(x => !/supervisor/i.test(x.nombre_mostrar));
  if (!mat.vend) mat.vend = esJefe ? (mat.vendedores[0]?.id ?? null) : perfilActual.idVendedor;
  const todas = [...mat.lista, ...mat.uno, ...mat.virt];
  if (!mat.actual) { let g = null; try { g = sessionStorage.getItem('matActual'); } catch (e) {} mat.actual = todas.find(x => x.id === g) || null; if (mat.actual && mat.actual.estado === 'borrador') mat.editando = true; }
  // El vendedor entra siempre a la reunión de hoy: primero la virtual si le toca; si no, la presencial activa
  if (!esJefe) {
    const hoy = iso(new Date()), deHoy = matDeHoy();
    if (deHoy.length && (!mat.actual || mat.actual.fecha !== hoy || !deHoy.some(x => x.id === mat.actual.id))) mat.actual = deHoy[0];
  }
  if (!mat.actual || !todas.find(x => x.id === mat.actual.id)) mat.actual = mat.lista.find(x => x.estado === 'activa') || (esJefe ? null : (mat.virt.find(x => x.estado === 'activa' && x.fecha === iso(new Date())) || mat.lista[0] || mat.virt[0])) || null;
  else mat.actual = todas.find(x => x.id === mat.actual.id);
  await matRender();
}

// Reuniones de hoy que puede seguir el vendedor (la virtual primero)
function matDeHoy() {
  const hoy = iso(new Date()), mi = perfilActual.idVendedor;
  return [...mat.virt.filter(x => !x.participantes || x.participantes.includes(mi)), ...mat.lista.filter(x => x.estado === 'activa')].filter(x => x.fecha === hoy);
}
let matTurno = 0;   // si se pide dibujar otra vez antes de terminar, vale solo el último pedido (nunca queda la reunión repetida)
async function matRender() {
  const cont = $('#matCont'), turno = ++matTurno, espera = el('p', 'hint mat-cargando', 'Cargando la reunión…'), poner = n => { if (turno === matTurno) { espera.remove(); cont.append(n); } }; cont.replaceChildren();
  try { if (mat.actual) sessionStorage.setItem('matActual', mat.actual.id); } catch (e) {}
  if (esJefe) cont.append(matPanelJefe());
  if (!mat.actual) { if (!esJefe) cont.append(el('p', 'hint', 'Todavía no hay una matinal activa. Cuando se autorice la vas a ver acá.')); return; }
  if (!esJefe) {
    const deHoy = matDeHoy();
    if (deHoy.length > 1) {
      const tabs = el('div', 'seg mat-hoy-tabs');
      for (const x of deHoy) { const b = el('button', null, x.tipo === 'virtual' ? '💻 Matinal virtual' : x.tipo === 'vespertina' ? '🌙 Vespertina' : '☀️ Matinal'); b.type = 'button'; b.classList.toggle('on', x.id === mat.actual.id); b.addEventListener('click', () => { mat.actual = x; matRender(); }); tabs.append(b); }
      cont.append(tabs);
    }
  }
  cont.append(espera);
  if (mat.actual.tipo === 'virtual') { poner(await matVirtual(mat.actual)); return; }
  if (mat.actual.tipo === 'uno_a_uno') { poner(esJefe ? await matUnoReunion() : el('p', 'hint', 'Esta reunión es privada.')); return; }
  if (mat.editando && esJefe) { const ed = await matEditor(); poner(ed); poner(matBotonEliminar()); return; }
  poner(await matReunion());
}

/* ---------- Matinal virtual (7:30 a 9:00): solapas de avance, pedidos, entregas y ruta, y al final el compromiso ---------- */
const MAT_VIRTUAL_LIMITE = '09:00';
async function matVirtual(m) {
  const caja = el('div', 'mat-reu mat-virtual'), miId = perfilActual.idVendedor, esMia = esJefe || (miId != null && (!m.participantes || m.participantes.includes(miId)));
  const port = el('section', 'mat-portada'), esHoy = m.fecha === iso(new Date()), deDia = esHoy ? 'de hoy' : 'de ese día';
  port.append(el('small', null, 'Matinal virtual'), el('h2', null, matFecha(m.fecha)), el('p', null, !esHoy ? 'Esta matinal ya pasó: queda para consultar.' : esJefe
    ? 'De 7:30 a 9:00 los vendedores pasan por cada solapa y cargan su compromiso. Desde las 9:00 ya no pueden cargarlo ni cambiarlo: solo lo podés cargar vos.'
    : 'Pasá por cada solapa y al final cargá tu compromiso. Tenés de 7:30 a 9:00: después se cierra.'));
  if (esJefe) { const eh = matBotonEliminar(true); if (eh) port.append(eh); }
  caja.append(port);
  if (!esMia) { caja.append(el('p', 'hint', 'Hoy no te toca la matinal virtual.')); return caja; }
  const soloYo = esJefe ? null : miId, ids = m.participantes || null;
  const espera = el('p', 'hint', 'Cargando la matinal…'); caja.append(espera);
  const per = matPeriodo(m.fecha, m);
  const [r, av] = await Promise.all([sb.rpc('matinal_general', { p_desde: per.desde, p_hasta: per.hasta, p_fecha: m.fecha, p_meses: 3 }), matAvanceDatos(m.fecha)]);
  let datos = r.error ? null : r.data;
  if (datos) {
    if (ids) datos = datos.filter(v => ids.includes(v.id));
    mat.rutasMapa = datos.map(v => ({ id: v.id, nombre: v.nombre, clientes: (v.ruta && !Array.isArray(v.ruta) && v.ruta.clientes) || [] }));
    if (!esJefe) datos = datos.filter(v => v.id === miId);
  }
  mat.snapOn = false;
  // Solapas para ir pasando; se anota cuáles abrió (en este dispositivo) para la confirmación del compromiso
  const clave = 'matVisto_' + m.id + '_' + (miId ?? 'jefe'); let vistos = new Set();
  try { vistos = new Set(JSON.parse(localStorage.getItem(clave) || '[]')); } catch (e) {}
  const conDatos = k => (s, body) => { if (datos) matCuerpo(body, matTema(k), {}, datos, per, miId, null, null); else body.append(el('p', 'hint', r.error ? msgErr(r.error) : 'Sin datos.')); };
  const pasos = [
    { k: 'avance', ico: '📈', n: 'Avance', t: esJefe ? 'Avance del mes' : 'Tu avance del mes', d: (s, body) => { if (esJefe) matAvance(body, av); else matAvanceMio(body, av, miId); } },
    { k: 'pedidos', ico: '🧾', n: 'Pedidos cargados', t: 'Pedidos cargados', d: conDatos('pedidos') },
    { k: 'entregas', ico: '🚚', n: 'Entregados', t: 'Pedidos entregados y no entregados', d: conDatos('entregas') },
    { k: 'ruta', ico: '🗺️', n: 'Ruta', t: (esJefe ? 'La ruta ' : 'Tu ruta ') + deDia, d: conDatos('ruta') },
    { k: 'concursos', ico: '🏆', n: 'Fórmula N', t: 'Fórmula N', d: (s, body) => fnMatinal(body, m) },
    { k: 'compromiso', ico: '🎯', n: 'Compromiso', t: (esJefe ? 'Compromiso ' : 'Tu compromiso ') + deDia, d: (s, body) => {
      matCumplimiento(body, m.fecha, { paso: '1', titulo: '¿Cumpliste lo del día anterior?', tituloJefe: '¿Cumplieron lo del día anterior?', ayuda: 'Los pedidos cargados ese día contra lo comprometido.', soloId: soloYo, ids });
      matCumplimiento(body, m.fecha, { paso: '2', hace: 14, titulo: 'La última vez que hiciste esta ruta', tituloJefe: 'La última vez que hicieron esta ruta', ayuda: 'Mismo día de la semana, hace dos semanas.', soloId: soloYo, ids });
      const o = { paso: '3', limite: MAT_VIRTUAL_LIMITE, ids };
      if (esJefe) matCompromisosJefe(body, m.fecha, o);
      else matCompromiso(body, m.fecha, miId, Object.assign(o, { pasada: !esHoy, revisar: () => pasos.slice(0, -1).map((p, i) => ({ n: p.n, ico: p.ico, ok: vistos.has(p.k), ir: () => ver(i) })) }));
    } }
  ];
  const nav = el('nav', 'mat-nav mat-virt-nav'), pie = el('div', 'mat-virt-pie'), ant = el('button', 'btn sec', 'Anterior'), sig = el('button', 'btn', ''); ant.type = sig.type = 'button'; pie.append(ant, sig);
  // Comentarios por solapa: el vendedor escribe los suyos el mismo día; el supervisor ve los de todos
  let coms = [];
  const pintarComs = () => pasos.forEach(p => {
    const l = coms.filter(c => c.tema === p.k); p.btn.textContent = `${p.ico} ${p.n}${l.length ? ` 💬${l.length}` : ''}`;
    p.coms.replaceChildren(...l.map(c => {
      const f = el('div', 'mat-vcom'), t = el('div'); t.append(el('small', null, `${esJefe ? matNombreVend(c.id_vendedor) + ' · ' : ''}${matHora(c.creado_en)}`), el('p', null, c.texto)); f.append(t);
      if (!esJefe && esHoy) { const x = el('button', 'link', 'Borrar'); x.type = 'button'; x.addEventListener('click', async () => { if (!confirm('¿Borrar este comentario?')) return; x.disabled = true; const q = await sb.from('matinal_comentarios').delete().eq('id', c.id); if (q.error) { x.disabled = false; alert(msgErr(q.error)); return; } coms = coms.filter(y => y.id !== c.id); pintarComs(); }); f.append(x); }
      return f;
    }));
    if (!l.length && (esJefe || !esHoy)) p.coms.append(el('p', 'hint', 'Sin comentarios en esta solapa.'));
  });
  const traerComs = async () => { const q = await sb.from('matinal_comentarios').select('id,id_vendedor,tema,texto,creado_en').eq('matinal_id', m.id).order('creado_en'); if (!q.error) { coms = (q.data || []).filter(c => esJefe || c.id_vendedor === miId); pintarComs(); } };
  const cajaComs = p => {
    const c = el('div', 'mat-vcoms'); p.coms = el('div'); c.append(el('h4', 'mat-coment-t', '💬 Comentarios'), p.coms);
    if (esJefe || !esHoy) return c;
    const t = el('textarea'), b = el('button', 'btn sec', 'Enviar comentario'), msg = el('p', 'mat-comp-msg'); t.rows = 2; t.maxLength = 1000; t.placeholder = 'Escribí tu comentario para Mati'; t.setAttribute('aria-label', 'Comentario sobre ' + p.n); b.type = 'button';
    b.addEventListener('click', async () => {
      const texto = t.value.trim(); if (!texto) { t.focus(); return; }
      b.disabled = true; msg.textContent = '';
      const q = await sb.from('matinal_comentarios').insert({ matinal_id: m.id, id_vendedor: miId, tema: p.k, texto }).select('id,id_vendedor,tema,texto,creado_en').single();
      b.disabled = false; if (q.error) { msg.textContent = 'No se pudo enviar: ' + msgErr(q.error); return; }
      t.value = ''; coms.push(q.data); pintarComs();
    });
    c.append(t, b, msg); return c;
  };
  let cur = 0;
  const ver = (i, inicial) => {
    if (!pasos[i]) return;
    cur = i; const p = pasos[i];
    if (!p.hecho) { p.hecho = true; p.d(p.sec, p.body); }
    if (esJefe && !inicial) traerComs();   // el supervisor ve los que van llegando
    if (!vistos.has(p.k)) { vistos.add(p.k); try { localStorage.setItem(clave, JSON.stringify([...vistos])); } catch (e) {} }
    pasos.forEach((x, j) => { x.sec.hidden = j !== i; x.btn.classList.toggle('on', j === i); x.btn.classList.toggle('visto', vistos.has(x.k)); x.btn.setAttribute('aria-current', j === i ? 'step' : 'false'); });
    ant.disabled = i === 0; sig.hidden = i === pasos.length - 1; if (!sig.hidden) sig.textContent = `Siguiente: ${pasos[i + 1].n}`;
    p.btn.scrollIntoView({ block: 'nearest', inline: 'center' });
    try { sessionStorage.setItem('matPag_' + m.id, String(i)); } catch (e) {}
    if (!inicial) scrollTo({ top: Math.max(0, nav.getBoundingClientRect().top + scrollY - 70), behavior: 'smooth' });
  };
  ant.addEventListener('click', () => ver(cur - 1)); sig.addEventListener('click', () => ver(cur + 1));
  espera.remove(); caja.append(nav);
  pasos.forEach((p, i) => {
    p.sec = el('section', 'mat-slide'); p.body = el('div', 'mat-slide-body'); p.sec.hidden = true;
    const cab = el('div', 'mat-slide-cab'); cab.append(el('span', 'mat-num', String(i + 1)), el('h3', null, p.t)); p.sec.append(cab, p.body, cajaComs(p)); caja.append(p.sec);
    p.btn = el('button', null, `${p.ico} ${p.n}`); p.btn.type = 'button'; p.btn.addEventListener('click', () => ver(i)); nav.append(p.btn);
  });
  caja.append(pie);
  let ini = 0; try { ini = Math.min(pasos.length - 1, Math.max(0, Number(sessionStorage.getItem('matPag_' + m.id)) || 0)); } catch (e) {}
  pintarComs(); ver(ini, true); traerComs();
  return caja;
}
// Avance propio del vendedor en la matinal virtual: kilos (total, Nestlé, Purina + Hileret) y clientes con compra contra su objetivo
function matAvanceMio(body, av, miId) {
  const f = av && !av.error && av.filas.find(x => x.id_vendedor === miId);
  if (!f) { body.append(el('p', 'hint', av && av.error ? av.error : 'Todavía no hay datos de tu avance este mes.')); return; }
  const n = v => Math.max(0, Number(v) || 0), info = { ...av.info, ini: new Date(av.info.ini + 'T12:00:00'), fin: new Date(av.info.fin + 'T12:00:00') }, pf = ((av.prev && av.prev.filas) || []).find(x => x.id_vendedor === miId);
  body.append(el('p', 'mat-lead', `Día hábil ${info.trab} de ${info.habiles}${info.restantes ? ` · quedan ${info.restantes}` : ''}`));
  const K = el('section', 'kcards'), objC = n(objetivoClientes(f));
  for (const [t, a, o, b, fmt, u] of [['Total kg', n(f.kg_total), n(f.obj_kg), pf && n(pf.kg_total), kgTxt, ''], ['Nestlé · kg', n(f.kg_nestle), n(f.obj_kg_nestle), pf && n(pf.kg_nestle), kgTxt, ''], ['Purina + Hileret · kg', n(f.kg_otros), n(f.obj_kg_otros), pf && n(pf.kg_otros), kgTxt, ''], ['Clientes con compra', n(f.clientes_con_compra), objC, pf && n(pf.clientes_con_compra), nf0.format, ' clientes']]) {
    const p = proyectar(a, info), l = [o > 0 ? `Objetivo ${fmt(o)}${u}` : 'Sin objetivo cargado'];
    if (o > a) l.push(`Te faltan ${fmt(o - a)}${u}`);
    if (b != null) l.push(`Mes anterior al día ${av.prev.dia}: ${fmt(b)}`);
    K.append(tarjeta(t, fmt(a), o > 0 ? a / o * 100 : null, l, '', p != null && o > 0 ? estadoDe(p / o * 100) : null));
  }
  body.append(K, el('p', 'hint', 'Es lo facturado hasta ahora. El avance de todo el equipo está en la solapa Resumen.'));
}

// Vista del calendario de temas del mes (para ver qué toca cada día)
const MAT_PLAN_NOMBRES = { agenda: 'Agenda de Mati', stock: 'Stock', rechazos: 'Rechazos', altas: 'Análisis ABM', ejecucion: 'Ejecuciones', ctasctes: 'Ctas ctes', concursos: 'Fórmula N' };
function matCalendarioPlan() {
  const det = el('details', 'card mat-plan'); det.append(el('summary', null, '📅 Calendario de temas del mes'));
  const cuerpo = el('div'); det.append(cuerpo);
  const hoy = new Date(), mesIni = iso(new Date(Math.max(hoy.getTime(), new Date(MAT_PLAN_DESDE + 'T12:00:00').getTime()))).slice(0, 7);
  const inp = el('input'); inp.type = 'month'; inp.min = MAT_PLAN_DESDE.slice(0, 7); inp.value = mesIni;
  const fer = new Set(); let cargado = false;
  const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
  const pintar = () => {
    if (!/^\d{4}-\d{2}$/.test(inp.value) || inp.value < inp.min) inp.value = mesIni;
    const [A, M] = inp.value.split('-').map(Number); cuerpo.querySelectorAll('.mat-plan-t').forEach(x => x.remove());
    const t = el('table', 'mat-plan-t'), cab = el('tr'); for (const h of ['Semana', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes']) cab.append(el('th', null, h)); t.append(cab);
    const d = new Date(A, M - 1, 1); while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
    for (; d.getMonth() === M - 1; d.setDate(d.getDate() + 7)) {
      const pl = matPlan(iso(d)), tr = el('tr'); tr.append(el('th', null, 'Semana ' + pl.semana));
      for (let k = 0; k < 5; k++) {
        const x = new Date(d); x.setDate(d.getDate() + k); const f = iso(x), p = matPlan(f), td = el('td');
        const cabD = el('div', 'mat-plan-d'); cabD.append(el('small', null, DIAS[k]), el('b', null, String(x.getDate()) + (x.getMonth() !== M - 1 ? '/' + (x.getMonth() + 1) : ''))); td.append(cabD);
        const li = el('div', 'mat-plan-li'), it = (t, c) => li.append(el('span', c || null, t));
        if (f === iso(new Date())) td.classList.add('hoy');
        if (fer.has(f)) { td.classList.add('fer'); it('Feriado', 'gris'); }
        else if (p.virtual) { td.classList.add('vir'); it('💻 Virtual', 'gris'); }
        else {
          if (p.rec) it(p.rec === 'mes' ? '🏅 Reconocimiento del mes' : '🏅 Reconocimiento semanal'); if (p.cierre) it('📈 Cierre del mes anterior');
          for (const q of [...p.temas.filter(z => z !== 'reconocimientos'), ...p.pendientes]) it(((matTema(q) || {}).ico || '') + ' ' + (MAT_PLAN_NOMBRES[q] || q));
          if (k === 2 || k === 4) it('💻 Javier: virtual', 'gris');
        }
        td.append(li);
        tr.append(td);
      }
      t.append(tr);
    }
    cuerpo.append(t);
  };
  inp.addEventListener('change', pintar);
  det.addEventListener('toggle', async () => {
    if (!det.open || cargado) return; cargado = true;
    const q = await sb.from('feriados').select('fecha'); (q.data || []).forEach(x => fer.add(String(x.fecha).slice(0, 10))); pintar();
  });
  cuerpo.append(el('p', 'hint', 'Al crear una matinal, los temas del día se marcan solos. Seguridad, avance, pedidos, entregas, ruta y compromiso van siempre. La semana 1 es la primera completa del mes.'), (() => { const l = el('label', 'mat-plan-mes', 'Mes '); l.append(inp); return l; })());
  return det;
}

// Eliminar una matinal o vespertina creada por error: solo si es del día (fecha de hoy o creada hoy)
function matBotonEliminar(enHeader) {
  const m = mat.actual, hoy = iso(new Date());
  const doDia = m && esJefe && m.tipo !== 'uno_a_uno' && (m.fecha === hoy || iso(new Date(m.creada_en)) === hoy);
  const caja = el('div', 'mat-elim'); if (!doDia) return enHeader ? null : caja;
  const b = el('button', enHeader ? 'mat-elim-h' : 'btn sec', enHeader ? '🗑️ Eliminar' : '🗑️ Eliminar esta reunión'); b.type = 'button';
  b.addEventListener('click', async () => {
    if (!confirm(`¿Eliminar la ${m.tipo} del ${matFecha(m.fecha)}? Se borra con todo lo que cargaste y no se puede deshacer.`)) return;
    if (!confirm(`⚠️ ¿Estás seguro? Esta es la última confirmación: se va a eliminar para siempre la ${m.tipo} del ${matFecha(m.fecha)}, con sus comentarios y archivos.`)) return;
    b.disabled = true;
    const r = await sb.from('matinales').delete().eq('id', m.id);
    if (r.error) { b.disabled = false; alert(msgErr(r.error)); return; }
    mat.actual = null; mat.editando = false; try { sessionStorage.removeItem('matActual'); } catch (e) {}
    await cargarMatinal();
  });
  caja.append(b); return enHeader ? b : caja;
}

/* ---------- Mati: crear y elegir ---------- */
function matPanelJefe() {
  const caja = el('div', 'mat-jefe');
  const izq = el('section', 'card mat-crear');
  izq.append(el('h3', null, 'Nueva reunión'), el('p', 'hint', 'La matinal virtual se crea sola.' + (MAT_UNO_VISIBLE ? ' Los 1 a 1 solo los ves vos.' : '')));
  const fila = el('div', 'mat-form');
  const tipo = el('select'); for (const [v, t] of [['matinal', 'Matinal'], ['vespertina', 'Vespertina'], ...(MAT_UNO_VISIBLE ? [['uno_a_uno', '1 a 1 con un vendedor']] : [])]) { const o = el('option', null, t); o.value = v; tipo.append(o); }
  const fecha = el('input'); fecha.type = 'date'; fecha.value = iso(new Date());
  const crear = el('button', 'btn', 'Crear reunión'); crear.type = 'button';
  const vsel = el('select'); for (const v of mat.vendedores) { const o = el('option', null, v.nombre_mostrar); o.value = String(v.id); vsel.append(o); }
  const lv = el('label', null, 'Vendedor'); lv.append(vsel); lv.hidden = true;
  const primeraDe = f => !mat.lista.some(x => x.fecha.slice(0, 7) === f.slice(0, 7) && x.fecha <= f);
  tipo.addEventListener('change', () => { const u = tipo.value === 'uno_a_uno'; lv.hidden = !u; crear.textContent = u ? 'Abrir 1 a 1' : 'Crear reunión'; });
  crear.addEventListener('click', async () => {
    const ya = tipo.value !== 'uno_a_uno' && mat.lista.find(x => x.tipo === tipo.value && x.fecha === fecha.value);
    if (ya) { alert(`Ya hay una ${tipo.value} del ${matFecha(fecha.value)}. Solo se puede hacer una por día: la abro para que la edites.`); mat.actual = ya; mat.editando = ya.estado === 'borrador'; matRender(); return; }
    if (!fecha.value) { alert('Elegí la fecha de la reunión.'); return; }
    if (tipo.value === 'matinal') {
      await cargarFeriados(); const dd = new Date(fecha.value + 'T12:00:00'), p = matPlan(fecha.value);
      const aviso = !esHabil(dd) ? 'no es un día hábil (feriado o fin de semana)' : fecha.value >= MAT_PLAN_DESDE && p.virtual ? 'es día de matinal virtual (martes y jueves), que se crea sola' : '';
      if (aviso && !confirm(`El ${matFecha(fecha.value)} ${aviso}. ¿Querés crear igual una matinal presencial?`)) return;
    }
    crear.disabled = true;
    if (tipo.value === 'uno_a_uno') { await matUnoAbrir(Number(vsel.value), fecha.value); crear.disabled = false; return; }
    const plan = tipo.value === 'matinal' && fecha.value >= MAT_PLAN_DESDE ? matPlan(fecha.value) : null;
    const temas = MAT_TEMAS.map(t => plan ? (t.k === 'reconocimientos' ? { k: t.k, on: !!plan.rec, rec: plan.rec || 'sem', txt: '', meses: 3 } : { k: t.k, on: !!t.ob || plan.temas.includes(t.k), txt: '', meses: 3 }) : (t.k === 'reconocimientos' ? { k: t.k, on: primeraDe(fecha.value), rec: primeraDe(fecha.value) ? 'mes' : 'sem', txt: '', meses: 3 } : { k: t.k, on: !!t.ob, txt: '', meses: 3 }));
    const { data, error } = await sb.from('matinales').insert({ tipo: tipo.value, fecha: fecha.value, temas }).select('id,tipo,fecha,estado,temas,creada_por,creada_en,activada_en,snapshot_en,id_vendedor,pagina_liberada,participantes').single();
    crear.disabled = false;
    if (error) { alert(msgErr(error)); return; }
    mat.actual = data; mat.editando = true; await cargarMatinal();
  });
  const lt = el('label', null, 'Tipo'), lf = el('label', null, 'Fecha'); lt.append(tipo); lf.append(fecha);
  fila.append(lt, lv, lf, crear); izq.append(fila); caja.append(izq); const cal = matCalendarioPlan();
  if (mat.lista.length || mat.uno.length || mat.virt.length) {
    const der = el('section', 'card mat-hist'); der.append(el('h3', null, 'Reuniones'));
    const ul = el('div', 'mat-lista'), todas = [...mat.lista, ...mat.uno, ...mat.virt].sort((x, y) => (y.fecha + y.creada_en).localeCompare(x.fecha + x.creada_en));
    const textoDe = m => norm((m.tipo === 'uno_a_uno' ? '1 a 1 ' + matNombreVend(m.id_vendedor) : (m.tipo === 'matinal' ? 'Matinal' : m.tipo === 'virtual' ? 'Matinal virtual' : 'Vespertina')) + ' ' + matFecha(m.fecha) + ' ' + m.fecha + ' ' + ({ borrador: 'Borrador', activa: 'Activa', cerrada: 'Cerrada' }[matEstado(m)] || ''));
    const pintarLista = q => {
      ul.replaceChildren();
      const n = norm(q || ''), vis = n ? todas.filter(m => textoDe(m).includes(n)) : todas.slice(0, MAT_MAX_LISTA);
      for (const m of vis) {
        const b = el('button', 'mat-it' + (mat.actual && mat.actual.id === m.id ? ' on' : ''));
        b.type = 'button';
        b.append(el('b', null, m.tipo === 'uno_a_uno' ? '1 a 1 · ' + matNombreVend(m.id_vendedor) + ' · ' + matFecha(m.fecha) : (m.tipo === 'matinal' ? 'Matinal ' : m.tipo === 'virtual' ? 'Virtual · ' : 'Vespertina ') + matFecha(m.fecha)), el('span', 'mat-est ' + matEstado(m), { borrador: 'Borrador', activa: 'Activa', cerrada: 'Cerrada' }[matEstado(m)]));
        b.addEventListener('click', () => { mat.actual = m; mat.editando = m.estado === 'borrador'; matRender(); });
        ul.append(b);
      }
      if (!vis.length) ul.append(el('p', 'hint', 'No hay reuniones con esa búsqueda.'));
      else if (!n && todas.length > MAT_MAX_LISTA) ul.append(el('p', 'hint', `Se muestran las ${MAT_MAX_LISTA} más recientes. Buscá por fecha, tipo o vendedor para ver las demás (${todas.length} en total).`));
    };
    if (todas.length > MAT_MAX_LISTA) {
      const bus = el('input', 'mat-buscar'); bus.type = 'search'; bus.placeholder = 'Buscar reunión: fecha, tipo, vendedor…'; bus.setAttribute('aria-label', 'Buscar reunión');
      bus.addEventListener('input', () => pintarLista(bus.value)); der.append(bus);
    }
    pintarLista('');
    der.append(ul); caja.append(der);
  }
  caja.append(cal);
  return caja;
}

/* ---------- Mati: editor de temas, archivos y autorización ---------- */
async function matEditor() {
  const m = mat.actual, caja = el('section', 'card mat-ed');
  const { data: arch } = await sb.from('matinal_archivos').select('*').eq('matinal_id', m.id).order('subido_en');
  mat.archivos = arch || [];
  caja.append(el('h3', null, (m.tipo === 'matinal' ? 'Matinal ' : m.tipo === 'virtual' ? 'Virtual · ' : 'Vespertina ') + matFecha(m.fecha)));
  caja.append(el('p', 'hint', 'Los temas obligatorios ya están incluidos. Podés elegir todos los opcionales que quieras. Los vendedores la ven recién cuando la autorices.'));
  const gOb = el('div', 'mat-grid'), gOp = el('div', 'mat-grid');
  caja.append(el('h4', 'mat-sec', 'Obligatorios'), gOb, el('h4', 'mat-sec', 'Opcionales'), gOp);
  const temas = MAT_TEMAS.map(t => ({ ...(m.temas.find(x => x.k === t.k) || { k: t.k, on: matOb(t, m) || matSug(t, m), txt: '', meses: 3 }) }));
  const refs = {};
  for (const t of MAT_TEMAS) {
    const e = temas.find(x => x.k === t.k), ob = matOb(t, m), box = el('div', 'mat-tema' + (ob ? ' ob' : ''));
    const lab = el('label', 'mat-chk'), cb = el('input'); cb.type = 'checkbox'; cb.checked = e.on || ob; cb.disabled = ob;
    lab.append(el('span', 'mat-ico', t.ico), el('b', null, t.n));
    if (ob) lab.append(el('em', 'mat-ob', 'Incluido')); else { const sw = el('span', 'mat-sw'); if (matSug(t, m)) lab.append(el('em', 'mat-ob', 'Sugerido')); lab.append(cb, sw); }
    box.append(lab);
    const det = el('div', 'mat-det'); det.hidden = !cb.checked || !!t.ob; box.classList.toggle('on', cb.checked);
    cb.addEventListener('change', () => { det.hidden = !cb.checked; box.classList.toggle('on', cb.checked); });
    if (t.ayuda) det.append(el('small', 'hint', t.ayuda));
    let tx = null, me = null;
    if (t.texto) { tx = el('textarea'); tx.rows = 3; tx.placeholder = 'Lo que querés decir o mostrar en este tema'; tx.value = e.txt || ''; det.append(tx); }
    if (t.meses) { me = el('input'); me.type = 'number'; me.min = 1; me.max = 12; me.value = e.meses || 3; const l = el('label', null, 'Plazo en meses: '); l.append(me); det.append(l); }
    if (t.archivos) det.append(matArchivosBox(t.k));
    let rc = null;
    if (t.k === 'reconocimientos') {
      rc = el('select'); for (const [v, tt] of [['sem', 'De la semana anterior'], ['mes', 'Del mes anterior'], ['ambos', 'Los dos (semana y mes)']]) { const o = el('option', null, tt); o.value = v; rc.append(o); }
      rc.value = e.rec || (matEsPrimera(m) ? 'mes' : 'sem');
      const l = el('label', null, 'Qué reconocimientos mostrar: '); l.append(rc); det.append(l);
    }
    box.append(det); (ob ? gOb : gOp).append(box);
    refs[t.k] = { cb, tx, me, rc };
  }
  // Máximo 2 temas opcionales por reunión
  const MAX_OP = 99, opc = MAT_TEMAS.filter(t => !matOb(t, m)), nOp = () => opc.filter(t => refs[t.k].cb.checked).length;
  const aviso = el('p', 'mat-comp-msg'); gOp.before(aviso);
  for (const t of opc) refs[t.k].cb.addEventListener('change', () => {
    if (refs[t.k].cb.checked && nOp() > MAX_OP) { refs[t.k].cb.checked = false; refs[t.k].cb.dispatchEvent(new Event('change')); aviso.textContent = 'Podés elegir como máximo 2 temas opcionales. Sacá uno para poder elegir otro.'; } else aviso.textContent = '';
  });

  const recoger = () => MAT_TEMAS.map(t => ({ k: t.k, on: matOb(t, m) || refs[t.k].cb.checked, txt: refs[t.k].tx ? refs[t.k].tx.value : '', meses: refs[t.k].me ? Number(refs[t.k].me.value) || 3 : 3, ...(refs[t.k].rc ? { rec: refs[t.k].rc.value } : {}) }));
  const fila = el('div', 'mat-fila');
  const g = el('button', 'btn sec', 'Guardar'), a = el('button', 'btn', m.estado === 'activa' ? 'Guardar cambios' : 'Autorizar y activar');
  const x = el('button', 'btn sec', 'Volver'); g.type = a.type = x.type = 'button';
  const guardar = async estado => {
    if (nOp() > MAX_OP) { aviso.textContent = 'Esta reunión tiene más de 2 temas opcionales: dejá solo 2 para guardar.'; return; }
    const cambios = { temas: recoger() }; if (estado) { cambios.estado = estado; if (estado === 'activa' && m.estado !== 'activa') cambios.activada_en = new Date().toISOString(); }
    const { error } = await sb.from('matinales').update(cambios).eq('id', m.id);
    if (error) { alert(msgErr(error)); return false; } return true;
  };
  g.addEventListener('click', async () => { if (await guardar()) { mat.editando = false; await cargarMatinal(); } });
  a.addEventListener('click', async () => {
    if (await guardar('activa')) { mat.editando = false; await cargarMatinal(); } });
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
        if (!f.ruta.startsWith('pdv:')) await sb.storage.from('matinal').remove([f.ruta]);
        await sb.from('matinal_archivos').delete().eq('id', f.id);
        mat.archivos = mat.archivos.filter(y => y.id !== f.id); pintar();
      });
      r.append(el('span', null, f.nombre), b);
      if (tema === 'nuevos' || tema === 'ejecucion') {
        const c = el('input'); c.type = 'text'; c.placeholder = tema === 'nuevos' ? 'Comentario de este producto (opcional)' : 'Comentario de esta foto (opcional)'; c.value = f.comentario || ''; c.className = 'mat-arch-com';
        c.addEventListener('change', async () => { f.comentario = c.value.trim(); const q = await sb.from('matinal_archivos').update({ comentario: f.comentario || null }).eq('id', f.id); if (q.error) alert(msgErr(q.error)); });
        r.append(c);
      }
      lista.append(r);
    }
  };
  const inp = el('input'); inp.type = 'file'; inp.multiple = true;
  if (tema === 'ejecucion') inp.accept = 'image/*,video/*';
  if (tema === 'nuevos') inp.accept = 'image/*';
  inp.addEventListener('change', async () => {
    for (let f of inp.files) {
      if (f.size > 50 * 1024 * 1024) { alert(f.name + ' pesa más de 50 MB.'); continue; }
      if (esHeic(f)) { try { f = await heicAJpeg(f); } catch (e) { alert('No se pudo convertir ' + f.name + ' (formato de iPhone). Probá sacarla como JPG.'); continue; } }
      const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, ''), ruta = `${mat.actual.id}/${tema}-${crypto.randomUUID()}.${ext}`;
      const up = await sb.storage.from('matinal').upload(ruta, f, { contentType: f.type || 'application/octet-stream' });
      if (up.error) { alert(up.error.message); continue; }
      const { data, error } = await sb.from('matinal_archivos').insert({ matinal_id: mat.actual.id, tema, nombre: f.name, ruta, mime: f.type }).select().single();
      if (!error) mat.archivos.push(data);
      if (tema === 'bees' && typeof beesProcesar === 'function') {
        const msg = el('div', 'mat-bees-msg', 'Leyendo ' + f.name + '…'); caja.append(msg);
        try { msg.textContent = await beesProcesar(f, mat.actual.fecha.slice(0, 7)); msg.classList.add('ok'); }
        catch (e) { msg.textContent = '⚠ ' + f.name + ': ' + e.message; msg.classList.add('mal'); }
      }
    }
    inp.value = ''; pintar();
  });
  if (tema === 'ejecucion') caja.append(el('p', 'hint', 'En la reunión se muestran solas las ejecuciones cargadas en el Gestor de PDV en los últimos 30 días. Acá podés agregar otras fotos o videos, que se muestran aparte.'));
  caja.append(inp, lista); pintar(); return caja;
}

// Ejecución: elegir entre las fotos que cargaron los vendedores en el Gestor de puntos de venta (repositorio del mes)
function matElegirPdv(repintar) {
  const caja = el('div', 'mat-pdv'), mes = el('input'); mes.type = 'month'; mes.value = pdvMesIso();
  const lab = el('label', 'pdv-repo-mes', 'Fotos de ejecución de PDV · mes '); lab.append(mes);
  const est = el('p', 'hint'), g = el('div', 'pdv-mosaicos');
  caja.append(lab, est, g);
  const cargar = async () => {
    est.textContent = 'Cargando…'; g.replaceChildren();
    const q = await sb.rpc('pdv_repositorio', { p_mes: mes.value + '-01' });
    if (q.error) { est.textContent = msgErr(q.error); return; }
    const filas = q.data || [];
    est.textContent = filas.length ? 'Tocá las que querés mostrar en la reunión.' : 'No hay fotos de ejecución cargadas en este mes.';
    for (const m of filas) {
      const ruta = 'pdv:' + m.ruta, w = el('figure', 'pdv-mosaico pdv-elegible'), src = sb.storage.from('pdv-fotos').getPublicUrl(m.ruta).data.publicUrl;
      if (m.tipo === 'video') { const v = el('video', 'pdv-th'); v.src = src; v.muted = true; v.preload = 'metadata'; w.append(v); } else { const im = el('img', 'pdv-th'); im.src = src; im.alt = ''; im.loading = 'lazy'; w.append(im); }
      const nombre = `${clienteN(m.n, m.cliente)}${m.categoria ? ' · ' + m.categoria : ''}${m.cargo ? ' · ' + m.cargo : ''}`;
      w.append(el('figcaption', null, `${new Date(m.fecha).toLocaleDateString('es-AR')} · ${nombre}`));
      const marca = el('span', 'pdv-tilde', '✓'); w.append(marca);
      const hay = () => mat.archivos.find(a => a.tema === 'ejecucion' && a.ruta === ruta);
      w.classList.toggle('on', !!hay());
      w.addEventListener('click', async () => {
        const ya = hay();
        if (ya) { const r = await sb.from('matinal_archivos').delete().eq('id', ya.id); if (r.error) { alert(msgErr(r.error)); return; } mat.archivos = mat.archivos.filter(a => a.id !== ya.id); }
        else {
          const r = await sb.from('matinal_archivos').insert({ matinal_id: mat.actual.id, tema: 'ejecucion', nombre, ruta, mime: m.tipo === 'video' ? 'video/mp4' : 'image/jpeg', comentario: nombre }).select().single();
          if (r.error) { alert(msgErr(r.error)); return; } mat.archivos.push(r.data);
        }
        w.classList.toggle('on', !!hay()); repintar();
      });
      g.append(w);
    }
  };
  mes.addEventListener('change', cargar); cargar(); return caja;
}

/* ---------- La reunión (vendedor y Mati) ---------- */
/* ---------- Respaldo: foto de los datos de cada reunión ---------- */
async function matGuardarFoto(m, per, datos, av, extra) {
  const snap = { generado: new Date().toISOString(), periodo: per, datos, avance: av, extra: extra || null };
  const { error } = await sb.from('matinales').update({ snapshot: snap, snapshot_en: snap.generado }).eq('id', m.id);
  return !error;
}
async function matCapturar(m) {
  const per = matPeriodo(m.fecha, m);
  const r = await sb.rpc('matinal_general', { p_desde: per.desde, p_hasta: per.hasta, p_fecha: matFechaRuta(m), p_meses: (m.temas.find(t => t.k === 'altas') || {}).meses || 3 });
  const av = await matAvanceDatos(matFechaAvance(m));
  if (r.error || av.error) return false;
  const ex = await matExtra(m);
  return matGuardarFoto(m, per, r.data, av, ex);
}

// Stock y gráficos de altas (solo administración)
async function matExtra(m) {
  const on = k => (m.temas.find(t => t.k === k) || {}).on;
  if (!esJefe || !(on('stock') || on('altas'))) return null;
  const r = await sb.rpc('matinal_extra', { p_fecha: m.fecha, p_meses: (m.temas.find(t => t.k === 'altas') || {}).meses || 3 });
  if (r.error) return null;
  const ex = r.data || {};
  if (on('altas')) { const [a, pd, pm] = await Promise.all([sb.rpc('matinal_abm', { p_fecha: m.fecha }), sb.rpc('abm_mes', { p_fecha: m.fecha }), sb.rpc('abm_padron')]); if (!a.error) ex.abm = a.data; if (!pd.error) ex.padron = pd.data; if (!pm.error) ex.meses = pm.data; }
  return ex;
}

// Período de pedidos y facturación: el día anterior; los lunes, desde el viernes (viernes, sábado y domingo).
// Período de pedidos cargados y entregados de una reunión:
//  · matinal con otra matinal anterior: desde el día de la matinal anterior hasta el día anterior a esta (miércoles: lunes y martes; viernes: miércoles y jueves; lunes: viernes a domingo). Máximo 7 días hacia atrás.
//  · primera matinal (sin historial) y vespertinas: el día anterior; los lunes, desde el viernes.
function matPeriodo(f, m) {
  const d = new Date(f + 'T12:00:00'), dow = d.getDay(), h = new Date(d), s = new Date(d);
  h.setDate(d.getDate() - 1); s.setDate(d.getDate() - (dow === 1 ? 3 : dow === 0 ? 2 : 1));
  if (m && m.tipo === 'matinal') {
    const prev = (mat.lista || []).filter(x => x.id !== m.id && x.tipo === 'matinal' && x.fecha < f).map(x => x.fecha).sort().pop();
    if (prev) { const tope = new Date(d); tope.setDate(d.getDate() - 7); const p = new Date(prev + 'T12:00:00'); return { desde: iso(p < tope ? tope : p), hasta: iso(h) }; }
  }
  return { desde: iso(s), hasta: iso(h) };
}
// Fecha de la ruta que se analiza: la matinal ve la ruta de hoy; la vespertina, la del día siguiente (los domingos no hay ruta: pasa al lunes)
function matFechaRuta(m) {
  if (!m || m.tipo !== 'vespertina') return m.fecha;
  const d = new Date(m.fecha + 'T12:00:00'); d.setDate(d.getDate() + 1); if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return iso(d);
}
const matDiaCorto = s => new Date(s + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' });
function matEtiquetaPeriodo(p) {
  return p.desde === p.hasta ? 'del ' + matFecha(p.desde) : `del ${matDiaCorto(p.desde)} al ${matDiaCorto(p.hasta)} de ${new Date(p.hasta + 'T12:00:00').toLocaleDateString('es-AR', { month: 'long' })}`;
}

async function matReunion() {
  const m = mat.actual, caja = el('div', 'mat-reu'), miId = perfilActual.idVendedor; let per = matPeriodo(m.fecha, m), snap = null;
  if (m.estado === 'cerrada') { const q = await sb.rpc('matinal_snapshot', { p_id: m.id }); snap = q.data || null; if (snap) per = snap.periodo; }
  // Paneles: Mati los ve todos y va liberando uno por uno; los vendedores ven solo los que Mati ya liberó (en la reunión cerrada, todos)
  const todosT = MAT_TEMAS.filter(t => matOb(t, m) || (m.temas.find(x => x.k === t.k) || {}).on);
  const lib = m.estado === 'cerrada' ? 999 : (Number(m.pagina_liberada) || 1);
  // En el celular no se muestran Stock ni Análisis ABM (solo en la compu)
  const movil = window.matchMedia('(max-width: 768px)').matches;
  const activos = todosT.filter(t => esJefe || (!['avance', 'reconocimientos'].includes(t.k) && todosT.indexOf(t) < lib));
  const soloCompu = t => movil && ['stock', 'altas'].includes(t.k);

  const port = el('section', 'mat-portada');
  port.append(el('small', null, m.tipo === 'matinal' ? 'Matinal' : 'Vespertina'), el('h2', null, matFecha(m.fecha)), el('p', null, esJefe ? `${activos.length} paneles · arrancá por el avance y tocá “Siguiente” para mostrarle el próximo panel a los vendedores` : 'Cada panel aparece acá cuando Mati lo abre en la reunión'));
  if (esJefe) {
    const fila = el('div', 'mat-fila');
    const ed = el('button', 'btn sec', 'Editar temas'); ed.type = 'button'; ed.addEventListener('click', () => { mat.editando = true; matRender(); });
    fila.append(ed);
    if (m.estado === 'activa') fila.append(matBotonCerrar(m));
    if (m.estado === 'borrador') port.append(el('p', 'mat-borr', 'Está en borrador: los vendedores todavía no la ven.'));
    port.append(fila);
    const eh = matBotonEliminar(true); if (eh) port.append(eh);
  }
  caja.append(port);
  if (m.estado === 'cerrada') caja.append(el('p', 'mat-guard', snap ? `Datos guardados el ${new Date(snap.generado).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}, tal como se vieron en la reunión.` : 'Esta reunión se cerró antes de guardar los datos: se muestran los de hoy.'));

  const nav = el('nav', 'mat-nav'); caja.append(nav);
  const topNav = () => { let t = 0; for (const q of ['header', '#tabs']) { const x = document.querySelector(q); if (x) { const r = x.getBoundingClientRect(); if (r.top < 60 && r.bottom > t && r.bottom < 300) t = r.bottom; } } nav.style.top = Math.round(t) + 'px'; };
  topNav(); addEventListener('resize', topNav);

  let datos = null, err = '', av = null, extra = null;
  mat.snapOn = !!snap;
  if (snap) { datos = snap.datos; av = snap.avance; extra = snap.extra || null; }
  else {
    const r = await sb.rpc('matinal_general', { p_desde: per.desde, p_hasta: per.hasta, p_fecha: matFechaRuta(m), p_meses: (m.temas.find(t => t.k === 'altas') || {}).meses || 3 });
    datos = r.error ? null : r.data; err = r.error ? msgErr(r.error) : '';
    av = esJefe ? await matAvanceDatos(matFechaAvance(m)) : null;
    extra = await matExtra(m);
    // Respaldo automático mientras la reunión está activa (y Mati la mira)
    if (esJefe && m.estado === 'activa' && datos && av && !av.error && (!m.snapshot_en || Date.now() - new Date(m.snapshot_en) > 10 * 60 * 1000)) { m.snapshot_en = new Date().toISOString(); matGuardarFoto(m, per, datos, av, extra); }
  }
  const [arch, nts] = await Promise.all([
    sb.from('matinal_archivos').select('*').eq('matinal_id', m.id).order('subido_en'),
    esJefe ? sb.from('matinal_notas').select('*').eq('matinal_id', m.id).order('creada_en') : Promise.resolve({ data: [] })
  ]);
  mat.archivos = arch.data || []; mat.notas = nts.data || [];
  await matFirmar();

  // Mapa de rutas: las de todos los vendedores (cada uno ve por dónde van los demás)
  mat.rutasMapa = (datos || []).map(v => ({ id: v.id, nombre: v.nombre, clientes: (v.ruta && !Array.isArray(v.ruta) && v.ruta.clientes) || [] }));
  if (!esJefe && datos) datos = datos.filter(v => v.id === miId);
  const paginas = [];   // { t, sec, btn }
  let cur = 0;
  const mostrar = (i, sinScroll) => {
    cur = i; paginas.forEach((p, j) => { p.sec.hidden = j !== i; p.btn.classList.toggle('on', j === i); });
    try { sessionStorage.setItem('matPag_' + m.id, String(i)); } catch (e) {}
    // Los vendedores ven siempre el panel en el que está Mati: cada vez que él cambia de pestaña se les pasa también (hacia adelante o hacia atrás)
    if (esJefe && m.estado === 'activa' && !sinScroll) liberar(paginas[i].t);
    barra && barra.actualizar && barra.actualizar();
    if (!sinScroll) scrollTo({ top: Math.max(0, caja.getBoundingClientRect().top + scrollY - 90), behavior: 'smooth' });
  };
  const barra = el('div', 'mat-lib'); barra.hidden = true;
  const marcarLib = () => paginas.forEach(pg => pg.btn.classList.toggle('lib', pg.t.k !== 'bees' && todosT.indexOf(pg.t) + 1 === (Number(m.pagina_liberada) || 1)));
  const liberar = async t => {
    if (t.k === 'bees') return;
    const nuevo = todosT.indexOf(t) + 1; if (nuevo === (Number(m.pagina_liberada) || 1)) return;
    m.pagina_liberada = nuevo; marcarLib(); barra.actualizar && barra.actualizar();
    const q = await sb.from('matinales').update({ pagina_liberada: nuevo }).eq('id', m.id);
    if (q.error) alert(msgErr(q.error));
  };
  activos.forEach((t, i) => {
    const e = m.temas.find(x => x.k === t.k) || {}, sec = el('section', 'mat-slide'); sec.id = 'mat-s-' + t.k;
    const cab = el('div', 'mat-slide-cab'); cab.append(el('span', 'mat-num', String(i + 1)), el('h3', null, matNombreTema(t, m)));
    sec.append(cab);
    const body = el('div', 'mat-slide-body'); sec.append(body);
    if (soloCompu(t)) body.append(el('p', 'mat-movil', '🖥️ Este apartado se muestra en la pantalla de la reunión. Seguí con Mati desde ahí; cuando pase al siguiente, se actualiza solo acá.'));
    else if (['pedidos', 'entregas', 'ruta', 'altas'].includes(t.k) && !datos) body.append(el('p', 'hint', err));
    else matCuerpo(body, t, e, datos, per, miId, av, extra);
    if (esJefe && t.k !== 'compromiso') { const cm = matNotaBox(t.k, null, t.n); cm.classList.add('mat-coment'); sec.append(el('h4', 'mat-coment-t', '📝 Comentarios de este apartado'), cm); }
    sec.hidden = true; caja.append(sec);
    const b = el('button', null, (t.ico ? t.ico + ' ' : '') + matNombreTema(t, m)); b.type = 'button';
    if (esJefe && todosT.indexOf(t) + 1 === lib && m.estado === 'activa') b.classList.add('lib');
    b.addEventListener('click', () => mostrar(i)); nav.append(b); paginas.push({ t, sec, btn: b });
  });
  if (!paginas.length) caja.append(el('p', 'mat-espera', '⏳ Mati todavía no abrió el primer panel. En cuanto avance en la reunión, lo vas a ver acá.'));
  // Barra de Mati: pasar al siguiente panel y mostrárselo a los vendedores
  const AVISOS = { segmentos: 'Avisales que ahora ven la lista de clientes de la semana para revisar el segmento: lo dan por bueno salvo que marquen lo contrario.', pedidos: 'Recordales a los vendedores que ahora ven en su celular el detalle de sus pedidos cargados.', entregas: 'Avisales que ahora ven en su celular cómo salieron sus pedidos.', ruta: 'Avisales que ahora ven en su celular los clientes de su ruta de hoy.', compromiso: 'Avisales que ahora tienen que cargar su compromiso: así queda registrada su asistencia.' };
  if (esJefe && m.estado === 'activa') {
    caja.append(barra);   // al final del apartado, para pasar al siguiente cuando terminás de leerlo
    barra.actualizar = () => {
      const sig = paginas[cur + 1], sigT = sig && sig.t.k !== 'bees' ? sig.t : null;
      const vis = todosT[(Number(m.pagina_liberada) || 1) - 1];
      barra.replaceChildren(el('small', null, `Los vendedores están viendo: ${vis && !['avance', 'reconocimientos'].includes(vis.k) ? vis.n : 'ningún panel todavía'}. Cuando cambies de pestaña, ellos cambian con vos.`));
      if (sigT) {
        const bn = el('button', 'btn', `Siguiente: ${matNombreTema(sigT, m)} ▸`); bn.type = 'button';
        bn.onclick = () => {
          mostrar(cur + 1);
          const aviso = AVISOS[sigT.k]; if (aviso) { const av2 = el('div', 'mat-aviso', '📣 ' + aviso); caja.insertBefore(av2, caja.querySelector('.mat-slide:not([hidden])')); setTimeout(() => av2.remove(), 15000); }
        };
        barra.append(bn);
      }
    };
    barra.hidden = false;
  }
  let ini = 0;
  if (esJefe) { try { ini = Math.min(paginas.length - 1, Math.max(0, Number(sessionStorage.getItem('matPag_' + m.id)) || 0)); } catch (e) { ini = 0; } }
  else ini = paginas.length - 1;
  if (paginas.length) mostrar(ini, true);
  // Al abrir la reunión, los vendedores pasan a ver el mismo panel en el que está Mati (no el que haya quedado de antes)
  if (esJefe && m.estado === 'activa' && paginas.length) liberar(paginas[ini].t);
  // Los vendedores NO cambian de panel: ven solo el que Mati liberó en ese momento (la botonera queda oculta)
  if (!esJefe) {
    nav.hidden = true;
    // Si Mati ya pasó el panel del compromiso y el vendedor todavía no lo cargó, queda un aviso compacto arriba (cerrado) hasta que lo cargue o cierre la matinal
    const kc = paginas.findIndex(p => p.t.k === 'compromiso');
    if (m.estado === 'activa' && miId != null && kc >= 0 && ini > kc) {
      sb.from('compromisos_dia').select('kg_compromiso,clientes_compromiso').eq('fecha', m.fecha).eq('id_vendedor', miId).maybeSingle().then(q => {
        const c = q && q.data; if (c && c.kg_compromiso != null && c.clientes_compromiso != null) return;
        const pc = el('details', 'mat-comp-fijo'); pc.append(el('summary', null, '🎯 Falta cargar tu compromiso del día · tocá acá'));
        matCompromiso(pc, m.fecha, miId); caja.insertBefore(pc, caja.querySelector('.mat-slide'));
      });
    }
  }
  // Los vendedores consultan cada tanto si Mati liberó un panel nuevo
  clearInterval(window.__matPoll);
  if (!esJefe && m.estado === 'activa') {
    window.__matPoll = setInterval(async () => {
      if (!document.body.contains(caja)) { clearInterval(window.__matPoll); return; }
      const q = await sb.from('matinales').select('pagina_liberada,estado').eq('id', m.id).maybeSingle();
      if (q.data && (q.data.pagina_liberada !== m.pagina_liberada || q.data.estado !== m.estado)) { clearInterval(window.__matPoll); m.pagina_liberada = q.data.pagina_liberada; m.estado = q.data.estado; matRender(); }
    }, 5000);
  }
  if (esJefe) {
    caja.append(matPendientes());
    if (m.estado === 'activa') { const f = el('section', 'mat-cerrar-caja'); f.append(el('p', null, 'Cuando terminen la reunión, cerrala para guardar todo: cada área recibe por mail lo suyo y vos recibís el resumen completo.'), matBotonCerrar(m, true)); caja.append(f); }
  }
  return caja;
}

// Botón para cerrar la reunión: guarda los datos, registra quién cerró y dispara el mail con los pendientes
function matBotonCerrar(m, grande) {
  const c = el('button', grande ? 'btn mat-cerrar' : 'btn sec', m.tipo === 'uno_a_uno' ? 'Cerrar 1 a 1' : 'Cerrar matinal'); c.type = 'button';
  c.addEventListener('click', async () => {
    if (!confirm('¿Cerrar ' + (m.tipo === 'uno_a_uno' ? 'el 1 a 1' : m.tipo === 'matinal' ? 'la matinal' : 'la vespertina') + '? Se guardan los datos, cada área recibe por mail lo que le toca y te llega el resumen completo.')) return;
    c.disabled = true; c.textContent = 'Guardando datos…';
    if (m.tipo === 'uno_a_uno') await unoGuardar(m); else await matCapturar(m);
    const u = (await sb.auth.getUser()).data.user;
    const q = await sb.from('matinales').update({ estado: 'cerrada', cerrada_por: u ? u.id : null, cerrada_en: new Date().toISOString() }).eq('id', m.id);
    if (q.error) { alert(msgErr(q.error)); c.disabled = false; c.textContent = m.tipo === 'uno_a_uno' ? 'Cerrar 1 a 1' : 'Cerrar matinal'; return; }
    await cargarMatinal();
  });
  return c;
}

async function matFirmar() {
  for (const a of mat.archivos) if (a.ruta.startsWith('pdv:')) mat.urls[a.ruta] = sb.storage.from('pdv-fotos').getPublicUrl(a.ruta.slice(4)).data.publicUrl;
  const rutas = mat.archivos.map(a => a.ruta).filter(r => !r.startsWith('pdv:')); if (!rutas.length) return;
  const { data } = await sb.storage.from('matinal').createSignedUrls(rutas, 3600);
  for (const d of data || []) if (d.signedUrl) mat.urls[d.path] = d.signedUrl;
}

// Nuevos productos y ejecución: una tarjeta por foto, con su comentario
function matNuevos(body, fs) {
  const g = el('div', 'mat-nuevos');
  for (const a of fs) {
    const u = mat.urls[a.ruta]; if (!u) continue;
    const c = el('figure', 'mat-nuevo');
    if ((a.mime || '').startsWith('video/')) { const v = el('video'); v.src = u; v.controls = true; v.preload = 'metadata'; c.append(v); }
    else { const im = el('img'); im.alt = a.comentario || a.nombre; im.loading = 'lazy'; im.addEventListener('click', () => pdvAmpliar(im.src)); matImgSrc(im, u, a); c.append(im); } if (a.comentario) c.append(el('figcaption', null, a.comentario));
    g.append(c);
  }
  if (g.children.length) body.append(g);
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

function matTabla(cols, filas, ancha) {
  const t = el('table', 'mat-tabla'), h = el('tr');
  for (const c of cols) h.append(el('th', null, c));
  t.append(h);
  for (const f of filas) { const r = el('tr'); f.forEach((c, i) => { const o = c && typeof c === 'object' ? c : { t: c }; const td = el('td', o.c || null, String(o.t ?? '')); td.dataset.l = cols[i] || ''; r.append(td); }); t.append(r); }
  const w = el('div', 'mat-scroll' + (ancha === 'cards' ? ' cards' : ancha ? ' ancha' : '')); w.append(t); return w;
}

const matSuma = (l, k) => l.reduce((s, x) => s + (Number(x[k]) || 0), 0);

// Un bloque por vendedor (todos, porque la reunión es general). El del usuario va abierto y marcado. Mati puede anotar en cada uno.
function matPorVendedor(body, datos, tema, miId, resumen, contenido) {
  if (!esJefe) {
    const v = datos.find(x => x.id === miId);
    if (!v) { body.append(el('p', 'hint', 'No hay datos para tu usuario.')); return; }
    body.append(el('p', 'mat-resumen', resumen(v)));
    const c = el('div', 'mat-vend-c solo'); contenido(c, v); body.append(c);
    return;
  }
  const lista = el('div', 'mat-vends');
  for (const v of datos) {
    const d = el('details', 'mat-vend' + (v.id === miId ? ' mio' : '')); d.open = v.id === miId;
    const s = el('summary'); s.append(el('b', null, v.nombre + (v.id === miId ? ' (vos)' : '')), el('span', null, resumen(v)));
    d.append(s);
    const c = el('div', 'mat-vend-c'); contenido(c, v); d.append(c);
    if (esJefe) d.append(matNotaBox(tema, v.id, v.nombre));
    lista.append(d);
  }
  body.append(lista);
}

const matPagoCls = p => (/contado|efectivo/i.test(p) ? 'est-ok' : /transf/i.test(p) ? 'est-hoy' : /mixto/i.test(p) ? 'est-pend' : 'est-parc');
// Forma de pago y hora reales, los que marcó el repartidor en la app de logística (si no hay, lo que dice Chess)
const MAT_PAGO = { contado: 'Efectivo', transferencia: 'Transferencia', ctacte: 'Cuenta corriente', mixto: 'Mixto' };
const matPagoTxt = (det, chess) => (det && MAT_PAGO[det.pago]) || (chess === 'Contado' ? 'Efectivo' : chess || '');
const matHoraDet = det => (det ? matHora(det.llegada || det.salida) : '');
function matEstadoLog(estado, detalle) {
  const mot = detalle ? ' · ' + detalle : '';
  return { entregado: ['Entregado', 'est-ok'], salio: ['En reparto', 'est-hoy'], cargado: ['Pedido cargado', 'est-pend'], parcial: ['Rechazo parcial' + mot, 'est-parc'], total: ['Rechazo total' + mot, 'est-mal'], noSalio: ['No salió', 'est-mal'] }[estado] || null;
}
/* Resumen del día anterior, antes del detalle por vendedor. La eficiencia sale de Chess: clientes activos de las rutas del día vs. los que hicieron pedido */
const MAT_ORIGEN_COL = { BEES: '#f59e0b', Vendo: '#14306f', Oficina: '#94a3b8' };
function matTorta(items) {
  const tot = items.reduce((s, i) => s + i.v, 0), box = el('div', 'mat-torta');
  if (!tot) { box.append(el('small', 'hint', 'Sin pedidos.')); return box; }
  const R = 60, C = 2 * Math.PI * R, ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 160 160'); svg.setAttribute('class', 'mat-torta-svg');
  let off = 0;
  for (const i of items.filter(x => x.v > 0)) { const c = document.createElementNS(ns, 'circle'), len = i.v / tot * C; c.setAttribute('cx', 80); c.setAttribute('cy', 80); c.setAttribute('r', R); c.setAttribute('fill', 'none'); c.setAttribute('stroke', i.color); c.setAttribute('stroke-width', 34); c.setAttribute('stroke-dasharray', `${len} ${C - len}`); c.setAttribute('stroke-dashoffset', -off); c.setAttribute('transform', 'rotate(-90 80 80)'); svg.append(c); off += len; }
  const leg = el('div', 'mat-torta-leg');
  for (const i of items) { const f = el('div'); const p = el('i'); p.style.background = i.color; f.append(p, el('span', null, `${i.et}: ${i.v} (${nf0.format(i.v / tot * 100)}%)`)); leg.append(f); }
  box.append(svg, leg); return box;
}
function matResumenDia(caja, datos, per) {
  const filas = datos.map(v => {
    const e = v.efi || {}, act = Number(e.activos) || 0, con = Number(e.con_pedido) || 0;
    return { id: v.id, nombre: v.nombre, ped: v.pedidos.length, cli: new Set(v.pedidos.map(p => p.id_cliente)).size, kg: matSuma(v.pedidos, 'kg'), act, con, efi: act > 0 ? con / act * 100 : null, pos: e.posicion, de: e.de, origen: v.pedidos.reduce((o, p) => { const k = p.origen || 'Sin dato'; o[k] = (o[k] || 0) + 1; return o; }, {}) };
  });
  const T = k => filas.reduce((s, f) => s + (f[k] || 0), 0), act = T('act'), efiT = act > 0 ? T('con') / act * 100 : null;
  caja.append(matChips([['Pedidos cargados', nf0.format(T('ped'))], ['Clientes con pedido', nf0.format(T('con'))], ['Kg pedidos', nf0.format(T('kg'))], ['Eficiencia de visita', efiT == null ? '—' : nf0.format(efiT) + '%']]));
  if (!esJefe) {
    const f = filas[0]; if (!f) return;
    const p = el('p', 'mat-lead'); p.textContent = f.efi == null ? 'No hay clientes activos en tus rutas de ese día.' : `Tu eficiencia de visita: ${nf0.format(f.efi)}% (${f.con} de ${f.act} clientes activos de tu ruta). ${f.pos ? `Estás en el puesto ${f.pos} de ${f.de}.` : ''}`;
    caja.append(p); return;
  }
  const org = {}; for (const f of filas) for (const k in f.origen) org[k] = (org[k] || 0) + f.origen[k];
  const rank = filas.filter(f => f.efi != null).sort((a, b) => b.efi - a.efi);
  const dosCol = el('div', 'mat-res-cols');
  const pod = el('div', 'panel mat-gpanel'); pod.append(el('h4', null, '🏆 Podio de eficiencia de visita'), el('small', 'hint', 'Clientes activos de la ruta del día que hicieron pedido ÷ clientes activos de esa ruta (según Chess).'));
  const podio = el('div', 'mat-podio');
  [[1, 'p2', '🥈'], [0, 'p1', '🥇'], [2, 'p3', '🥉']].forEach(([i, cls, medalla]) => {
    const f = rank[i], c = el('div', 'mat-pod ' + cls);
    if (f) c.append(el('span', 'mat-pod-med', medalla), el('b', null, f.nombre), el('strong', null, nf0.format(f.efi) + '%'), el('small', null, `${f.con} de ${f.act}`));
    c.append(el('div', 'mat-pod-base', String(i + 1))); podio.append(c);
  });
  pod.append(podio); dosCol.append(pod);
  dosCol.append(matPanel('¿Por dónde se cargaron los pedidos?', 'Bees o Vendo.', matTorta(Object.keys(org).sort().map(k => ({ et: k, v: org[k], color: MAT_ORIGEN_COL[k] || '#cbd5e1' })))));
  caja.append(dosCol);
}
const MAT_EMERG = [['911', 'Emergencias · Policía', 'Número único: policía, ambulancia y bomberos'], ['100', 'Bomberos', 'Incendios, accidentes y rescates'], ['107', 'Emergencias médicas (SAME)', 'Ambulancia y atención médica urgente'], ['103', 'Defensa Civil', 'Catástrofes e inundaciones'], ['144', 'Violencia de género', 'Línea de atención y contención']];
function matSeguridad(body) {
  body.append(el('p', 'mat-lead', 'Teléfonos de emergencia: gratuitos y las 24 horas. Ante cualquier situación en la ruta, llamar y avisar después al supervisor.'));
  const g = el('div', 'mat-emerg');
  for (const [n, t, d] of MAT_EMERG) { const a = el('a', 'mat-emerg-it'); a.href = 'tel:' + n; a.append(el('span', 'mat-emerg-n', n), el('span', 'mat-emerg-t', ''), el('small', null, d)); a.querySelector('.mat-emerg-t').append(el('b', null, t)); g.append(a); }
  const emp = el('div'); body.append(g, emp); contactosEmpresa(emp);
}
function matCuerpo(body, t, e, datos, per, miId, av, extra) {
  if (t.k === 'ctasctes') { matCtasCtes(body, miId); if (e && e.txt) body.append(el('p', 'mat-txt', e.txt)); return; }
  if (t.k === 'rechazos') { matRechazos(body); if (e && e.txt) body.append(el('p', 'mat-txt', e.txt)); return; }
  if (t.k === 'agenda') { matAgenda(body, mat.actual.fecha); if (e && e.txt) body.append(el('p', 'mat-txt', e.txt)); return; }
  if (t.k === 'seguridad') { matSeguridad(body); if (e && e.txt) body.append(el('p', 'mat-txt', e.txt)); return; }
  if (t.k === 'avance') { if (matEsPrimera(mat.actual)) body.append(el('p', 'hint', 'Primera reunión del mes: se muestra el cierre del mes anterior.')); matAvance(body, av); return; }
  if (t.k === 'reconocimientos') { matReconocimientos(body, av, e); return; }
  if (t.k === 'segmentos') { matSegmentos(body, mat.actual.fecha, miId); return; }
  if (t.k === 'compromiso') {
    const soloYo = esJefe ? null : miId;
    matCumplimiento(body, mat.actual.fecha, { paso: '1', titulo: '¿Cumpliste lo de ayer?', tituloJefe: '¿Cumplieron lo de ayer?', ayuda: 'Compara el compromiso con los pedidos cargados ese mismo día, estén facturados o no. Verde: llegó. Rojo: no llegó.', soloId: soloYo });
    matCumplimiento(body, mat.actual.fecha, { paso: '2', hace: 14, titulo: 'La última vez que hiciste esta ruta', tituloJefe: 'La última vez que hicieron esta ruta', ayuda: 'Es el mismo día de la semana, hace dos semanas: cuánto se habían comprometido y cuánto cargaron en pedidos ese día.', soloId: soloYo });
    if (esJefe) matCompromisosJefe(body, mat.actual.fecha); else if (miId != null) { body.append(el('p', 'hint', 'Con lo que viste en los dos pasos anteriores y en el análisis de tu ruta, cargá tu compromiso de hoy. Podés completarlo hasta que cierre la matinal; después podés subirlo, pero no bajarlo. Así queda registrada tu asistencia.')); matCompromiso(body, mat.actual.fecha, miId, { pasada: mat.actual.fecha < iso(new Date()) }); }
    return;
  }
  if (t.k === 'pedidos') {
    const todos = datos.flatMap(v => v.pedidos);
    body.append(el('p', 'mat-lead', `Pedidos cargados ${matEtiquetaPeriodo(per)}, todavía sin facturar`));
    const resumen = el('div', 'mat-resumen'); body.append(resumen); matResumenDia(resumen, datos, per);
    const multi = per.desde !== per.hasta;
    matPorVendedor(body, datos, t.k, miId, v => `${v.pedidos.length} pedidos · ${nf0.format(matSuma(v.pedidos, 'kg'))} kg`, (c, v) => {
      if (!v.pedidos.length) { c.append(el('p', 'hint', 'Sin pedidos en el período.')); return; }
      const org = { BEES: 'est-parc', Vendo: 'est-hoy' }, enDia = v.pedidos.filter(x => x.corresponde).length;
      const cnt = k => v.pedidos.filter(x => x.origen === k).length;
      const filasT = v.pedidos.map(x => { return [...(multi ? [matDiaCorto(x.fecha_pedido)] : []), x.id_cliente, x.cliente || '', x.origen ? { t: x.origen, c: 'mat-est2 ' + (org[x.origen] || 'est-pend') } : '—', x.hora || '—', nf1.format(Number(x.kg) || 0),
        x.corresponde ? { t: 'SÍ', c: 'mat-si' } : { t: 'NO' + (x.ruta_dias ? ` (ruta ${x.ruta_dias.split(',').join('/')})` : ' (sin ruta ese día)'), c: 'mat-no' },
      ]; });
      const tot = c0 => ({ t: c0, c: 'mat-tot' });
      filasT.push([...(multi ? [tot('')] : []), tot('TOTAL'), tot(`${v.pedidos.length} pedidos`), tot(''), tot(''), tot(nf1.format(matSuma(v.pedidos, 'kg'))), tot(`${enDia} de ${v.pedidos.length} en su día`)]);
      c.append(matTabla([...(multi ? ['Día'] : []), 'N° cliente', 'Razón social', 'Origen', 'Hora', 'Kg', '¿Corresponde el día?'], filasT, 'cards'));
      c.append(el('small', 'hint', `BEES ${cnt('BEES')} · Vendo ${cnt('Vendo')}`));
    });
  } else if (t.k === 'entregas') {
    body.append(el('p', 'mat-lead', `Qué pasó con los pedidos ${matEtiquetaPeriodo(per)}`));
    const hoy = mat.actual.fecha;
    // Estado de cada pedido según Chess: facturado, o sin facturar (con la fecha de entrega prometida)
    // Con datos de la app de logística (entregas): el estado real de cada pedido
    const real = datos.some(v => (v.entregas || []).length);
    const estadosL = v => (v.entregas || []).map(x => {
      const t = x.tarde === true, mot = x.detalle ? ' · ' + x.detalle : '';
      let r;
      if (x.estado === 'entregado') r = t ? ['Entregado · cargado fuera de horario', 'est-okt', 5, 'ent_t'] : ['Entregado', 'est-ok', 6, 'ent'];
      else if (x.estado === 'salio') r = [t ? 'En reparto · cargado fuera de horario' : 'En reparto', 'est-hoy', 3, 'rep'];
      else if (x.estado === 'cargado') r = [(t ? 'Pedido cargado fuera de horario' : 'Pedido cargado') + mot, 'est-pend', 4, 'car'];
      else if (x.estado === 'parcial') r = ['Rechazo parcial' + mot, 'est-parc', 1, 'rp'];
      else if (x.estado === 'total') r = ['Rechazo total' + mot, 'est-mal', 0, 'rt'];
      else if (x.estado === 'noSalio') r = ['No salió (no se facturó)', 'est-mal', 0, 'ns'];
      else r = [x.estado || 'Sin dato', 'est-pend', 4, 'otro'];
      return { dia: x.dia, cliente: clienteN(x.id_cliente, x.cliente), imp: x.importe, pago: matPagoTxt(x.det, x.pago), hora: matHoraDet(x.det), transp: x.transportista || '', mot: x.detalle || '', est: r[0], c: r[1], o: r[2], g: r[3] };
    }).sort((a, b) => a.o - b.o || b.imp - a.imp);
    const estados = v => real ? estadosL(v) : [
      // reuniones guardadas antes del cambio: sin estado por pedido, se agrega lo facturado del período
      ...(v.pedidos.some(x => x.facturado !== undefined) ? [] : v.facturado.map(x => ({ dia: x.fecha, cliente: clienteN(x.id_cliente, x.cliente), imp: x.importe, est: 'Facturado', c: 'est-ok', o: 3 }))),
      ...v.pedidos.map(x => {
        if (x.facturado === true) return { dia: x.fecha_pedido, cliente: clienteN(x.id_cliente, x.cliente), imp: x.importe, est: 'Facturado', c: 'est-ok', o: 3 };
        const e = x.fecha_entrega || '';
        const venc = e && e < hoy, esh = e && e === hoy;
        return { dia: x.fecha_pedido, cliente: clienteN(x.id_cliente, x.cliente), imp: x.importe, est: venc ? 'Sin facturar · entrega vencida' : esh ? 'Sin facturar · entrega hoy' : 'Sin facturar · entrega ' + (e || 'sin fecha'), c: venc ? 'est-mal' : esh ? 'est-hoy' : 'est-pend', o: venc ? 0 : esh ? 1 : 2 };
      })
    ].sort((a, b) => a.o - b.o || b.imp - a.imp);
    const todos = datos.flatMap(estados), cuenta = c => todos.filter(x => x.c === c).length;
    const leyenda = el('div', 'mat-leyenda');
    if (real) for (const [g, c, t2] of [['car', 'est-pend', 'Pedido cargado'], ['rep', 'est-hoy', 'En reparto'], ['ent', 'est-ok', 'Entregado'], ['ent_t', 'est-okt', 'Entregado (cargado fuera de horario)'], ['rp', 'est-parc', 'Rechazo parcial'], ['rt', 'est-mal', 'Rechazo total'], ['ns', 'est-mal', 'No salió']]) leyenda.append(el('span', 'mat-tag ' + c, `${t2}: ${todos.filter(x => x.g === g).length}`));
    else for (const [c, t2] of [['est-ok', 'Facturado'], ['est-mal', 'Entrega vencida'], ['est-hoy', 'Entrega hoy'], ['est-pend', 'Entrega programada']]) leyenda.append(el('span', 'mat-tag ' + c, `${t2}: ${cuenta(c)}`));
    body.append(leyenda);
    if (real) matEntregasGraficos(body, todos);
    if (!real) body.append(el('p', 'hint', 'Todavía no llegan los datos de la app de logística: se muestra el estado según Chess.'));
    const a = el('a', 'btn', 'Abrir la app de logística'); a.href = MAT_LOGISTICA; a.target = '_blank'; a.rel = 'noopener noreferrer'; body.append(a);
    const multi = per.desde !== per.hasta;
    matPorVendedor(body, datos, t.k, miId, v => { const l = estados(v); return real ? `${l.filter(x => x.c === 'est-ok' || x.c === 'est-okt').length} entregados · ${l.filter(x => x.c === 'est-mal' || x.c === 'est-parc').length} con problemas · ${l.length} en total` : `${l.filter(x => x.c === 'est-ok').length} facturados · ${l.filter(x => x.c === 'est-mal').length} con entrega vencida`; }, (c, v) => {
      const l = estados(v);
      if (!l.length) c.append(el('p', 'hint', 'Sin pedidos ni facturación en el período.'));
      else c.append(matTabla([...(multi ? ['Día'] : []), 'Cliente', 'Estado', ...(real ? ['Hora', 'Transportista', 'Pago'] : [])], l.map(x => [...(multi ? [matDiaCorto(x.dia)] : []), x.cliente, { t: x.est, c: 'mat-est2 ' + x.c }, ...(real ? [x.hora ? x.hora + ' hs' : '—', x.transp || '—', x.pago ? { t: x.pago, c: 'mat-est2 ' + matPagoCls(x.pago) } : '—'] : [])]), 'cards'));
    });
  } else if (t.k === 'ruta') {
    body.append(el('p', 'mat-lead', mat.actual.tipo === 'vespertina' ? `Ruta de mañana, ${matFecha(matFechaRuta(mat.actual))}` : `Ruta de hoy, ${matFecha(mat.actual.fecha)}`));
    const N = R => (R && !Array.isArray(R) ? R : null);
    matMapaRutas(body, mat.rutasMapa || [], miId);
    matPorVendedor(body, datos, t.k, miId, v => N(v.ruta) ? `${v.ruta.total} clientes · ${v.ruta.inactivos.length} sin comprar · ${v.ruta.grandes.length} grandes · ${v.ruta.cuentas.length} con deuda` : `${(v.ruta || []).length} clientes`, (c, v) => {
      const R = N(v.ruta);
      if (!R) { c.append(el('p', 'hint', 'Esta reunión se guardó con el formato anterior de la ruta.')); return; }
      if (!R.total) { c.append(el('p', 'hint', 'No tiene clientes en esta ruta.')); return; }
      if (R.clientes) {
        const cc = new Map((R.cuentas || []).map(x => [x.id_cliente, x]));
        const FIL = [['todos', 'Todos', () => true], ['inactivo', 'Hace mucho que no nos compran', x => x.inactivo], ['grande', 'Grandes que todavía no compraron', x => x.grande], ['deuda', 'Cuenta corriente vencida', x => x.deuda], ['nomes', 'No compraron este mes', x => !x.compro_mes]];
        const barra = el('div', 'mat-rtabs'), tabla = el('div'); let sel = 'todos', det = null;
        sb.rpc('ruta_detalle', { p_ids: R.clientes.map(x => x.id_cliente), p_fecha: matFechaRuta(mat.actual) }).then(q => { if (!q.error && q.data) { det = q.data; pintarR(); } }); cargarGeo().then(() => pintarR());
        const pintarR = () => {
          const f = FIL.find(z => z[0] === sel), l = R.clientes.filter(f[2]);
          if (sel === 'inactivo') l.sort((a, b) => (b.dias_sin_comprar ?? 1e9) - (a.dias_sin_comprar ?? 1e9));
          const conVenc = esJefe && l.some(x => x.deuda && cc.get(x.id_cliente));
          tabla.replaceChildren(l.length ? matRutaTarjetas(l, cc, det, conVenc) : el('p', 'hint', 'Ninguno.'));
          [...barra.children].forEach((b, j) => b.classList.toggle('on', FIL[j][0] === sel));
        };
        FIL.forEach(([k, t2, fn]) => { const b = el('button', 'mat-rtab'); b.type = 'button'; b.append(el('span', null, t2), el('b', null, String(R.clientes.filter(fn).length))); b.onclick = () => { sel = k; pintarR(); }; barra.append(b); });
        c.append(el('small', 'hint', `Los ${R.clientes.length} clientes de la ruta de hoy. Tocá un filtro para ver solo algunos.`), barra, tabla); pintarR();
        matAnuladosRuta(c, v.id); return;
      }
      const tabs = el('div', 'mat-rtabs'), paneles = [];
      const sub = (titulo, ayuda, cols, filas) => {
        const i = paneles.length, btn = el('button', 'mat-rtab' + (i === 0 ? ' on' : ''));
        btn.type = 'button'; btn.append(el('span', null, titulo), el('b', null, String(filas.length)));
        const pan = el('div', 'mat-rpan'); pan.hidden = i !== 0;
        pan.append(el('small', 'hint', ayuda), filas.length ? matTabla(cols, filas) : el('p', 'hint', 'Ninguno.'));
        btn.onclick = () => { paneles.forEach((x, j) => { x.hidden = j !== i; }); [...tabs.children].forEach((x, j) => x.classList.toggle('on', j === i)); };
        tabs.append(btn); paneles.push(pan);
      };
      sub('Hace mucho que no nos compran', 'Clientes de la ruta de hoy sin compras hace más de 30 días.', ['Cliente', 'Última compra', 'Días sin comprar'],
        R.inactivos.map(x => [clienteN(x.id_cliente, x.cliente), x.ultima_compra || 'sin compras desde octubre', x.dias_sin_comprar ?? '']));
      sub('Grandes clientes que todavía no compraron este mes', 'Compraron fuerte en meses anteriores y este mes todavía no.', ['Cliente', 'Última compra'],
        R.grandes.map(x => [clienteN(x.id_cliente, x.cliente), x.ultima_compra || '']));
      sub('Cuentas corrientes a revisar', 'Clientes de la ruta con deuda vencida.', [...['Cliente'], ...(esJefe ? ['Vencido', 'Saldo'] : []), 'Antigüedad', 'Última gestión'],
        R.cuentas.map(x => [clienteN(x.id_cliente, x.cliente), ...(esJefe ? [matPlata(x.vencido), matPlata(x.saldo)] : []), x.antiguedad != null ? x.antiguedad + ' días' : '', x.ultima_gestion || 'sin gestión']));
      c.append(tabs, ...paneles);
    });
  } else if (t.k === 'altas') {
    const meses = e.meses || 3;
    if (esJefe && extra && extra.abm) matAbm(body, extra.abm, extra.padron, extra.meses, datos);
    body.append(el('p', 'mat-lead', `Detalle de altas de los últimos ${meses} meses y cuántas ya compraron`));
    matPorVendedor(body, datos, t.k, miId, v => `${v.altas.altas} altas · ${v.altas.compraron} compraron`, (c, v) => {
      if (!v.altas.detalle.length) c.append(el('p', 'hint', 'Sin altas en el período.'));
      else c.append(matTabla(['Cliente', 'Alta', 'Compró'], v.altas.detalle.map(x => [clienteN(x.id_cliente ?? x.n, x.cliente), x.alta, x.compro ? 'Sí' : 'No'])));
    });
  } else {
    if (t.k === 'stock' && esJefe) matStock(body, extra && extra.stock);
    if (t.k === 'concursos') fnMatinal(body, mat.actual);
    if (e.txt) body.append(el('p', 'mat-txt', e.txt));
    const fs = mat.archivos.filter(a => a.tema === t.k);
    if (t.k === 'ejecucion') matEjecucion(body, fs);
    else if (t.k === 'nuevos') matNuevos(body, fs);
    else if (fs.length) body.append(matArchivosLinks(fs));
    if (!e.txt && !fs.length && t.k !== 'ejecucion' && t.k !== 'concursos' && !(t.k === 'stock' && esJefe)) body.append(el('p', 'hint', 'Mati no cargó nada para este tema.'));
  }
}

function matChips(pares) {
  const c = el('div', 'mat-chips');
  for (const [et, v] of pares) { const x = el('div', 'mat-chip'); x.append(el('small', null, et), el('b', null, String(v))); c.append(x); }
  return c;
}

// Avance de objetivos del mes: mismos números que la solapa Resumen, pero acá, dentro de la presentación.
async function matAvanceDatos(fecha) {
  await cargarFeriados();
  const mes = primerDia(new Date(fecha + 'T12:00:00')), info = infoMes(mes);
  const r = await sb.rpc('tablero_publico', { desde: iso(info.ini), hasta: iso(info.fin) });
  if (r.error) return { error: msgErr(r.error) };
  const pi = new Date(mes.getFullYear(), mes.getMonth() - 1, 1), ult = new Date(pi.getFullYear(), pi.getMonth() + 1, 0);
  const dia = info.estado === 'en curso' ? Math.min(new Date(fecha + 'T12:00:00').getDate(), ult.getDate()) : ult.getDate();
  const rp = await sb.rpc('tablero_publico', { desde: iso(pi), hasta: iso(new Date(pi.getFullYear(), pi.getMonth(), dia)) });
  return { mes: iso(mes), info: { ...info, ini: iso(info.ini), fin: iso(info.fin) }, filas: r.data || [], prev: rp.error ? null : { mes: iso(pi), dia, filas: rp.data || [] } };
}

// Avance de objetivos: igual que el Resumen. Las tarjetas muestran lo facturado y siempre se compara con el mes anterior; en cada gráfico por vendedor Mati puede sumar lo pendiente de facturar.
function matAvance(body, av) {
  if (!av || av.error) { body.append(el('p', 'hint', av ? av.error : 'Sin datos de avance.')); return; }
  if (!esJefe) { matAvanceCuerpo(body, av, null); return; }
  const puedePend = av.info && av.info.estado === 'en curso' && !mat.snapOn, cont = el('div'); body.append(cont);
  (async () => {
    let pend = null;
    if (puedePend) {
      if (!av._pend) { const rp = await sb.rpc('tablero_pendiente', { desde: av.info.ini, hasta: av.info.fin }); av._pend = rp.error ? { error: true } : { data: rp.data || [] }; }
      if (av._pend.data) pend = new Map(av._pend.data.map(x => [x.id_vendedor, x]));
    }
    matAvanceCuerpo(cont, av, pend);
  })();
}
function matAvanceCuerpo(body, av, pend) {
  const mes = new Date(av.mes + 'T12:00:00'), info = { ...av.info, ini: new Date(av.info.ini + 'T12:00:00'), fin: new Date(av.info.fin + 'T12:00:00') }, n = v => Math.max(0, Number(v) || 0);
  const filas = av.filas.map(f => ({ ...f, kg_total: n(f.kg_total), kg_nestle: n(f.kg_nestle), kg_otros: n(f.kg_otros) }));
  const tot = { kg: 0, nes: 0, otr: 0, ccc: 0, objKg: 0, objNes: 0, objOtr: 0, objCcc: 0 };
  for (const f of filas) {
    tot.kg += f.kg_total; tot.nes += f.kg_nestle; tot.otr += f.kg_otros; tot.ccc += n(f.clientes_con_compra);
    tot.objKg += n(f.obj_kg); tot.objNes += n(f.obj_kg_nestle); tot.objOtr += n(f.obj_kg_otros); if (!esSupervisor(f)) tot.objCcc += objetivoClientes(f);
  }
  // Simulación general de Mati: suma lo pendiente de facturar a las tarjetas (el botón está arriba de ellas)
  const base = { ...tot }, sumP = { kg: 0, nes: 0, otr: 0, ccc: 0 };
  if (pend) for (const q of pend.values()) { sumP.kg += n(q.kg_total); sumP.nes += n(q.kg_nestle); sumP.otr += n(q.kg_otros); sumP.ccc += n(q.clientes_nuevos); }
  let conPend = false;
  const pr = (a, o) => { const p = proyectar(a, info); return { pct: o > 0 ? a / o * 100 : null, est: p != null && o > 0 ? estadoDe(p / o * 100) : null }; };
  const banner = (n, t, sub) => { const b = el('div', 'mat-sec-t'); b.append(el('span', 'mat-sec-n', n), el('div'), ); b.lastChild.append(el('b', null, t), el('small', null, sub)); return b; };
  body.append(el('p', 'mat-lead', `${NOMBRE_MES(mes)} ${mes.getFullYear()} · día hábil ${info.trab} de ${info.habiles}${info.restantes ? ` · quedan ${info.restantes}` : ''}`));
  body.append(banner('1', 'Objetivos individuales', 'Kilos y clientes con compra: el total y cómo viene cada vendedor contra su objetivo.'));
  // Comparación con el mes anterior al mismo día (si Mati la tilda)
  const pf = (av.prev && av.prev.filas) || null, pt = { kg: 0, nes: 0, otr: 0, ccc: 0 };
  if (pf) for (const f of pf) { pt.kg += n(f.kg_total); pt.nes += n(f.kg_nestle); pt.otr += n(f.kg_otros); pt.ccc += n(f.clientes_con_compra); }
  const cmpL = (a, b, fmt) => (pf ? [`Mes anterior al día ${av.prev.dia}: ${fmt(b)}${b > 0 ? `  ${a >= b ? '▲ +' : '▼ '}${nf0.format((a - b) / b * 100)}%` : ''}`] : []);
  const K = el('section', 'kcards');
  const pintarK = () => {
    const tot = { ...base, kg: base.kg + (conPend ? sumP.kg : 0), nes: base.nes + (conPend ? sumP.nes : 0), otr: base.otr + (conPend ? sumP.otr : 0), ccc: base.ccc + (conPend ? sumP.ccc : 0) };
    const T = pr(tot.kg, tot.objKg), N = pr(tot.nes, tot.objNes), O = pr(tot.otr, tot.objOtr);
    const cccPct = tot.objCcc > 0 ? tot.ccc / tot.objCcc * 100 : null, pc = proyectar(tot.ccc, info), cccEst = cccPct == null || pc == null ? null : estadoDe(pc / tot.objCcc * 100);
    K.replaceChildren(
    tarjeta('Total kg', kgTxt(tot.kg), T.pct, [tot.objKg > 0 ? `Objetivo ${kgTxt(tot.objKg)}` : 'Sin objetivo cargado', ...cmpL(tot.kg, pt.kg, kgTxt)], '', T.est),
    tarjeta('Nestlé · kg', kgTxt(tot.nes), N.pct, [tot.objNes > 0 ? `Objetivo ${kgTxt(tot.objNes)}` : 'Sin objetivo cargado', ...cmpL(tot.nes, pt.nes, kgTxt)], '', N.est),
    tarjeta('Purina + Hileret · kg', kgTxt(tot.otr), O.pct, [tot.objOtr > 0 ? `Objetivo ${kgTxt(tot.objOtr)}` : 'Sin objetivo cargado', ...cmpL(tot.otr, pt.otr, kgTxt)], '', O.est),
    tarjeta('Clientes con compra', nf0.format(tot.ccc), cccPct, [tot.objCcc > 0 ? `Objetivo ${nf0.format(tot.objCcc)} clientes` : 'Sin objetivo', ...cmpL(tot.ccc, pt.ccc, nf0.format)], '', cccEst));
  };
  if (pend) {
    const sg = el('div', 'seg'); sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Valores generales: facturado o con pendiente');
    for (const [v, t] of [[false, 'Facturado'], [true, '+ Pendiente de facturar']]) { const bt = el('button', conPend === v ? 'on' : '', t); bt.type = 'button'; bt.addEventListener('click', () => { conPend = v; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === bt)); nota.textContent = v ? 'Simulación: las tarjetas suman lo facturado más los pedidos pendientes de facturar; lo oficial es lo facturado.' : ''; pintarK(); }); sg.append(bt); }
    const nota = el('small', 'hint'); body.append(sg, nota);
  }
  pintarK();
  body.append(K);
  const dos = el('div', 'mat-dos'), A = el('div', 'panel'), B = el('div', 'panel');
  const kg = filas.filter(f => !esSupervisor(f)).map(f => ({ f })).sort((x, y) => (n(y.f.obj_kg) > 0 ? y.f.kg_total / n(y.f.obj_kg) : -1) - (n(x.f.obj_kg) > 0 ? x.f.kg_total / n(x.f.obj_kg) : -1));
  const pm = new Map(((av.prev && av.prev.filas) || []).map(f => [f.id_vendedor, f]));
  // Selector Facturado / + Pendiente de facturar (solo Mati, mes en curso), igual que en el Resumen
  const selector = (get, set, redibujar) => {
    if (!pend) return null;
    const g = el('div', 'seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Facturado o con pendiente');
    for (const [v, t] of [[false, 'Facturado'], [true, '+ Pendiente de facturar']]) { const bt = el('button', get() === v ? 'on' : '', t); bt.type = 'button'; bt.addEventListener('click', () => { set(v); g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === bt)); redibujar(); }); g.append(bt); }
    return g;
  };
  let pk = false, pcc = false, prov = 'total';
  // Proveedor: total, Nestlé o Purina + Hileret (igual que en el Resumen)
  const PROV = { total: ['Total', 'kg_total', 'obj_kg'], nestle: ['Nestlé', 'kg_nestle', 'obj_kg_nestle'], otros: ['Purina + Hileret', 'kg_otros', 'obj_kg_otros'] };
  const bk = el('div', 'tbarras'), bc = el('div', 'tbarras'), nk = el('small', 'hint'), nc = el('small', 'hint');
  const pintarKg = () => {
    bk.replaceChildren(); const [, cK, cO] = PROV[prov];
    const its = filas.filter(f => !esSupervisor(f)).map(f => { const q = pk && pend && pend.get(f.id_vendedor), a = f[cK] + (q ? n(q[cK]) : 0), o = n(f[cO]), p = proyectar(a, info); return { f, a, o, pct: o > 0 ? a / o * 100 : null, est: p != null && o > 0 ? estadoDe(p / o * 100) : null }; }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1));
    const maxA = Math.max(1, ...its.map(i => i.a));
    for (const i of its) {
      const pa = pm.get(i.f.id_vendedor) ? n(pm.get(i.f.id_vendedor)[cK]) : null;
      const vs = pa != null ? ` · Mes anterior al día ${av.prev.dia}: ${kgTxt(pa)}${pa > 0 ? ` (${i.a >= pa ? '+' : ''}${nf0.format((i.a - pa) / pa * 100)}%)` : ''}` : '';
      bk.append(filaBarra(i.f.nombre, i.pct, valorFila(i.est, kgTxt(i.a)), `${pk ? 'Facturado + pendiente' : 'Real'} ${kgTxt(i.a)} · ${i.o > 0 ? `Objetivo ${kgTxt(i.o)} (${nf0.format(i.pct)}% logrado)` : 'sin objetivo cargado'}${vs}`, i.a / maxA * 100, i.est || undefined));
    }
    nk.textContent = pk ? 'Facturado + pedidos pendientes de facturar (simulación; lo oficial es lo facturado).' : '';
  };
  const pintarCcc = () => {
    bc.replaceChildren();
    const its = filas.filter(f => !esSupervisor(f) && (n(f.cartera) > 0 || n(f.clientes_con_compra) > 0)).map(f => { const q = pcc && pend && pend.get(f.id_vendedor), o = objetivoClientes(f), real = n(f.clientes_con_compra) + (q ? n(q.clientes_nuevos) : 0), p = proyectar(real, info); return { f, o, real, pct: o > 0 ? real / o * 100 : null, est: o > 0 && p != null ? estadoDe(p / o * 100) : null }; }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1));
    for (const i of its) bc.append(filaBarra(i.f.nombre, i.pct, valorFila(i.est, `${nf0.format(i.real)} clientes`), `${nf0.format(i.real)}${pcc ? ' (facturado + pendiente)' : ''} de ${nf0.format(i.o)} de objetivo`, 0, i.est || undefined));
    nc.textContent = pcc ? 'Facturado + clientes con pedido pendiente de facturar (simulación; lo oficial es lo facturado).' : '';
  };
  const sk = selector(() => pk, v => { pk = v; }, pintarKg), sc = selector(() => pcc, v => { pcc = v; }, pintarCcc);
  const sp = el('div', 'seg'); sp.setAttribute('role', 'group'); sp.setAttribute('aria-label', 'Proveedor');
  for (const k in PROV) { const bt = el('button', k === prov ? 'on' : '', PROV[k][0]); bt.type = 'button'; bt.setAttribute('aria-pressed', k === prov); bt.addEventListener('click', () => { prov = k; sp.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === bt); x.setAttribute('aria-pressed', x === bt); }); pintarKg(); }); sp.append(bt); }
  A.append(el('h4', null, 'Kilos por vendedor'), sp); if (sk) A.append(sk); A.append(nk, bk);
  B.append(el('h4', null, 'Clientes con compra por vendedor')); if (sc) B.append(sc); B.append(nc, bc);
  pintarKg(); pintarCcc();
  dos.append(A, B); body.append(dos);
  if (esJefe && mat.actual) matTopProductos(body, matFechaAvance(mat.actual));

  body.append(banner('2', 'Categorías', 'Cómo viene cada categoría y cada vendedor dentro de ella.'));
  // Cómo viene cada vendedor en cada categoría (kg del mes y comparación con el mes anterior al mismo día)
  const D = el('div', 'panel'); D.append(el('h4', null, `Cómo vienen los vendedores por categoría${av.prev ? ` · vs. mes anterior al día ${av.prev.dia}` : ''}`), el('small', 'hint', 'Kilos del mes en cada categoría. Verde: igual o mejor que el mes anterior a esta altura; rojo: por debajo.'));
  body.append(D);
  // Mismo día de corte que los totales de arriba: al abrir una reunión vieja se ve lo de ese día
  const corteCat = av.prev && info.estado === 'en curso' ? av.mes.slice(0, 8) + String(av.prev.dia).padStart(2, '0') : iso(info.fin);
  matCategoriasVendedor(D, info, kg.map(i => ({ id: i.f.id_vendedor, nombre: i.f.nombre })), corteCat);
  const CP = el('div', 'panel'); CP.append(el('h4', null, 'Avance por categoría'), el('small', 'hint', 'Kilos acumulados y proyección al cierre contra el objetivo de cada categoría.')); body.append(CP);
  matAvanceCategorias(CP, info, corteCat);
  // 3) Bees (se baja solo desde Drive)
  body.append(banner('3', 'Bees', 'Cómo vienen los vendedores en la plataforma: GPS, tareas, órdenes por Bees y visitas.'));
  const bz = el('div'); body.append(bz);
  beesPanel(av.mes.slice(0, 7), { ultimo: true }).then(x => { bz.append(x); const lk = (mat.archivos || []).filter(a => a.tema === 'bees'); if (lk.length) bz.append(matArchivosLinks(lk)); }).catch(() => bz.append(el('p', 'hint', 'No se pudo cargar Bees.')));
}
// hasta: último día que se cuenta (por defecto, hoy o el fin del mes): el mes anterior se compara hasta ese mismo día
async function matCategoriasVendedor(caja, info, vend, hasta) {
  try {
    const hoy = iso(new Date()), tope = iso(info.fin), corte = hasta || (hoy < tope ? hoy : tope);
    const { data, error } = await sb.rpc('categorias_por_vendedor', { desde: iso(info.ini), hasta: corte });
    if (error) { caja.append(el('p', 'hint', /does not exist|schema cache/i.test(error.message) ? 'Todavía no está creada esta consulta en la base. Avisá al administrador.' : msgErr(error))); return; }
    const n = v => Number(v) || 0, filas = data || [];
    if (!filas.some(f => n(f.kg_acum) > 0)) { caja.append(el('p', 'hint', 'Todavía no hay ventas por categoría en este mes.')); return; }
    const por = new Map(); for (const f of filas) por.set(f.id_vendedor + '|' + f.categoria, f);
    const cats = [...new Set(filas.map(f => f.categoria))].map(c => ({ c, kg: filas.filter(f => f.categoria === c).reduce((a, f) => a + n(f.kg_acum), 0) })).filter(x => x.kg > 0).sort((a, b) => b.kg - a.kg).map(x => x.c);
    const celda = (a, p) => {
      if (!a && !p) return { t: '—' };
      const txt = kgTxt(a);
      if (!(p > 0)) return { t: txt + ' · nuevo', c: 'mat-est2 est-ok' };
      const v = (a - p) / p * 100;
      return { t: `${txt} ${v >= 0 ? '▲' : '▼'} ${nf0.format(Math.abs(v))}%`, c: 'mat-est2 ' + (v >= 0 ? 'est-ok' : 'est-mal') };
    };
    const fuera = filas.filter(f => !vend.some(v => v.id === f.id_vendedor)), fA = fuera.reduce((a, f) => a + n(f.kg_acum), 0), fP = fuera.reduce((a, f) => a + n(f.kg_mes_ant), 0);
    const lineas = vend.map(v => [v.nombre, ...cats.map(c => { const f = por.get(v.id + '|' + c); return celda(f ? n(f.kg_acum) : 0, f ? n(f.kg_mes_ant) : 0); })]);
    const tot = ['Total vendedores', ...cats.map(c => { const fs = filas.filter(f => f.categoria === c && vend.some(v => v.id === f.id_vendedor)); return celda(fs.reduce((a, f) => a + n(f.kg_acum), 0), fs.reduce((a, f) => a + n(f.kg_mes_ant), 0)); })];
    caja.append(matTabla(['Vendedor', ...cats.map(c => catNom(c))], [...lineas, tot], true));
    if (fA > 0 || fP > 0) caja.append(el('p', 'hint', `No incluye los clientes de la cuenta Supervisor: ${kgTxt(fA)} este mes contra ${kgTxt(fP)} el mes anterior a esta altura. En el total de arriba sí están.`));
  } catch (e) { caja.append(el('p', 'hint', 'No se pudo cargar el avance por categoría de cada vendedor.')); }
}
async function matAvanceCategorias(caja, info, hasta) {
  try {
    const { data, error } = await sb.rpc('categorias_avance', { desde: iso(info.ini), hasta: hasta || iso(info.fin) });
    if (error) { caja.append(el('p', 'hint', msgErr(error))); return; }
    const filas = (data || []).filter(c => c.categoria).map(c => catFila(c, info)).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999));
    if (!filas.length || filas.every(f => !f.acum)) { caja.append(el('p', 'hint', 'Todavía no hay ventas por categoría en este mes.')); return; }
    const tot = catSuma(filas, 'Total', info), est = p => (p == null ? '—' : p >= 100 ? { t: 'En ritmo', c: 'mat-est2 est-ok' } : p >= 85 ? { t: 'Cerca', c: 'mat-est2 est-cerca' } : { t: 'Atrasado', c: 'mat-est2 est-mal' });
    const f2 = f => [f.total ? f.cat : catNom(f.cat), kgTxt(f.acum), f.obj != null ? kgTxt(f.obj) : '—', f.pct == null ? '—' : nf0.format(f.pct) + '%', est(f.pct)];
    caja.append(matTabla(['Categoría', 'Kg acumulados', 'Objetivo', 'Proyección vs objetivo', 'Estado'], [...filas.map(f2), f2(tot)]));
  } catch (e) { caja.append(el('p', 'hint', 'No se pudo cargar el avance por categoría.')); }
}

/* ---------- Notas de Mati ---------- */
function matNotaBox(tema, idVend, nombre, ph) {
  const caja = el('div', 'mat-notas'), lista = el('div');
  for (const n of mat.notas.filter(x => x.tema === tema && x.id_vendedor === idVend)) lista.append(matNotaFila(n, false));
  const f = el('div', 'mat-fila'), t = el('input'); t.type = 'text'; t.placeholder = ph || (idVend == null ? 'Anotar una particularidad que apareció en este apartado' : `Anotar algo de ${nombre} para hablar después`);
  const b = el('button', 'btn sec', '＋ Anotar'); b.type = 'button';
  // ¿Con qué área o persona hay que hablarlo? Hay que tildar 1 o 2 (los 1 a 1 son privados: no se reparten)
  const reparte = !mat.actual || mat.actual.tipo !== 'uno_a_uno', sel = new Set(), chips = el('div', 'mat-areas');
  const pintar = () => { for (const c of chips.querySelectorAll('button')) { const on = sel.has(c.dataset.k); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); c.disabled = !on && sel.size >= 2; } chips.classList.toggle('falta', false); b.disabled = false; };
  if (reparte) {
    chips.append(el('small', 'mat-areas-t', '¿Con quién hay que hablarlo? Es obligatorio elegir al menos 1 (máximo 2).'));
    for (const a of MAT_AREAS) { const c = el('button', 'mat-area', `${a.n} (${a.p})`); c.type = 'button'; c.dataset.k = a.k; c.addEventListener('click', () => { if (sel.has(a.k)) sel.delete(a.k); else if (sel.size < 2) sel.add(a.k); pintar(); if (sel.size) chips.querySelector('.mat-areas-t').textContent = '¿Con quién hay que hablarlo? Es obligatorio elegir al menos 1 (máximo 2).'; }); chips.append(c); }
  }
  if (reparte) { chips.hidden = true; t.addEventListener('focus', () => { chips.hidden = false; }); }
  b.addEventListener('click', async () => {
    if (!t.value.trim()) { t.focus(); return; }
    if (reparte && !sel.size) { chips.classList.add('falta'); chips.querySelector('.mat-areas-t').textContent = '⚠️ Elegí al menos una persona o área para poder anotar el comentario (hasta 2).'; return; }
    b.disabled = true;
    const { data, error } = await sb.from('matinal_notas').insert({ matinal_id: mat.actual.id, id_vendedor: idVend, tema, texto: t.value.trim(), areas: reparte ? [...sel] : [] }).select().single();
    if (error) { alert(msgErr(error)); pintar(); return; }
    mat.notas.push(data); lista.append(matNotaFila(data, false)); t.value = ''; sel.clear(); pintar(); chips.querySelector('.mat-areas-t').textContent = '¿Con quién hay que hablarlo? Es obligatorio elegir al menos 1 (máximo 2).';
    const viejo = document.querySelector('.mat-pend'); if (viejo) viejo.replaceWith(matPendientes());
  });
  f.append(t, b); caja.append(lista, chips, f); pintar(); return caja;
}

function matNotaFila(n, conNombre) {
  const r = el('label', 'mat-nota' + (n.resuelta ? ' ok' : '')), cb = el('input'); cb.type = 'checkbox'; cb.checked = n.resuelta;
  cb.addEventListener('change', async () => { await sb.from('matinal_notas').update({ resuelta: cb.checked }).eq('id', n.id); n.resuelta = cb.checked; r.classList.toggle('ok', cb.checked); });
  const tema = (matTema(n.tema) || {}).n || '';
  const sp = el('span', null, (conNombre ? matNombreVend(n.id_vendedor) + ' · ' : '') + ((conNombre || n.id_vendedor == null) && tema ? tema + ': ' : '') + n.texto);
  if ((n.areas || []).length) sp.append(' ', el('em', 'mat-nota-areas', '→ ' + matAreaTxt(n.areas)));
  r.append(cb, sp);
  const x = el('button', 'link', '✕'); x.type = 'button'; x.title = 'Borrar';
  x.addEventListener('click', async e => { e.preventDefault(); await sb.from('matinal_notas').delete().eq('id', n.id); mat.notas = mat.notas.filter(y => y.id !== n.id); r.remove(); });
  r.append(x); return r;
}

function matPendientes() {
  const card = el('section', 'card mat-pend'); card.append(el('h3', null, 'Pendientes para comunicar'), el('small', 'hint', 'Todo lo que anotes queda guardado. Al cerrar la matinal cada persona recibe por mail lo que le toca, y vos (Mati) recibís todo junto, ordenado por área.'));
  if (!mat.notas.length) { card.append(el('p', 'hint', 'No anotaste nada en esta reunión.')); return card; }
  const por = new Map();
  for (const n of mat.notas) { if (!por.has(n.id_vendedor)) por.set(n.id_vendedor, []); por.get(n.id_vendedor).push(n); }
  for (const [id, ns] of por) { card.append(el('h4', null, id == null ? 'Comentarios por apartado' : matNombreVend(id))); for (const n of ns) card.append(matNotaFila(n, false)); }
  return card;
}

document.addEventListener('tabcambio', e => { if (e.detail === 'mat') cargarMatinal(); });


/* ---------- Gráficos y análisis para la administración ---------- */
// Barras horizontales: filas = [{ et, v, v2?, sub?, c? }]; con v2 se dibuja una segunda barra (mes anterior en gris)
function matBarras(filas, fmt) {
  const f0 = fmt || (n => nf0.format(n)), max = Math.max(1, ...filas.flatMap(f => [f.v, f.v2 || 0])), box = el('div', 'mat-barras');
  for (const f of filas) {
    const r = el('div', 'mat-barra'), pista = el('div', 'mat-barra-pista');
    const mk = (v, cl, col) => { const i = el('i', cl); i.style.width = Math.max(v > 0 ? 2 : 0, v / max * 100) + '%'; if (col) i.style.background = col; return i; };
    if (f.v2 != null) pista.append(mk(f.v2, 'ant'));
    pista.append(mk(f.v, '', f.c));
    r.append(el('span', 'mat-barra-et', f.et), pista, el('b', null, f0(f.v) + (f.sub ? ' · ' + f.sub : '')));
    box.append(r);
  }
  return box;
}
function matPanel(titulo, nota, cont) { const p = el('div', 'panel mat-gpanel'); p.append(el('h4', null, titulo)); if (nota) p.append(el('small', 'hint', nota)); p.append(cont); return p; }
const matMesNombre = ym => { const [y, m] = ym.split('-').map(Number); const n = new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'long' }); return n.charAt(0).toUpperCase() + n.slice(1); };

// Columnas verticales: items = [{ et, vals: [n1, n2], sub? }]; colores por serie. Con apilado las series se suman en una sola columna.
function matColumnas(items, colores, o = {}) {
  const max = Math.max(1, ...items.map(it => (o.apilado ? it.vals.reduce((x, y) => x + y, 0) : Math.max(...it.vals)))), box = el('div', 'mat-cols');
  for (const it of items) {
    const col = el('div', 'mat-col'), barras = el('div', 'mat-col-barras' + (o.apilado ? ' apil' : ''));
    it.vals.forEach((v, k) => {
      const b = el('div', 'mat-col-b'); b.style.height = Math.max(v > 0 ? 3 : 0, v / max * 100) + '%'; b.style.background = colores[k];
      const num = el('em', null, (o.fmt || (n => nf0.format(n)))(v)); if (!o.apilado) b.append(num); else if (v > 0 && v / max > 0.12) b.append(num);
      barras.append(b);
    });
    col.append(barras, el('span', 'mat-col-et', it.et));
    if (it.sub) col.append(el('small', 'mat-col-sub', it.sub));
    box.append(col);
  }
  return box;
}
function matLeyenda(pares) { const l = el('div', 'mat-ley'); for (const [c, t] of pares) { const x = el('span'); const d = el('i'); d.style.background = c; x.append(d, t); l.append(x); } return l; }
function matDona(filas, total) {
  const col = ['#14306f', '#2f6fed', '#5aa0ff', '#f59e0b', '#10b981', '#8b5cf6', '#94a3b8'];
  let acum = 0; const tr = [];
  filas.forEach((f, k) => { const a = acum / total * 100; acum += f.n; tr.push(`${col[k % col.length]} ${a}% ${acum / total * 100}%`); });
  const box = el('div', 'mat-dona'), ring = el('div', 'mat-dona-anillo'); ring.style.background = `conic-gradient(${tr.join(',')})`;
  const c = el('div', 'mat-dona-c'); c.append(el('b', null, String(total)), el('small', null, 'altas')); ring.append(c);
  const ley = el('div', 'mat-dona-ley');
  filas.forEach((f, k) => { const r = el('div'); const d = el('i'); d.style.background = col[k % col.length]; r.append(d, el('span', null, f.tipo), el('b', null, `${f.n} · ${nf0.format(f.n / total * 100)}%`)); ley.append(r); });
  box.append(ring, ley); return box;
}

function matAltasGraficos(body, a) {
  if (!a || !a.total) { body.append(el('p', 'hint', 'No hay altas en el período.')); return; }
  const vo = a.volumen, dif = vo.cur - vo.prev, mesN = matMesNombre(vo.mes), antN = matMesNombre(vo.mes_ant);
  const signo = n => (n >= 0 ? '+' : '−') + nf0.format(Math.abs(n));
  // Tarjetas de números
  const K = el('div', 'mat-kcards');
  const tarj = (et, val, nota, cl) => { const c = el('div', 'mat-kc' + (cl ? ' ' + cl : '')); c.append(el('small', null, et), el('b', null, val)); if (nota) c.append(el('span', null, nota)); return c; };
  K.append(tarj('Altas', nf0.format(a.total), `últimos ${a.meses} meses`),
    tarj('Ya compraron', nf0.format(a.compraron), `${nf0.format(a.compraron / a.total * 100)}% de las altas`),
    tarj(`Kg de ${mesN} (al día ${vo.dia})`, nf0.format(vo.cur) + ' kg', `${antN} al mismo día: ${nf0.format(vo.prev)} kg`),
    tarj('Diferencia', signo(dif) + ' kg', vo.prev >= 50 ? `${signo(dif / vo.prev * 100)}% contra ${antN}` : `contra ${antN} al mismo día`, dif >= 0 ? 'sube' : 'baja'));
  body.append(K);
  const grid = el('div', 'mat-ggrid');
  // Tipos de alta
  const top = a.tipos.slice(0, 6), resto = a.tipos.slice(6).reduce((x, t) => x + t.n, 0);
  const filasT = resto ? [...top, { tipo: 'Otros', n: resto }] : top;
  grid.append(matPanel('Tipos de alta', 'Qué tipo de cliente es cada alta.', matDona(filasT, a.total)));
  // Altas por vendedor (apilado: compraron / todavía no)
  const pv = a.por_vendedor;
  const pn = matPanel('Altas por vendedor', 'Verde: ya compraron. Gris: todavía no compraron.', matColumnas(pv.map(v => ({ et: v.nombre, vals: [v.compraron, v.altas - v.compraron] })), ['#10b981', '#cbd5e1'], { apilado: true }));
  pn.append(matLeyenda([['#10b981', 'Ya compraron'], ['#cbd5e1', 'Todavía no']])); pn.classList.add('ancho'); grid.append(pn);
  // Altas por mes
  if (a.por_mes && a.por_mes.length) grid.append(matPanel('Altas por mes', 'Cuántos clientes se dieron de alta cada mes.', matColumnas(a.por_mes.map(m => ({ et: matMesNombre(m.mes), vals: [m.n] })), ['#14306f'])));
  // Volumen de estas altas: meses completos y mismo día
  const pm = matPanel('Volumen de ventas de estas altas (kg)', `Cómo vienen comprando estos clientes: ${mesN} contra ${antN} al mismo día (día ${vo.dia}).`,
    matColumnas([{ et: matMesNombre(vo.mes_ant2), vals: [vo.prev2] }, { et: antN + ' (completo)', vals: [vo.prev_full] }, { et: antN + ' al día ' + vo.dia, vals: [vo.prev] }, { et: mesN + ' al día ' + vo.dia, vals: [vo.cur] }].map((x, k) => x), ['#14306f']));
  // colores: los tres primeros en gris, el actual en azul
  pm.querySelectorAll('.mat-col-b').forEach((b, k) => { b.style.background = k < 3 ? '#94a3b8' : '#14306f'; });
  grid.append(pm);
  body.append(grid);
}

function matStock(body, s) {
  if (!s) { body.append(el('p', 'hint', 'Todavía no llegan los datos de stock de la app de logística.')); return; }
  const cuando = s.actualizado ? new Date(s.actualizado).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
  body.append(el('p', 'mat-lead', `Stock disponible (sin lo ya pedido)${cuando ? ' · actualizado el ' + cuando : ''} · ${nf0.format(s.articulos)} artículos con stock`));
  const nf1 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  const dc = d => (d < 0 ? 'Vencido hace ' + (-d) + (d === -1 ? ' día' : ' días') : d === 0 ? 'Vence hoy' : 'Vence en ' + d + (d === 1 ? ' día' : ' días'));
  const hace = d => (d <= 0 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días');
  // Cada grupo: color, qué significa, y cómo se dibuja cada artículo
  const G = [
    { k: 'quiebre', ico: '🚫', t: 'Quiebres', c: 'rojo', ayuda: 'Se vendían y hoy no hay stock. Solo los de los últimos 30 días.', l: s.quiebre,
      f: x => ({ n: x.descripcion, b: 'Sin stock', bc: 'rojo', m: [`Última venta ${hace(x.dias_quiebre)}`, `Vendía ${nf1.format(x.tasa)} bultos por día`] }) },
    { k: 'bajo', ico: '⚠️', t: 'Menos de 3 días', c: 'naranja', ayuda: 'Cuidar la venta: el stock alcanza para muy poco.', l: s.bajo,
      f: x => ({ n: x.descripcion, b: `Alcanza ${nf1.format(x.dias)} días`, bc: 'naranja', m: [`Stock ${nf1.format(x.bultos)} bultos`, `Vende ${nf1.format(x.tasa)} por día`] }) },
    { k: 'vencimiento', ico: '⏳', t: 'Vencimiento corto', c: 'amarillo', ayuda: 'Lotes que vencen en 90 días o menos (o ya vencidos).', l: s.vencimiento,
      f: x => ({ n: x.descripcion, b: dc(x.dias), bc: x.dias < 0 ? 'rojo' : x.dias <= 30 ? 'naranja' : 'amarillo', m: [`Vence el ${x.vto.split('-').reverse().join('/')}`, `${nf1.format(x.bultos)} bultos`] }) },
    { k: 'exceso', ico: '📦', t: 'Más de 60 días', c: 'azul', ayuda: 'Productos para potenciar: hay que salir a venderlos.', l: s.exceso,
      f: x => ({ n: x.descripcion, b: x.dias > 999 ? 'Más de 999 días' : nf0.format(x.dias) + ' días de stock', bc: 'azul', m: [`${nf1.format(x.bultos)} bultos · ${nf0.format(x.kg)} kg`, x.tasa > 0 ? `Vende ${nf1.format(x.tasa)} por día` : 'Casi no se vende'] }) },
    { k: 'sin_ventas', ico: '💤', t: 'Sin ventas en 30 días', c: 'gris', ayuda: 'Tienen stock pero no se vendieron en el último mes.', l: s.sin_ventas,
      f: x => ({ n: x.descripcion, b: 'Sin ventas', bc: 'gris', m: [`${nf1.format(x.bultos)} bultos`, `${nf0.format(x.kg)} kg`] }) }
  ];
  const tiles = el('div', 'mat-stk-tiles'), panel = el('div', 'mat-stk-panel');
  const elegir = k => {
    [...tiles.children].forEach(t => t.classList.toggle('on', t.dataset.k === k));
    const g = G.find(x => x.k === k), LIM = 12;
    panel.replaceChildren(el('p', 'mat-stk-ayuda', g.ayuda));
    if (!g.l.length) { panel.append(el('p', 'mat-stk-vacio', '✅ Nada para mostrar acá.')); return; }
    const grid = el('div', 'mat-stk-grid'); panel.append(grid);
    const pintar = hasta => {
      grid.replaceChildren(...g.l.slice(0, hasta).map(x => { const d = g.f(x), c = el('div', 'mat-stk-item ' + g.c); c.append(el('b', null, d.n), el('span', 'mat-stk-badge ' + d.bc, d.b)); for (const t of d.m) c.append(el('small', null, t)); return c; }));
      const viejo = panel.querySelector('.mat-stk-mas'); if (viejo) viejo.remove();
      if (g.l.length > hasta) { const b = el('button', 'btn sec mat-stk-mas', `Ver los ${g.l.length}`); b.type = 'button'; b.onclick = () => pintar(g.l.length); panel.append(b); }
    };
    pintar(LIM);
  };
  for (const g of G) {
    const t = el('button', 'mat-stk-tile ' + g.c + (g.l.length ? '' : ' cero')); t.type = 'button'; t.dataset.k = g.k;
    t.append(el('span', 'mat-stk-ico', g.ico), el('b', null, String(g.l.length)), el('small', null, g.t));
    t.onclick = () => elegir(g.k); tiles.append(t);
  }
  body.append(tiles, el('small', 'hint', 'Los días de stock se calculan con lo vendido (facturado) en los últimos 30 días.'), panel);
  elegir((G.find(g => g.l.length) || G[0]).k);
}


/* ---------- Ctas ctes (tema opcional): evolución por vendedor y gestión de cada cuenta ---------- */
const CC_ESTADOS = { vendedor: 'Lo gestiono yo', mati: '🙋 Necesito ayuda de Mati', gon: 'Hablar con Gon' };
async function matCtasCtes(body, miId) {
  const caja = el('section', 'mat-cc'); body.append(caja); caja.append(el('p', 'hint', 'Cargando cuentas corrientes…'));
  const hoy = iso(new Date()), hace = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); }, mesAnt = (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return iso(d); })();
  const [cc, ges, his] = await Promise.all([
    sb.from('cuentas_corrientes').select('codigo,nombre,comprobantes,saldo,vencido,id_vendedor,vendedor,ultima_gestion,antiguedad').limit(5000),
    sb.from('cc_gestion').select('*'),
    sb.from('cc_historial').select('*').gte('fecha', (() => { const d = new Date(mesAnt + 'T12:00:00'); d.setDate(d.getDate() - 10); return iso(d); })()).order('fecha')]);
  caja.replaceChildren();
  if (cc.error) { caja.append(el('p', 'hint', msgErr(cc.error))); return; }
  if (ges.error) { caja.append(el('p', 'hint', /does not exist|schema cache/i.test(ges.error.message) ? 'Todavía no está creada la gestión de ctas ctes en la base. Avisá al administrador.' : msgErr(ges.error))); return; }
  const n = v => Number(v) || 0, g = new Map((ges.data || []).map(x => [x.codigo, x])), filas = (cc.data || []).filter(x => x.id_vendedor != null && x.id_vendedor !== 0 && (mat.vendedores || []).some(v => v.id === x.id_vendedor));   // solo vendedores del tablero (sin el "Vendedor 6" sin nombre)
  const nomV = id => { const v = (mat.vendedores || []).find(x => x.id === id); return v ? v.nombre_mostrar : 'Vendedor ' + id; };
  const mias = esJefe && miId == null ? filas : filas.filter(x => x.id_vendedor === miId);
  if (!mias.length) { caja.append(el('p', 'hint', 'No hay cuentas corrientes para mostrar.')); return; }
  // Evolución: cantidad contra la semana anterior, importe contra el mes anterior (el historial se arma solo cada vez que se cargan las cuentas)
  const hist = his.data || [], cercano = (idV, desde) => { const xs = hist.filter(h => h.id_vendedor === idV && h.fecha <= desde); return xs.length ? xs[xs.length - 1] : null; };
  // Solo una flecha: ▲ creció, ▼ bajó (en deuda, bajar es bueno: verde); sin flecha si no hay con qué comparar o quedó igual
  const varTxt = (a, b, fmt) => (b == null ? { t: fmt(a) } : Math.round(a) === Math.round(b) ? { t: fmt(a) + '  =' } : { t: `${fmt(a)}  ${a > b ? '▲' : '▼'}`, c: 'mat-est2 ' + (a < b ? 'est-ok' : 'est-mal') });
  const peso = v => '$ ' + nf0.format(v);
  const ids = [...new Set(mias.map(x => x.id_vendedor))].sort((a, b) => nomV(a).localeCompare(nomV(b), 'es'));
  const resumen = ids.map(id => {
    const xs = mias.filter(x => x.id_vendedor === id), cant = xs.length, saldo = xs.reduce((s, x) => s + n(x.saldo), 0), venc = xs.reduce((s, x) => s + n(x.vencido), 0);
    const sem = cercano(id, hace(7)), mes = cercano(id, mesAnt), ayuda = xs.filter(x => (g.get(x.codigo) || {}).estado === 'mati').length;
    return [nomV(id), varTxt(cant, sem ? sem.cuentas : null, nf0.format.bind(nf0)), varTxt(saldo, mes ? n(mes.saldo) : null, peso), varTxt(venc, mes ? n(mes.vencido) : null, peso), ayuda ? { t: '🙋 ' + ayuda, c: 'mat-est2 est-pend' } : '—'];
  });
  caja.append(el('h4', null, '💳 Cómo vienen las cuentas corrientes'));
  caja.append(el('small', 'hint', '▲ creció · ▼ bajó. Cantidad de cuentas contra la semana anterior; deuda total y vencida contra el mes anterior. Tocá un vendedor para ver los clientes con los que pide ayuda.'));
  const tablaRes = matTabla(['Vendedor', 'Cuentas', 'Deuda total', 'Deuda vencida', 'Piden ayuda'], resumen, 'cards');
  caja.append(tablaRes);
  // Top 3 de quienes más gestionaron sus cuentas en la última semana (cuentas con gestión de cobranza registrada en los últimos 7 días)
  if (esJefe && miId == null) {
    const desde = hace(7), top3 = ids.map(id => { const xs = mias.filter(x => x.id_vendedor === id), k = xs.filter(x => x.ultima_gestion && String(x.ultima_gestion).slice(0, 10) >= desde).length; return { nom: nomV(id), k, de: xs.length }; })
      .filter(o => o.k > 0).sort((a, b) => b.k - a.k || b.k / b.de - a.k / a.de).slice(0, 3);
    if (top3.length) {
      const g3 = el('div', 'mat-podio');
      [[1, 'p2', '🥈'], [0, 'p1', '🥇'], [2, 'p3', '🥉']].forEach(([i, cls, medalla]) => {
        const o = top3[i], c = el('div', 'mat-pod ' + cls);
        if (o) c.append(el('span', 'mat-pod-med', medalla), el('b', null, o.nom), el('strong', null, String(o.k)), el('small', null, `${o.k === 1 ? 'cuenta gestionada' : 'cuentas gestionadas'} · ${Math.round(o.k / o.de * 100)}% de sus ${o.de}`));
        c.append(el('div', 'mat-pod-base', String(i + 1))); g3.append(c);
      });
      caja.append(matPanel('🏅 Quiénes más gestionaron esta semana', 'Los 3 vendedores con más cuentas corrientes gestionadas (con gestión de cobranza registrada) en los últimos 7 días.', g3));
    }
  }
  const primera = hist.length ? hist[0].fecha : hoy;
  if (!hist.some(h => h.fecha <= hace(7))) caja.append(el('small', 'hint', `La comparación con la semana anterior aparece desde el ${matFecha(iso(new Date(new Date(primera + 'T12:00:00').getTime() + 7 * 86400000)))}, y la del mes anterior desde el ${matFecha(iso(new Date(new Date(primera + 'T12:00:00').getTime() + 30 * 86400000)))}: el historial empezó a guardarse el ${matFecha(primera)}.`));
  // Tocar un vendedor abre una subtabla con los clientes con los que pide ayuda
  [...tablaRes.querySelectorAll('tr')].slice(1).forEach((tr, i) => {
    const id = ids[i], celda = tr.firstChild; celda.textContent = '▸ ' + nomV(id); tr.classList.add('cc-fila-tap'); tr.tabIndex = 0; tr.setAttribute('role', 'button'); tr.setAttribute('aria-expanded', 'false');
    let sub = null;
    const alternar = () => {
      if (sub) { sub.remove(); sub = null; celda.textContent = '▸ ' + nomV(id); tr.setAttribute('aria-expanded', 'false'); tr.classList.remove('abierta'); return; }
      const pide = mias.filter(x => x.id_vendedor === id && (g.get(x.codigo) || {}).estado === 'mati').sort((a, b) => n(b.saldo) - n(a.saldo));
      sub = el('tr', 'cc-subfila'); const td = el('td'); td.colSpan = 5;
      td.append(el('b', 'cc-sub-t', `🙋 Clientes con los que ${esJefe && miId == null ? nomV(id) + ' pide' : 'pedís'} ayuda (${pide.length})`));
      if (!pide.length) td.append(el('p', 'hint', 'Ninguno por ahora.'));
      else td.append(matTabla(['Cliente', 'Vencido', 'Total', 'Comentario'], pide.map(x => [clienteN(x.codigo, x.nombre), peso(n(x.vencido)), peso(n(x.saldo)), (g.get(x.codigo) || {}).nota || '—']), 'cards'));
      sub.append(td); tr.after(sub); celda.textContent = '▾ ' + nomV(id); tr.setAttribute('aria-expanded', 'true'); tr.classList.add('abierta');
    };
    tr.addEventListener('click', alternar); tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
  });
  // Las cuentas de cada vendedor: revisar y marcar cuáles necesitan ayuda
  caja.append(el('h4', null, esJefe && miId == null ? 'Cuentas por vendedor' : 'Tus cuentas corrientes'), el('small', 'hint', esJefe ? 'Ordenadas de mayor a menor deuda. Elegí cómo se gestiona cada una, poné la fecha en la que el cliente se comprometió a pagar y un comentario. Se guarda solo y le llega por mail a Administración.' : 'Ordenadas de mayor a menor deuda. Los comentarios y la gestión los carga el supervisor.'));
  const tarjeta = x => {
    const prev = g.get(x.codigo) || { estado: 'vendedor' }, c = el('div', 'cc-it' + (prev.estado === 'mati' ? ' ayuda' : ''));
    const cab = el('div', 'cc-cab'); cab.append(el('b', null, clienteN(x.codigo, x.nombre)), el('span', 'cc-imp', `Vencido ${peso(n(x.vencido))} · Total ${peso(n(x.saldo))}`));
    c.append(cab, el('small', null, `${x.comprobantes} comp. · ${x.antiguedad != null ? x.antiguedad + ' días' : ''}${x.ultima_gestion ? ' · últ. gestión ' + matFecha(String(x.ultima_gestion).slice(0, 10)) : ''}`));
    if (!esJefe) {   // los vendedores solo ven lo que cargó el supervisor: no se edita
      const gs = g.get(x.codigo), partes = gs ? [CC_ESTADOS[gs.estado] || gs.estado, gs.compromiso ? 'el cliente pagará el ' + matFecha(String(gs.compromiso).slice(0, 10)) : null, gs.nota ? '“' + gs.nota + '”' : null].filter(Boolean) : [];
      c.append(el('p', 'cc-solo', partes.length ? '📝 ' + partes.join(' · ') : 'Sin novedades cargadas por el supervisor.')); return c;
    }
    const sel = el('select'); sel.setAttribute('aria-label', 'Gestión de ' + x.nombre);
    for (const [k, t] of Object.entries(CC_ESTADOS)) { const o = el('option', null, t); o.value = k; sel.append(o); } sel.value = prev.estado;
    const fe = el('input'); fe.type = 'date'; fe.value = prev.compromiso || ''; fe.setAttribute('aria-label', 'Fecha de compromiso de pago');
    const nt = el('input'); nt.type = 'text'; nt.placeholder = 'Comentario'; nt.value = prev.nota || ''; nt.setAttribute('aria-label', 'Comentario');
    const msg = el('span', 'mat-comp-msg');
    const guardar = async () => {
      msg.textContent = 'Guardando…';
      const fila = { codigo: x.codigo, estado: sel.value, compromiso: fe.value || null, nota: nt.value.trim() || null, actualizado: new Date().toISOString() };
      const q = await sb.from('cc_gestion').upsert(fila).select().single();
      if (q.error) { msg.textContent = msgErr(q.error); return; }
      g.set(x.codigo, q.data); c.classList.toggle('ayuda', sel.value === 'mati'); msg.textContent = '✓ Guardado';
      setTimeout(() => { if (msg.textContent === '✓ Guardado') msg.textContent = ''; }, 2500);
    };
    sel.onchange = guardar; fe.onchange = guardar; nt.onchange = guardar;
    const f = el('div', 'cc-ctl'); f.append(sel, fe, nt); c.append(f, msg); return c;
  };
  const ordenar = xs => [...xs].sort((a, b) => n(b.saldo) - n(a.saldo) || n(b.vencido) - n(a.vencido));   // de mayor a menor importe (deuda total)
  if (esJefe && miId == null) {
    for (const id of ids) { const xs = mias.filter(x => x.id_vendedor === id), d = el('details', 'mat-vend'); d.append(el('summary', null, `${nomV(id)} · ${xs.length} cuentas · vencido ${peso(xs.reduce((s, x) => s + n(x.vencido), 0))}`)); ordenar(xs).forEach(x => d.append(tarjeta(x))); caja.append(d); }
  } else ordenar(mias).forEach(x => caja.append(tarjeta(x)));
}

/* ---------- Agenda de Mati (tema opcional): Mati la arma, los vendedores la ven ---------- */
const AG_TIPOS = { salida: '🚗 Salida con vendedor', reunion: '👥 Reunión', otro: '📌 Otro' };
const agHora = h => (h ? String(h).slice(0, 5) : '');
// Google Calendar: abrir el día y crear eventos con los datos ya cargados (abre la pantalla de Google con todo completo; solo falta tocar Guardar)
const gcalDia = f => { const [y, m, d] = f.split('-').map(Number); return `https://calendar.google.com/calendar/u/0/r/day/${y}/${m}/${d}`; };
function gcalNuevo(f, titulo, ini, fin, notas) {
  const ymd = f.replace(/-/g, ''), hm = h => (h || '').slice(0, 5).replace(':', '') + '00';
  let dates;
  if (ini) { const fh = fin || (String(Math.min(23, Number(ini.slice(0, 2)) + 1)).padStart(2, '0') + ini.slice(2, 5)); dates = `${ymd}T${hm(ini)}/${ymd}T${hm(fh)}`; }
  else { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + 1); dates = `${ymd}/${iso(d).replace(/-/g, '')}`; }
  const q = new URLSearchParams({ action: 'TEMPLATE', text: titulo, dates, details: notas || '', ctz: 'America/Argentina/Cordoba' });
  return 'https://calendar.google.com/calendar/u/0/r/eventedit?' + q.toString();
}
// Google Calendar incrustado (el mismo de la solapa Calendario) abierto en el mes del día elegido; muestra el calendario de la cuenta de Google con la que está ingresado el navegador
function gcalEmbed(f) {
  const cals = (window.APP_CONFIG || {}).calendarios || [], d = new Date(f + 'T12:00:00'), sig = new Date(d); sig.setDate(d.getDate() + 1);
  const ymd = x => iso(x).replace(/-/g, '');
  const p = new URLSearchParams({ ctz: 'America/Argentina/Buenos_Aires', hl: 'es', wkst: '2', mode: innerWidth < 760 ? 'AGENDA' : 'MONTH', dates: ymd(d) + '/' + ymd(sig), showTitle: '0', showPrint: '0', showTz: '0', showCalendars: '0', showTabs: '1' });
  let url = 'https://calendar.google.com/calendar/embed?' + p.toString();
  for (const c of cals) url += '&src=' + encodeURIComponent(c.id) + '&color=' + encodeURIComponent(c.color || '#14306f');
  const propio = perfilActual && perfilActual.emailContacto;
  if (propio && !cals.some(c => c.id.toLowerCase() === propio)) url += '&src=' + encodeURIComponent(propio) + '&color=' + encodeURIComponent('#0b8043');
  return url;
}
async function matAgenda(body, fecha0) {
  const caja = el('section', 'mat-agenda'); body.append(caja);
  let fecha = fecha0, filas = [];
  const nomV = id => { const v = (mat.vendedores || []).find(x => x.id === id); return v ? v.nombre_mostrar : 'Vendedor ' + id; };
  const cab = el('div', 'ag-cab'), lista = el('div', 'ag-lista'), form = el('div', 'ag-form');
  const tit = el('h4'), ant = el('button', 'btn sec', '‹'), sig = el('button', 'btn sec', '›'); ant.type = sig.type = 'button'; ant.setAttribute('aria-label', 'Día anterior'); sig.setAttribute('aria-label', 'Día siguiente');
  const mover = n => { const d = new Date(fecha + 'T12:00:00'); d.setDate(d.getDate() + n); fecha = iso(d); cargar(); };
  ant.onclick = () => mover(-1); sig.onclick = () => mover(1);
  cab.append(ant, tit, sig); caja.append(cab);
  const gc = el('div', 'ag-gcal'), gcA = el('a', 'btn', '📅 Abrir Google Calendar'); gcA.target = '_blank'; gcA.rel = 'noopener';
  if (esJefe) { gc.append(gcA, el('small', 'hint', 'Tu agenda real es la de Google Calendar: arriba se ve el calendario de la cuenta con la que ingresaste a Google. Abajo podés agregar una reunión o un compromiso que surja: se anota para que lo vean los vendedores y se abre en Google Calendar ya completo, solo falta tocar Guardar.')); caja.append(gc); }
  let marco = null;
  if (esJefe) { marco = el('iframe'); marco.title = 'Google Calendar'; marco.loading = 'lazy'; const w = el('div', 'cal-wrap ag-cal'); w.append(marco); caja.append(w); }
  caja.append(lista);
  const orden = xs => [...xs].sort((a, b) => (a.hora_ini ? 0 : 1) - (b.hora_ini ? 0 : 1) || String(a.hora_ini || '').localeCompare(String(b.hora_ini || '')) || a.orden - b.orden || String(a.creado_en).localeCompare(String(b.creado_en)));
  const pintar = () => {
    const t = new Date(fecha + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    tit.textContent = '🗓️ Agenda de Mati · ' + t.charAt(0).toUpperCase() + t.slice(1); gcA.href = gcalDia(fecha);
    if (marco && marco.dataset.mes !== fecha.slice(0, 7)) { marco.src = gcalEmbed(fecha); marco.dataset.mes = fecha.slice(0, 7); }
    ant.hidden = sig.hidden = !esJefe;
    lista.replaceChildren();
    const xs = orden(filas);
    if (!xs.length) lista.append(el('p', 'hint', esJefe ? 'Todavía no cargaste nada para este día.' : 'Mati no cargó actividades para este día.'));
    xs.forEach((a, i) => {
      const c = el('div', 'ag-it ' + a.tipo), hr = el('div', 'ag-hr', a.hora_ini ? agHora(a.hora_ini) + (a.hora_fin ? ' – ' + agHora(a.hora_fin) : '') : 'Sin hora'), cu = el('div', 'ag-cu');
      cu.append(el('b', null, a.titulo), el('small', null, AG_TIPOS[a.tipo] + (a.vendedores.length ? ' · con ' + a.vendedores.map(nomV).join(', ') : '')));
      if (a.notas) cu.append(el('p', null, a.notas));
      c.append(hr, cu);
      if (esJefe) {
        const ac = el('div', 'ag-ac');
        const btn = (t, tl, fn, off) => { const b = el('button', 'btn sec', t); b.type = 'button'; b.title = tl; b.setAttribute('aria-label', tl); b.disabled = !!off; b.onclick = fn; return b; };
        const swap = async j => { const o = xs[j]; if (!o) return; const [x, y] = [a.orden, o.orden]; a.orden = y === x ? (j < i ? x - 1 : x + 1) : y; o.orden = x; await Promise.all([sb.from('agenda_mati').update({ orden: a.orden }).eq('id', a.id), sb.from('agenda_mati').update({ orden: o.orden }).eq('id', o.id)]); pintar(); };
        ac.append(btn('↑', 'Subir', () => swap(i - 1), i === 0), btn('↓', 'Bajar', () => swap(i + 1), i === xs.length - 1), btn('✏️', 'Editar', () => editar(a)), btn('🗑️', 'Quitar', async () => { if (!confirm('¿Quitar "' + a.titulo + '" de la agenda?')) return; const q = await sb.from('agenda_mati').delete().eq('id', a.id); if (q.error) { alert(msgErr(q.error)); return; } filas = filas.filter(x => x.id !== a.id); pintar(); }));
        c.append(ac);
      }
      lista.append(c);
    });
  };
  const editar = a => {
    form.replaceChildren();
    const h = el('input'), h2 = el('input'), ti = el('input'), no = el('textarea'), tp = el('select'), chips = el('div', 'ag-vend'), sel = new Set(a ? a.vendedores : []);
    h.type = h2.type = 'time'; h.value = a ? agHora(a.hora_ini) : ''; h2.value = a ? agHora(a.hora_fin) : ''; h.setAttribute('aria-label', 'Desde'); h2.setAttribute('aria-label', 'Hasta');
    ti.type = 'text'; ti.placeholder = 'Qué hace (ej.: Salida con Tomás a la zona norte)'; ti.value = a ? a.titulo : ''; ti.setAttribute('aria-label', 'Actividad');
    no.placeholder = 'Notas (opcional)'; no.rows = 2; no.value = a && a.notas ? a.notas : '';
    for (const [k, t] of Object.entries(AG_TIPOS)) { const o = el('option', null, t); o.value = k; tp.append(o); } tp.value = a ? a.tipo : 'salida';
    for (const v of (mat.vendedores || [])) { const b = el('button', 'mat-area', v.nombre_mostrar); b.type = 'button'; b.setAttribute('aria-pressed', sel.has(v.id)); b.classList.toggle('on', sel.has(v.id)); b.onclick = () => { if (sel.has(v.id)) sel.delete(v.id); else sel.add(v.id); b.classList.toggle('on', sel.has(v.id)); b.setAttribute('aria-pressed', sel.has(v.id)); }; chips.append(b); }
    const ok = el('button', 'btn', a ? 'Guardar cambios' : '＋ Agregar a la agenda'), ca = el('button', 'btn sec', 'Cancelar'), msg = el('span', 'mat-comp-msg'), og = el('button', 'btn sec', '📅 Agregar y abrir en Google Calendar'); ok.type = ca.type = og.type = 'button';
    ca.onclick = () => { form.replaceChildren(); nuevo(); };
    const guardar = async abrir => {
      if (!ti.value.trim()) { msg.textContent = 'Poné qué actividad es.'; return; }
      const win = abrir ? window.open('', '_blank') : null;
      ok.disabled = og.disabled = true; msg.textContent = 'Guardando…';
      const fila = { fecha, hora_ini: h.value || null, hora_fin: h2.value || null, titulo: ti.value.trim(), tipo: tp.value, vendedores: [...sel], notas: no.value.trim() || null };
      const q = a ? await sb.from('agenda_mati').update(fila).eq('id', a.id).select().single() : await sb.from('agenda_mati').insert({ ...fila, orden: filas.reduce((m, x) => Math.max(m, x.orden), 0) + 1 }).select().single();
      if (q.error) { msg.textContent = msgErr(q.error); ok.disabled = og.disabled = false; if (win) win.close(); return; }
      if (abrir) { const con = fila.vendedores.length ? 'Con: ' + fila.vendedores.map(nomV).join(', ') + (fila.notas ? '\n' : '') : ''; const url = gcalNuevo(fecha, fila.titulo, fila.hora_ini, fila.hora_fin, con + (fila.notas || '')); if (win) win.location.href = url; else window.open(url, '_blank'); }
      if (a) Object.assign(a, q.data); else filas.push(q.data);
      form.replaceChildren(); pintar(); nuevo();
    };
    ok.onclick = () => guardar(false); og.onclick = () => guardar(true);
    const l1 = el('div', 'mat-fila'); l1.append(el('label', null, 'Desde '), h, el('label', null, ' hasta '), h2, tp);
    form.append(el('h5', null, a ? 'Editar actividad' : 'Agregar actividad'), l1, ti, el('small', 'hint', 'Con quién (tocá a los vendedores que participan):'), chips, no, ok, og, a ? ca : '', msg);
  };
  const nuevo = () => { if (!esJefe || form.childElementCount) return; const b = el('button', 'btn sec', '＋ Agregar actividad'); b.type = 'button'; b.onclick = () => { form.replaceChildren(); editar(null); }; form.append(b); };
  if (esJefe) { caja.append(form); nuevo(); }
  async function cargar() {
    lista.replaceChildren(el('p', 'hint', 'Cargando…'));
    const q = await sb.from('agenda_mati').select('*').eq('fecha', fecha);
    if (q.error) { lista.replaceChildren(el('p', 'hint', /does not exist|schema cache/i.test(q.error.message) ? 'Todavía no está creada la agenda en la base. Avisá al administrador.' : msgErr(q.error))); return; }
    filas = q.data || []; form.replaceChildren(); nuevo(); pintar();
  }
  await cargar();
}

/* ---------- Reconocimientos: dos tipos, el de la semana anterior y el del mes anterior (para hacer seguimiento y empujar a los vendedores) ---------- */
function matReconocimientos(body, av, e) {
  const f = (mat.actual && mat.actual.fecha) || iso(new Date()), d = new Date(f + 'T12:00:00');
  // Semana anterior completa (lunes a domingo) y la anterior a esa, para medir el crecimiento
  const lun = new Date(d); lun.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7);
  const dom = new Date(lun); dom.setDate(lun.getDate() + 6);
  const lun0 = new Date(lun); lun0.setDate(lun.getDate() - 7);
  const dom0 = new Date(lun0); dom0.setDate(lun0.getDate() + 6);
  const mesAnt = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const tabs = el('div', 'mat-chips'), cont = el('div');
  const elegido = (e && e.rec) || 'ambos';   // lo que se eligió al crear la reunión (las anteriores muestran los dos)
  let modo = elegido === 'mes' ? 'mes' : 'sem'; const cache = {};
  const pintar = async () => {
    tabs.replaceChildren(...[['sem', '📅 De la semana'], ['mes', `🗓️ De ${NOMBRE_MES(mesAnt)}`]].filter(([k]) => elegido === 'ambos' || k === elegido).map(([k, t]) => { const b = el('button', 'btn ' + (modo === k ? '' : 'sec'), t); b.type = 'button'; b.onclick = () => { modo = k; pintar(); }; return b; }));
    cont.replaceChildren(el('p', 'hint', 'Cargando…'));
    try {
      if (modo === 'sem') {
        if (!cache.sem) {
          const [r, r0] = await Promise.all([sb.rpc('tablero_publico', { desde: iso(lun), hasta: iso(dom) }), sb.rpc('tablero_publico', { desde: iso(lun0), hasta: iso(dom0) })]);
          if (r.error) throw r.error;
          cache.sem = { filas: r.data || [], prev: r0.error ? [] : (r0.data || []) };
        }
        cont.replaceChildren(); await cargarFeriados();
        // objetivo esperado de la semana = objetivo del mes × días hábiles de la semana ÷ días hábiles del mes (solo si la semana cae en un único mes)
        const mismo = lun.getMonth() === dom.getMonth(), ini = primerDia(lun), fin = new Date(lun.getFullYear(), lun.getMonth() + 1, 0);
        const factor = mismo ? contarHabiles(lun, dom) / Math.max(1, contarHabiles(ini, fin)) : null;
        matRecRender(cont, { semana: true, filas: cache.sem.filas, prev: cache.sem.prev, factor, titulo: `Reconocimientos de la semana · del ${matFecha(iso(lun))} al ${matFecha(iso(dom))}`, comp: 'la semana anterior' });
      } else {
        if (!cache.mes) cache.mes = await matAvanceDatos(iso(new Date(d.getFullYear(), d.getMonth(), 0)));
        const a = cache.mes; cont.replaceChildren();
        if (!a || a.error) { cont.append(el('p', 'hint', a && a.error ? a.error : 'Sin datos del mes anterior.')); return; }
        matRecRender(cont, { semana: false, filas: a.filas, prev: (a.prev && a.prev.filas) || [], titulo: `Reconocimientos de ${NOMBRE_MES(mesAnt)} ${mesAnt.getFullYear()}`, comp: 'el mes anterior' });
      }
    } catch (err) { cont.replaceChildren(el('p', 'hint', msgErr(err))); }
  };
  matRecCompromiso(body);
  if (elegido === 'ambos') body.append(tabs, cont); else body.append(cont);
  if (e && e.txt) body.append(el('p', 'mat-txt', e.txt));
  pintar();
}
// Reconocimiento del día: quién estuvo más cerca de lo que se comprometió (kg y clientes con compra) en el día anterior
async function matRecCompromiso(body) {
  const caja = el('section', 'mat-comp'); body.append(caja);
  const q = await sb.rpc('compromiso_cumplimiento', { p_fecha: (mat.actual && mat.actual.fecha) || iso(new Date()) });
  if (q.error || !q.data || !q.data.fecha) return;
  const n = v => Number(v) || 0, err = (lo, co) => (n(co) > 0 ? Math.abs(n(lo) - n(co)) / n(co) : null);
  const L = (q.data.filas || []).map(f => { const ek = err(f.kg_vendido, f.kg_compromiso), ec = err(f.clientes_logrados, f.clientes_compromiso), es = [ek, ec].filter(x => x != null); return { f, ek, ec, e: es.length ? es.reduce((a, b) => a + b, 0) / es.length : null }; }).filter(x => x.e != null).sort((a, b) => a.e - b.e);
  if (!L.length) return;
  caja.append(el('h4', null, `🎯 Más cerca de su compromiso · ${matFecha(q.data.fecha)}`));
  caja.append(el('small', 'hint', 'Quién cargó pedidos más parecidos a lo que se comprometió ese día, en kilos y en clientes. Pasarse o quedarse corto cuenta igual: se premia cumplir la palabra.'));
  const g = el('div', 'mat-premios'), kgf = v => nf0.format(v) + ' kg';
  L.slice(0, 3).forEach((x, i) => {
    const c = el('div', 'mat-premio'), f = x.f;
    c.append(el('small', null, ['🥇 1°', '🥈 2°', '🥉 3°'][i]), el('b', null, f.nombre), el('span', 'mat-premio-v', `${nf0.format(x.e * 100)}% de desvío`));
    c.append(el('em', null, `${n(f.kg_compromiso) > 0 ? `Kg: ${kgf(n(f.kg_vendido))} de ${kgf(n(f.kg_compromiso))}` : ''}${n(f.kg_compromiso) > 0 && n(f.clientes_compromiso) > 0 ? ' · ' : ''}${n(f.clientes_compromiso) > 0 ? `Clientes: ${nf0.format(n(f.clientes_logrados))} de ${nf0.format(n(f.clientes_compromiso))}` : ''}`));
    g.append(c);
  });
  caja.append(g);
}
function matRecRender(body, o) {
  if (!o.filas || !o.filas.length) { body.append(el('p', 'hint', 'Sin datos para armar los reconocimientos.')); return; }
  const n = v => Math.max(0, Number(v) || 0), prev = new Map((o.prev || []).map(f => [f.id_vendedor, f]));
  const pc = (a, ob) => (ob > 0 ? a / ob * 100 : null), pct = v => nf0.format(v) + '%';
  const vs = o.filas.filter(f => !esSupervisor(f)).map(f => {
    const kg = n(f.kg_total), pa = prev.get(f.id_vendedor), pk = pa ? n(pa.kg_total) : 0, oc = objetivoClientes(f), ccc = n(f.clientes_con_compra);
    const objSem = o.semana ? (o.factor != null ? n(f.obj_kg) * o.factor : 0) : n(f.obj_kg);
    const pcl = pa ? n(pa.clientes_con_compra) : 0, fx = o.semana ? (o.factor != null ? o.factor : 0) : 1;
    return { nombre: f.nombre, kg, cumpl: pc(kg, objSem), crec: pk > 0 ? (kg - pk) / pk * 100 : null, crecC: pcl > 0 ? (ccc - pcl) / pcl * 100 : null,
      cob: o.semana ? pc(ccc, n(f.cartera)) : pc(ccc, oc), altas: n(f.altas),
      nes: pc(n(f.kg_nestle), n(f.obj_kg_nestle) * fx), otr: pc(n(f.kg_otros), n(f.obj_kg_otros) * fx) };
  });
  const M = [
    { k: 'cumpl', ico: '🏆', t: o.semana ? 'Mejor cumplimiento del objetivo de la semana' : 'Mayor cumplimiento del objetivo', f: pct },
    { k: 'crec', ico: '📈', t: `Mayor crecimiento de kilos contra ${o.comp}`, f: v => (v >= 0 ? '+' : '') + pct(v) },
    { k: 'crecC', ico: '👥', t: `Mayor crecimiento de clientes con compra contra ${o.comp}`, f: v => (v >= 0 ? '+' : '') + pct(v) },
    { k: 'cob', ico: '🎯', t: o.semana ? 'Mejor cobertura de su cartera (clientes con compra ÷ cartera)' : 'Mejor cobertura de clientes', f: pct },
    { k: 'altas', ico: '🆕', t: 'Más clientes nuevos (altas)', f: v => nf0.format(v) },
    { k: 'nes', ico: '🥇', t: 'Mejor cumplimiento Nestlé', f: pct },
    { k: 'otr', ico: '🥈', t: 'Mejor cumplimiento Purina + Hileret', f: pct }
  ];
  const rank = {};
  for (const m of M) rank[m.k] = vs.filter(v => v[m.k] != null && v[m.k] > 0).sort((a, b) => b[m.k] - a[m.k]);
  body.append(el('p', 'mat-lead', o.titulo));
  body.append(el('small', 'hint', (o.semana ? 'Objetivo de la semana = objetivo del mes repartido por días hábiles' + (o.factor != null ? ` (la semana tiene el ${nf0.format(o.factor * 100)}% de los días hábiles del mes)` : '') + '. ' : 'Todo se mide contra el objetivo de cada vendedor, así nadie compite en desventaja por el tamaño de su cartera. ') + 'Cada premio se calcula en porcentajes, no en kilos totales, para que sea parejo entre vendedores con carteras distintas.'));
  const grid = el('div', 'mat-premios');
  for (const m of M) {
    const r = rank[m.k]; if (!r.length) continue;
    const c = el('div', 'mat-premio'), g = r[0];
    c.append(el('small', null, m.ico + ' ' + m.t), el('b', null, g.nombre), el('span', 'mat-premio-v', m.f(g[m.k])));
    const otros = r.slice(1, 3).map((x, i) => `${i + 2}° ${x.nombre} (${m.f(x[m.k])})`).join(' · ');
    if (otros) c.append(el('em', null, otros));
    grid.append(c);
  }
  body.append(grid);
  // Seguimiento: dónde quedó cada uno, para empujar a los que vienen más atrás
  body.append(el('h4', 'mat-sub-t', 'Lo mejor de cada uno'));
  const lista = el('div', 'mat-mejor');
  for (const v of vs) {
    let mejor = null;
    for (const m of M) { const r = rank[m.k]; const pos = r.indexOf(v) + 1; if (!pos) continue; if (!mejor || pos < mejor.pos) mejor = { m, pos, n: r.length }; }
    const c = el('div', 'mat-mej'); c.append(el('b', null, v.nombre));
    if (mejor) c.append(el('span', null, `${mejor.m.ico} ${mejor.pos}° en ${mejor.m.t.toLowerCase()}`), el('small', null, mejor.m.f(v[mejor.m.k])));
    else c.append(el('span', null, 'Sin datos del período'));
    lista.append(c);
  }
  body.append(lista);
  // Quiénes vienen más atrás en kilos (para empujarlos)
  const atras = vs.filter(v => v.cumpl != null).sort((a, b) => a.cumpl - b.cumpl).slice(0, 3);
  if (atras.length) body.append(el('p', 'hint', '📌 Para empujar: ' + atras.map(v => `${v.nombre} (${pct(v.cumpl)} ${o.semana ? 'de lo esperado' : 'del objetivo'})`).join(' · ')));
}


/* ---------- Compromiso de venta del día: al terminar la ruta, cada vendedor se compromete con unos kilos ---------- */
// Kilos que hay que vender por día para llegar al objetivo del mes: (objetivo − lo vendido hasta ayer) ÷ días hábiles que quedan, contando el día de la reunión.
const esDiaVenta = i => i >= 1 && i <= 5;   // lunes a viernes (días hábiles)
async function matRequerido(fecha, idV) {
  await cargarFeriados();
  const f = new Date(fecha + 'T12:00:00'), ini = primerDia(f), fin = new Date(f.getFullYear(), f.getMonth() + 1, 0), ayer = new Date(f); ayer.setDate(f.getDate() - 1);
  const [a, b] = await Promise.all([sb.rpc('tablero_publico', { desde: iso(ini), hasta: iso(fin) }), ayer >= ini ? sb.rpc('tablero_publico', { desde: iso(ini), hasta: iso(ayer) }) : Promise.resolve({ data: [] })]);
  const fa = (a.data || []).find(x => x.id_vendedor === idV), fb = (b.data || []).find(x => x.id_vendedor === idV);
  const obj = Math.max(0, Number(fa && fa.obj_kg) || 0), hecho = Math.max(0, Number(fb && fb.kg_total) || 0), rest = Math.max(1, contarHabiles(ini, fin));
  const base = obj / rest;   // promedio por día hábil del mes
  // Reparto semanal: los kilos de la semana (promedio × días hábiles de la semana) se distribuyen según el peso que tiene cada día en la venta del vendedor
  const sem = [], dow = f.getDay();
  { const lun = new Date(f); lun.setDate(f.getDate() - ((dow + 6) % 7)); for (let i = 0; i < 7; i++) { const d = new Date(lun); d.setDate(lun.getDate() + i); if (d >= ini && d <= fin && esHabil(d)) sem.push(iso(d)); } }
  let peso = 1, pesoTotal = sem.length || 1, conPeso = false;
  try {
    const desdeH = new Date(f); desdeH.setDate(f.getDate() - 56);
    const h = await sb.rpc('kg_por_dia', { p_vendedor: idV, p_desde: iso(desdeH), p_hasta: iso(ayer) });
    if (!h.error && Array.isArray(h.data) && h.data.length) {
      const kgDe = new Map(h.data.map(x => [String(x.fecha).slice(0, 10), Math.max(0, Number(x.kg) || 0)]));
      const suma = Array(7).fill(0), cant = Array(7).fill(0);
      for (let d = new Date(desdeH); d <= ayer; d.setDate(d.getDate() + 1)) if (esHabil(d)) { suma[d.getDay()] += kgDe.get(iso(d)) || 0; cant[d.getDay()]++; }
      const prom = suma.map((x, i) => cant[i] ? x / cant[i] : 0), validos = prom.filter((x, i) => cant[i] && esDiaVenta(i));
      const media = validos.length ? validos.reduce((a, b) => a + b, 0) / validos.length : 0;
      if (media > 0 && sem.includes(iso(f))) {
        const w = i => Math.max(prom[i], media * 0.25);   // un día flojo nunca queda en cero
        peso = w(dow) / media; pesoTotal = sem.reduce((a, x) => a + w(new Date(x + 'T12:00:00').getDay()) / media, 0); conPeso = true;
      }
    }
  } catch (e) { /* sin historial: queda parejo */ }
  const kgSemana = base * (sem.length || 1);
  const requerido = conPeso ? kgSemana * peso / pesoTotal : base;
  const objC = fa ? Math.max(0, objetivoClientes(fa) || 0) : 0, hechoC = Math.max(0, Number(fb && fb.clientes_con_compra) || 0), reqC = objC > 0 ? Math.max(0, objC - hechoC) / rest : 0;
  return { obj, hecho, rest, base, kgSemana, diasSemana: sem.length, pesoDia: conPeso ? peso / pesoTotal * (sem.length || 1) : 1, conPeso, requerido, minimo: Math.max(1, Math.ceil(requerido * 0.75)), objC, hechoC, reqC, minC: Math.max(1, Math.ceil(reqC * 0.75)) };
}

// Apartados que hay que haber revisado antes del compromiso. En la presencial, los que se vieron antes de ese panel.
function matApartados() {
  const m = mat.actual; if (!m) return [];
  return MAT_TEMAS.slice(0, MAT_TEMAS.findIndex(t => t.k === 'compromiso')).filter(t => t.k !== 'seguridad' && (matOb(t, m) || (m.temas.find(x => x.k === t.k) || {}).on)).map(t => ({ n: matNombreTema(t, m), ico: t.ico, ok: true }));
}
// Cartel antes de guardar el compromiso: el vendedor confirma que revisó todos los apartados. Devuelve true solo si confirma.
function matConfirmarRevision(lista, kg, cl) {
  return new Promise(ok => {
    const antes = document.activeElement, fondo = el('div', 'mat-modal'), c = el('div', 'mat-modal-caja mat-conf'), falta = lista.filter(x => !x.ok), ul = el('ul');
    c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-label', 'Confirmar compromiso');
    const fin = v => { removeEventListener('keydown', tecla, true); fondo.remove(); if (antes && antes.focus) antes.focus(); ok(v); };
    const tecla = e => {
      if (e.key === 'Escape') { e.stopPropagation(); fin(false); return; }
      if (e.key !== 'Tab') return;
      const f = [...c.querySelectorAll('button')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    };
    for (const x of lista) { const li = el('li', x.ok ? 'ok' : 'falta'); li.append(el('span', null, x.ok ? '✓' : '○'), `${x.ico || ''} ${x.n}`); if (!x.ok) li.append(el('small', null, 'sin abrir')); ul.append(li); }
    const si = el('button', 'btn', falta.length ? `Ir a ${falta[0].n}` : 'Sí, revisé todo'), no = el('button', 'btn sec', 'Volver'); si.type = no.type = 'button';
    si.addEventListener('click', () => { if (falta.length) { fin(false); falta[0].ir && falta[0].ir(); } else fin(true); }); no.addEventListener('click', () => fin(false));
    c.append(el('h3', null, falta.length ? 'Te falta revisar algo' : '¿Revisaste todos los apartados?'),
      el('p', null, falta.length ? 'Antes de comprometerte tenés que pasar por todas las solapas.' : 'Al confirmar, dejás registrado que revisaste:'), ul);
    if (!falta.length) c.append(el('p', 'mat-conf-c', `Tu compromiso: ${nf0.format(kg)} kg y ${nf0.format(cl)} clientes con compra.`));
    c.append(si, no); fondo.append(c); document.body.append(fondo); addEventListener('keydown', tecla, true); si.focus();
  });
}

function matCompromiso(body, fecha, idV, o) {
  o = o || {};
  const card = el('section', 'mat-comp'); body.append(card);
  let datos = null, previo = null, previoC = null, semAnt = null, creado = null;
  const kgf = n => nf0.format(n) + ' kg';
  const pintar = () => {
    card.replaceChildren(el('h4', null, `${o.paso || '3'}. Tu compromiso ${o.pasada ? 'de ese día' : 'de hoy'}`));
    if (!datos) { card.append(el('p', 'hint', 'Calculando lo que hay que vender hoy…')); return; }
    if (previo != null) card.append(el('p', 'mat-comp-ok', `Te comprometiste a vender ${kgf(previo)} y a lograr ${previoC != null ? previoC + ' clientes con compra' : 'clientes con compra (falta cargarlos)'}${o.pasada ? '' : ' hoy'}.`));
    if (o.limite && previo != null && creado) card.append(el('p', matTarde(creado, fecha, o.limite) ? 'mat-comp-msg' : 'hint', matTarde(creado, fecha, o.limite) ? `Lo cargaste a las ${matHora(creado)}, pasadas las ${o.limite}: queda registrado como cargado tarde.` : `Lo cargaste a las ${matHora(creado)}: a tiempo.`));
    if (o.pasada) { if (previo == null) card.append(el('p', 'hint', 'Ese día no cargaste compromiso.')); return; }
    // Desde la hora límite la base tampoco lo acepta
    if (o.limite && fecha === iso(new Date()) && matHora(new Date()) >= o.limite) { card.append(el('p', 'mat-comp-msg', previo != null ? 'La matinal virtual cerró a las 9:00: el compromiso ya no se puede cambiar.' : 'La matinal virtual cerró a las 9:00 y no cargaste tu compromiso. Avisale a Mati.')); return; }
    card.append(el('p', 'hint', datos.obj > 0
      ? (datos.conPeso ? `Kilos: hoy te toca ${kgf(datos.requerido)} para ir al objetivo del mes. Mínimo: ${kgf(datos.minimo)}.` : `Kilos: para llegar al objetivo del mes hay que vender ${kgf(datos.requerido)} por día. Mínimo: ${kgf(datos.minimo)}.`)
      : 'No hay objetivo de kilos cargado para este mes: elegí cuántos te comprometés a vender hoy.'));
    card.append(el('p', 'hint', datos.objC > 0
      ? (datos.reqC > 0 ? `Clientes con compra: hoy te tocan ${nf1.format(datos.reqC)} para ir al objetivo del mes. Mínimo: ${datos.minC}.` : `Clientes con compra: ya llegaste al objetivo del mes; igual comprometete a un número. Mínimo: ${datos.minC}.`)
      : 'No hay objetivo de clientes cargado: elegí cuántos clientes distintos te comprometés a que compren hoy.'));
    const fila = el('div', 'mat-comp-fila'), inp = el('input'), inc = el('input');
    inp.type = 'number'; inp.min = String(datos.minimo); inp.step = '1'; inp.inputMode = 'numeric'; inp.placeholder = 'Kilos de hoy'; inp.value = previo != null ? String(previo) : '';
    inc.type = 'number'; inc.min = String(datos.minC); inc.step = '1'; inc.inputMode = 'numeric'; inc.placeholder = 'Clientes con compra'; inc.value = previoC != null ? String(previoC) : '';
    const btn = el('button', 'btn', previo != null ? 'Actualizar compromiso' : 'Me comprometo'); btn.type = 'button';
    const msg = el('p', 'mat-comp-msg');
    btn.addEventListener('click', async () => {
      const kg = Number(inp.value), cl = Number(inc.value);
      if (!kg || kg < datos.minimo) { msg.textContent = `Los kilos tienen que ser ${kgf(datos.minimo)} o más.`; return; }
      if (!cl || cl < datos.minC) { msg.textContent = `Los clientes con compra tienen que ser ${datos.minC} o más.`; return; }
      msg.textContent = '';
      if (!await matConfirmarRevision(o.revisar ? o.revisar() : matApartados(), kg, Math.round(cl))) return;
      btn.disabled = true;
      const r = await sb.rpc('compromiso_guardar', { p_reviso: true, p_fecha: fecha, p_vendedor: idV, p_kg: kg, p_requerido: Math.round(datos.requerido * 100) / 100, p_clientes: Math.round(cl), p_clientes_req: Math.round(datos.reqC * 100) / 100 });
      btn.disabled = false;
      if (r.error) { msg.textContent = msgErr(r.error); return; }
      previo = kg; previoC = Math.round(cl); pintar();
    });
    const f1 = el('label', null, 'Kilos a vender hoy'), f2 = el('label', null, 'Clientes con compra hoy');
    f1.append(inp); f2.append(inc); fila.append(f1, f2, btn); card.append(fila, msg);
  };
  pintar();
  (async () => {
    try {
      const d7 = new Date(fecha + 'T12:00:00'); d7.setDate(d7.getDate() - 7);
      const [d, q, q7] = await Promise.all([matRequerido(fecha, idV), sb.from('compromisos_dia').select('kg_compromiso,clientes_compromiso,creado_en').eq('fecha', fecha).eq('id_vendedor', idV).maybeSingle(),
        sb.from('compromisos_dia').select('kg_compromiso,clientes_compromiso').eq('fecha', iso(d7)).eq('id_vendedor', idV).maybeSingle()]);
      semAnt = q7.data ? { f: iso(d7), kg: Number(q7.data.kg_compromiso), cl: q7.data.clientes_compromiso != null ? Number(q7.data.clientes_compromiso) : null } : null;
      datos = d; creado = q.data ? q.data.creado_en : null; previo = q.data ? Number(q.data.kg_compromiso) : null; previoC = q.data && q.data.clientes_compromiso != null ? Number(q.data.clientes_compromiso) : null; pintar();
    } catch (e) { card.append(el('p', 'hint', 'No se pudo calcular el compromiso de hoy.')); }
  })();
}

// Administración: quién se comprometió y con cuántos kilos
async function matCompromisosJefe(body, fecha, o) {
  o = o || {};
  const caja = el('section', 'mat-comp'); body.append(caja);
  const pintar = async () => {
    caja.replaceChildren(el('h4', null, `${o.paso || '3'}. Compromiso de hoy · ${matFecha(fecha)}`));
    const { data: qd, error: qe } = await sb.from('compromisos_dia').select('id_vendedor,kg_compromiso,kg_requerido,kg_minimo,clientes_compromiso,clientes_requerido,actualizado_en,creado_en,revisado_en').eq('fecha', fecha);
    if (qe) { caja.append(el('p', 'hint', msgErr(qe))); return; }
    const q = { data: qd };
    const por = new Map((q.data || []).map(x => [x.id_vendedor, x])), kgf = n => nf0.format(n) + ' kg';
    const vs = mat.vendedores.filter(v => !o.ids || o.ids.includes(v.id));
    const filas = vs.map(v => { const c = por.get(v.id);
      const tarde = c && matTarde(c.creado_en, fecha, o.limite);
      return [v.nombre_mostrar, c ? (tarde ? { t: `Cargó tarde (${matHora(c.creado_en)})`, c: 'mat-est2 est-pend' } : { t: o.limite ? `Cargó a tiempo (${matHora(c.creado_en)})` : 'Presente', c: 'mat-est2 est-ok' }) : { t: 'Todavía no cargó', c: 'mat-est2 est-mal' }, c ? kgf(c.kg_compromiso) : '—', c && c.clientes_compromiso != null ? nf0.format(c.clientes_compromiso) : (c ? 'falta' : '—'), c ? kgf(c.kg_requerido) : '—', c && c.revisado_en ? { t: '✓ Confirmó', c: 'mat-est2 est-ok' } : '—']; });
    const pres = vs.filter(v => por.has(v.id)).length;
    caja.append(el('small', 'hint', 'Con lo visto en los pasos anteriores, cada vendedor carga a cuántos kilos y a cuántos clientes con compra se compromete hoy. Quien carga queda presente en la matinal.'), matChips([['Presentes (con compromiso)', `${pres} de ${vs.length}`]]),
      matTabla(['Vendedor', 'Asistencia', 'Se compromete a (kilos)', 'Se compromete a (clientes con compra)', 'Kilos por día que pide el objetivo del mes', '¿Revisó los apartados?'], filas, 'cards'));
    // El dueño de la matinal puede corregir o cargar el compromiso de cualquier vendedor (sin el mínimo del 75%)
    const ed = el('details', 'mat-comp-edit'); ed.append(el('summary', null, '✏️ Editar compromisos'));
    ed.append(el('small', 'hint', 'Cambiá los kilos o los clientes de un vendedor y tocá Guardar. Queda registrado como presente.'));
    for (const v of vs) {
      const c = por.get(v.id), fila = el('div', 'mat-comp-fila mat-comp-ed'), nom = el('b', null, v.nombre_mostrar);
      const ik = el('input'), ic = el('input'), gu = el('button', 'btn sec', 'Guardar'), msg = el('span', 'mat-comp-msg');
      ik.type = 'number'; ik.min = '1'; ik.step = '1'; ik.inputMode = 'numeric'; ik.placeholder = 'Kilos'; ik.value = c ? String(c.kg_compromiso) : ''; ik.setAttribute('aria-label', 'Kilos de ' + v.nombre_mostrar);
      ic.type = 'number'; ic.min = '1'; ic.step = '1'; ic.inputMode = 'numeric'; ic.placeholder = 'Clientes'; ic.value = c && c.clientes_compromiso != null ? String(c.clientes_compromiso) : ''; ic.setAttribute('aria-label', 'Clientes de ' + v.nombre_mostrar);
      gu.type = 'button';
      gu.addEventListener('click', async () => {
        const kg = Number(ik.value), cl = ic.value === '' ? null : Math.round(Number(ic.value));
        if (!(kg > 0)) { msg.textContent = 'Poné los kilos.'; return; }
        gu.disabled = true; msg.textContent = 'Guardando…';
        try {
          let req = c ? Number(c.kg_requerido) : null, reqC = c ? Number(c.clientes_requerido) : null;
          if (req == null || isNaN(req)) { const d = await matRequerido(fecha, v.id); req = d.requerido; reqC = d.reqC; }
          const r = await sb.rpc('compromiso_guardar', { p_fecha: fecha, p_vendedor: v.id, p_kg: kg, p_requerido: Math.round((req || 0) * 100) / 100, p_clientes: cl, p_clientes_req: Math.round((reqC || 0) * 100) / 100 });
          if (r.error) throw r.error;
          await pintar();
        } catch (e) { msg.textContent = msgErr(e); gu.disabled = false; }
      });
      fila.append(nom, ik, ic, gu, msg); ed.append(fila);
    }
    caja.append(ed);
    const b = el('button', 'btn sec', 'Actualizar'); b.type = 'button'; b.onclick = pintar; caja.append(b);
  };
  await pintar();
}

// Compara lo vendido con el compromiso de un día pasado. Por defecto, el día de compromiso anterior (ayer); con hace=14, el mismo día de hace dos semanas
async function matCumplimiento(body, fecha, o) {
  o = o || {};
  const caja = el('section', 'mat-comp'); body.append(caja);
  let pf = fecha, objetivo = null;
  if (o.hace) { const d = new Date(fecha + 'T12:00:00'); d.setDate(d.getDate() - o.hace); objetivo = iso(d); d.setDate(d.getDate() + 1); pf = iso(d); }
  const q = await sb.rpc('compromiso_cumplimiento', { p_fecha: pf });
  if (q.error) { caja.append(el('p', 'hint', msgErr(q.error))); return; }
  const r = q.data || {};
  let filas = r.filas || [];
  if (objetivo) filas = filas.filter(f => f.fecha === objetivo);
  if (o.soloId != null) filas = filas.filter(f => f.id_vendedor === o.soloId);
  if (o.ids) filas = filas.filter(f => o.ids.includes(f.id_vendedor));
  const dia = objetivo || r.fecha;
  if (!dia) return;
  const paso = o.paso ? o.paso + '. ' : '';
  const tit = esJefe ? (o.tituloJefe || o.titulo) : (o.titulo || o.tituloJefe);
  caja.append(el(tit ? 'h4' : 'p', tit ? null : 'mat-lead', `${tit ? paso + tit + ' · ' : 'Día evaluado: '}${matFecha(dia)}`));
  if (o.ayuda) caja.append(el('small', 'hint', o.ayuda));
  if (!filas.length) { await cargarFeriados(); caja.append(el('p', 'hint', objetivo ? (!esHabil(new Date(objetivo + 'T12:00:00')) ? 'Ese día fue feriado: no hubo compromisos.' : 'Ese día no hay compromisos cargados.') : 'No hay compromisos cargados ese día.')); return; }
  const cel = (logrado, comp, unid) => {
    if (!comp) return { t: '—' };
    const ok = Number(logrado) >= Number(comp);
    return { t: `${ok ? '✓' : '✗'} Vendió ${nf0.format(logrado)}${unid} de ${nf0.format(comp)}${unid}`, c: 'mat-est2 ' + (ok ? 'est-ok' : 'est-mal') };
  };
  const celC = (logrado, comp) => {
    if (!comp) return { t: '—' };
    const ok = Number(logrado) >= Number(comp);
    return { t: `${ok ? '✓' : '✗'} Logró ${nf0.format(logrado)} de ${nf0.format(comp)}`, c: 'mat-est2 ' + (ok ? 'est-ok' : 'est-mal') };
  };
  caja.append(matTabla(['Vendedor', 'Kilos (pedidos de lo comprometido)', 'Clientes con pedido (logrados de los comprometidos)'],
    filas.map(f => [f.nombre, cel(f.kg_vendido, f.kg_compromiso, ' kg'), celC(f.clientes_logrados, f.clientes_compromiso)]), 'cards'));
}

/* ---------- Vendedores > Stock: el mismo análisis de stock de la matinal, siempre disponible (solo supervisor) ---------- */
function menuStk() { const b = $('#menuStk'); if (b) b.hidden = !(perfilActual && (perfilActual.rol === 'vendedor' || esJefe)); }
document.addEventListener('tabcambio', e => { if (e.detail === 'vend') menuStk(); });
menuStk();

// Buscador de stock (todos los vendedores): disponible y vencimientos por lote
let stkDatos = null;
const stkNorm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function stkPintarBusqueda() {
  const out = $('#stkResultado'), q = stkNorm($('#stkBuscar').value).trim(); out.replaceChildren();
  if (!stkDatos || !q) { if (stkDatos) out.append(el('p', 'hint', 'Escribí el código o parte del nombre del producto.')); return; }
  const t = q.split(/\s+/), num = /^\d+$/.test(q);
  const hallados = stkDatos.filter(x => num ? x.codigo.startsWith(q) : t.every(w => stkNorm(x.descripcion).includes(w)))
    .sort((a, b) => (stkNorm(b.descripcion).startsWith(q) - stkNorm(a.descripcion).startsWith(q)) || a.descripcion.length - b.descripcion.length).slice(0, 30);
  if (!hallados.length) { out.append(el('p', 'hint', 'No encontré productos con ese nombre o código.')); return; }
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const f1 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  for (const x of hallados) {
    const b = Number(x.bultos) || 0, est = b <= 0 ? 'sin' : b < 5 ? 'poco' : 'ok';
    const c = el('div', 'stk-prod');
    const cab = el('div', 'stk-cab'); cab.append(el('b', null, x.descripcion), el('small', null, 'Cód. ' + x.codigo));
    c.append(cab, el('span', 'stk-bad st-' + est, b <= 0 ? '✗ Sin stock' : (est === 'poco' ? '⚠ Pocas unidades: ' : '✓ Disponible: ') + f1.format(Math.round(b * 10) / 10) + (Math.round(b * 10) / 10 === 1 ? ' bulto' : ' bultos')));
    const v = x.vencimientos || [];
    if (v.length && b > 0) {
      const lista = el('ul', 'stk-vtos');
      for (const l of v) {
        const d = Math.round((new Date(l.vto + 'T12:00:00') - hoy) / 86400000);
        const li = el('li', d < 0 ? 'rojo' : d <= 90 ? 'naranja' : '', `Vence el ${l.vto.split('-').reverse().join('/')} · ${f1.format(l.bultos)} ${Number(l.bultos) === 1 ? 'bulto' : 'bultos'}${d < 0 ? ' (vencido)' : d <= 90 ? ' (' + d + ' días)' : ''}`);
        lista.append(li);
      }
      c.append(lista);
    }
    out.append(c);
  }
}
async function stkCargar() {
  const est = $('#stkEstado'), cu = $('#stkCuerpo'); cu.replaceChildren(); $('#stkResultado').replaceChildren();
  est.textContent = 'Cargando…';
  const s = await sb.rpc('stock_consulta');
  if (s.error) { est.textContent = msgErr(s.error); return; }
  stkDatos = s.data || [];
  stkPintarBusqueda();
  if (!esJefe) { est.textContent = ''; return; }
  const r = await sb.rpc('matinal_extra', { p_fecha: iso(new Date()), p_meses: 3 });
  if (r.error) { est.textContent = msgErr(r.error); return; }
  est.textContent = '';
  matStock(cu, r.data && r.data.stock);
}
document.querySelector('[data-sub="stk"]')?.addEventListener('click', stkCargar);
$('#stkBuscar')?.addEventListener('input', stkPintarBusqueda);

// ABM de clientes: altas (últimos 30 días), bajas (compraban y llevan 60+ días sin comprar) y reactivaciones (volvieron a comprar en los últimos 30 días)
// Línea con puntos (SVG): serie = [{ et, v }]
function matLinea(serie, color, o = {}) {
  const W = 640, H = 220, pl = 46, pr = 18, pt = 26, pb = 34, NS = 'http://www.w3.org/2000/svg';
  const vs = serie.map(x => x.v), mn = Math.min(...vs), mx = Math.max(...vs), pad = Math.max(10, (mx - mn) * 0.2), lo = mn - pad, hi = mx + pad;
  const X = i => pl + (serie.length < 2 ? 0 : i * (W - pl - pr) / (serie.length - 1)), Y = v => pt + (hi - v) / (hi - lo) * (H - pt - pb);
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'abm-linea');
  const mk = (t, at, tx) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); if (tx != null) e.textContent = tx; svg.append(e); return e; };
  for (let k = 0; k <= 3; k++) { const v = lo + (hi - lo) * k / 3, y = Y(v); mk('line', { x1: pl, x2: W - pr, y1: y, y2: y, stroke: '#e2e8f0' }); mk('text', { x: pl - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#64748b' }, nf0.format(v)); }
  mk('path', { d: 'M' + serie.map((x, i) => `${X(i)},${Y(x.v)}`).join(' L'), fill: 'none', stroke: color, 'stroke-width': 3, 'stroke-linejoin': 'round' });
  serie.forEach((x, i) => {
    const prev = i ? serie[i - 1].v : null, col = prev == null ? color : x.v >= prev ? '#10b981' : '#dc2626';
    const dest = !o.pocas || i === 0 || i === serie.length - 1 || (i === vs.indexOf(mn) && mn !== serie[serie.length - 1].v) || i === vs.indexOf(mx);
    if (dest || !o.pocas) mk('circle', { cx: X(i), cy: Y(x.v), r: 5, fill: o.pocas ? color : col, stroke: '#fff', 'stroke-width': 2 });
    if (dest) mk('text', { x: X(i), y: Y(x.v) - 10, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#0f172a' }, nf0.format(x.v));
    if (!o.cadaEt || i % o.cadaEt === 0 || i === serie.length - 1) mk('text', { x: X(i), y: H - 10, 'text-anchor': 'middle', 'font-size': 11, fill: '#475569' }, x.et);
  });
  return svg;
}

// Barras hacia arriba (altas, verde) y hacia abajo (bajas, rojo) por período: serie = [{ et, up, down }]
function matBarrasAB(serie) {
  const W = 640, H = 300, pl = 10, pr = 10, pt = 22, pb = 54, NS = 'http://www.w3.org/2000/svg';
  const mxU = Math.max(1, ...serie.map(x => x.up)), mxD = Math.max(1, ...serie.map(x => x.down)), tot = mxU + mxD;
  const base = pt + (H - pt - pb) * mxU / tot, esc = (H - pt - pb) / tot, paso = (W - pl - pr) / serie.length, bw = Math.min(46, paso * 0.6);
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'abm-linea');
  const mk = (t, at, tx) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); if (tx != null) e.textContent = tx; svg.append(e); return e; };
  mk('line', { x1: pl, x2: W - pr, y1: base, y2: base, stroke: '#94a3b8', 'stroke-width': 1.5 });
  serie.forEach((x, i) => {
    const cx = pl + paso * (i + 0.5), hu = x.up * esc, hd = x.down * esc, sal = x.up - x.down;
    if (x.up) { mk('rect', { x: cx - bw / 2, y: base - hu, width: bw, height: hu, rx: 4, fill: '#10b981' }); mk('text', { x: cx, y: base - hu - 5, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#047857' }, '+' + nf0.format(x.up)); }
    if (x.down) { mk('rect', { x: cx - bw / 2, y: base, width: bw, height: hd, rx: 4, fill: '#dc2626' }); mk('text', { x: cx, y: base + hd + 14, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#b91c1c' }, '−' + nf0.format(x.down)); }
    mk('text', { x: cx, y: H - 24, 'text-anchor': 'middle', 'font-size': 12, fill: '#334155' }, x.et);
    mk('text', { x: cx, y: H - 8, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: sal >= 0 ? '#047857' : '#b91c1c' }, (sal > 0 ? '+' : sal < 0 ? '−' : '') + nf0.format(Math.abs(sal)));
  });
  return svg;
}

function matAbm(body, a, p, pm, datos) {
  const sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nf0.format(Math.abs(v));
  const corto = ym => matMesNombre(ym).slice(0, 3);
  const serie = pm && pm.serie && pm.serie.length ? pm.serie.map(x => ({ ...x })) : [];
  const pv = a.por_vendedor || [];
  const T = pv.reduce((o, v) => ({ altas: o.altas + v.altas, react: o.react + v.reactivados, bajas: o.bajas + v.bajas }), { altas: 0, react: 0, bajas: 0 });
  const saldo = T.altas + T.react - T.bajas;
  // 1) Lo importante: cuatro números
  const K = el('div', 'mat-kcards');
  const tarj = (et, val, nota, cl) => { const c = el('div', 'mat-kc' + (cl ? ' ' + cl : '')); c.append(el('small', null, et), el('b', null, val)); if (nota) c.append(el('span', null, nota)); return c; };
  K.append(tarj('Altas', nf0.format(T.altas), 'últimos 30 días'), tarj('Reactivados', nf0.format(T.react), 'volvieron a comprar'),
    tarj('Bajas de compra', nf0.format(T.bajas), '60+ días sin comprar', T.bajas ? 'baja' : ''), tarj('Saldo', sg(saldo), serie.length ? `padrón: ${nf0.format(pm.actual)} activos` : 'altas + reactivados − bajas', saldo >= 0 ? 'sube' : 'baja'));
  body.append(K);
  // 2) Un solo gráfico: altas y bajas por mes
  if (serie.length) body.append(matPanel('Altas y bajas por mes', 'Verde hacia arriba: clientes nuevos. Rojo hacia abajo: bajas. Abajo de cada mes, el saldo.', matBarrasAB(serie.map(x => ({ et: corto(x.mes), up: x.altas, down: x.bajas })))));
  // 3) Para actuar: por vendedor, a quién ir a buscar
  const key = n => norm(String(n || ''));
  const bajasDe = new Map(), altasSin = new Map();
  for (const x of (a.bajas || [])) { const k = key(x.vendedor); if (!bajasDe.has(k)) bajasDe.set(k, []); bajasDe.get(k).push(x); }
  for (const v of (datos || [])) altasSin.set(key(v.nombre), ((v.altas && v.altas.detalle) || []).filter(x => !x.compro));
  const filas = pv.map(v => ({ v, b: bajasDe.get(key(v.nombre)) || [], s: altasSin.get(key(v.nombre)) || [] })).filter(o => o.b.length || o.s.length).sort((x, y) => (y.b.length + y.s.length) - (x.b.length + x.s.length));
  body.append(el('h4', 'mat-sub-t', '🎯 A quién ir a buscar'));
  body.append(el('small', 'hint', 'Clientes que dejaron de comprar (los de más volumen primero) y altas que todavía no compraron, por vendedor.'));
  if (!filas.length) body.append(el('p', 'ped-ok', '✅ No hay clientes para recuperar.'));
  for (const o of filas) {
    const d = el('details', 'mat-vend'), sm = el('summary');
    sm.append(el('b', null, o.v.nombre), el('span', null, `${o.b.length} para recuperar · ${o.s.length} ${o.s.length === 1 ? 'alta' : 'altas'} sin comprar`));
    d.append(sm); const c = el('div', 'mat-vend-c');
    if (o.b.length) { c.append(el('h5', null, 'Dejaron de comprar')); c.append(matTabla(['Cliente', 'Sin comprar', 'Última compra', 'Bultos que compraba'], o.b.slice(0, 15).map(x => [clienteN(x.n, x.cliente), { t: nf0.format(x.dias) + ' días', c: 'mat-est2 ' + (x.dias > 120 ? 'est-mal' : 'est-pend') }, x.ult.split('-').reverse().join('/'), nf1.format(x.b180 || 0)]), 'cards')); if (o.b.length > 15) c.append(el('small', 'hint', `y ${o.b.length - 15} más de menor volumen`)); }
    if (o.s.length) { c.append(el('h5', null, 'Altas que todavía no compraron')); c.append(matTabla(['Cliente', 'Alta'], o.s.slice(0, 15).map(x => [clienteN(x.id_cliente ?? x.n, x.cliente), x.alta]), 'cards')); }
    d.append(c); body.append(d);
  }
  body.append(el('small', 'hint', 'Altas y bajas según Chess. Baja de compra: cliente que compraba y lleva 60 días o más sin comprar. El mes en curso está incompleto.'));
}

// Top 5 de productos más vendidos (kg y facturación estimada a precio de lista), del mes hasta hoy o de los últimos 30 días
async function matTopProductos(body, fecha) {
  const caja = el('section', 'mat-comp'); body.append(caja);
  const f = fecha || iso(new Date()), ini = iso(new Date(f.slice(0, 7) + '-01T12:00:00')), h30 = iso(new Date(new Date(f + 'T12:00:00').getTime() - 29 * 86400000));
  const cab = el('div', 'mat-chips'); let modo = 'mes';
  const cont = el('div'); caja.append(el('h4', null, '🏆 Top 5 productos más vendidos'), cab, cont);
  const pintar = async () => {
    cab.replaceChildren(...[['mes', 'Este mes'], ['30', 'Últimos 30 días']].map(([k, t]) => { const b = el('button', 'btn ' + (modo === k ? '' : 'sec'), t); b.type = 'button'; b.onclick = () => { modo = k; pintar(); }; return b; }));
    cont.replaceChildren(el('p', 'hint', 'Cargando…'));
    const r = await sb.rpc('top_productos', { p_desde: modo === 'mes' ? ini : h30, p_hasta: f });
    if (r.error || !r.data) { cont.replaceChildren(el('p', 'hint', r.error ? msgErr(r.error) : 'Sin datos.')); return; }
    const FOTOS = new Set([146, 204, 441, 444, 461, 473, 489, 490, 550, 560, 564, 567, 657, 658, 659, 677, 693, 694, 695, 696, 697, 698, 703, 713, 741, 745, 780, 803, 845, 850, 851, 859]);
    const lista = (tit, ico, arr, val, txt) => {
      const c = el('div', 'top-col'), max = Math.max(1, ...arr.map(x => val(x)));
      c.append(el('h5', null, ico + ' ' + tit));
      arr.forEach((x, i) => {
        const f = el('div', 'top-it'), foto = el('div', 'top-foto');
        if (FOTOS.has(Number(x.id_articulo))) { const im = el('img'); im.src = 'fotos-pdv/' + x.id_articulo + '.jpg'; im.alt = ''; im.loading = 'lazy'; im.onerror = () => { foto.textContent = '📦'; im.remove(); }; foto.append(im); } else foto.textContent = '📦';
        const info = el('div', 'top-info'), bar = el('div', 'top-bar'), rell = el('i'); rell.style.width = Math.max(4, val(x) / max * 100) + '%'; bar.append(rell);
        info.append(el('b', null, x.descripcion), bar);
        f.append(el('span', 'top-n', String(i + 1)), foto, info, el('span', 'top-val', txt(x)));
        c.append(f);
      });
      if (!arr.length) c.append(el('p', 'hint', 'Sin datos.'));
      return c;
    };
    const g = el('div', 'top-grid');
    g.append(lista('Por kilos', '⚖️', r.data.kg || [], x => x.kg, x => `${nf0.format(x.kg)} kg`), lista('Por unidades', '🔢', r.data.unid || [], x => x.unid, x => `${nf0.format(x.unid)} u.`));
    cont.replaceChildren(g, el('small', 'hint', 'Unidades = bultos vendidos × unidades por bulto.'));
  };
  await pintar();
}

// Gráficos de las entregas: estado, % de rechazos con sus motivos y forma de pago (cantidad de pedidos, sin importes)
function matEntregasGraficos(body, todos) {
  const g = el('div', 'ped-graf'), n = todos.length; if (!n) return;
  const cu = f => { const m = new Map(); for (const x of todos) { const k = f(x); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const E = [['ent', 'Entregado', '#16a34a'], ['ent_t', 'Entregado, cargado fuera de horario', '#14b8a6'], ['rp', 'Rechazo parcial', '#f97316'], ['rt', 'Rechazo total', '#dc2626'], ['ns', 'No salió', '#9f1239'], ['rep', 'En reparto', '#3b82f6'], ['car', 'Pedido cargado', '#94a3b8']];
  const mE = cu(x => x.g);
  g.append(matPanel('Estado de los pedidos', 'Porcentaje de cada estado sobre el total del período.', matBarras(E.filter(([k]) => mE.get(k)).map(([k, et, color]) => ({ et: et.replace('Entregado, cargado fuera de horario', 'Entregado fuera de horario'), v: mE.get(k), c: color, sub: nf0.format(mE.get(k) / n * 100) + '%' })))));
  const rech = (mE.get('rp') || 0) + (mE.get('rt') || 0), cerr = rech + (mE.get('ent') || 0) + (mE.get('ent_t') || 0);
  const pr = el('div'); pr.append(el('p', 'ped-pct' + (rech ? '' : ' ok'), cerr ? `${nf1.format(rech / cerr * 100)}% de rechazos` : 'Sin entregas cerradas'), el('small', 'hint', cerr ? `${rech} rechazados de ${cerr} entregas cerradas (parcial: ${mE.get('rp') || 0} · total: ${mE.get('rt') || 0}).` : ''));
  const mot = new Map(); for (const x of todos) if (x.g === 'rp' || x.g === 'rt') { const mt = String(x.mot || 'Sin motivo').replace(/\s+/g, ' ').trim().toLowerCase(), k = mt.charAt(0).toUpperCase() + mt.slice(1); mot.set(k, (mot.get(k) || 0) + 1); }
  if (mot.size) pr.append(el('h5', null, 'Motivos de rechazo'), matBarras([...mot].sort((a, b) => b[1] - a[1]).map(([et, v]) => ({ et, v, c: '#dc2626' }))));
  else if (cerr) pr.append(el('p', 'ped-ok', '✅ Ningún pedido rechazado en el período'));
  g.append(matPanel('Rechazos', null, pr));
  const mP = cu(x => /^cta|cuenta/i.test(x.pago || '') ? 'Cuenta corriente' : x.pago || 'Sin dato'), pal = ['#16a34a', '#2456c8', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6'];
  g.append(matPanel('Forma de pago', 'Cantidad de pedidos según cómo pagó el cliente.', matTorta([...mP].sort((a, b) => b[1] - a[1]).map(([et, v], i) => ({ et, v, color: et === 'Sin dato' ? '#cbd5e1' : pal[i % pal.length] })))));
  body.append(g);
}

/* ---------- Ruta del día: tarjetas de clientes y mapa con la ruta de cada vendedor ---------- */
function matRutaTarjetas(lista, cc, det, conVenc) {
  const g = el('div', 'rut-cards');
  for (const x of lista) {
    const d = det && det.clientes && det.clientes[x.id_cliente], geo = typeof geoDe === 'function' ? geoDe(x.id_cliente) : null, cv = cc.get(x.id_cliente);
    const c = el('article', 'rut-card' + (x.deuda ? ' deuda' : x.compro_mes ? ' compro' : ''));
    const cab = el('div', 'rut-cab'); cab.append(el('b', null, x.cliente || x.id_cliente), el('small', null, 'N° ' + x.id_cliente)); c.append(cab);
    const dir = d && [d.calle, d.localidad].filter(Boolean).join(', ');
    if (dir || geo || (d && d.telefono)) {
      const fila = el('div', 'rut-dir'); if (dir) fila.append(el('span', null, '📍 ' + dir));
      if (d && d.telefono) { const a = el('a', null, '📞 ' + d.telefono); a.href = 'tel:' + d.telefono.replace(/[^0-9+]/g, ''); fila.append(a); }
      if (geo) { const a = el('a', null, '🧭 Cómo llegar'); a.href = linkComoLlegar(geo); a.target = '_blank'; a.rel = 'noopener noreferrer'; fila.append(a); }
      c.append(fila);
    }
    const tags = el('div', 'rut-tags');
    tags.append(el('span', 'rut-tag ' + (x.compro_mes ? 'ok' : 'no'), x.compro_mes ? '✔ Compró este mes' : '✖ No compró este mes'));
    if (x.inactivo) tags.append(el('span', 'rut-tag mal', 'Hace mucho que no compra'));
    if (x.grande) tags.append(el('span', 'rut-tag warn', 'Grande sin comprar'));
    if (x.deuda) tags.append(el('span', 'rut-tag mal', 'Cta. cte. vencida' + (conVenc && cv ? ': ' + matPlata(cv.vencido) : '')));
    c.append(tags);
    c.append(el('small', 'rut-ult', x.ultima_compra ? `Última compra: ${x.ultima_compra.split('-').reverse().join('/')}${x.dias_sin_comprar != null ? ' (hace ' + x.dias_sin_comprar + ' días)' : ''}` : 'Sin compras registradas'));
    if (d && det.categorias && det.categorias.length) {
      const cats = el('div', 'rut-cats'); cats.append(el('small', null, 'Categorías (últimos 60 días):'));
      const compro = new Set(d.compro || []);
      for (const k of det.categorias) cats.append(el('span', 'rut-cat ' + (compro.has(k) ? 'si' : 'no'), (compro.has(k) ? '✔ ' : '✖ ') + k));
      c.append(cats);
    }
    g.append(c);
  }
  return g;
}

const RUT_COLORES = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#0aa5a5', '#c2a000', '#f032e6', '#6b7280', '#8b4513'];
function matMapaRutas(body, rutas, miId) {
  const conClientes = rutas.filter(r => r.clientes.length);
  const caja = el('section', 'rut-mapa-box'); body.append(caja);
  caja.append(el('h4', null, '🗺️ Mapa de las rutas de hoy'));
  if (!conClientes.length) { caja.append(el('p', 'hint', 'No hay rutas con clientes para mostrar hoy.')); return; }
  const leyenda = el('div', 'rut-leyenda'), mapa = el('div', 'rut-mapa'), est = el('small', 'hint', 'Cargando mapa…');
  caja.append(leyenda, mapa, est);
  Promise.all([cargarLeaflet(), cargarGeo()]).then(() => {
    const map = L.map(mapa, { zoomControl: true }).setView([-31.42, -64.18], 10);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    const capas = new Map(), todos = []; let sinGeo = 0;
    conClientes.forEach((r, i) => {
      const color = RUT_COLORES[i % RUT_COLORES.length], grupo = L.layerGroup().addTo(map); let n = 0;
      for (const c of r.clientes) {
        const g = geoDe(c.id_cliente); if (!g) { sinGeo++; continue; }
        const m = L.circleMarker([g.lat, g.lng], { radius: r.id === miId ? 8 : 6, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: .9 });
        const pop = el('div'); pop.append(el('b', null, String(c.cliente || c.id_cliente)), el('br'), document.createTextNode(r.nombre), el('br'), document.createTextNode(c.compro_mes ? '✔ Compró este mes' : '✖ No compró este mes')); m.bindPopup(pop); grupo.addLayer(m); todos.push([g.lat, g.lng]); n++;
      }
      capas.set(r.id, grupo);
      const b = el('button', 'rut-chip on'); b.type = 'button'; b.style.setProperty('--c', color);
      b.append(el('i'), el('span', null, `${r.nombre}${r.id === miId ? ' (vos)' : ''} · ${n}`));
      b.onclick = () => { const on = b.classList.toggle('on'); on ? grupo.addTo(map) : map.removeLayer(grupo); };
      leyenda.append(b);
    });
    est.textContent = sinGeo ? `${sinGeo === 1 ? '1 cliente sin ubicación cargada no se muestra' : sinGeo + ' clientes sin ubicación cargada no se muestran'} en el mapa.` : 'Tocá un nombre para mostrar u ocultar la ruta de ese vendedor.';
    // el mapa vive en un panel oculto: se ajusta cuando aparece
    let ajustado = false;
    new ResizeObserver(() => { if (mapa.clientWidth > 0) { map.invalidateSize(); if (!ajustado && todos.length) { map.fitBounds(todos, { padding: [20, 20] }); ajustado = true; } } }).observe(mapa);
  }).catch(e => { est.textContent = e.message || 'No se pudo cargar el mapa.'; });
}

/* ---------- Ruta del día: clientes anulados en Chess que eran de este vendedor (se asignan por compras) ---------- */
function matAnuladosRuta(c, idVend) {
  if (!mat.anuladosP) mat.anuladosP = sb.rpc('anulados_ruta').then(q => (q.error ? [] : q.data || []), () => []);
  const box = el('details', 'rut-anul'); const sum = el('summary', null, 'Clientes anulados en Chess (cargando…)'); box.append(sum); c.append(box);
  mat.anuladosP.then(todos => {
    const l = todos.filter(x => x.id_vendedor === idVend);
    sum.textContent = `Clientes anulados en Chess (${l.length})`;
    if (!l.length) { box.append(el('p', 'hint', 'No hay clientes anulados que le compraban a este vendedor.')); return; }
    box.append(el('small', 'hint', 'Eran clientes de este vendedor (se asignan por quién les vendió más desde octubre) y hoy están anulados en Chess. Mirá si conviene recuperar alguno. No se mezclan con los clientes activos de la ruta.'));
    const g = el('div', 'rut-cards');
    for (const x of l) {
      const car = el('article', 'rut-card anulado'), cab = el('div', 'rut-cab'); cab.append(el('b', null, x.cliente), el('small', null, 'N° ' + x.id_cliente)); car.append(cab);
      const dir = [x.calle, x.localidad].filter(Boolean).join(', '), fila = el('div', 'rut-dir');
      if (dir) fila.append(el('span', null, '📍 ' + dir));
      if (x.telefono) { const a = el('a', null, '📞 ' + x.telefono); a.href = 'tel:' + x.telefono.replace(/[^0-9+]/g, ''); fila.append(a); }
      if (x.lat != null && x.lng != null) { const a = el('a', null, '🧭 Cómo llegar'); a.href = linkComoLlegar({ lat: x.lat, lng: x.lng }); a.target = '_blank'; a.rel = 'noopener noreferrer'; fila.append(a); }
      if (fila.children.length) car.append(fila);
      const tags = el('div', 'rut-tags'); tags.append(el('span', 'rut-tag mal', 'Anulado en Chess' + (x.fecha_baja ? ' el ' + x.fecha_baja.split('-').reverse().join('/') : '')));
      if (x.canal) tags.append(el('span', 'rut-tag no', x.canal)); car.append(tags);
      car.append(el('small', 'rut-ult', `Última compra: ${x.ult_compra.split('-').reverse().join('/')} (hace ${x.dias} días) · ${nf1.format(x.bultos)} bultos desde octubre`));
      g.append(car);
    }
    box.append(g);
  });
}

/* ---------- HEIC (fotos de iPhone): el navegador no las muestra, se convierten a JPG ---------- */
const esHeic = f => /image\/hei[cf]/i.test(f.type || '') || /\.hei[cf]$/i.test(f.name || '');
function cargarHeic2any() {
  if (window.heic2any) return Promise.resolve();
  return new Promise((ok, mal) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/heic2any/0.0.4/heic2any.min.js'; sc.onload = ok; sc.onerror = () => mal(new Error('No se pudo cargar el conversor.')); document.head.append(sc); });
}
async function heicAJpeg(blob) {
  await cargarHeic2any();
  const out = await window.heic2any({ blob, toType: 'image/jpeg', quality: 0.8 });
  const b = Array.isArray(out) ? out[0] : out, nombre = ((blob.name || 'foto').replace(/\.[^.]+$/, '')) + '.jpg';
  return new File([b], nombre, { type: 'image/jpeg' });
}
// Pone la foto en el <img>; si es HEIC y el navegador no la puede mostrar, la convierte al vuelo
function matImgSrc(im, url, a) {
  const heic = /\.hei[cf]$/i.test((a && (a.nombre || a.ruta)) || '') || /hei[cf]/i.test((a && a.mime) || '');
  im.onerror = async () => {
    if (!heic || im.dataset.conv) return; im.dataset.conv = '1';
    try { const bl = await (await fetch(url)).blob(); const j = await heicAJpeg(new File([bl], 'foto.heic', { type: 'image/heic' })); im.src = URL.createObjectURL(j); } catch (e) { im.alt = 'No se pudo mostrar esta foto (formato iPhone). Volvé a subirla como JPG.'; }
  };
  im.src = url;
}

/* ---------- Ejecución: solo la posibilidad de cargar ejecuciones nuevas ---------- */
function matEjecucion(body, fs) {
  // Vendedores: botón para cargar una gestión nueva (pantalla del Gestor de PDV). Quien conduce la matinal: además, panel con todo lo cargado.
  const sec = el('section', 'mat-ejec');
  sec.append(el('h5', null, '📸 Cargar una gestión nueva'), el('p', 'hint', 'Sacá la foto de la ejecución y subila al Gestor de PDV: queda guardada con el cliente y la categoría.'));
  const b = el('button', 'btn', '📸 Cargar una gestión nueva'); b.type = 'button';
  b.addEventListener('click', () => { document.querySelector('[data-tab="vend"]')?.click(); setTimeout(() => document.querySelector('[data-sub="pdv"]')?.click(), 150); });
  sec.append(b); body.append(sec);
  if (esJefe) matEjecPanel(body);
}
async function matEjecPanel(body) {
  const caja = el('section', 'mat-ejec-panel'); body.append(caja);
  caja.append(el('h5', null, '🗂️ Todas las ejecuciones cargadas'));
  const mes = el('input'); mes.type = 'month'; mes.value = iso(new Date()).slice(0, 7); mes.setAttribute('aria-label', 'Mes');
  const selV = el('select'); selV.setAttribute('aria-label', 'Quién cargó'); const est = el('p', 'hint'), lista = el('div', 'mat-ejec-lista');
  const barra = el('div', 'mat-fila'); barra.append(mes, selV); caja.append(barra, est, lista);
  let datos = [];
  const pintar = () => {
    lista.replaceChildren();
    const v = selV.value, fs = datos.filter(g => !v || g.quien === v);
    est.textContent = fs.length ? `${fs.length} gestion${fs.length === 1 ? '' : 'es'} cargada${fs.length === 1 ? '' : 's'}.` : 'No hay gestiones cargadas en este mes.';
    let dia = null, grid = null;
    for (const g of fs) {
      const d = String(g.fecha).slice(0, 10);
      if (d !== dia) { dia = d; const t = new Date(d + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }); lista.append(el('h4', 'pdv-repo-dia', t.charAt(0).toUpperCase() + t.slice(1))); grid = el('div', 'pdv-repo-grid'); lista.append(grid); }
      const card = el('figure', 'pdv-card'), info = el('figcaption', 'pdv-card-info');
      if (g.media.length) {
        const m = g.media[0], src = sb.storage.from('pdv-fotos').getPublicUrl(m.ruta).data.publicUrl, marco = el('div', 'pdv-card-img');
        if (m.tipo === 'video') { const vi = el('video', 'pdv-th'); vi.src = src; vi.controls = true; vi.preload = 'metadata'; vi.setAttribute('playsinline', ''); marco.append(vi); }
        else { const im = el('img', 'pdv-th'); im.src = src; im.loading = 'lazy'; im.alt = 'Ejecución de ' + g.cliente; im.addEventListener('click', () => pdvVerFoto(src)); marco.append(im); }
        card.append(marco);
        if (g.media.length > 1) {   // el resto, en miniatura
          const mas = el('div', 'pdv-gal pdv-card-mas');
          for (const x of g.media.slice(1)) {
            const s = sb.storage.from('pdv-fotos').getPublicUrl(x.ruta).data.publicUrl, t = el(x.tipo === 'video' ? 'video' : 'img', 'pdv-th'); t.src = s;
            if (x.tipo === 'video') { t.controls = true; t.preload = 'metadata'; t.setAttribute('playsinline', ''); } else { t.loading = 'lazy'; t.alt = 'Ejecución de ' + g.cliente; t.addEventListener('click', () => pdvVerFoto(s)); }
            mas.append(t);
          }
          card.append(mas);
        }
      }
      info.append(el('b', null, clienteN(g.n, g.cliente)));
      const fila = el('div', 'pdv-card-meta'); if (g.categoria) fila.append(el('span', 'pdv-chip', g.categoria)); if (g.quien) fila.append(el('span', 'pdv-card-quien', '👤 ' + g.quien));
      info.append(fila); if (g.situacion) info.append(el('small', null, g.situacion));
      card.append(info); grid.append(card);
    }
  };
  const cargar = async () => {
    est.textContent = 'Cargando…'; lista.replaceChildren();
    const d0 = mes.value + '-01', d1 = iso(new Date(Number(mes.value.slice(0, 4)), Number(mes.value.slice(5, 7)), 1));
    const q = await sb.from('pdv_gestiones').select('id,n,fecha,por,categoria,situacion').gte('fecha', d0).lt('fecha', d1).order('fecha', { ascending: false }).limit(500);
    if (q.error) { est.textContent = msgErr(q.error); return; }
    const gs = q.data || [], ids = gs.map(g => g.id), ns = [...new Set(gs.map(g => g.n))], ps = [...new Set(gs.map(g => g.por).filter(Boolean))];
    const [md, cl, pf] = await Promise.all([
      ids.length ? sb.from('pdv_media').select('gestion_id,ruta,tipo,orden').in('gestion_id', ids).order('orden') : { data: [] },
      ns.length ? sb.from('clientes').select('n,razon,fantasia').in('n', ns) : { data: [] },
      ps.length ? sb.from('perfiles').select('id,nombre').in('id', ps) : { data: [] }]);
    const med = new Map(); for (const m of md.data || []) { if (!med.has(m.gestion_id)) med.set(m.gestion_id, []); med.get(m.gestion_id).push(m); }
    const cn = new Map((cl.data || []).map(c => [c.n, c.razon || c.fantasia])), pn = new Map((pf.data || []).map(x => [x.id, x.nombre]));
    datos = gs.map(g => ({ ...g, media: med.get(g.id) || [], cliente: cn.get(g.n) || '', quien: pn.get(g.por) || '' }));
    const prev = selV.value; selV.replaceChildren(new Option('Todos los vendedores', ''));
    [...new Set(datos.map(g => g.quien).filter(Boolean))].sort().forEach(n => selV.append(new Option(n, n))); selV.value = prev && [...selV.options].some(o => o.value === prev) ? prev : '';
    pintar();
  };
  mes.addEventListener('change', cargar); selV.addEventListener('change', pintar);
  await cargar();
}

/* ---------- Revisión de segmentos de clientes (tema opcional) ----------
   Cada semana se revisa un día de la ruta (ciclo de 5 semanas). El segmento actual se da por bueno; si no, el vendedor indica el correcto. */
const SEG_NOM = { 'Kiosco': 'Kiosco', 'Almacén': 'Almacén', 'Autoservicio': 'Autoservicio' };   // las mismas categorías que se ven al cargar una ejecución
const SEG_DIA = { 2: 'lunes', 3: 'martes', 4: 'miércoles', 5: 'jueves', 6: 'viernes' };
async function matSegmentos(body, fecha, miId) {
  const caja = el('section', 'seg-rev'); body.append(caja);
  const q = await sb.rpc('segmento_revision', { p_fecha: fecha });
  if (q.error) { caja.append(el('p', 'hint', msgErr(q.error))); return; }
  const r = q.data || {}, todas = r.filas || [];
  caja.append(el('p', 'mat-lead', `Semana ${r.semana} de 5 · clientes de tu ruta que visitás los ${SEG_DIA[r.dia] || ''}`));
  if (esJefe && miId == null) {   // supervisor: avance por vendedor
    const por = new Map(); todas.forEach(x => { if (!por.has(x.id_vendedor)) por.set(x.id_vendedor, { n: x.vendedor, f: [] }); por.get(x.id_vendedor).f.push(x); });
    caja.append(el('p', 'hint', 'Cada vendedor ve solo su lista, la da por buena salvo que marque lo contrario y guarda la revisión. Lo que haya que cambiar le llega por mail a Administración y a Comercial.'));
    for (const g of por.values()) {
      const rev = g.f.filter(x => x.revisado).length, mal = g.f.filter(x => x.revisado && !x.correcto);
      const d = el('details', 'mat-vend'); d.append(el('summary', null, `${g.n} · ${rev ? '✅ revisó' : '⏳ sin revisar'} ${rev}/${g.f.length} · ${mal.length} a cambiar`));
      if (mal.length) d.append(matTabla(['Cliente', 'Segmento actual', 'Correcto'], mal.map(x => [clienteN(x.id_cliente, x.razon), SEG_NOM[x.segmento_actual], SEG_NOM[x.segmento_correcto]])));
      else d.append(el('p', 'hint', rev ? 'Todo está bien asignado.' : 'Todavía no guardó la revisión.'));
      caja.append(d);
    }
    return;
  }
  const filas = todas.filter(x => miId == null || x.id_vendedor === miId);
  if (!filas.length) { caja.append(el('p', 'hint', 'No tenés clientes para revisar esta semana.')); return; }
  caja.append(el('p', 'hint', 'Cada cliente tiene marcado su segmento actual. Si está bien, no toques nada; si no, tocá el segmento correcto. Al final guardá la revisión.'));
  const L = segTarjetas(filas, { inicial: x => (x.revisado && !x.correcto && x.segmento_correcto) ? x.segmento_correcto : x.segmento_actual, alCambiar: () => resumen() });
  const info = el('p', 'sg-resumen'), btn = el('button', 'btn sg-enviar', 'Guardar revisión'); btn.type = 'button';
  const resumen = () => { const n = L.cambios().length; info.textContent = n ? `${filas.length} clientes · ${n} a cambiar de segmento` : `${filas.length} clientes · todos bien asignados`; info.classList.toggle('hay', n > 0); };
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const cam = new Map(L.cambios().map(c => [c.id_cliente, c.segmento_nuevo]));
    const items = filas.map(x => ({ id_cliente: x.id_cliente, correcto: !cam.has(x.id_cliente), segmento_correcto: cam.get(x.id_cliente) || null }));
    const g = await sb.rpc('segmento_revision_guardar', { p_fecha: fecha, p_items: items, p_vendedor: miId });
    btn.disabled = false;
    if (g.error) { info.textContent = msgErr(g.error); return; }
    const mal = items.filter(i => !i.correcto).length;
    info.textContent = `✅ Revisión guardada. ${mal ? mal + ' cliente(s) a cambiar: se avisa a Administración y a Comercial.' : 'Todo está bien asignado.'} Podés modificarla y volver a guardar.`;
  });
  resumen(); const pie = el('div', 'sg-pie'); pie.append(info, btn); caja.append(L.nodo, pie);
}
