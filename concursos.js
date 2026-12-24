/* Fórmula N (concurso mensual de Nestlé): puntos por cliente contra un objetivo de la distribuidora.
   El cálculo está en la base (supabase/formula_n.sql) y toma la mecánica de cada mes de lo que se carga al final de Resumen → Fórmula N: acá no hay reglas fijas.
   - fnPanel(): tablero, en Resumen → Fórmula N y en las matinales.
   - fnCarga(): carga del mes, debajo del tablero (solo jefes). */
const FN_KPI = {
  polvo: { n: 'Bebidas en polvo', c: 'Polvo', d: 'Clientes que compraron Nesquik en polvo', falta: 'Nesquik en polvo' },
  potenciador: { n: 'Potenciador', c: 'Potenc.', d: 'Punto extra si además compraron', falta: 'Potenciador' },
  torrado: { n: 'Café torrado', c: 'Torrado', d: 'Clientes que compraron Dolca torrado', falta: 'Dolca torrado' },
  gums: { n: 'NIDO GUMS', c: 'GUMS', d: 'Clientes que compraron NIDO GUMS', falta: 'NIDO GUMS' },
  cnc: { n: 'Clientes a recuperar', c: 'CNC', d: 'Clientes de la lista de Nestlé (3 meses sin comprar) que volvieron a comprar', falta: 'A recuperar' }
};
const fnPesos = n => '$' + new Intl.NumberFormat('es-AR').format(Math.round(n));
const fnPct = p => new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(p) + '%';
const fnPts = n => `${nf0.format(n)} punto${Number(n) === 1 ? '' : 's'}`;
const fnFecha = (s, o) => new Date(s + 'T12:00:00').toLocaleDateString('es-AR', o);
const fnDias = d => String(d || '').split(/[,\s]+/).filter(Boolean);
// ¿Alguna ruta del cliente toca ese día? (día de la semana y semana del ciclo, igual que la solapa Rutas)
const fnToca = (x, f) => x.rutas.some(r => fnDias(r.dias).includes(String(f.getDay() + 1)) && (Number(r.per) <= 1 || (Number(r.sem) || 1) === cicloDe(f, Number(r.per))));

