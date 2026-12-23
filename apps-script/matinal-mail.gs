/**
 * Al cerrar una matinal manda un mail por persona: cada area recibe solo los comentarios que le tocan y Mati (Comercial)
 * recibe todo: primero lo de su area y despues lo que tiene que resolver con las otras areas.
 * Los 1 a 1 son privados: no se reparten por area, el mail va solo a quien cerro la reunion.
 * Corre cada 10 minutos: busca matinales cerradas sin mail enviado (matinal_mails_pendientes) y las marca como enviadas.
 * Usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS. Los mails de cada area se cargan en la tabla matinal_areas.
 */
function enviarMailsMatinales() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  try { enviarMailVirtual(); } catch (e) { Logger.log('Compromisos de la virtual: ' + e); }   // a las 9:00, compromisos de la matinal virtual -> Mati (mismo disparador)
  try { enviarMailsSegmentos(); } catch (e) { Logger.log('Segmentos: ' + e); }   // revision de segmentos de clientes (mismo disparador)
  try { enviarMailsCtasCtes(); } catch (e) { Logger.log('Ctas ctes: ' + e); }   // cambios en la gestion de cuentas corrientes -> Administracion (mismo disparador)
  const llamar = (fn, cuerpo) => UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(cuerpo) });
  const r = llamar('matinal_mails_pendientes', { token: token });
  if (r.getResponseCode() >= 300) throw new Error('matinal_mails_pendientes: ' + r.getContentText());
  const TEMA = { avance: 'Avance de objetivos', reconocimientos: 'Reconocimientos', pedidos: 'Pedidos cargados', entregas: 'Entregados y no entregados', ruta: 'Ruta del dia', ejecucion: 'Ejecucion', stock: 'Stock', altas: 'Analisis de altas', concursos: 'Concursos', bees: 'Archivos de Bees', nuevos: 'Nuevos productos', categorias: 'Categorias de productos', cuentas: 'Cuentas corrientes', perdidos: 'Clientes perdidos', frecuencia: 'Frecuencia y eficiencia', rechazos: 'Rechazos y pedidos con problemas', compromisos: 'Compromisos de venta diaria', preguntas: 'Preguntas y como ayudar', acuerdos: 'Acuerdos' };
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fechaLarga = f => Utilities.formatDate(new Date(f + 'T12:00:00'), 'America/Argentina/Buenos_Aires', 'dd/MM/yyyy');
  const marco = (titulo, cuerpo, pie) => '<div style="font-family:Arial,sans-serif;color:#0f172a"><h2 style="color:#0b2a6b">' + titulo + '</h2>' + cuerpo + '<p style="color:#64748b;font-size:12px">' + pie + '</p></div>';
  for (const m of JSON.parse(r.getContentText())) {
    const notas = m.notas || [], areas = m.areas || [];
    const tipo = m.tipo === 'matinal' ? 'Matinal' : m.tipo === 'uno_a_uno' ? '1 a 1 con ' + (m.vendedor_1a1 || 'vendedor') : 'Vespertina';
    const nom = a => a.nombre + ' (' + a.persona + ')';
    const porClave = {}; areas.forEach(a => { porClave[a.clave] = a; });
    const fila = (n, conAreas) => '<li><b>' + esc(TEMA[n.tema] || n.tema || 'General') + '</b>' + (n.vendedor && n.vendedor !== 'General' ? ' · ' + esc(n.vendedor) : '') + ': ' + esc(n.texto)
      + (conAreas && (n.areas || []).length > 1 ? ' <span style="color:#64748b">(lo ven: ' + n.areas.map(k => esc(porClave[k] ? porClave[k].persona : k)).join(' y ') + ')</span>' : '') + (n.resuelta ? ' <span style="color:#047857">✔ resuelto</span>' : '') + '</li>';
    const asunto = (n) => tipo + ' ' + fechaLarga(m.fecha) + ': ' + n + ' pendiente' + (n === 1 ? '' : 's');
    const marcarEnviado = () => { const k = llamar('matinal_mail_marcar', { token: token, p_id: m.id }); if (k.getResponseCode() >= 300) throw new Error('matinal_mail_marcar: ' + k.getContentText()); };

    // 1 a 1: privado, sin reparto por area
    if (m.tipo === 'uno_a_uno') {
      if (!m.email) { Logger.log('1 a 1 ' + m.fecha + ': no se encontro el mail de quien lo cerro'); continue; }
      const pend = notas.filter(n => !n.resuelta), listo = notas.filter(n => n.resuelta);
      let cuerpo = !notas.length ? '<p>No anotaste nada en esta reunion.</p>' : '<h3>Para resolver (' + pend.length + ')</h3>' + (pend.length ? '<ul>' + pend.map(n => fila(n, false)).join('') + '</ul>' : '<p>Nada pendiente.</p>') + (listo.length ? '<h3>Ya resueltos (' + listo.length + ')</h3><ul>' + listo.map(n => fila(n, false)).join('') + '</ul>' : '');
      MailApp.sendEmail({ to: m.email, subject: asunto(pend.length) + ' para resolver', htmlBody: marco(tipo + ' del ' + fechaLarga(m.fecha), cuerpo, 'Todo queda guardado en la app y en la planilla privada "Reuniones 1 a 1" de Drive.') });
      marcarEnviado(); Logger.log('Mail enviado: ' + tipo + ' ' + m.fecha); continue;
    }

    // Un mail por persona. Cada area recibe lo suyo (solo pendientes); Mati (Comercial) recibe primero lo de su area
    // y despues lo que tiene que resolver con las otras areas, para que quede toda la informacion.
    const lista = (ns, conAreas) => '<ul>' + ns.map(n => fila(n, conAreas)).join('') + '</ul>';
    const tiene = (n, k) => (n.areas || []).indexOf(k) >= 0;
    const enviados = [], sinMail = [];
    for (const a of areas) {
      if (!a.email) { if (notas.some(n => tiene(n, a.clave) && !n.resuelta)) sinMail.push(nom(a)); continue; }
      let cuerpo, cuantos;
      if (a.clave === 'comercial') {
        const mias = notas.filter(n => tiene(n, 'comercial'));
        const libres = notas.filter(n => !(n.areas || []).length);
        const otras = areas.filter(x => x.clave !== 'comercial').map(x => ({ a: x, l: notas.filter(n => tiene(n, x.clave) && !tiene(n, 'comercial')) })).filter(x => x.l.length);
        cuantos = notas.filter(n => !n.resuelta).length;
        if (!notas.length) cuerpo = '<p>No se anoto nada en esta reunion.</p>';
        else {
          cuerpo = '<p>Hola ' + esc(a.persona) + ', esta es toda la informacion de la reunion. Primero lo de tu area y despues lo que tenes que resolver con las otras areas (cada una recibio por separado lo suyo).</p>';
          cuerpo += '<h3 style="color:#0b2a6b">Tus comentarios · ' + esc(nom(a)) + ' (' + mias.length + ')</h3>' + (mias.length ? lista(mias, true) : '<p>No hubo comentarios para tu area.</p>');
          cuerpo += '<h3 style="color:#0b2a6b">Para resolver con otras areas</h3>';
          if (!otras.length && !libres.length) cuerpo += '<p>Nada para resolver con otras areas.</p>';
          for (const x of otras) cuerpo += '<h4 style="margin:12px 0 4px">' + esc(nom(x.a)) + ' (' + x.l.length + ')</h4>' + lista(x.l, true);
          if (libres.length) cuerpo += '<h4 style="margin:12px 0 4px">Sin area asignada (' + libres.length + ')</h4>' + lista(libres, false);
        }
        MailApp.sendEmail({ to: a.email, subject: asunto(cuantos) + ' (resumen completo)', htmlBody: marco(tipo + ' del ' + fechaLarga(m.fecha), cuerpo, 'Todo queda guardado en la app y en la planilla de matinales de Drive.') });
      } else {
        const suyas = notas.filter(n => tiene(n, a.clave) && !n.resuelta);
        if (!suyas.length) continue;
        cuerpo = '<p>Hola ' + esc(a.persona) + ', en la ' + tipo.toLowerCase() + ' quedaron estos temas para hablar con vos (' + esc(a.nombre) + '):</p>' + lista(suyas, true);
        MailApp.sendEmail({ to: a.email, subject: tipo + ' ' + fechaLarga(m.fecha) + ': ' + suyas.length + ' tema' + (suyas.length === 1 ? '' : 's') + ' para ' + a.persona, htmlBody: marco(tipo + ' del ' + fechaLarga(m.fecha), cuerpo, 'Enviado automaticamente al cerrar la reunion.') });
      }
      enviados.push(a.persona);
    }
    // Si Comercial no tiene mail cargado, el resumen va a quien cerro la reunion para que no se pierda
    if (!enviados.length || !areas.some(a => a.clave === 'comercial' && a.email)) {
      if (m.email) MailApp.sendEmail({ to: m.email, subject: asunto(notas.filter(n => !n.resuelta).length), htmlBody: marco(tipo + ' del ' + fechaLarga(m.fecha), notas.length ? lista(notas, true) : '<p>No se anoto nada en esta reunion.</p>', 'Falta cargar el mail de Comercial en la tabla matinal_areas.') });
    }
    marcarEnviado();
    Logger.log('Mail enviado: ' + tipo + ' ' + m.fecha + ' (' + notas.length + ' notas) a ' + (enviados.join(', ') || 'nadie') + (sinMail.length ? ' · sin mail: ' + sinMail.join(', ') : ''));
  }
}

