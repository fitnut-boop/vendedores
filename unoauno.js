/* Reunión 1 a 1: el supervisor con cada vendedor, una por mes. Solo la ven jefes y administradores.
   Usa piezas de matinal.js y tablero.js (se carga después de matinal.js). */
const UNO_TEMAS = [
  { k: 'avance', ico: '📈', n: 'Avance general' },
  { k: 'categorias', ico: '🗂️', n: 'Categorías de productos' },
  { k: 'cuentas', ico: '💳', n: 'Cuentas corrientes' },
  { k: 'perdidos', ico: '📉', n: 'Clientes perdidos' },
  { k: 'frecuencia', ico: '🔁', n: 'Frecuencia y eficiencia de la ruta' },
  { k: 'rechazos', ico: '🚫', n: 'Rechazos y pedidos con problemas' },
  { k: 'compromisos', ico: '🎯', n: 'Compromisos de venta diaria' },
  { k: 'preguntas', ico: '💬', n: 'Preguntas y cómo puedo ayudar' }
];
const unoMesNombre = f => { const d = new Date(f + 'T12:00:00'); return NOMBRE_MES(d) + ' ' + d.getFullYear(); };
const unoPct = (a, o) => (o > 0 ? a / o * 100 : null);
const unoSig = (n, suf) => (n >= 0 ? '+' : '−') + nf0.format(Math.abs(n)) + (suf || '');
const uno = { datos: null, prev: null };

/* ---------- Panel: abrir o crear el 1 a 1 de un vendedor ---------- */
function matUnoPanel() {
  const caja = el('section', 'card mat-uno-panel');
  caja.append(el('h3', null, '👥 Reunión 1 a 1'), el('p', 'hint', 'Una por vendedor y por mes. Solo la ves vos: los vendedores no tienen acceso.'));
  const f = el('div', 'mat-form'), sel = el('select');
  for (const v of mat.vendedores) { const o = el('option', null, v.nombre_mostrar); o.value = String(v.id); sel.append(o); }
  const fecha = el('input'); fecha.type = 'date'; fecha.value = iso(new Date());
  const btn = el('button', 'btn', 'Abrir 1 a 1'); btn.type = 'button';
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const id = Number(sel.value), mes = fecha.value.slice(0, 7);
    let m = mat.uno.find(x => x.id_vendedor === id && x.fecha.slice(0, 7) === mes);
    if (!m) {
      const q = await sb.from('matinales').insert({ tipo: 'uno_a_uno', fecha: fecha.value, estado: 'activa', temas: [], id_vendedor: id, activada_en: new Date().toISOString() })
        .select('id,tipo,fecha,estado,temas,creada_por,creada_en,activada_en,snapshot_en,id_vendedor').single();
      if (q.error) { alert(msgErr(q.error)); btn.disabled = false; return; }
      m = q.data;
    }
    mat.actual = m; mat.editando = false; await cargarMatinal();
  });
  const l1 = el('label', null, 'Vendedor'), l2 = el('label', null, 'Fecha');
  l1.append(sel); l2.append(fecha); f.append(l1, l2, btn); caja.append(f);
  if (mat.uno.length) {
    const ul = el('div', 'mat-lista');
    for (const m of mat.uno) {
      const b = el('button', 'mat-it' + (mat.actual && mat.actual.id === m.id ? ' on' : '')); b.type = 'button';
      b.append(el('b', null, matNombreVend(m.id_vendedor) + ' · ' + unoMesNombre(m.fecha)), el('span', 'mat-est ' + m.estado, { borrador: 'Borrador', activa: 'Activa', cerrada: 'Cerrada' }[m.estado]));
      b.addEventListener('click', () => { mat.actual = m; mat.editando = false; matRender(); });
      ul.append(b);
    }
    caja.append(el('h4', 'mat-sec', '1 a 1 anteriores'), ul);
  }
  return caja;
}

