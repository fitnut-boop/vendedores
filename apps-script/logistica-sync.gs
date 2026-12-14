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

  // Lo que marcaron los repartidores en la app (hora de llegada, hora de salida y como pago), igual que la lupa de la app de logistica
  const det = {};
  try {
    const hd = { Authorization: 'Bearer ' + sesion.token }, norm = c => String(c || '').replace(/^0+/, '');
    const rr = JSON.parse(UrlFetchApp.fetch(LOGISTICA_URL + '/api/repartos', { muteHttpExceptions: true, headers: hd }).getContentText() || '{}');
    const fechaRep = f => { const m = String(f || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) return String(f || ''); const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1] + 1)); while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
    const reps = (rr.repartos || []).filter(x => x.datos && x.datos.reparto && !x.datos.precarga && fechaRep(x.datos.fecha) >= desde).map(x => ({ clave: x.clave, reparto: norm(x.datos.reparto), clientes: x.datos.clientes || [] }));
    const ENT = {};
    for (let i = 0; i < reps.length; i += 30) {
      const ch = reps.slice(i, i + 30).map(r => r.clave);
      const e = JSON.parse(UrlFetchApp.fetch(LOGISTICA_URL + '/api/entregas?claves=' + encodeURIComponent(ch.join(',')), { muteHttpExceptions: true, headers: hd }).getContentText() || '{}');
      Object.assign(ENT, e.porClave || {});
    }
    j.pedidos.forEach(p => {
      const r = reps.find(x => x.reparto === String(p.planilla || '')); if (!r) return;
      const E = ENT[r.clave] || {}, k = Object.keys(E).find(c => norm(c) === norm(p.cod)), d = k ? E[k] : null;
      if (d && (d.pago || d.llegada || d.salida || d.resultado)) {
        det[p.pedido] = { pago: d.pago || null, llegada: d.llegada || null, salida: d.salida || null, resultado: d.resultado || null, motivo: d.motivo || null, comentario: d.comentario || null,
          montoRechazado: d.montoRechazado || 0, montoFinal: d.montoFinal != null ? d.montoFinal : null };
        // El rechazo lo marca el repartidor en el momento; la nota de credito llega recien con la liquidacion (4to dia). Igual que la app de logistica: manda lo que marco el repartidor.
        // Un "parcial" en el que no se rechazo ningun producto cuenta como entregado; si se rechazaron todos, como total (igual que la app de logistica)
        let est = d.resultado;
        if (d.resultado === 'parcial') {
          const cli = (r.clientes || []).find(x => norm(x.cod) === norm(p.cod)), comps = (cli && cli.comprobantes) || [];
          const ki = comps.findIndex(k => String(k.nro || '').endsWith(p.factura)), comp = ki >= 0 ? comps[ki] : null;
          if (comp && (comp.items || []).length) {
            const its = comp.items.map((it, ii) => { const q = (d.rechazos || {})[ki + '-' + ii] || {}; return { b: it.b || 0, u: it.u || 0, rb: q.b || 0, ru: q.u || 0 }; });
            const rech = its.filter(i => i.rb || i.ru), todo = rech.length === its.length && rech.every(i => i.rb >= i.b && i.ru >= i.u);
            est = !rech.length ? 'entregado' : todo ? 'total' : 'parcial';
          }
        }
        if (est === 'total' || est === 'parcial') {
          p.estado = est;
          if (!p.detalle && d.motivo) p.detalle = String(d.motivo) + (d.comentario ? ' · ' + d.comentario : '');
          if (!(Number(p.nc) > 0)) p.nc = est === 'total' ? (Number(p.importe) || 0) : (Number(d.montoRechazado) || 0);
        }
      }
    });
    Logger.log('Entregas con detalle de la app: ' + Object.keys(det).length + ' de ' + j.pedidos.length);
  } catch (e) { Logger.log('Detalle de entregas: ' + e); }

  const filas = j.pedidos.map(p => ({ pedido: p.pedido || '', dia: p.dia, cod: p.cod || '', cliente: p.cliente || '', vendedor: p.vendedor || '', transportista: p.transportista || '',
    factura: p.factura || '', importe: p.importe, pago: p.pago || '', estado: p.estado || '', detalle: p.detalle || '', cargado: p.cargado || null,
    tarde: !!(p.horario && p.horario.tarde), nc: Number(p.nc) || 0, raw: Object.assign({}, p, { det: det[p.pedido] || null }) }));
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

// Programa la copia una vez por dia, a las 7:30 (antes de la matinal), y la hace ahora mismo
function instalarDisparadorLogistica() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarLogistica').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarLogistica').timeBased().everyDays(1).atHour(7).nearMinute(30).inTimezone('America/Argentina/Buenos_Aires').create();
  sincronizarLogistica();
}