function instalarDisparadorMailsMatinales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'enviarMailsMatinales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarMailsMatinales').timeBased().everyMinutes(10).create();
}

/**
 * Revision de segmentos de clientes: cuando un vendedor guarda su revision semanal, los clientes que hay que cambiar de segmento
 * le llegan por mail a Administracion y a Comercial (los destinos salen de matinal_areas). Se llama desde enviarMailsMatinales.
 */
function enviarMailsSegmentos() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) return;
  const llamar = (fn, cuerpo) => UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(cuerpo) });
  const r = llamar('segmento_mails_pendientes', { token: token });
  if (r.getResponseCode() >= 300) throw new Error('segmento_mails_pendientes: ' + r.getContentText());
  const d = JSON.parse(r.getContentText()), destinos = d.destinos || [];
  if (!destinos.length) return;
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const NOM = {};   // los segmentos ya vienen con su nombre (Kiosco / Almacen / Autoservicio)
  const fecha = f => Utilities.formatDate(new Date(f + 'T12:00:00'), 'America/Argentina/Buenos_Aires', 'dd/MM/yyyy');
  for (const g of (d.revisiones || [])) {
    const filas = g.clientes.map(c => '<tr><td style="padding:4px 10px;border-bottom:1px solid #e2e8f0">' + esc(c.id_cliente) + '</td><td style="padding:4px 10px;border-bottom:1px solid #e2e8f0">' + esc(c.cliente)
      + '</td><td style="padding:4px 10px;border-bottom:1px solid #e2e8f0">' + esc(NOM[c.actual] || c.actual) + '</td><td style="padding:4px 10px;border-bottom:1px solid #e2e8f0"><b>' + esc(NOM[c.correcto] || c.correcto) + '</b></td></tr>').join('');
    const html = '<div style="font-family:Arial,sans-serif;color:#0f172a"><h2 style="color:#0b2a6b">Cambios de segmento · ' + esc(g.vendedor) + '</h2>'
      + '<p>' + esc(g.vendedor) + ' revisó los clientes de su semana (' + g.revisados + ' revisados, semana del ' + fecha(g.ciclo) + ') y pide cambiar el segmento de estos ' + g.clientes.length + ':</p>'
      + '<table style="border-collapse:collapse;font-size:14px"><tr style="background:#eef2fb"><th align="left" style="padding:4px 10px">N°</th><th align="left" style="padding:4px 10px">Cliente</th><th align="left" style="padding:4px 10px">Segmento actual</th><th align="left" style="padding:4px 10px">Segmento correcto</th></tr>' + filas + '</table>'
      + '<p style="color:#64748b;font-size:12px">Para Administración y Comercial: hacer el cambio en Chess.</p></div>';
    MailApp.sendEmail({ to: destinos.join(','), subject: 'Cambios de segmento: ' + g.clientes.length + ' cliente' + (g.clientes.length === 1 ? '' : 's') + ' de ' + g.vendedor, htmlBody: html });
    const k = llamar('segmento_mail_marcar', { token: token, p_vendedor: g.id_vendedor, p_ciclo: g.ciclo });
    if (k.getResponseCode() >= 300) throw new Error('segmento_mail_marcar: ' + k.getContentText());
    Logger.log('Mail de segmentos: ' + g.vendedor + ' (' + g.clientes.length + ')');
  }
}