/* ---------- Datos ---------- */
async function unoTendencia(idV, fecha) {
  await cargarFeriados();
  const f = new Date(fecha + 'T12:00:00'), meses = [];
  for (let k = 5; k >= 0; k--) meses.push(new Date(f.getFullYear(), f.getMonth() - k, 1));
  const rs = await Promise.all(meses.map((m, i) => sb.rpc('tablero_publico', { desde: iso(m), hasta: i === 5 ? fecha : iso(new Date(m.getFullYear(), m.getMonth() + 1, 0)) })));
  const n = v => Math.max(0, Number(v) || 0);
  return meses.map((m, i) => {
    const row = ((rs[i].data) || []).find(x => x.id_vendedor === idV) || {};
    return { mes: iso(m).slice(0, 7), kg: n(row.kg_total), obj: n(row.obj_kg), nes: n(row.kg_nestle), objNes: n(row.obj_kg_nestle), otr: n(row.kg_otros), objOtr: n(row.obj_kg_otros),
      ccc: n(row.clientes_con_compra), objCcc: row.id_vendedor != null ? objetivoClientes(row) : 0 };
  });
}

async function unoDatos(m, prevIds) {
  const r = await sb.rpc('uno_a_uno_datos', { p_vendedor: m.id_vendedor, p_fecha: m.fecha, p_prev_ids: prevIds || [] });
  if (r.error) return { error: msgErr(r.error) };
  const mes = primerDia(new Date(m.fecha + 'T12:00:00')), info = infoMes(mes);
  return { ...r.data, tendencia: await unoTendencia(m.id_vendedor, m.fecha), info: { trab: info.trab, habiles: info.habiles, restantes: info.restantes, estado: info.estado }, generado: new Date().toISOString() };
}

async function unoGuardar(m) {
  if (!uno.datos || uno.datos.error) return;
  await sb.from('matinales').update({ snapshot: { generado: new Date().toISOString(), uno: uno.datos }, snapshot_en: new Date().toISOString() }).eq('id', m.id);
}

