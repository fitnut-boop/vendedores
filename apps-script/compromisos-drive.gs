/**
 * Compromisos de venta diaria: planilla en Drive con lo que cada vendedor se comprometio a vender y si lo cumplio.
 * Va en el MISMO proyecto de Apps Script (usa SUPABASE_URL, NOMBRE_CARPETA_MATINALES y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Crea la planilla "Compromisos de venta diaria" en la carpeta "Matinales y vespertinas" con las hojas: Compromisos y Resumen.
 */
function sincronizarCompromisos() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/compromisos_exportar', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token }) });
  if (r.getResponseCode() >= 300) throw new Error('compromisos_exportar: ' + r.getContentText());
  const filas = JSON.parse(r.getContentText());
  const tz = 'America/Argentina/Buenos_Aires', hoy = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const fh = f => (f ? Utilities.formatDate(new Date(f), tz, 'yyyy-MM-dd HH:mm') : '');
  const H = [], colores = [], res = {};
  for (const c of filas) {
    const comp = Number(c.kg_compromiso), vend = Number(c.vendido);
    const estado = c.fecha > hoy ? 'Pendiente' : c.fecha === hoy ? 'En curso' : (vend >= comp ? 'Cumplió' : 'No cumplió');
    H.push([c.fecha, c.nombre, Math.round(Number(c.kg_requerido)), Number(c.kg_minimo), comp, Math.round(vend), comp > 0 ? vend / comp : '', estado, fh(c.creado_en), fh(c.actualizado_en)]);
    colores.push(estado === 'Cumplió' ? '#dcfce7' : estado === 'No cumplió' ? '#fee2e2' : '#ffffff');
    if (estado === 'Cumplió' || estado === 'No cumplió') {
      const k = c.fecha.slice(0, 7) + '|' + c.nombre, x = res[k] || (res[k] = { mes: c.fecha.slice(0, 7), nombre: c.nombre, dias: 0, ok: 0, comp: 0, vend: 0 });
      x.dias++; if (estado === 'Cumplió') x.ok++; x.comp += comp; x.vend += vend;
    }
  }
  const R = Object.keys(res).sort().map(k => { const x = res[k]; return [x.mes, x.nombre, x.dias, x.ok, x.ok / x.dias, Math.round(x.comp), Math.round(x.vend)]; });

  let carpeta; const cs = DriveApp.getFoldersByName(NOMBRE_CARPETA_MATINALES);
  carpeta = cs.hasNext() ? cs.next() : DriveApp.createFolder(NOMBRE_CARPETA_MATINALES);
  const NOMBRE = 'Compromisos de venta diaria';
  let ss; const fi = carpeta.getFilesByName(NOMBRE);
  if (fi.hasNext()) ss = SpreadsheetApp.open(fi.next());
  else { ss = SpreadsheetApp.create(NOMBRE); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
  const escribir = (hoja, cab, datos, bg, pct) => {
    const sh = ss.getSheetByName(hoja) || ss.insertSheet(hoja);
    sh.clear(); sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#14306f').setFontColor('#ffffff'); sh.setFrozenRows(1);
    if (datos.length) {
      const g = sh.getRange(2, 1, datos.length, cab.length); g.setValues(datos);
      if (bg) g.setBackgrounds(bg.map(c => cab.map(() => c)));
      if (pct) sh.getRange(2, pct, datos.length, 1).setNumberFormat('0%');
    }
    sh.autoResizeColumns(1, cab.length);
  };
  escribir('Compromisos', ['Fecha', 'Vendedor', 'Hay que vender por día (kg)', 'Mínimo 75% (kg)', 'Compromiso (kg)', 'Vendido (kg)', '% de lo comprometido', 'Estado', 'Cargado', 'Actualizado'], H, colores, 7);
  escribir('Resumen', ['Mes', 'Vendedor', 'Días con compromiso', 'Días cumplidos', '% de días cumplidos', 'Kg comprometidos', 'Kg vendidos'], R, null, 5);
  const ini = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1'); if (ini && ss.getSheets().length > 1) ss.deleteSheet(ini);
  Logger.log('Compromisos: ' + H.length + ' filas -> ' + ss.getUrl());
}

function instalarDisparadorCompromisos() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarCompromisos').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarCompromisos').timeBased().everyHours(1).create();
}