/**
 * Ctas ctes: cada vez que un vendedor (o Mati) carga o modifica la gestion de una cuenta (estado, fecha de pago, comentario),
 * le llega a Administracion y Cobranzas (Vico) un mail con lo cargado. Se llama desde enviarMailsMatinales.
 */
function enviarMailsCtasCtes() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) return;
  const llamar = (fn, cuerpo) => UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(cuerpo) });
  const r = llamar('cc_mails_pendientes', { token: token });
  if (r.getResponseCode() >= 300) throw new Error('cc_mails_pendientes: ' + r.getContentText());
  const d = JSON.parse(r.getContentText()), destinos = d.destinos || [], cambios = d.cambios || [];
  if (!destinos.length || !cambios.length) return;
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const EST = { vendedor: 'Lo gestiona el vendedor', mati: 'Necesita ayuda de Mati', gon: 'Hablar con Gon' };
  const fe = f => f ? Utilities.formatDate(new Date(f + 'T12:00:00'), 'America/Argentina/Buenos_Aires', 'dd/MM/yyyy') : '—';
  const td = 'padding:5px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top';
  const filas = cambios.map(c => '<tr><td style="' + td + '">' + esc(c.vendedor || '') + '</td><td style="' + td + '">' + esc(c.codigo) + ' · ' + esc(c.cliente || '') + '</td>'
    + '<td style="' + td + '"><b>' + esc(EST[c.estado] || c.estado) + '</b>' + (c.estado_antes && c.estado_antes !== c.estado ? '<br><small style="color:#64748b">antes: ' + esc(EST[c.estado_antes] || c.estado_antes) + '</small>' : '') + '</td>'
    + '<td style="' + td + '">' + fe(c.compromiso) + '</td><td style="' + td + '">' + esc(c.nota || '—') + '</td>'
    + '<td style="' + td + ';color:#64748b">' + esc(c.por || '') + '<br><small>' + Utilities.formatDate(new Date(c.creado), 'America/Argentina/Buenos_Aires', 'dd/MM HH:mm') + '</small></td></tr>').join('');
  const html = '<div style="font-family:Arial,sans-serif;color:#0f172a"><h2 style="color:#0b2a6b">Cuentas corrientes · ' + cambios.length + (cambios.length === 1 ? ' cambio' : ' cambios') + ' en la gestión</h2>'
    + '<p>Esto es lo que cargaron o modificaron los vendedores en las cuentas corrientes, para que veas qué hacer:</p>'
    + '<table style="border-collapse:collapse;font-size:14px"><tr style="background:#eef2fb"><th align="left" style="padding:5px 10px">Vendedor</th><th align="left" style="padding:5px 10px">Cliente</th><th align="left" style="padding:5px 10px">Gestión</th><th align="left" style="padding:5px 10px">Cliente pagará el</th><th align="left" style="padding:5px 10px">Comentario</th><th align="left" style="padding:5px 10px">Cargó</th></tr>' + filas + '</table>'
    + '<p style="color:#64748b;font-size:12px">Todo queda guardado en la app (Matinal › Ctas ctes).</p></div>';
  MailApp.sendEmail({ to: destinos.join(','), subject: 'Ctas ctes: ' + cambios.length + (cambios.length === 1 ? ' cambio' : ' cambios') + ' en la gestión de cuentas', htmlBody: html });
  const k = llamar('cc_mail_marcar', { token: token, p_ids: cambios.map(c => c.id) });
  if (k.getResponseCode() >= 300) throw new Error('cc_mail_marcar: ' + k.getContentText());
  Logger.log('Mail de ctas ctes: ' + cambios.length + ' cambio(s)');
}

