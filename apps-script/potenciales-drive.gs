/**
 * Potenciales (Nestlé Fase 3): carga sola el Excel "Fase 3 - Fitnut" de Drive para la consulta "¿Es cliente?" de la app.
 * Va en el MISMO proyecto de Apps Script que objetivos-drive.gs (usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Corre una vez por día y solo sube si el archivo cambió.
 */
const ARCHIVO_POTENCIALES_ID = '1Ma1uR8cfYWXA-3xWH112AkObYFqTd6vm';

function sincronizarPotenciales() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const archivo = DriveApp.getFileById(ARCHIVO_POTENCIALES_ID);
  const huella = archivo.getId() + '|' + archivo.getLastUpdated().getTime();
  if (props.getProperty('POT_ULTIMO') === huella) { Logger.log('Sin cambios: ' + archivo.getName()); return; }
  const filas = leerPotenciales(archivo);
  if (!filas.length) throw new Error('El archivo no tiene comercios con ubicación.');
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/cargar_potenciales_ext', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave },
    payload: JSON.stringify({ token: token, filas: filas })
  });
  Logger.log('Respuesta ' + r.getResponseCode() + ': ' + r.getContentText() + ' (' + filas.length + ' filas)');
  if (r.getResponseCode() >= 300) throw new Error('No se pudieron guardar los potenciales: ' + r.getContentText());
  props.setProperty('POT_ULTIMO', huella);
}

function leerPotenciales(archivo) {
  const tmp = Drive.Files.create({ name: 'tmp_potenciales_' + archivo.getId(), mimeType: 'application/vnd.google-apps.spreadsheet' }, archivo.getBlob());
  try {
    const datos = SpreadsheetApp.openById(tmp.id).getSheets()[0].getDataRange().getValues();
    const h = datos.findIndex(r => r.some(c => sinTildes(c) === 'latitud') && r.some(c => sinTildes(c) === 'longitud'));
    if (h < 0) return [];
    const cab = datos[h].map(sinTildes), col = (n, fb) => { const k = cab.findIndex(c => c.indexOf(n) === 0); return k >= 0 ? k : fb; };
    const i = { id: col('id fase', 0), lat: col('latitud', 3), lng: col('longitud', 4), prop: col('propens', 5), can: col('canal', 7), sub: col('subcanal', 8),
      raz: col('razon', 9), fan: col('nombre de fant', 10), cuit: col('cuit', 11), dom: col('domicilio', 12), loc: col('localidad', 13) };
    const t = v => String(v == null ? '' : v).trim();
    const out = [];
    for (let k = h + 1; k < datos.length; k++) {
      const f = datos[k], lat = Number(f[i.lat]), lng = Number(f[i.lng]);
      if (!lat || !lng || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      out.push({ id: Number(f[i.id]) || k, lat: lat, lng: lng, razon: t(f[i.raz]), fantasia: t(f[i.fan]), cuit: t(f[i.cuit]).replace(/\D/g, ''),
        domicilio: t(f[i.dom]), localidad: t(f[i.loc]), canal: t(f[i.can]), subcanal: t(f[i.sub]), propension: t(f[i.prop]) });
    }
    return out;
  } finally {
    DriveApp.getFileById(tmp.id).setTrashed(true);
  }
}

// Programa la carga diaria (7:30) y carga el archivo ahora mismo
function instalarDisparadorPotenciales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarPotenciales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarPotenciales').timeBased().everyDays(1).atHour(7).nearMinute(30).create();
  sincronizarPotenciales();
}