// Tablero. o: { mes: 'AAAA-MM-DD', hasta: null = al momento, ruta: Date con el día de ruta a mostrar primero }
async function fnPanel(o) {
  const cont = el('div', 'fn'), q = await sb.rpc('fn_tablero', { p_periodo: o.mes, p_hasta: o.hasta || null });
  if (q.error || !q.data) { cont.append(el('p', 'hint', q.error ? msgErr(q.error) : 'Entrá con tu usuario para ver la Fórmula N.')); return cont; }
  const D = q.data, miId = perfilActual && perfilActual.idVendedor, mesTxt = fnFecha(D.periodo, { month: 'long' });
  if (!D.config) {
    cont.append(el('p', 'fn-vacio', `Todavía no están cargados los objetivos de la Fórmula N de ${mesTxt}.` + (esJefe ? ' Los cargan los jefes en Resumen → Fórmula N.' : '')));
    return cont;
  }
  const vivo = !o.hasta && D.hasta < D.fin, cerrado = D.hasta >= D.fin, pct = Number(D.pct) || 0, obj = Number(D.objetivo) || 0, base = Number(D.config.premio) || 0, ex = D.config.extra;
  const metas = [[80, Math.round(base * .8)], [100, base], ...(ex && ex.desde ? [[Number(ex.desde), Number(ex.premio)]] : [])];

  // Cuánto llevamos y cuánto falta para el próximo premio
  const hero = el('section', 'fn-hero'), num = el('div', 'fn-num');
  num.append(el('small', null, `Fórmula N · ${mesTxt}${cerrado ? '' : ' al ' + fnFecha(D.datos_al || D.hasta, { day: 'numeric', month: 'numeric' })}`), el('b', null, obj ? fnPct(pct) : nf0.format(D.total)), el('span', null, obj ? `${nf0.format(D.total)} de ${fnPts(obj)}` : 'puntos, sin objetivo cargado'));
  if (vivo && D.ayer > 0) num.append(el('em', null, `▲ ${fnPts(D.ayer)} hoy`));
  hero.append(num);
  if (obj) {
    const tope = Math.max(metas[metas.length - 1][0] * 1.04, pct), b = el('div', 'fn-barra'), i = el('i'); i.style.width = pct / tope * 100 + '%'; b.append(i);
    for (const [m] of metas) { const u = el('u', pct >= m ? 'ok' : '', m + '%'); u.style.left = m / tope * 100 + '%'; b.append(u); }
    const prox = metas.find(([m]) => pct < m), txt = el('p', 'fn-prox');
    const premio = Number(D.premio) || 0;
    txt.append(el('b', null, premio > 0 ? `${cerrado ? 'Premio' : 'Hoy el premio sería de'} ${fnPesos(premio)} por persona` : cerrado ? 'No se llegó al 80%: sin premio' : 'Todavía no hay premio: arranca en el 80%'));
    if (prox && !cerrado) txt.append(el('span', null, `Faltan ${fnPts(Math.max(0, Math.ceil(obj * prox[0] / 100 - 1e-9) - D.total))} para el ${prox[0]}% (${fnPesos(prox[1])})`));
    hero.append(b, txt);
  }
  cont.append(hero);
  if (!D.hay_cnc) cont.append(el('p', 'fn-aviso', 'Falta la lista de clientes a recuperar de Nestlé: el total va sin esos puntos.'));

  // Por variable
  const vars = el('div', 'fn-vars');
  for (const k of D.kpis) {
    const f = FN_KPI[k.k], sin = k.k === 'cnc' && !D.hay_cnc, p = k.objetivo ? k.puntos / k.objetivo * 100 : null, c = el('div', 'fn-var' + (p >= 100 ? ' ok' : ''));
    const cab = el('div'); cab.append(el('b', null, f.n), el('strong', null, sin ? 'pendiente' : nf0.format(k.puntos))); c.append(cab);
    if (p != null && !sin) { const b = el('div', 'fn-mini'), i = el('i'); i.style.width = Math.min(100, p) + '%'; b.append(i); c.append(b); }
    c.append(el('small', null, sin ? 'Nestlé todavía no mandó la lista' : k.objetivo ? `Objetivo ${nf0.format(k.objetivo)} · ${nf0.format(p)}%${p < 100 ? ` · faltan ${nf0.format(k.objetivo - k.puntos)}` : ''}` : 'Sin objetivo: todo lo que suma es extra'),
      el('small', 'fn-det', f.d + (k.k === 'potenciador' ? ` ${D.config.potenciador_nombre || 'el producto del mes'}` : '')));
    vars.append(c);
  }
  cont.append(vars, el('small', 'hint', 'Lo que sobra en una variable compensa a otra: lo que cuenta es el total de puntos.'));

  // Por vendedor
  const sec = el('section', 'panel'), tb = el('div', 'fn-tabla'), ks = D.kpis.map(k => k.k), fila = (cls, xs) => { const f = el('div', 'fn-fila ' + cls); xs.forEach((x, j) => f.append(el(j === 0 || j === xs.length - 1 ? 'b' : 'span', null, x))); return f; };
  tb.append(fila('cab', ['Vendedor', ...ks.map(k => FN_KPI[k].c), 'Total']));
  for (const v of D.vendedores) tb.append(fila(v.id === miId ? 'yo' : '', [v.nombre, ...ks.map(k => nf0.format(v.puntos[k] || 0)), nf0.format(v.total)]));
  tb.append(fila('tot', ['Total', ...D.kpis.map(k => nf0.format(k.puntos)), nf0.format(D.total)]));
  sec.append(el('h3', null, 'Puntos por vendedor'), el('small', 'hint', 'El premio es de equipo: se gana con el total. Si dos vendedores le vendieron al mismo cliente, el punto es del que más le vendió.'), tb);
  cont.append(sec);

  // Clientes con puntos para ganar (solo con el mes en curso)
  if (vivo) {
    const ids = esJefe ? D.vendedores.filter(v => !esSupervisor(v)) : D.vendedores.filter(v => v.id === miId);
    if (ids.length) cont.append(fnOportunidades(D, ids, o.ruta || new Date()));
  }

  // Qué suma
  const det = el('details', 'conc-ed'); det.append(el('summary', null, 'Qué productos suman'));
  for (const k of ks) {
    const p = el('p', 'hint'); p.append(el('b', null, FN_KPI[k].n + ': '), k === 'cnc' ? 'cualquier producto Nestlé (no cuentan Purina, Hileret' + ((D.config.cnc_proveedores_excluidos || []).includes('PROFESSIONAL') ? ' ni Professional' : '') + ').' : ((D.productos || {})[k] || []).join(' · ') || 'sin productos cargados'); det.append(p);
  }
  cont.append(det);
  if (D.avisos) {
    const a = [...D.avisos.articulos.map(x => `${x.id} ${x.desc}: ${x.que}.`), ...(D.avisos.sin_vendedor.length ? [`Hay ventas de vendedores que no están en la lista (código ${D.avisos.sin_vendedor.join(', ')}): no suman.`] : [])];
    if (a.length) { const d2 = el('details', 'conc-ed'), ul = el('ul', 'hint'); a.forEach(x => ul.append(el('li', null, x))); d2.append(el('summary', null, `Para revisar (${a.length}) · solo lo ven los jefes`), ul); cont.append(d2); }
  }
  cont.append(el('p', 'hint', 'Se calcula con lo facturado en Chess y se actualiza cada 30 minutos. Los puntos y el premio son una estimación: el resultado oficial es el de Nestlé.'));
  return cont;
}

