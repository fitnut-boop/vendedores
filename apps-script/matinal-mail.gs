/**
 * Al cerrar una matinal, le manda por mail a quien la cerró la lista de comentarios y pendientes para resolver.
 * Corre cada 10 minutos: busca matinales cerradas sin mail enviado (matinal_mails_pendientes) y las marca como enviadas.
 * Usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.
 */
function enviarMailsMatinales() {
  const props = PropertiesService.getScriptProperties();
  const clave = props.getProperty('SUPABASE_ANON_KEY'), token = props.getProperty('TOKEN_OBJETIVOS');
  if (!clave || !token) throw new Error('Faltan las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS.');
  const llamar = (fn, cuerpo) => UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: clave, Authorization: 'Bearer ' + clave }, payload: JSON.stringify(cuerpo) });
  const r = llamar('matinal_mails_pendientes', { token: token });
  if (r.getResponseCode() >= 300) throw new Error('matinal_mails_pendientes: ' + r.getContentText());
  const TEMA = { avance: 'Avance de objetivos', reconocimientos: 'Reconocimientos', pedidos: 'Pedidos cargados', entregas: 'Entregados y no entregados', ruta: 'Ruta del dia', ejecucion: 'Ejecucion', stock: 'Stock', altas: 'Analisis de altas', concursos: 'Concursos', bees: 'Archivos de Bees', nuevos: 'Nuevos productos', categorias: 'Categorias de productos', cuentas: 'Cuentas corrientes', perdidos: 'Clientes perdidos', frecuencia: 'Frecuencia y eficiencia', rechazos: 'Rechazos y pedidos con problemas', compromisos: 'Compromisos de venta diaria', preguntas: 'Preguntas y como ayudar', acuerdos: 'Acuerdos' };
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fechaLarga = f => Utilities.formatDate(new Date(f + 'T12:00:00'), 'America/Argentina/Buenos_Aires', 'dd/MM/yyyy');
  for (const m of JSON.parse(r.getContentText())) {
    if (!m.email) { Logger.log('Matinal ' + m.fecha + ': no se encontro el mail de quien la cerro'); continue; }
    const notas = m.notas || [];
    const tipo = m.tipo === 'matinal' ? 'Matinal' : m.tipo === 'uno_a_uno' ? '1 a 1 con ' + (m.vendedor_1a1 || 'vendedor') : 'Vespertina';
    const pend = notas.filter(n => !n.resuelta), listo = notas.filter(n => n.resuelta);
    const fila = n => '<li><b>' + esc(TEMA[n.tema] || n.tema || 'General') + '</b>' + (n.vendedor && n.vendedor !== 'General' ? ' · ' + esc(n.vendedor) : '') + ': ' + esc(n.texto) + '</li>';
    let html = '<div style="font-family:Arial,sans-serif;color:#0f172a"><h2 style="color:#0b2a6b">' + tipo + ' del ' + fechaLarga(m.fecha) + '</h2>';
    if (!notas.length) html += '<p>No anotaste nada en esta reunion.</p>';
    else {
      html += '<p>Estos son los comentarios y pendientes que anotaste para resolver:</p>';
      html += '<h3>Para resolver (' + pend.length + ')</h3>' + (pend.length ? '<ul>' + pend.map(fila).join('') + '</ul>' : '<p>Nada pendiente.</p>');
      if (listo.length) html += '<h3>Ya resueltos (' + listo.length + ')</h3><ul>' + listo.map(fila).join('') + '</ul>';
    }
    html += '<p style="color:#64748b;font-size:12px">' + (m.tipo === 'uno_a_uno' ? 'Todo queda guardado en la app y en la planilla privada "Reuniones 1 a 1" de Drive.' : 'Todo queda guardado en la app y en la planilla "Seguimiento de matinales y vespertinas" de Drive.') + '</p></div>';
    MailApp.sendEmail({ to: m.email, subject: tipo + ' ' + fechaLarga(m.fecha) + ': ' + pend.length + ' pendiente' + (pend.length === 1 ? '' : 's') + ' para resolver', htmlBody: html });
    const k = llamar('matinal_mail_marcar', { token: token, p_id: m.id });
    if (k.getResponseCode() >= 300) throw new Error('matinal_mail_marcar: ' + k.getContentText());
    Logger.log('Mail enviado: ' + tipo + ' ' + m.fecha + ' (' + notas.length + ' notas)');
  }
}

function instalarDisparadorMailsMatinales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'enviarMailsMatinales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarMailsMatinales').timeBased().everyMinutes(10).create();
}
