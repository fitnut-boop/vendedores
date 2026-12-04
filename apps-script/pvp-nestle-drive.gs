/**
 * PVP sugerido de Nestle: lee la lista de precios (archivo "LP..." mas nuevo de la carpeta) y carga el precio sugerido y de oferta
 * por unidad de cada articulo, para que el Gestor de puntos de venta diga si un precio relevado esta barato, en precio o caro.
 * Va en el MISMO proyecto de Apps Script (usa SUPABASE_URL, sinTildes y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Corre una vez por dia y solo sube si el archivo cambio.
 */
const CARPETA_LP_NESTLE_ID = '1MVhI461Iad4OMzQA7ZFiJgy3LxYZzcjC';

function sincronizarPvpNestle() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  let mejor = null; const it = DriveApp.getFolderById(CARPETA_LP_NESTLE_ID).getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (!/^LP\s?\d+/i.test(f.getName()) || !/\.xlsx?$/i.test(f.getName())) continue;
    if (!mejor || f.getLastUpdated() > mejor.getLastUpdated()) mejor = f;
  }
  if (!mejor) throw new Error('No encontre ningun archivo "LP..." en la carpeta.');
  const huella = mejor.getId() + '|' + mejor.getLastUpdated().getTime();
  if (props.getProperty('PVP_ULTIMO') === huella) { Logger.log('Sin cambios: ' + mejor.getName()); return; }
  const filas = leerPvpNestle(mejor);
  if (!filas.length) throw new Error('No encontre articulos con precio sugerido en ' + mejor.getName());
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/cargar_pvp_ext', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token, filas: filas, p_archivo: mejor.getName() }) });
  Logger.log('Respuesta ' + r.getResponseCode() + ': ' + r.getContentText() + ' (' + filas.length + ' articulos de ' + mejor.getName() + ')');
  if (r.getResponseCode() >= 300) throw new Error('No se pudo guardar el PVP: ' + r.getContentText());
  props.setProperty('PVP_ULTIMO', huella);
}

function pvpNumero(v) {
  if (typeof v === 'number') return v;
  let t = String(v == null ? '' : v).replace(/[$\s]/g, '');
  if (!t) return null;
  if (/,\d{1,2}$/.test(t) && t.indexOf('.') < 0) t = t.replace(',', '.'); else t = t.replace(/,/g, '');
  const n = parseFloat(t); return isNaN(n) ? null : n;
}

function leerPvpNestle(archivo) {
  const tmp = Drive.Files.create({ name: 'tmp_pvp_' + archivo.getId(), mimeType: 'application/vnd.google-apps.spreadsheet' }, archivo.getBlob());
  try {
    const out = {}, t = v => String(v == null ? '' : v).trim();
    for (const hoja of SpreadsheetApp.openById(tmp.id).getSheets()) {
      const datos = hoja.getDataRange().getValues();
      const h = datos.findIndex(r => r.some(c => sinTildes(c) === 'sugerido') && r.some(c => sinTildes(c).indexOf('codigo sap') === 0));
      if (h < 0) continue;
      const cab = datos[h].map(sinTildes), col = n => cab.findIndex(c => c.indexOf(n) === 0);
      const i = { cod: col('codigo sap'), des: col('descripcion'), fmt: col('formato'), ean: col('codigo ean'), sug: col('sugerido'), ofe: col('oferta') };
      for (let k = h + 1; k < datos.length; k++) {
        const f = datos[k], cod = t(f[i.cod]).replace(/\D/g, ''), sug = pvpNumero(f[i.sug]);
        if (!/^\d{6,9}$/.test(cod) || !(sug > 0) || out[cod]) continue;
        const ofe = i.ofe >= 0 ? pvpNumero(f[i.ofe]) : null;
        out[cod] = { codigo: cod, ean: t(f[i.ean]).replace(/\D/g, ''), descripcion: t(f[i.des]), formato: t(f[i.fmt]), sugerido: sug, oferta: ofe > 0 ? ofe : null };
      }
    }
    return Object.keys(out).map(k => out[k]);
  } finally {
    DriveApp.getFileById(tmp.id).setTrashed(true);
  }
}

function instalarDisparadorPvpNestle() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarPvpNestle').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarPvpNestle').timeBased().everyDays(1).atHour(7).nearMinute(45).create();
  sincronizarPvpNestle();
}
