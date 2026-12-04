/**
 * Gestor de puntos de venta: copia todas las gestiones a una planilla de Drive (para analizar) y guarda las fotos del POP.
 * Va en el MISMO proyecto de Apps Script que objetivos-drive.gs (usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Planilla "Gestion de puntos de venta" con las hojas "Gestiones" (una fila por visita, con links a las fotos y videos de la situacion) y "Precios" (una fila por producto relevado);
 * las fotos quedan en la subcarpeta "Fotos POP". Corre cada hora y reescribe las hojas completas.
 */
const CARPETA_PDV_ID = '18Po034Znw7BKcnHdo5shG5XD0o7zAmtv';
const NOMBRE_PLANILLA_PDV = 'Gestion de puntos de venta';

function sincronizarPdv() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const rpc = (nombre, args) => {
    const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + nombre, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(args) });
    if (r.getResponseCode() >= 300) throw new Error(nombre + ': ' + r.getContentText());
    return JSON.parse(r.getContentText());
  };
  const gestiones = rpc('pdv_exportar', { token: token });
  const carpeta = DriveApp.getFolderById(CARPETA_PDV_ID);

  // subcarpeta de fotos y fotos ya guardadas
  let cf = carpeta.getFoldersByName('Fotos POP'); const fotos = cf.hasNext() ? cf.next() : carpeta.createFolder('Fotos POP');
  const guardadas = {}; const it = fotos.getFiles(); while (it.hasNext()) { const f = it.next(); guardadas[f.getName()] = f.getUrl(); }
  let cs = carpeta.getFoldersByName('Situacion PdV (fotos y videos)'); const sitCarpeta = cs.hasNext() ? cs.next() : carpeta.createFolder('Situacion PdV (fotos y videos)');
  const sitGuardadas = {}; const it2 = sitCarpeta.getFiles(); while (it2.hasNext()) { const f = it2.next(); sitGuardadas[f.getName()] = f.getUrl(); }
  const tz = 'America/Argentina/Buenos_Aires';
  const fmt = f => Utilities.formatDate(new Date(f), tz, 'yyyy-MM-dd HH:mm');
  const num = v => { const n = Number(String(v == null ? '' : v).replace(/\./g, '').replace(',', '.')); return isNaN(n) || v === '' ? String(v == null ? '' : v) : n; };

  const filasG = [], filasP = [];
  for (const g of gestiones) {
    let link = '';
    if (g.pop_foto) {
      const nombre = 'PdV ' + g.n + ' - ' + fmt(g.fecha).slice(0, 10) + ' - ' + String(g.pop_foto).slice(0, 8) + '.jpg';
      if (!guardadas[nombre]) {
        const b64 = rpc('pdv_foto_ext', { token: token, p_id: g.pop_foto });
        if (b64) guardadas[nombre] = fotos.createFile(Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', nombre)).getUrl();
      }
      link = guardadas[nombre] || '';
    }
    const links = [];
    for (const [k, m] of (g.media || []).entries()) {
      const ext = (String(m.ruta).split('.').pop() || 'jpg').toLowerCase();
      const nom = 'PdV ' + g.n + ' - ' + fmt(g.fecha).slice(0, 10) + ' - ' + String(g.id).slice(0, 8) + ' - ' + (k + 1) + (m.tipo === 'video' ? ' video' : ' foto') + '.' + ext;
      if (!sitGuardadas[nom]) {
        const r = UrlFetchApp.fetch(SUPABASE_URL + '/storage/v1/object/public/pdv-fotos/' + m.ruta, { muteHttpExceptions: true });
        if (r.getResponseCode() === 200) sitGuardadas[nom] = sitCarpeta.createFile(r.getBlob().setName(nom)).getUrl();
      }
      if (sitGuardadas[nom]) links.push(sitGuardadas[nom]);
    }
    const si = v => v == null ? '' : (v ? 'Si' : 'No');
    filasG.push([fmt(g.fecha), g.n, g.razon || '', g.canal || '', g.subcanal || '', [g.calle, g.localidad].filter(String).join(', '), g.categoria || '', g.supervisor || '',
      g.situacion || '', links.length, links.join(' | '), si(g.afiche_puerta), si(g.pop_liviano), si(g.pop_pesado), link, si(g.secundaria), si(g.primaria_ok), g.comentario || '', g.id]);
    const base = [fmt(g.fecha), g.n, g.razon || '', g.categoria || ''];
    for (const x of ((g.precios || {}).fijos || [])) filasP.push(base.concat([x.producto || '', x.detalle || '', num(x.precio), g.id, x.propio ? 'Propio' : 'Competencia', x.ref == null ? '' : x.ref, x.veredicto || '']));
    for (const x of ((g.precios || {}).otros || [])) filasP.push(base.concat([x.prod || '', x.marca || '', num(x.precio), g.id, 'Competencia', '', '']));
  }

  // planilla dentro de la carpeta
  let ss, fi = carpeta.getFilesByName(NOMBRE_PLANILLA_PDV);
  if (fi.hasNext()) ss = SpreadsheetApp.open(fi.next());
  else { ss = SpreadsheetApp.create(NOMBRE_PLANILLA_PDV); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
  const escribir = (hoja, cab, filas) => {
    let sh = ss.getSheetByName(hoja) || ss.insertSheet(hoja);
    sh.clear(); sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#e8eefc');
    if (filas.length) sh.getRange(2, 1, filas.length, cab.length).setValues(filas);
    sh.setFrozenRows(1); sh.autoResizeColumns(1, Math.min(cab.length, 12));
  };
  escribir('Gestiones', ['Fecha', 'N PdV', 'Razon social', 'Canal Chess', 'Subcanal Chess', 'Domicilio', 'Categoria', 'Supervisor', 'Situacion actual (nota)', 'Cant. fotos/videos situacion', 'Fotos/videos situacion', 'Afiche en puerta', 'POP liviano', 'POP pesado', 'Foto POP', 'Tiene secundaria', 'Esta en primaria', 'Comentario', 'ID gestion'], filasG);
  escribir('Precios', ['Fecha', 'N PdV', 'Razon social', 'Categoria', 'Producto', 'Marca / detalle', 'Precio', 'ID gestion', 'Tipo', 'Precio sugerido (lista Nestle)', 'Veredicto'], filasP);
  const extra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1'); if (extra && ss.getSheets().length > 1) ss.deleteSheet(extra);
  Logger.log('Gestiones: ' + filasG.length + ' · precios: ' + filasP.length + ' · ' + ss.getUrl());
}

// Programa la copia cada hora y la hace ahora mismo
function instalarDisparadorPdv() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarPdv').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarPdv').timeBased().everyHours(1).create();
  sincronizarPdv();
}
