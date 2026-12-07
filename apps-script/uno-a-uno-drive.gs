/**
 * Reuniones 1 a 1 (supervisor con cada vendedor): respaldo PRIVADO en Drive.
 * Va en el MISMO proyecto de Apps Script. Crea la carpeta "Reuniones 1 a 1" y adentro la planilla "Reuniones 1 a 1"
 * (queda privada: solo la ve quien corre el script, no se comparte con nadie). Hojas: Reuniones, Comentarios, Cuentas sugeridas, Resumen.
 */
const NOMBRE_CARPETA_UNO = 'Reuniones 1 a 1';
const NOMBRE_PLANILLA_UNO = 'Reuniones 1 a 1';

function sincronizarUnoAUno() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/matinales_exportar', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token }) });
  if (r.getResponseCode() >= 300) throw new Error('matinales_exportar: ' + r.getContentText());
  const reuniones = JSON.parse(r.getContentText()).filter(m => m.tipo === 'uno_a_uno');
  const tz = 'America/Argentina/Buenos_Aires';
  const fh = f => (f ? Utilities.formatDate(new Date(f), tz, 'yyyy-MM-dd HH:mm') : '');
  const EST = { borrador: 'Borrador', activa: 'Activa', cerrada: 'Cerrada' };
  const TEMA = { avance: 'Avance general', categorias: 'Categorias de productos', cuentas: 'Cuentas corrientes', perdidos: 'Clientes perdidos', frecuencia: 'Frecuencia y eficiencia', rechazos: 'Rechazos y pedidos con problemas', compromisos: 'Compromisos de venta diaria', preguntas: 'Preguntas y como ayudar', acuerdos: 'Acuerdos', bees: 'Archivos de Bees' };
  const num = v => (v === null || v === undefined || v === '' ? '' : Number(v));

  const H = { reu: [], com: [], cta: [], res: [] };
  for (const m of reuniones) {
    const vend = m.vendedor_1a1 || ('Vendedor ' + m.id_vendedor);
    const base = [m.fecha, vend];
    const u = (m.snapshot || {}).uno || null;
    const comp = (u && u.compromisos) || [];
    const cumplio = comp.filter(c => Number(c.vendido) >= Number(c.compromiso)).length;
    const cs = u && u.cuentas, fr = u && u.frecuencia;
    H.reu.push(base.concat([EST[m.estado] || m.estado, fh(m.creada_en), fh(m.activada_en), fh(m.snapshot_en), (m.notas || []).length, (m.archivos || []).length]));
    (m.notas || []).forEach(n => H.com.push(base.concat([TEMA[n.tema] || n.tema || '', n.texto, n.resuelta ? 'Si' : 'No', n.usuario || '', fh(n.fecha)])));
    if (cs) (cs.sugeridas || []).forEach((x, i) => H.cta.push(base.concat([i + 1, x.cliente, num(x.saldo), num(x.vencido), num(x.antiguedad), num(x.puntaje)])));
    if (u) H.res.push(base.concat([
      comp.length, cumplio,
      cs ? num(cs.vencido) : '', cs ? num(cs.clientes) : '',
      u.perdidos ? num(u.perdidos.total) : '',
      fr && fr.actual ? num(fr.actual.prom) : '', fr && fr.anterior ? num(fr.anterior.prom) : '',
      u.rechazos ? (u.rechazos.detalle || []).length : '']));
  }

  let carpeta; const cf = DriveApp.getFoldersByName(NOMBRE_CARPETA_UNO);
  carpeta = cf.hasNext() ? cf.next() : DriveApp.createFolder(NOMBRE_CARPETA_UNO);
  let ss; const fi = carpeta.getFilesByName(NOMBRE_PLANILLA_UNO);
  if (fi.hasNext()) ss = SpreadsheetApp.open(fi.next());
  else { ss = SpreadsheetApp.create(NOMBRE_PLANILLA_UNO); DriveApp.getFileById(ss.getId()).moveTo(carpeta); }
  const escribir = (hoja, cab, filas) => {
    const sh = ss.getSheetByName(hoja) || ss.insertSheet(hoja);
    sh.clear(); sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold').setBackground('#e8eefc');
    if (filas.length) sh.getRange(2, 1, filas.length, cab.length).setValues(filas);
    sh.setFrozenRows(1); sh.autoResizeColumns(1, Math.min(cab.length, 10));
  };
  const B = ['Fecha reunion', 'Vendedor'];
  escribir('Reuniones', B.concat(['Estado', 'Creada', 'Activada', 'Datos guardados', 'Comentarios', 'Archivos']), H.reu);
  escribir('Comentarios', B.concat(['Tema', 'Comentario', 'Resuelto', 'Quien anoto', 'Cuando']), H.com);
  escribir('Cuentas sugeridas', B.concat(['Orden', 'Cliente', 'Saldo', 'Vencido', 'Antiguedad (dias)', 'Puntaje (35% tiempo + 65% monto)']), H.cta);
  escribir('Resumen', B.concat(['Dias con compromiso', 'Dias que cumplio', 'Deuda vencida', 'Clientes con deuda vencida', 'Clientes perdidos', 'Frecuencia promedio (mes)', 'Frecuencia promedio (mes anterior)', 'Pedidos con problemas']), H.res);
  const extra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1'); if (extra && ss.getSheets().length > 1) ss.deleteSheet(extra);
  Logger.log('1 a 1: ' + H.reu.length + ' | comentarios: ' + H.com.length + ' | ' + ss.getUrl());
}

// Programa la copia cada hora y la hace ahora mismo
function instalarDisparadorUnoAUno() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarUnoAUno').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarUnoAUno').timeBased().everyHours(1).create();
  sincronizarUnoAUno();
}