/* ---------- La reunión ---------- */
async function matUnoReunion() {
  const m = mat.actual, idV = m.id_vendedor, nom = matNombreVend(idV), caja = el('div', 'mat-reu');
  const prevM = mat.uno.filter(x => x.id_vendedor === idV && x.id !== m.id && x.fecha < m.fecha && x.estado === 'cerrada').sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0] || null;
  uno.prev = null; let prevNotas = [];
  if (prevM) {
    const [s, n] = await Promise.all([sb.rpc('matinal_snapshot', { p_id: prevM.id }), sb.from('matinal_notas').select('*').eq('matinal_id', prevM.id).eq('tema', 'acuerdos').order('creada_en')]);
    uno.prev = { m: prevM, datos: (s.data && s.data.uno) || null }; prevNotas = n.data || [];
  }
  const port = el('section', 'mat-portada');
  port.append(el('small', null, '1 a 1'), el('h2', null, nom), el('p', null, unoMesNombre(m.fecha) + ' · solo lo ves vos'));
  if (m.estado === 'activa') port.append(el('div', 'mat-fila', ''));
  caja.append(port);
  if (m.estado === 'activa') port.querySelector('.mat-fila').append(matBotonCerrar(m));

  const [arch, nts] = await Promise.all([
    sb.from('matinal_archivos').select('*').eq('matinal_id', m.id).order('subido_en'),
    sb.from('matinal_notas').select('*').eq('matinal_id', m.id).order('creada_en')
  ]);
  mat.archivos = arch.data || []; mat.notas = nts.data || []; await matFirmar();

  let datos = null;
  if (m.estado === 'cerrada') { const s = await sb.rpc('matinal_snapshot', { p_id: m.id }); datos = s.data && s.data.uno || null; if (datos) caja.append(el('p', 'mat-guard', 'Datos guardados el ' + new Date(datos.generado).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ', tal como se vieron en la reunión.')); }
  if (!datos) {
    const prevIds = uno.prev && uno.prev.datos && uno.prev.datos.cuentas ? uno.prev.datos.cuentas.sugeridas.map(x => x.id_cliente) : [];
    datos = await unoDatos(m, prevIds);
    if (!datos.error && m.estado === 'activa') { uno.datos = datos; unoGuardar(m); }
  }
  uno.datos = datos;

  const nav = el('nav', 'mat-nav'); caja.append(nav);
  const topNav = () => { let t = 0; for (const q of ['header', '#tabs']) { const x = document.querySelector(q); if (x) { const r = x.getBoundingClientRect(); if (r.top < 60 && r.bottom > t && r.bottom < 300) t = r.bottom; } } nav.style.top = Math.round(t) + 'px'; };
  topNav(); addEventListener('resize', topNav);

  UNO_TEMAS.forEach((t, i) => {
    const sec = el('section', 'mat-slide'); sec.id = 'mat-s-uno-' + t.k;
    const cab = el('div', 'mat-slide-cab'); cab.append(el('span', 'mat-num', String(i + 1)), el('h3', null, t.n)); sec.append(cab);
    const body = el('div', 'mat-slide-body'); sec.append(body);
    if (!datos || datos.error) body.append(el('p', 'hint', datos ? datos.error : 'Sin datos.'));
    else { try { UNO_RENDER[t.k](body, datos, idV, nom, uno.prev && uno.prev.datos, prevNotas); } catch (e) { body.append(el('p', 'hint', 'No se pudo armar este apartado: ' + e.message)); } }
    sec.append(el('h4', 'mat-coment-t', '📝 Comentarios de este apartado'));
    const cm = matNotaBox(t.k, idV, nom, 'Anotar una particularidad de ' + nom + ' en este apartado'); cm.classList.add('mat-coment'); sec.append(cm);
    caja.append(sec);
    const b = el('button', null, t.n.replace('Frecuencia y eficiencia de la ruta', 'Frecuencia').replace('Rechazos y pedidos con problemas', 'Rechazos').replace('Preguntas y cómo puedo ayudar', 'Preguntas')); b.type = 'button';
    b.addEventListener('click', () => sec.scrollIntoView({ behavior: 'smooth', block: 'start' })); nav.append(b);
  });
  caja.append(matPendientes());
  if (m.estado === 'activa') { const f = el('section', 'mat-cerrar-caja'); f.append(el('p', null, 'Cuando terminen el 1 a 1, cerralo para guardar todo y recibir por mail los comentarios y acuerdos.'), matBotonCerrar(m, true)); caja.append(f); }
  return caja;
}

