/**
 * Rellena cc_historial con los Excel viejos "por_prioridad_...DD-MM-AAAA.xlsx" de la carpeta de cobranzas (los últimos 45 días),
 * así la comparación de ctas ctes contra la semana y el mes anterior aparece desde ya. Corre a mano (se puede repetir: no pisa días ya cargados).
 * Procesa hasta 12 archivos por corrida para no pasar el límite de tiempo: correr de nuevo hasta que diga "Listo".
 * Usa CARPETA_CUENTAS_ID y leerCuentas de cuentas-drive.gs, y SUPABASE_URL / las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.
 */
function rellenarHistorialCtasCtes() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const llamar = (fn, cuerpo) => UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(cuerpo) });
  const rf = llamar('cc_historial_fechas', { token: token });
  if (rf.getResponseCode() >= 300) throw new Error('cc_historial_fechas: ' + rf.getContentText());
  const ya = new Set(JSON.parse(rf.getContentText()));
  const desde = Utilities.formatDate(new Date(Date.now() - 45 * 86400000), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd');
  const porFecha = {};
  const it = DriveApp.getFolderById(CARPETA_CUENTAS_ID).getFiles();
  while (it.hasNext()) {
    const f = it.next(), m = /^por_prioridad.*?(\d{2})-(\d{2})-(\d{4}).*\.xlsx$/i.exec(f.getName());
    if (!m) continue;
    const fecha = m[3] + '-' + m[2] + '-' + m[1];
    if (fecha < desde || ya.has(fecha)) continue;
    if (!porFecha[fecha] || f.getLastUpdated() > porFecha[fecha].getLastUpdated()) porFecha[fecha] = f;
  }
  const pend = Object.keys(porFecha).sort().reverse();
  let hechos = 0;
  for (const fecha of pend.slice(0, 12)) {
    const filas = leerCuentas(porFecha[fecha]), por = {}, vistos = {};
    for (const x of filas) {
      if (x.id_vendedor == null || x.id_vendedor === 0) continue;
      const k = x.tipo + '|' + x.codigo; if (vistos[k]) continue; vistos[k] = 1;
      const a = por[x.id_vendedor] || (por[x.id_vendedor] = { v: x.id_vendedor, c: 0, p: 0, s: 0, e: 0 });
      a.c++; a.p += x.comprobantes || 0; a.s += x.saldo || 0; a.e += x.vencido || 0;
    }
    const r = llamar('cc_historial_importar', { token: token, p_fecha: fecha, p_filas: Object.values(por) });
    if (r.getResponseCode() >= 300) throw new Error('cc_historial_importar ' + fecha + ': ' + r.getContentText());
    Logger.log(fecha + ': ' + Object.keys(por).length + ' vendedores (' + porFecha[fecha].getName() + ')'); hechos++;
  }
  Logger.log(pend.length > hechos ? 'Faltan ' + (pend.length - hechos) + ' días: correr de nuevo.' : 'Listo.');
}
