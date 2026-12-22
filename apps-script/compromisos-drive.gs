/**
 * Base de compromisos en Drive: una fila por día hábil y vendedor (cargó o no cargó el compromiso), que se va actualizando sola.
 * Va en el MISMO proyecto de Apps Script (usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Crea la planilla "Compromisos diarios" en la carpeta de compromisos con dos hojas: "Resumen por día" (quién cargó y quién no, de un vistazo)
 * y "Base de compromisos" (el detalle; las filas nuevas se agregan abajo y las del día se actualizan).
 */
const CARPETA_COMPROMISOS_ID = '1ol3rOCzOTVse2-leAgEp7LWSVijJIA_8';
const COMPROMISOS_DESDE = '2026-12-21';
const COMPROMISOS_HORA_LIMITE = '09:00';   // matinal virtual: se carga hasta las 9

function sincronizarCompromisos() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/compromisos_diario', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token, p_desde: COMPROMISOS_DESDE }) });
  if (r.getResponseCode() >= 300) throw new Error('compromisos_diario: ' + r.getContentText());
  const filas = JSON.parse(r.getContentText());
  const tz = 'America/Argentina/Buenos_Aires', ahora = new Date(), hoy = Utilities.formatDate(ahora, tz, 'yyyy-MM-dd'), horaAhora = Utilities.formatDate(ahora, tz, 'HH:mm');
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const redondo = v => (v == null ? '' : Math.round(Number(v)));
  const base = filas.map(c => {
    const dow = new Date(c.fecha + 'T12:00:00').getDay(), id = Number(c.id_vendedor);
    const virtual = dow === 2 || dow === 4 || ((dow === 3 || dow === 5) && id === 1);   // martes y jueves todos; miércoles y viernes solo Javier
    const cargo = c.kg_compromiso != null, hora = cargo ? Utilities.formatDate(new Date(c.creado_en), tz, 'HH:mm') : '', diaCarga = cargo ? Utilities.formatDate(new Date(c.creado_en), tz, 'yyyy-MM-dd') : '';
    let estado;
    if (cargo) estado = !virtual ? 'Cargó (matinal presencial)' : (diaCarga > c.fecha || (diaCarga === c.fecha && hora > COMPROMISOS_HORA_LIMITE) ? 'Cargó tarde' : 'Cargó a tiempo');
    else if (c.fecha < hoy || (virtual && horaAhora >= COMPROMISOS_HORA_LIMITE)) estado = 'No cargó';
    else estado = 'Todavía no cargó';
    const pasado = c.fecha < hoy;
    const cumple = (logrado, comp) => (!cargo || logrado == null || comp == null ? '—' : !pasado ? 'En curso' : (Number(logrado) >= Number(comp) ? 'Sí' : 'No'));
    return { fecha: c.fecha, nombre: c.nombre, estado: estado, virtual: virtual, hora: hora, dia: DIAS[dow],
      fila: [c.fecha, DIAS[dow], c.nombre, virtual ? 'Virtual' : 'Presencial', estado, hora, cargo ? Number(c.kg_compromiso) : '', cargo && c.clientes_compromiso != null ? Number(c.clientes_compromiso) : '',
        redondo(c.kg_vendido), c.clientes_logrados == null ? '' : Number(c.clientes_logrados), cumple(c.kg_vendido, c.kg_compromiso), cumple(c.clientes_logrados, c.clientes_compromiso)] };
  });

  const carpeta = DriveApp.getFolderById(CARPETA_COMPROMISOS_ID), NOMBRE = 'Compromisos diarios';
  let ss; const fi = carpeta.getFilesByName(NOMBRE);
  if (fi.hasNext()) ss = SpreadsheetApp.open(fi.next());
  else { ss = SpreadsheetApp.create(NOMBRE); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
  const color = e => (e === 'No cargó' ? '#fee2e2' : e === 'Cargó tarde' ? '#fef3c7' : e === 'Todavía no cargó' ? '#e5e7eb' : '#dcfce7');
  const cab = (sh, titulos) => { sh.getRange(1, 1, 1, titulos.length).setValues([titulos]).setFontWeight('bold').setBackground('#14306f').setFontColor('#ffffff').setWrap(true); sh.setFrozenRows(1); };

  // Hoja de detalle: se agregan las filas nuevas y se actualizan las del mismo día y vendedor
  const COLS = ['Fecha', 'Día', 'Vendedor', 'Modalidad', 'Estado de carga', 'Hora de carga', 'Compromiso (kg)', 'Compromiso (clientes con compra)', 'Vendido (kg)', 'Clientes con compra logrados', '¿Cumplió los kilos?', '¿Cumplió los clientes?'];
  const sh = ss.getSheetByName('Base de compromisos') || ss.insertSheet('Base de compromisos');
  cab(sh, COLS);
  sh.getRange('A:A').setNumberFormat('@'); sh.getRange('F:F').setNumberFormat('@');
  const ult = sh.getLastRow(), orden = [], indice = {};
  if (ult > 1) {
    const ex = sh.getRange(2, 1, ult - 1, COLS.length).getValues();
    ex.forEach((f, i) => { const fe = f[0] instanceof Date ? Utilities.formatDate(f[0], tz, 'yyyy-MM-dd') : String(f[0]); orden.push(f.slice()); orden[i][0] = fe; indice[fe + '|' + f[2]] = i; });
  }
  for (const b of base) { const k = b.fecha + '|' + b.nombre; if (k in indice) orden[indice[k]] = b.fila; else { indice[k] = orden.length; orden.push(b.fila); } }
  if (orden.length) {
    const g = sh.getRange(2, 1, orden.length, COLS.length); g.setValues(orden);
    g.setBackgrounds(orden.map(f => COLS.map(() => color(f[4]))));
    sh.getRange(2, 7, orden.length, 3).setNumberFormat('#,##0');
  }
  if (!sh.getFilter()) sh.getRange(1, 1, Math.max(orden.length + 1, 2), COLS.length).createFilter();
  sh.autoResizeColumns(1, COLS.length);

  // Hoja de resumen por día (la más nueva arriba): quién cargó y quién no, de un vistazo
  const dias = {};
  for (const b of base) { const d = dias[b.fecha] || (dias[b.fecha] = { dia: b.dia, n: 0, cargo: 0, tarde: [], sin: [] }); d.n++;
    if (b.estado.indexOf('Cargó') === 0) { d.cargo++; if (b.estado === 'Cargó tarde') d.tarde.push(b.nombre + ' (' + b.hora + ')'); } else d.sin.push(b.nombre + (b.estado === 'Todavía no cargó' ? ' (todavía)' : '')); }
  const RC = ['Fecha', 'Día', 'Cargaron', 'Cargaron tarde', 'Sin cargar', 'Quiénes no cargaron', 'Quiénes cargaron tarde'];
  const R = Object.keys(dias).sort().reverse().map(f => { const d = dias[f]; return [f, d.dia, d.cargo + ' de ' + d.n, d.tarde.length, d.sin.length, d.sin.join(', '), d.tarde.join(', ')]; });
  const rs = ss.getSheetByName('Resumen por día') || ss.insertSheet('Resumen por día', 0);
  rs.clear(); cab(rs, RC); rs.getRange('A:A').setNumberFormat('@');
  if (R.length) {
    const g = rs.getRange(2, 1, R.length, RC.length); g.setValues(R);
    g.setBackgrounds(R.map(f => RC.map(() => (f[4] > 0 ? '#fee2e2' : f[3] > 0 ? '#fef3c7' : '#dcfce7'))));
  }
  rs.autoResizeColumns(1, RC.length);
  const vieja = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1'); if (vieja && ss.getSheets().length > 2) ss.deleteSheet(vieja);
  Logger.log('Compromisos: ' + orden.length + ' filas en ' + ss.getUrl());
}

// Se actualiza cada 30 minutos (más seguido a la mañana, cuando cargan el compromiso)
function instalarDisparadorCompromisos() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarCompromisos').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarCompromisos').timeBased().everyMinutes(30).create();
}
