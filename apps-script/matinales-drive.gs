/**
 * Matinales y vespertinas: respaldo en Drive para seguimiento y analisis posterior.
 * Va en el MISMO proyecto de Apps Script (usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Crea (si no existe) la carpeta "Matinales y vespertinas" y adentro la planilla "Seguimiento de matinales y vespertinas" con las hojas:
 * Reuniones, Avance, Pedidos cargados, Facturado, Ruta del dia, Altas, Notas y Archivos.
 */
const NOMBRE_CARPETA_MATINALES = 'Matinales y vespertinas';
const NOMBRE_PLANILLA_MATINALES = 'Seguimiento de matinales y vespertinas';

function sincronizarMatinales() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/matinales_exportar', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token }) });
  if (r.getResponseCode() >= 300) throw new Error('matinales_exportar: ' + r.getContentText());
  const reuniones = JSON.parse(r.getContentText()).filter(m => m.tipo !== 'uno_a_uno'); // los 1 a 1 van a su propia planilla privada
  const tz = 'America/Argentina/Buenos_Aires';
  const fh = f => (f ? Utilities.formatDate(new Date(f), tz, 'yyyy-MM-dd HH:mm') : '');
  const TIPO = { matinal: 'Matinal', vespertina: 'Vespertina' }, EST = { borrador: 'Borrador', activa: 'Activa', cerrada: 'Cerrada' };
  const TEMA = { avance: 'Avance de objetivos', pedidos: 'Pedidos cargados', entregas: 'Entregados y no entregados', ruta: 'Ruta del dia', ejecucion: 'Ejecucion', stock: 'Stock', altas: 'Analisis de altas', concursos: 'Concursos', nuevos: 'Nuevos productos', bees: 'Archivos de Bees' };
  const num = v => (v === null || v === undefined || v === '' ? '' : Number(v));

  const H = { reu: [], ava: [], ped: [], fac: [], rut: [], alt: [], not: [], arc: [], stk: [] };
  for (const m of reuniones) {
    const base = [m.fecha, TIPO[m.tipo] || m.tipo];
    const nombres = {};
    const sn = m.snapshot || {};
    (sn.datos || []).forEach(v => { nombres[v.id] = v.nombre; });
    H.reu.push(base.concat([EST[m.estado] || m.estado, (m.temas || []).filter(t => t.on).map(t => TEMA[t.k] || t.k).join(' | '), fh(m.creada_en), fh(m.activada_en), fh(m.snapshot_en),
      sn.periodo ? sn.periodo.desde + ' a ' + sn.periodo.hasta : '', (m.notas || []).length, (m.archivos || []).length]));
    const av = sn.avance;
    if (av && av.filas) av.filas.forEach(f => {
      const objCcc = Number(f.obj_clientes) > 0 ? Number(f.obj_clientes) : Math.round(Number(f.pct_cobertura) / 100 * Number(f.cartera));
      H.ava.push(base.concat([av.mes, f.nombre, num(f.kg_total), num(f.obj_kg), num(f.kg_nestle), num(f.obj_kg_nestle), num(f.kg_otros), num(f.obj_kg_otros), num(f.clientes_con_compra), objCcc || '', num(f.altas), num(av.info && av.info.trab), num(av.info && av.info.habiles)]));
    });
    const sk = sn.extra && sn.extra.stock;
    if (sk) [['Quiebre', sk.quiebre], ['Menos de 3 dias', sk.bajo], ['Vencimiento corto', sk.vencimiento], ['Mas de 60 dias', sk.exceso], ['Sin ventas 30 dias', sk.sin_ventas]].forEach(g => (g[1] || []).forEach(x => H.stk.push(base.concat([g[0], x.descripcion, num(x.bultos), num(x.tasa), num(x.dias != null ? x.dias : x.dias_quiebre), x.vto || '']))));
    (sn.datos || []).forEach(v => {
      (v.pedidos || []).forEach(x => H.ped.push(base.concat([v.nombre, x.fecha_pedido, x.cliente || x.id_cliente, x.id_pedido, num(x.bultos), num(x.importe), x.fecha_entrega || ''])));
      (v.facturado || []).forEach(x => H.fac.push(base.concat([v.nombre, x.fecha, x.cliente || x.id_cliente, num(x.bultos), num(x.importe)])));
      const R = v.ruta;
      if (Array.isArray(R)) R.forEach(x => H.rut.push(base.concat([v.nombre, 'Ruta (formato anterior)', x.cliente || x.id_cliente, x.descripcion || '', x.ultima_compra || '', num(x.dias_sin_comprar), '', '', '', ''])));
      else if (R) {
        (R.inactivos || []).forEach(x => H.rut.push(base.concat([v.nombre, 'Hace mucho que no compran', x.cliente || x.id_cliente, x.descripcion || '', x.ultima_compra || '', num(x.dias_sin_comprar), '', '', '', ''])));
        (R.grandes || []).forEach(x => H.rut.push(base.concat([v.nombre, 'Grandes clientes sin comprar este mes', x.cliente || x.id_cliente, x.descripcion || '', x.ultima_compra || '', '', num(x.importe_anterior), '', '', ''])));
        (R.cuentas || []).forEach(x => H.rut.push(base.concat([v.nombre, 'Cuentas corrientes a revisar', x.cliente || x.id_cliente, x.descripcion || '', '', '', '', num(x.vencido), num(x.saldo), num(x.antiguedad)])));
      }
      const a = v.altas || {};
      (a.detalle || []).forEach(x => H.alt.push(base.concat([v.nombre, x.cliente, x.alta, x.compro ? 'Si' : 'No'])));
    });
    (m.notas || []).forEach(n => H.not.push(base.concat([n.id_vendedor == null ? 'General' : (nombres[n.id_vendedor] || ('Vendedor ' + n.id_vendedor)), TEMA[n.tema] || n.tema || '', n.texto, n.resuelta ? 'Si' : 'No', n.usuario || '', fh(n.fecha)])));
    (m.archivos || []).forEach(a => H.arc.push(base.concat([TEMA[a.tema] || a.tema, a.nombre, fh(a.subido), a.comentario || ''])));
  }

  let carpeta; const cs = DriveApp.getFoldersByName(NOMBRE_CARPETA_MATINALES);
  carpeta = cs.hasNext() ? cs.next() : DriveApp.createFolder(NOMBRE_CARPETA_MATINALES);
  let ss; const fi = carpeta.getFilesByName(NOMBRE_PLANILLA_MATINALES);
  if (fi.hasNext()) ss = SpreadsheetApp.open(fi.next());
  else { ss = SpreadsheetApp.create(NOMBRE_PLANILLA_MATINALES); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
  const escribir = (hoja, cab, filas) => {
    const sh = ss.getSheetByName(hoja) || ss.insertSheet(hoja);
    sh.clear(); sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#e8eefc');
    if (filas.length) sh.getRange(2, 1, filas.length, cab.length).setValues(filas);
    sh.setFrozenRows(1); sh.autoResizeColumns(1, Math.min(cab.length, 12));
  };
  const B = ['Fecha reunion', 'Tipo'];
  escribir('Reuniones', B.concat(['Estado', 'Temas', 'Creada', 'Activada', 'Datos guardados', 'Periodo de pedidos', 'Notas', 'Archivos']), H.reu);
  escribir('Avance', B.concat(['Mes', 'Vendedor', 'Kg total', 'Objetivo kg', 'Kg Nestle', 'Objetivo Nestle', 'Kg Purina+Hileret', 'Objetivo Purina+Hileret', 'Clientes con compra', 'Objetivo clientes', 'Altas', 'Dias trabajados', 'Dias habiles']), H.ava);
  escribir('Pedidos cargados', B.concat(['Vendedor', 'Dia del pedido', 'Cliente', 'Pedido', 'Bultos', 'Importe', 'Entrega']), H.ped);
  escribir('Facturado', B.concat(['Vendedor', 'Dia', 'Cliente', 'Bultos', 'Importe']), H.fac);
  escribir('Ruta del dia', B.concat(['Vendedor', 'Apartado', 'Cliente', 'Ruta', 'Ultima compra', 'Dias sin comprar', 'Compras meses anteriores', 'Deuda vencida', 'Saldo', 'Antiguedad deuda (dias)']), H.rut);
  escribir('Altas', B.concat(['Vendedor', 'Cliente', 'Fecha de alta', 'Compro']), H.alt);
  escribir('Stock', B.concat(['Grupo', 'Articulo', 'Bultos', 'Venta diaria (bultos)', 'Dias (de stock, de vencimiento o desde la ultima venta)', 'Vencimiento']), H.stk);
  escribir('Notas', B.concat(['Vendedor', 'Tema', 'Nota', 'Resuelta', 'Quien anoto', 'Cuando']), H.not);
  escribir('Archivos', B.concat(['Tema', 'Archivo', 'Subido', 'Comentario']), H.arc);
  const extra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1'); if (extra && ss.getSheets().length > 1) ss.deleteSheet(extra);
  Logger.log('Reuniones: ' + H.reu.length + ' | notas: ' + H.not.length + ' | ' + ss.getUrl());
}

// Programa la copia cada hora y la hace ahora mismo
function instalarDisparadorMatinales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarMatinales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarMatinales').timeBased().everyHours(1).create();
  sincronizarMatinales();
}