function fnOportunidades(D, vends, dia) {
  const sec = el('section', 'panel'), selV = el('div', 'mat-rtabs'), fil = el('div', 'mat-rtabs'), lista = el('div', 'fn-ops'), chk = el('label', 'fn-chk'), cb = el('input'); cb.type = 'checkbox';
  const hoy = iso(dia) === iso(new Date()), diaTxt = hoy ? 'la ruta de hoy' : 'la ruta del ' + dia.toLocaleDateString('es-AR', { weekday: 'long' });
  chk.append(cb, `Solo ${diaTxt}`);
  let v = vends[0].id, kpi = 'todos', xs = [], tope = 20, pedido = 0;
  const pintar = () => {
    const base = cb.checked ? xs.filter(x => fnToca(x, dia)) : xs, l = kpi === 'todos' ? base : base.filter(x => x.falta.includes(kpi));
    fil.replaceChildren(...['todos', 'cnc', 'potenciador', 'polvo', 'torrado', 'gums'].filter(k => k !== 'cnc' || D.hay_cnc).map(k => {
      const b = el('button', 'mat-rtab' + (k === kpi ? ' on' : '')); b.type = 'button'; b.append(el('span', null, k === 'todos' ? 'Todos' : FN_KPI[k].falta), el('b', null, String(k === 'todos' ? base.length : base.filter(x => x.falta.includes(k)).length)));
      b.addEventListener('click', () => { kpi = k; tope = 20; pintar(); }); return b;
    }));
    lista.replaceChildren(...l.slice(0, tope).map(x => {
      const f = el('div', 'fn-op'), n = el('div'), t = el('div', 'fn-tags');
      const dias = [...new Set(x.rutas.flatMap(r => fnDias(r.dias).map(d => `${(NOM_DIA_C[d] || '').slice(0, 3)}${Number(r.per) > 1 ? ' s' + (Number(r.sem) || 1) : ''}`)))].filter(d => d.trim());
      n.append(el('b', null, x.nombre), el('small', null, `N.º ${x.id}${dias.length ? ' · ' + dias.join(', ') : ''}`));
      x.falta.forEach(k => t.append(el('span', 'fn-tag ' + k, k === 'potenciador' ? D.config.potenciador_nombre || 'Potenciador' : FN_KPI[k].falta))); f.append(n, t); return f;
    }));
    if (!l.length) lista.append(el('p', 'hint', cb.checked ? `No quedan clientes para sumar en ${diaTxt}.` : 'No quedan clientes para sumar acá.'));
    if (l.length > tope) { const b = el('button', 'btn sec', `Ver ${Math.min(30, l.length - tope)} más (de ${l.length})`); b.type = 'button'; b.addEventListener('click', () => { tope += 30; pintar(); }); lista.append(b); }
  };
  const cargar = async () => {
    const n = ++pedido; [...selV.children].forEach((b, i) => b.classList.toggle('on', vends[i].id === v)); fil.replaceChildren(); lista.replaceChildren(el('p', 'hint', 'Buscando clientes…'));
    const q = await sb.rpc('fn_oportunidades', { p_periodo: D.periodo, p_vendedor: v }); if (n !== pedido) return;
    if (q.error) { lista.replaceChildren(el('p', 'hint', msgErr(q.error))); return; }
    xs = q.data || []; tope = 20; cb.checked = xs.some(x => fnToca(x, dia)); pintar();
  };
  cb.addEventListener('change', () => { tope = 20; pintar(); });
  if (vends.length > 1) vends.forEach(x => { const b = el('button', 'mat-rtab'); b.type = 'button'; b.append(el('span', null, x.nombre)); b.addEventListener('click', () => { v = x.id; cargar(); }); selV.append(b); });
  sec.append(el('h3', null, 'Dónde hay puntos para ganar'), el('small', 'hint', 'Clientes a recuperar de la lista de Nestlé, los que compraron Nesquik pero no el potenciador, y los que el mes pasado compraron un producto y este mes todavía no.'));
  if (vends.length > 1) sec.append(selV);
  sec.append(chk, fil, lista); cargar();
  return sec;
}