/**
 * Al cerrar la matinal virtual (9:00), Mati recibe a que se comprometio cada vendedor y quien no cargo. La base decide si corresponde
 * (solo ese dia, de 9:00 a 12:00 y una vez). Se llama desde enviarMailsMatinales.
 */
function enviarMailVirtual() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) return;
  const llamar = (fn, cuerpo) => UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(cuerpo) });
  const r = llamar('virtual_mail_pendiente', { token: token });
  if (r.getResponseCode() >= 300) throw new Error('virtual_mail_pendiente: ' + r.getContentText());
  const d = JSON.parse(r.getContentText() || 'null');
  if (!d || !d.email || !d.filas.length) { Logger.log('Compromisos de la virtual: nada para mandar'); return; }
  const m = mailVirtual(d);
  // Se marca antes de mandar: si algo falla despues, no se repite cada 10 minutos
  const k = llamar('virtual_mail_marcar', { token: token, p_id: d.id });
  if (k.getResponseCode() >= 300) throw new Error('virtual_mail_marcar: ' + k.getContentText());
  MailApp.sendEmail({ to: d.email, subject: m.asunto, htmlBody: m.html });
  Logger.log('Mail de compromisos de la virtual ' + d.fecha);
}

function mailVirtual(d) {
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const num = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fecha = d.fecha.split('-').reverse().join('/');
  const si = d.filas.filter(f => f.kg != null), no = d.filas.filter(f => f.kg == null);
  const td = (t, der) => '<td style="padding:7px 12px;border-bottom:1px solid #e2e8f0' + (der ? ';text-align:right' : '') + '">' + t + '</td>';
  const th = (t, der) => '<th style="padding:7px 12px;text-align:' + (der ? 'right' : 'left') + '">' + t + '</th>';
  const suma = c => si.reduce((s, f) => s + (Number(f[c]) || 0), 0);
  const tabla = !si.length ? '<p>Nadie cargó su compromiso.</p>'
    : '<table style="border-collapse:collapse;font-size:14px"><tr style="background:#eef2fb">' + th('Vendedor') + th('Kilos', 1) + th('Clientes con compra', 1) + th('Kilos por día que pide el objetivo', 1) + th('Hora') + '</tr>'
      + si.map(f => '<tr>' + td('<b>' + esc(f.nombre) + '</b>') + td(num(f.kg) + ' kg', 1) + td(f.clientes == null ? '—' : num(f.clientes), 1) + td(f.kg_requerido == null ? '—' : num(f.kg_requerido) + ' kg', 1) + td(esc(f.hora)) + '</tr>').join('')
      + (si.length > 1 ? '<tr style="background:#eef2fb;font-weight:bold">' + td('Total') + td(num(suma('kg')) + ' kg', 1) + td(num(suma('clientes')), 1) + td('', 1) + td('') + '</tr>' : '') + '</table>';
  const faltan = no.length ? '<h3 style="color:#b91c1c;margin-bottom:4px">Faltó cargar (' + no.length + ')</h3><ul>' + no.map(f => '<li>' + esc(f.nombre) + '</li>').join('') + '</ul>' : '<p style="color:#047857"><b>Cargaron todos.</b></p>';
  return { asunto: 'Compromisos ' + fecha + ': cargaron ' + si.length + ' de ' + d.filas.length + (no.length ? ' · faltó ' + no.map(f => f.nombre).join(', ') : ''),
    html: '<div style="font-family:Arial,sans-serif;color:#0f172a"><h2 style="color:#0b2a6b">Compromisos de la matinal virtual del ' + fecha + '</h2>' + faltan + '<h3 style="color:#0b2a6b;margin-bottom:6px">A qué se comprometió cada uno</h3>' + tabla
      + '<p style="color:#64748b;font-size:12px">La carga cerró a las 9:00. Si hay que agregar o corregir un compromiso, podés hacerlo vos en la app: Matinal › la virtual de hoy › Compromiso › Editar compromisos.</p></div>' };
}
