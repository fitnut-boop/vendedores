/**
 * Visitas a potenciales (Fase 3): copia a una planilla de Drive cada visita que cargan los vendedores desde "¿Es cliente?".
 * Va en el MISMO proyecto de Apps Script (usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Planilla "Visitas a potenciales Fase 3" con las hojas "Visitas" (una fila por visita) y "Estado actual" (ultima visita de cada potencial).
 */
const CARPETA_VISITAS_POT_ID = '1mYwvqoJH-tefUoEd_oy_59F7OFVNUA7o';
const NOMBRE_PLANILLA_VISITAS_POT = 'Visitas a potenciales Fase 3';

function sincronizarVisitasPotenciales() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/potenciales_visitas_exportar', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token }) });
  if (r.getResponseCode() >= 300) throw new Error('potenciales_visitas_exportar: ' + r.getContentText());
  const visitas = JSON.parse(r.getContentText());
  const tz = 'America/Argentina/Buenos_Aires';
  const fmt = f => Utilities.formatDate(new Date(f), tz, 'yyyy-MM-dd HH:mm');
  const RES = { compra: 'Va a comprar', no_compra: 'No va a comprar', volver: 'Volver a visitar' };
  const cant = {}; visitas.forEach(v => { cant[v.pot_id] = (cant[v.pot_id] || 0) + 1; });
  const fila = v => [fmt(v.fecha), v.usuario || '', v.email || '', RES[v.resultado] || v.resultado, v.observacion || '', v.pot_id, v.razon || '', v.fantasia || '', v.cuit || '', v.domicilio || '', v.localidad || '',
    v.canal || '', v.subcanal || '', v.propension || '', v.lat, v.lng, 'https://www.google.com/maps/search/?api=1&query=' + v.lat + ',' + v.lng,
    v.dist_m == null ? '' : v.dist_m, v.ya_es_cliente ? 'Si' : 'No', v.id];
  const cab = ['Fecha', 'Usuario que visito', 'Email', 'Resultado', 'Observacion', 'ID potencial', 'Razon social', 'Nombre de fantasia', 'CUIT', 'Domicilio', 'Localidad', 'Canal', 'Subcanal', 'Propension de compra', 'Latitud', 'Longitud', 'Google Maps', 'Distancia al visitar (m)', 'Ya es cliente hoy', 'ID visita'];
  const todas = visitas.map(fila);
  const ultima = {}; visitas.forEach(v => { ultima[v.pot_id] = v; });
  const actual = Object.keys(ultima).map(k => fila(ultima[k]).concat([cant[k]]));

  const carpeta = DriveApp.getFolderById(CARPETA_VISITAS_POT_ID);
  let ss, fi = carpeta.getFilesByName(NOMBRE_PLANILLA_VISITAS_POT);
  if (fi.hasNext()) ss = SpreadsheetApp.open(fi.next());
  else { ss = SpreadsheetApp.create(NOMBRE_PLANILLA_VISITAS_POT); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
  const escribir = (hoja, c, filas) => {
    const sh = ss.getSheetByName(hoja) || ss.insertSheet(hoja);
    sh.clear(); sh.getRange(1, 1, 1, c.length).setValues([c]).setFontWeight('bold').setBackground('#e8eefc');
    if (filas.length) sh.getRange(2, 1, filas.length, c.length).setValues(filas);
    sh.setFrozenRows(1); sh.autoResizeColumns(1, Math.min(c.length, 14));
  };
  escribir('Visitas', cab, todas);
  escribir('Estado actual', cab.concat(['Cantidad de visitas']), actual);
  const extra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1'); if (extra && ss.getSheets().length > 1) ss.deleteSheet(extra);
  Logger.log('Visitas: ' + todas.length + ' | potenciales: ' + actual.length + ' | ' + ss.getUrl());
}

// Programa la copia cada hora y la hace ahora mismo
function instalarDisparadorVisitasPotenciales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarVisitasPotenciales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarVisitasPotenciales').timeBased().everyHours(1).create();
  sincronizarVisitasPotenciales();
}