// Resumen → Fórmula N
let fnPedido = 0, fnUlt = { mes: '', t: 0 };
async function renderFormulaN() {
  const cont = $('#vistaFn'), n = ++fnPedido; if (!cont.childElementCount) cont.replaceChildren(el('p', 'hint', 'Cargando Fórmula N…'));
  const mes = iso(mesRes), p = await fnPanel({ mes }); if (n !== fnPedido) return;
  fnUlt = { mes, t: Date.now() }; cont.replaceChildren(p);
  if (!esJefe) return;
  // Carga del mes: abierta si falta cargarlo; si no, se despliega
  const falta = !!p.querySelector('.fn-vacio'), d = el('details', 'panel fn-carga'), caja = el('div'), abrir = () => { if (!caja.childElementCount) fnCarga(caja, new Date(mes + 'T12:00:00')); };
  d.append(el('summary', null, `Cargar o corregir ${fnFecha(mes, { month: 'long' })}: objetivos, premio, productos y clientes`), caja);
  d.addEventListener('toggle', () => { if (d.open) abrir(); }); if (falta) { d.open = true; abrir(); } p.append(d);
}
// Al cambiar de mes se recarga; con la actualización automática del Resumen, solo si pasaron 20 minutos (para no perder el filtro elegido)
const _cargarResumenFn = cargarResumen;
cargarResumen = async function () { await _cargarResumenFn(); if (vistaRes === 'fn' && (fnUlt.mes !== iso(mesRes) || Date.now() - fnUlt.t > 20 * 60000)) renderFormulaN(); };

// Matinales: hoy se ve al momento; en una reunión pasada, cómo venía al cierre del día anterior. La primera del mes muestra el cierre del mes anterior.
function fnMatinal(body, m) {
  const caja = el('div'); caja.append(el('p', 'hint', 'Cargando Fórmula N…')); body.append(caja);
  const f = matFechaAvance(m), pasada = f === m.fecha && m.fecha < iso(new Date()), corte = pasada && f.slice(8) !== '01' ? matAyer(f) : null, ruta = new Date(m.fecha + 'T12:00:00');
  if (m.tipo === 'vespertina') do ruta.setDate(ruta.getDate() + 1); while (ruta.getDay() === 0);
  fnPanel({ mes: f.slice(0, 7) + '-01', hasta: corte || (pasada ? f : null), ruta }).then(p => caja.replaceChildren(p));
}