/* ---------- Apartados ---------- */
const UNO_RENDER = {
  avance(body, d, idV) {
    const info = d.info, T = d.tendencia, c = T[T.length - 1], kgf = n => kgTxt(n);
    body.append(el('p', 'mat-lead', `${unoMesNombre(d.fecha)} · día hábil ${info.trab} de ${info.habiles}${info.restantes ? ` · quedan ${info.restantes}` : ''}`));
    const proy = a => (info.estado === 'cerrado' ? a : info.trab > 0 ? a / info.trab * info.habiles : null);
    const pr = (a, o) => { const p = proy(a); return { pct: unoPct(a, o), est: p != null && o > 0 ? estadoDe(p / o * 100) : null }; };
    const Tk = pr(c.kg, c.obj), Nn = pr(c.nes, c.objNes), Oo = pr(c.otr, c.objOtr), cc = pr(c.ccc, c.objCcc);
    const K = el('section', 'kcards uno-k'); K.append(
      tarjeta('Total kg', kgf(c.kg), Tk.pct, [c.obj > 0 ? `Objetivo ${kgf(c.obj)}` : 'Sin objetivo cargado'], '', Tk.est),
      tarjeta('Nestlé · kg', kgf(c.nes), Nn.pct, [c.objNes > 0 ? `Objetivo ${kgf(c.objNes)}` : 'Sin objetivo cargado'], '', Nn.est),
      tarjeta('Purina + Hileret · kg', kgf(c.otr), Oo.pct, [c.objOtr > 0 ? `Objetivo ${kgf(c.objOtr)}` : 'Sin objetivo cargado'], '', Oo.est),
      tarjeta('Clientes con compra', nf0.format(c.ccc), cc.pct, [c.objCcc > 0 ? `Objetivo ${nf0.format(c.objCcc)} clientes` : 'Sin objetivo'], '', cc.est));
    body.append(K);
    const p = proy(c.kg), falta = Math.max(0, c.obj - c.kg), nec = info.restantes > 0 ? falta / info.restantes : null, prom = info.trab > 0 ? c.kg / info.trab : null;
    body.append(matChips([['Proyección al cierre', p != null && c.obj > 0 ? `${kgf(p)} (${nf0.format(p / c.obj * 100)}%)` : '—'], ['Le faltan', c.obj > 0 ? kgf(falta) : '—'],
      ['Necesita por día hábil', nec != null && c.obj > 0 ? kgf(nec) : '—'], ['Viene vendiendo por día', prom != null ? kgf(prom) : '—']]));
    // Tendencia de los últimos meses
    const mn = s => matMesNombre(s);
    const dos = el('div', 'mat-ggrid');
    const col = (arr, f) => arr.map((x, i) => ({ et: mn(x.mes) + (i === arr.length - 1 ? ' (hoy)' : ''), vals: [Math.round(f(x) || 0)] }));
    const pk = matPanel('Cumplimiento del objetivo de kg', 'Últimos 6 meses. El último es el mes en curso, hasta hoy.', matColumnas(col(T, x => unoPct(x.kg, x.obj)), ['#14306f'], { fmt: n => nf0.format(n) + '%' }));
    const pc = matPanel('Clientes con compra', 'Cuántos clientes compraron cada mes.', matColumnas(T.map((x, i) => ({ et: mn(x.mes) + (i === T.length - 1 ? ' (hoy)' : ''), vals: [x.ccc] })), ['#2f6fed']));
    pk.querySelectorAll('.mat-col-b').forEach((b, k) => { if (k < T.length - 1) b.style.background = '#94a3b8'; });
    pc.querySelectorAll('.mat-col-b').forEach((b, k) => { if (k < T.length - 1) b.style.background = '#94a3b8'; });
    dos.append(pk, pc); body.append(dos);
    // Bees
    const bees = el('div', 'mat-tema on mat-bees'), cb = el('div', 'mat-chk');
    cb.append(el('span', 'mat-ico', '📊'), el('b', null, 'Bees (opcional)'));
    bees.append(cb, el('small', 'hint', 'Si querés, subí los archivos de Bees de este vendedor para tenerlos con esta reunión.'), matArchivosBox('bees'));
    body.append(bees);
  },

  categorias(body, d) {
    const cats = (d.categorias || []).filter(x => x.kg > 0 || x.kg_ant > 0);
    if (!cats.length) { body.append(el('p', 'hint', 'Sin ventas por categoría en el período.')); return; }
    body.append(el('p', 'mat-lead', 'Kilos del mes contra el mes anterior al mismo día'));
    const max = Math.max(1, ...cats.map(x => Math.max(x.kg, x.kg_ant)));
    const info = cats.map(x => ({ ...x, var: x.kg_ant > 0 ? (x.kg - x.kg_ant) / x.kg_ant * 100 : null }));
    const caen = info.filter(x => x.var != null && x.var <= -10 && x.kg_ant >= 20).sort((a, b) => a.var - b.var).slice(0, 3);
    const suben = info.filter(x => x.var != null && x.var >= 10 && x.kg >= 20).sort((a, b) => b.var - a.var).slice(0, 3);
    if (caen.length || suben.length) {
      const g = el('div', 'uno-foco');
      if (caen.length) g.append(el('div', 'uno-foco-c mal', '⚠️ Para afianzar: ' + caen.map(x => `${x.cat} (${unoSig(x.var, '%')})`).join(' · ')));
      if (suben.length) g.append(el('div', 'uno-foco-c bien', '✅ Van bien: ' + suben.map(x => `${x.cat} (${unoSig(x.var, '%')})`).join(' · ')));
      body.append(g);
    }
    const lista = el('div', 'uno-barras');
    for (const x of info) {
      const f = el('div', 'uno-barra'), cab = el('div', 'uno-barra-cab');
      cab.append(el('b', null, x.cat), el('span', 'uno-var ' + (x.var == null ? '' : x.var <= -10 ? 'mal' : x.var >= 10 ? 'bien' : ''), x.var == null ? 'nuevo' : unoSig(x.var, '%')));
      const pista = el('div', 'uno-pista'), a = el('i', 'ant'), b = el('i', 'act'); a.style.width = (x.kg_ant / max * 100) + '%'; b.style.width = (x.kg / max * 100) + '%'; pista.append(b, a);
      f.append(cab, pista, el('small', null, `Este mes ${nf0.format(x.kg)} kg · mes anterior ${nf0.format(x.kg_ant)} kg`));
      lista.append(f);
    }
    body.append(lista, matLeyenda([['#14306f', 'Este mes'], ['#cbd5e1', 'Mes anterior, mismo día']]));
  },

  cuentas(body, d, idV, nom, prev) {
    const c = d.cuentas;
    body.append(el('p', 'mat-lead', 'Cuentas corrientes de sus clientes' + (c.archivo ? ' · datos al ' + c.archivo.split('-').reverse().join('/') : '')));
    const pc = prev && prev.cuentas ? prev.cuentas : null;
    const dv = pc ? c.vencido - pc.vencido : null;
    body.append(matChips([['Clientes con deuda vencida', nf0.format(c.clientes)], ['Vencido total', matPlata(c.vencido)], ['Saldo total', matPlata(c.saldo)],
      ['Contra el 1 a 1 anterior', dv == null ? 'sin 1 a 1 anterior' : `${dv <= 0 ? '↓ ' : '↑ '}${matPlata(Math.abs(dv))}`]]));
    // Seguimiento de lo sugerido la vez anterior
    if (pc && pc.sugeridas && pc.sugeridas.length) {
      const prevMap = new Map(pc.sugeridas.map(x => [x.id_cliente, x]));
      const filas = (c.previas || []).map(x => { const antes = prevMap.get(x.id_cliente), v0 = antes ? antes.vencido : 0, resuelta = x.vencido <= v0 * 0.2; return { x, v0, resuelta }; });
      const ok = filas.filter(f => f.resuelta).length;
      const box = el('div', 'uno-seg ' + (ok / Math.max(1, filas.length) >= 0.5 ? 'bien' : 'mal'));
      box.append(el('b', null, `De las ${filas.length} cuentas sugeridas en el 1 a 1 anterior, resolvió ${ok} (${nf0.format(ok / Math.max(1, filas.length) * 100)}%)`));
      box.append(el('small', null, 'Se considera resuelta si la deuda vencida bajó al 20% o menos de lo que era.'));
      body.append(box, matTabla(['Cliente', 'Vencido antes', 'Vencido hoy', 'Estado'], filas.map(f => [f.x.cliente || ('Cliente ' + f.x.id_cliente), matPlata(f.v0), matPlata(f.x.vencido), { t: f.resuelta ? 'Resuelta' : 'Sigue', c: 'mat-est2 ' + (f.resuelta ? 'est-ok' : 'est-mal') }])));
    }
    body.append(el('h4', 'mat-sub-t', 'Para gestionar cuanto antes'));
    body.append(el('small', 'hint', 'Ordenadas por puntaje: 65% el monto vencido y 35% los días de antigüedad (tope 120 días). En el próximo 1 a 1 se ve cuántas resolvió.'));
    if (!c.sugeridas.length) body.append(el('p', 'hint', 'No tiene clientes con deuda vencida.'));
    else body.append(matTabla(['Cliente', 'Vencido', 'Saldo', 'Antigüedad', 'Última gestión', 'Puntaje'], c.sugeridas.map(x => [x.cliente, matPlata(x.vencido), matPlata(x.saldo), x.antiguedad + ' días', x.ultima_gestion ? x.ultima_gestion.split('-').reverse().join('/') : 'sin gestión',
      { t: String(x.puntaje), c: 'mat-est2 ' + (x.puntaje >= 70 ? 'est-mal' : x.puntaje >= 40 ? 'est-parc' : 'est-pend') }])));
  },

  perdidos(body, d, idV, nom, prev) {
    const p = d.perdidos, pp = prev && prev.perdidos ? prev.perdidos.total : null;
    body.append(el('p', 'mat-lead', 'Clientes que compraban y hace más de 30 días que no compran'));
    body.append(matChips([['Clientes perdidos', nf0.format(p.total)], ['En el 1 a 1 anterior', pp == null ? '—' : nf0.format(pp)]]));
    if (!p.lista.length) { body.append(el('p', 'hint', 'No tiene clientes perdidos.')); return; }
    const lista = p.lista.slice(0, 8);
    body.append(el('small', 'hint', `Los ${lista.length} que más compraban${p.total > lista.length ? ` (hay ${nf0.format(p.total)} en total)` : ''}.`));
    const L = el('div', 'uno-perd');
    for (const x of lista) {
      const f = el('div', 'uno-perd-it'), t = el('div', 'uno-perd-t');
      t.append(el('b', null, x.cliente), el('small', null, `Última compra ${x.ultima.split('-').reverse().join('/')} · compró ${x.compras} ${x.compras === 1 ? 'vez' : 'veces'} · ${matPlata(x.hist)}`));
      f.append(t, el('span', 'uno-perd-d ' + (x.dias > 90 ? 'g' : x.dias > 60 ? 'm' : 'c'), `${x.dias} días`));
      L.append(f);
    }
    body.append(L);
  },

  frecuencia(body, d) {
    const a = d.frecuencia.actual, b = d.frecuencia.anterior;
    const f2 = n => Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    body.append(el('h4', 'mat-sub-t', 'Frecuencia de compra'));
    body.append(el('p', 'mat-lead', `Este mes ${nf0.format(a.clientes)} clientes le compraron, y cada uno compró en promedio ${f2(a.prom)} veces (días distintos con compra). A esta altura del mes pasado eran ${nf0.format(b.clientes)} clientes con ${f2(b.prom)} compras cada uno.`));
    body.append(el('small', 'hint', 'Cuantas más veces compra un cliente en el mes, más fiel es. Lo ideal es que baje la fila de "1 vez" y suban las de abajo.'));
    const fil = [['Compraron 1 vez', 'una'], ['Compraron 2 veces', 'dos'], ['Compraron 3 veces', 'tres'], ['Compraron 4 o más veces', 'cuatro_mas']];
    body.append(matTabla(['Clientes que…', 'Este mes', 'Mes anterior (mismo día)', 'Cambio'], fil.map(([et, k]) => { const dif = a[k] - b[k]; return [et, nf0.format(a[k]), nf0.format(b[k]), { t: dif === 0 ? '=' : (dif > 0 ? '+' : '−') + nf0.format(Math.abs(dif)), c: 'mat-est2 ' + (k === 'una' ? (dif > 0 ? 'est-mal' : 'est-ok') : (dif >= 0 ? 'est-ok' : 'est-mal')) }]; })));
    // Eficiencia por ruta
    const DIAS = ['', 'Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const dias = s => String(s || '').split(/[,\s]+/).filter(Boolean).map(x => DIAS[Number(x)] || x).join(' ');
    const rutas = (d.eficiencia || []).filter(r => r.clientes > 0);
    const tc = rutas.reduce((s, r) => s + r.clientes, 0), tb = rutas.reduce((s, r) => s + r.compraron, 0);
    body.append(el('h4', 'mat-sub-t', 'Eficiencia de la ruta'));
    body.append(el('p', 'mat-lead', `Tiene ${nf0.format(tc)} clientes en sus rutas y este mes le compraron ${nf0.format(tb)}: ${tc ? nf0.format(tb / tc * 100) : 0}% de su cartera.`));
    body.append(el('small', 'hint', 'Eficiencia = clientes de la ruta que compraron este mes ÷ clientes de la ruta. Verde desde 60%, amarillo desde 35%, rojo debajo.'));
    if (rutas.length) body.append(matTabla(['Ruta', 'Días de visita', 'Clientes de la ruta', 'Le compraron', 'Eficiencia'], rutas.map(r => { const e = r.compraron / r.clientes * 100;
      return [r.descripcion, dias(r.dias_visita), r.clientes, r.compraron, { t: nf0.format(e) + '%', c: 'mat-est2 ' + (e >= 60 ? 'est-ok' : e >= 35 ? 'est-parc' : 'est-mal') }]; })));
  },

  rechazos(body, d) {
    const R = d.rechazos, MOT = [[/no pid[ií]o/i, 'No pidió', 'v'], [/sin dinero/i, 'Sin dinero', 'v'], [/duplicad/i, 'Pedido duplicado', 'v'], [/deuda/i, 'Posee deuda', 'v'], [/cerrado/i, 'Cliente cerrado', 'v'], [/precio/i, 'Disconformidad con precios', 'v'],
      [/otro/i, 'Otro', 'p'], [/picking/i, 'Mal picking del depósito', 'l'], [/stock/i, 'Sin stock', 'l'], [/vencido|mal estado/i, 'Vencido / mal estado', 'l'], [/cruzada/i, 'Entrega cruzada', 'l']];
    const clasif = x => { if (x.estado === 'noSalio') return { t: 'No salió (no se facturó)', g: 'p' }; const hit = MOT.filter(m => m[0].test(x.detalle || '')); const m = hit.find(h => h[2] === 'v') || hit.find(h => h[2] === 'p') || hit[0]; return m ? { t: m[1], g: m[2] } : { t: x.detalle || 'Sin motivo', g: 'p' }; };
    const L = (R.detalle || []).map(x => ({ ...x, ...(() => { const c = clasif(x); return { motivo: c.t, g: c.g }; })() }));
    const por = g => L.filter(x => x.g === g), v = por('v'), p = por('p'), l = por('l');
    body.append(el('p', 'mat-lead', 'Pedidos de los últimos 30 días con rechazo, o que no salieron'));
    body.append(matChips([['Pedidos (últimos 30 días)', nf0.format(R.pedidos)], ['Asociados al vendedor', nf0.format(v.length)], ['Posiblemente asociados', nf0.format(p.length)], ['Del depósito o logística', nf0.format(l.length)],
      ['% con problema (vendedor + posibles)', R.pedidos ? nf0.format((v.length + p.length) / R.pedidos * 100) + '%' : '—']]));
    // Motivos
    const cont = {}; for (const x of [...v, ...p]) cont[x.motivo] = (cont[x.motivo] || 0) + 1;
    const mot = Object.entries(cont).sort((a, b) => b[1] - a[1]);
    if (mot.length) body.append(matPanel('Motivos', 'Los que pueden tener que ver con el vendedor.', matColumnas(mot.map(([et, n]) => ({ et, vals: [n] })), ['#b91c1c'])));
    const tab = (titulo, ayuda, arr) => { if (!arr.length) return; body.append(el('h4', 'mat-sub-t', titulo), el('small', 'hint', ayuda));
      body.append(matTabla(['Día', 'Cliente', 'Importe', 'Tipo', 'Motivo'], arr.map(x => [x.dia.split('-').reverse().slice(0, 2).join('/'), x.cliente, matPlata(x.importe), { t: x.estado === 'total' ? 'Rechazo total' : x.estado === 'parcial' ? 'Rechazo parcial' : 'No salió', c: 'mat-est2 ' + (x.estado === 'total' ? 'est-mal' : 'est-parc') }, x.motivo]))); };
    tab('Asociados al vendedor', 'No pidió, sin dinero, pedido duplicado, deuda, cliente cerrado o disconformidad con precios.', v);
    tab('Posiblemente asociados', 'Motivo "Otro" y pedidos que no se facturaron: conviene preguntarle qué pasó.', p);
    if (l.length) body.append(el('p', 'hint', `Además hubo ${l.length} rechazo${l.length === 1 ? '' : 's'} por causas del depósito o logística (picking, stock, mal estado, entrega cruzada): no dependen del vendedor.`));
    if (!L.length) body.append(el('p', 'hint', 'No hubo rechazos ni pedidos sin salir en los últimos 30 días.'));
  },

  compromisos(body, d) {
    const hoy = iso(new Date()), C = d.compromisos || [], pas = C.filter(x => x.fecha < hoy), ok = pas.filter(x => x.vendido >= x.compromiso).length;
    body.append(el('p', 'mat-lead', 'Compromisos de venta de las matinales y vespertinas'));
    if (!C.length) { body.append(el('p', 'hint', 'Todavía no cargó compromisos este mes.')); return; }
    body.append(matChips([['Días con compromiso', nf0.format(C.length)], ['Cumplió', pas.length ? `${ok} de ${pas.length} (${nf0.format(ok / pas.length * 100)}%)` : '—'], ['Kg comprometidos', kgTxt(pas.reduce((s, x) => s + x.compromiso, 0))], ['Kg vendidos esos días', kgTxt(pas.reduce((s, x) => s + x.vendido, 0))]]));
    body.append(matTabla(['Día', 'Se comprometió', 'Vendió', 'Resultado'], C.map(x => { const futuro = x.fecha >= hoy; return [x.fecha.split('-').reverse().slice(0, 2).join('/'), kgTxt(x.compromiso), kgTxt(x.vendido),
      futuro ? { t: x.fecha === hoy ? 'En curso' : 'Pendiente', c: 'mat-est2 est-pend' } : { t: x.vendido >= x.compromiso ? 'Cumplió' : 'No cumplió', c: 'mat-est2 ' + (x.vendido >= x.compromiso ? 'est-ok' : 'est-mal') }]; })));
  },

  preguntas(body, d, idV, nom, prev, prevNotas) {
    body.append(el('p', 'mat-lead', 'Para conversar con ' + nom));
    const q = el('ul', 'uno-preg'); for (const t of ['¿Qué le está costando este mes?', '¿Qué necesita de mí o de la empresa para vender más?', '¿Qué clientes o situaciones quiere que miremos juntos?', '¿Qué hizo bien este mes?', '¿Qué quiere mejorar o aprender?']) q.append(el('li', null, t));
    body.append(q);
    if (prevNotas && prevNotas.length) {
      body.append(el('h4', 'mat-sub-t', 'Acuerdos del 1 a 1 anterior'), el('small', 'hint', 'Marcá los que ya se cumplieron.'));
      const l = el('div'); for (const n of prevNotas) l.append(matNotaFila(n, false)); body.append(l);
    }
    body.append(el('h4', 'mat-sub-t', 'Acuerdos de este 1 a 1'), el('small', 'hint', 'Lo que se comprometen a hacer. En el próximo 1 a 1 se revisa si se cumplió.'));
    const a = matNotaBox('acuerdos', idV, nom, 'Anotar un acuerdo con ' + nom); body.append(a);
  }
};
