/**
 * Copia el seguimiento de pedidos de la app de logistica (ruteando.advantageconsultora.com) a Supabase,
 * para que la matinal muestre entregados / no entregados sin que nadie ponga usuario y clave.
 * Va en el MISMO proyecto de Apps Script (usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS).
 * Propiedades nuevas (Configuracion del proyecto > Propiedades del script): LOGISTICA_USUARIO y LOGISTICA_CLAVE
 * (el usuario compartido de vendedores de la app de logistica).
 */
const LOGISTICA_URL = 'https://ruteando.advantageconsultora.com';

function sincronizarLogistica() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  const usuario = props.getProperty('LOGISTICA_USUARIO'), pass = props.getProperty('LOGISTICA_CLAVE');
  if (!clave || !token || !usuario || !pass) throw new Error('Faltan propiedades: SUPABASE_ANON_KEY, TOKEN_OBJETIVOS, LOGISTICA_USUARIO, LOGISTICA_CLAVE.');
  const tz = 'America/Argentina/Buenos_Aires', dia = (d) => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const hoy = new Date(), desde = dia(new Date(hoy.getTime() - 40 * 86400000)), hasta = dia(new Date(hoy.getTime() + 20 * 86400000));

  const lg = UrlFetchApp.fetch(LOGISTICA_URL + '/api/app?accion=login', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ usuario: usuario, clave: pass }) });
  const sesion = JSON.parse(lg.getContentText() || '{}');
  if (!sesion.ok || !sesion.token) throw new Error('Login en la app de logistica: ' + (sesion.error || lg.getResponseCode()));

  const r = UrlFetchApp.fetch(LOGISTICA_URL + '/api/app?accion=seguimiento&desde=' + desde + '&hasta=' + hasta, { muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + sesion.token } });
  const j = JSON.parse(r.getContentText() || '{}');
  if (!j.ok || !Array.isArray(j.pedidos)) throw new Error('Seguimiento: ' + (j.error || r.getResponseCode()));

  const filas = j.pedidos.map(p => ({ pedido: p.pedido || '', dia: p.dia, cod: p.cod || '', cliente: p.cliente || '', vendedor: p.vendedor || '', transportista: p.transportista || '',
    factura: p.factura || '', importe: p.importe, pago: p.pago || '', estado: p.estado || '', detalle: p.detalle || '', cargado: p.cargado || null,
    tarde: !!(p.horario && p.horario.tarde), nc: Number(p.nc) || 0, raw: p }));
  const g = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/logistica_importar', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token, filas: filas, p_desde: desde, p_hasta: hasta }) });
  if (g.getResponseCode() >= 300) throw new Error('logistica_importar: ' + g.getContentText());
  Logger.log('Pedidos de logistica copiados: ' + g.getContentText() + ' (' + desde + ' a ' + hasta + ')');

  // Stock actual con lotes y vencimientos
  const st = UrlFetchApp.fetch(LOGISTICA_URL + '/api/app?accion=stock', { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + sesion.token } });
  const js = JSON.parse(st.getContentText() || '{}');
  if (js.ok && Array.isArray(js.articulos) && js.articulos.length) {
    const fv = v => { const m = String(v || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
    const fs = js.articulos.map(a => ({ cod: a.cod, descripcion: a.desc || '', uxb: a.uxb || 1, prov: a.prov || '', b: a.b || 0, u: a.u || 0,
      lotes: (a.lotes || []).map(l => ({ vto: fv(l.vto), b: l.b || 0, u: l.u || 0 })) }));
    const g2 = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/logistica_stock_importar', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify({ token: token, filas: fs }) });
    if (g2.getResponseCode() >= 300) throw new Error('logistica_stock_importar: ' + g2.getContentText());
    Logger.log('Stock copiado: ' + g2.getContentText() + ' articulos');
  }
}

// Programa la copia cada 30 minutos y la hace ahora mismo
function instalarDisparadorLogistica() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarLogistica').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarLogistica').timeBased().everyMinutes(30).create();
  sincronizarLogistica();
}