/* ---------- Carga del mes ---------- */
const fnNums = t => [...new Set((String(t).match(/\d+/g) || []).map(Number))];
async function fnCarga(cont, mes) {
  const per = iso(primerDia(mes)), mesTxt = `${NOMBRE_MES(mes)} ${mes.getFullYear()}`; cont.replaceChildren(el('p', 'hint', 'Cargando…'));
  const q = await sb.rpc('fn_tablero', { p_periodo: per });
  if (q.error || !q.data) { cont.replaceChildren(el('p', 'hint', q.error ? msgErr(q.error) : 'Sin permiso.')); return; }
  const D = q.data, nueva = !D.config, c = D.config || { ...(D.sugerida || {}), objetivos: {}, extra: null }, ob = c.objetivos || {};
  cont.replaceChildren(el('p', 'hint', nueva ? 'Este mes todavía no está cargado. Los productos vienen copiados del último mes: revisalos contra la presentación de Nestlé, cargá los objetivos y guardá.' : 'Ya está cargado. Si Nestlé cambia algo, corregilo acá y guardá.'));
  const R = {}, campo = (g, k, et, val, num, ay) => { const l = el('label', null, et), i = el(num ? 'input' : 'textarea'); if (num) { i.type = 'number'; i.min = '0'; i.inputMode = 'numeric'; } else i.rows = 2; i.value = val ?? ''; l.append(i); if (ay) l.append(el('small', 'fn-ay', ay)); g.append(l); R[k] = i; };
  const g1 = el('div', 'conc-ed-grid'); for (const k of Object.keys(FN_KPI)) campo(g1, 'o_' + k, FN_KPI[k].n, ob[k], true, k === 'potenciador' ? 'Vacío = sin objetivo, suma como extra' : '');
  const g2 = el('div', 'conc-ed-grid'); campo(g2, 'premio', 'Premio al 100% ($ por persona)', c.premio ?? 150000, true); campo(g2, 'exD', 'Premio extra desde (%)', c.extra && c.extra.desde, true, 'Vacío = no hay'); campo(g2, 'exP', 'Premio extra ($ por persona)', c.extra && c.extra.premio, true);
  const g3 = el('div', 'conc-ed-grid'), lis = k => (c[k] || []).join(', ');
  campo(g3, 'polvo', 'Bebidas en polvo', lis('polvo')); campo(g3, 'potN', 'Nombre del potenciador', c.potenciador_nombre); campo(g3, 'potenciador', 'Código del potenciador', lis('potenciador')); campo(g3, 'torrado', 'Café torrado', lis('torrado')); campo(g3, 'gums', 'NIDO GUMS', lis('gums'));
  campo(g3, 'polvo_excluidos', 'Polvo que NO suma', lis('polvo_excluidos')); campo(g3, 'torrado_excluidos', 'Torrado que NO suma', lis('torrado_excluidos'));
  const pro = el('label', 'fn-chk'), pc = el('input'); pc.type = 'checkbox'; pc.checked = (c.cnc_proveedores_excluidos || []).includes('PROFESSIONAL'); pro.append(pc, 'Nestlé Professional no cuenta para los clientes a recuperar');
  const g4 = el('div', 'conc-ed-grid'); campo(g4, 'cnc', `Clientes a recuperar (${D.cnc_total ? 'hay ' + D.cnc_total + ' cargados' : 'sin cargar'})`, '', false, 'Pegá la columna de números de cliente del Excel de Nestlé, o subí el archivo del bot. Vacío = no se cambia.');
  const cuenta = el('small', 'fn-ay'); const contar = () => { const n = fnNums(R.cnc.value).length; cuenta.textContent = n ? `Se van a guardar ${n} clientes${D.cnc_total ? ` en lugar de los ${D.cnc_total} actuales` : ''}.` : ''; }; R.cnc.addEventListener('input', contar);
  // Archivos mensuales del bot (objetivos y lista): se reconocen solos y tienen que ser del mes
  const msg = el('p', 'msg'), dice = (t, mal) => { msg.className = 'msg' + (mal ? ' err' : ''); msg.textContent = t; }, arch = el('input'); arch.type = 'file'; arch.accept = '.json,application/json'; arch.multiple = true;
  arch.addEventListener('change', async () => {
    const hechos = [];
    for (const a of arch.files) {
      let j; try { j = JSON.parse(await a.text()); } catch (e) { dice(`No se pudo leer ${a.name}.`, true); return; }
      const mes = j._meta && j._meta.mes; if (mes !== per.slice(0, 7)) { dice(`${a.name} es de ${mes || 'un mes sin indicar'} y estás cargando ${mesTxt}: no se usó.`, true); return; }
      if (Array.isArray(j.clientes)) { R.cnc.value = j.clientes.map(x => Number(x.id)).filter(Boolean).join(', '); contar(); hechos.push('lista de clientes'); }
      if (j.objetivos_kpi) { const N = { CCC_POLVO: 'polvo', CCC_TORRADO: 'torrado', CCC_GUMS: 'gums', CNC_TOTAL: 'cnc', POTENCIADOR: 'potenciador', CCC_POTENCIADOR: 'potenciador', CCC_POTENCIADOR_NMA: 'potenciador', MA150: 'potenciador' }; for (const [k, v] of Object.entries(j.objetivos_kpi)) if (N[k]) R['o_' + N[k]].value = v || ''; hechos.push('objetivos'); }
    }
    dice(hechos.length ? `Leído: ${hechos.join(' y ')}. Revisá y tocá Guardar.` : 'No se encontraron objetivos ni clientes en esos archivos.', !hechos.length); arch.value = '';
  });
  const la = el('label', 'fn-arch', 'Subir los archivos del bot (objetivos y lista de clientes)'); la.append(arch);
  const prod = el('details', 'conc-ed'); prod.open = nueva; prod.append(el('summary', null, 'Productos que suman (códigos de Chess, separados por coma)'), g3, pro);
  const b = el('button', 'btn', `Guardar ${mesTxt}`); b.type = 'button';
  b.addEventListener('click', async () => {
    const nu = k => (R[k].value === '' ? null : Number(R[k].value)), objetivos = {}; for (const k of Object.keys(FN_KPI)) if (nu('o_' + k)) objetivos[k] = nu('o_' + k);
    if (!Object.keys(objetivos).length) { dice('Cargá al menos un objetivo.', true); return; }
    const vacias = ['polvo', 'potenciador', 'torrado', 'gums'].filter(k => !fnNums(R[k].value).length); if (vacias.length) { prod.open = true; dice(`Faltan los códigos de ${vacias.map(k => FN_KPI[k].n).join(', ')}.`, true); return; }
    if (!nu('premio')) { dice('Cargá el premio al 100%.', true); return; }
    if (!!nu('exD') !== !!nu('exP')) { dice('El premio extra necesita el porcentaje y el importe.', true); return; }
    const datos = { ...c, objetivos, premio: nu('premio'), extra: nu('exD') ? { desde: nu('exD'), premio: nu('exP') } : null, potenciador_nombre: R.potN.value.trim() };
    for (const k of ['polvo', 'potenciador', 'torrado', 'gums', 'polvo_excluidos', 'torrado_excluidos']) datos[k] = fnNums(R[k].value);
    datos.cnc_segmentos_excluidos = c.cnc_segmentos_excluidos || ['ALIMENTO PARA MASCOTAS', 'ENDULZANTES HILERET', 'HILERET', 'PURINA'];
    datos.cnc_proveedores_excluidos = ['PURINA', 'LA CUMBRE', 'HILERET', ...(pc.checked ? ['PROFESSIONAL'] : [])]; if (nueva) datos.filtrar_padron = true;
    const ids = fnNums(R.cnc.value); b.disabled = true; dice('Guardando…');
    const r = await sb.rpc('fn_guardar_config', { p_periodo: per, p_datos: datos, p_cnc: ids.length ? ids : null });
    b.disabled = false; if (r.error) { dice('No se pudo guardar: ' + msgErr(r.error), true); return; }
    await renderFormulaN(); scrollTo({ top: 0, behavior: 'smooth' });
  });
  cont.append(la, el('h4', 'conc-sub', 'Objetivos (puntos)'), g1, el('h4', 'conc-sub', 'Premio'), g2, el('h4', 'conc-sub', 'Clientes a recuperar (CNC)'), g4, cuenta, prod, b, msg);
}
