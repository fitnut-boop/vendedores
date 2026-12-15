/**
 * Al cerrar una matinal: (1) a cada area/persona le manda por mail solo los comentarios que le tocan y
 * (2) le manda a Mati (area Comercial) un mail con TODO, ordenado por area, para que quede la informacion completa.
 * Los 1 a 1 son privados: no se reparten por area, el mail va solo a quien cerro la reunion.
 * Corre cada 10 minutos: busca matinales cerradas sin mail enviado (matinal_mails_pendientes) y las marca como enviadas.
 * Usa SUPABASE_URL y las propiedades SUPABASE_ANON_KEY y TOKEN_OBJETIVOS. Los mails de cada area se cargan en la tabla matinal_areas.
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

    const mail = (porClave.comercial && porClave.comercial.email) || m.email;
    if (!mail) { Logger.log('Matinal ' + m.fecha + ': no hay mail de Comercial ni de quien la cerro'); continue; }
    const sinMail = [];
    // (1) un mail por area con lo que le toca (solo pendientes), salvo a quien ya recibe el mail completo
    for (const a of areas) {
      const suyas = notas.filter(n => (n.areas || []).indexOf(a.clave) >= 0 && !n.resuelta);
      if (!suyas.length) continue;
      if (!a.email) { sinMail.push(nom(a)); Logger.log('Area sin mail cargado: ' + a.clave); continue; }
      if (a.email.toLowerCase() === mail.toLowerCase()) continue;
      const cuerpo = '<p>Hola ' + esc(a.persona) + ', en la ' + tipo.toLowerCase() + ' quedaron estos temas para hablar con vos (' + esc(a.nombre) + '):</p><ul>' + suyas.map(n => fila(n, true)).join('') + '</ul>';
      MailApp.sendEmail({ to: a.email, subject: tipo + ' ' + fechaLarga(m.fecha) + ': ' + suyas.length + ' tema' + (suyas.length === 1 ? '' : 's') + ' para ' + a.persona, htmlBody: marco(tipo + ' del ' + fechaLarga(m.fecha), cuerpo, 'Enviado automaticamente al cerrar la reunion.') });
      Logger.log('Mail a ' + a.persona + ': ' + suyas.length + ' temas');
    }
    // (2) el mail completo para Mati: todo, ordenado por area
    let cuerpo = '';
    if (!notas.length) cuerpo = '<p>No se anoto nada en esta reunion.</p>';
    else {
      cuerpo = '<p>Esta es toda la informacion de la reunion, ordenada por area. Cada persona recibio por separado lo suyo.</p>';
      for (const a of areas) {
        const l = notas.filter(n => (n.areas || []).indexOf(a.clave) >= 0);
        if (l.length) cuerpo += '<h3 style="color:#0b2a6b">' + esc(nom(a)) + ' (' + l.length + ')' + (a.email ? '' : ' <span style="color:#b91c1c;font-size:12px">· sin mail cargado, no se le envio</span>') + '</h3><ul>' + l.map(n => fila(n, true)).join('') + '</ul>';
      }
      const libres = notas.filter(n => !(n.areas || []).length);
      if (libres.length) cuerpo += '<h3 style="color:#0b2a6b">Sin area asignada (' + libres.length + ')</h3><ul>' + libres.map(n => fila(n, false)).join('') + '</ul>';
    }
    MailApp.sendEmail({ to: mail, subject: asunto(notas.filter(n => !n.resuelta).length) + ' (resumen completo)', htmlBody: marco(tipo + ' del ' + fechaLarga(m.fecha), cuerpo, 'Todo queda guardado en la app y en la planilla de matinales de Drive.') });
    marcarEnviado();
    Logger.log('Mail enviado: ' + tipo + ' ' + m.fecha + ' (' + notas.length + ' notas)' + (sinMail.length ? ' · sin mail: ' + sinMail.join(', ') : ''));
  }
}

function instalarDisparadorMailsMatinales() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'enviarMailsMatinales').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('enviarMailsMatinales').timeBased().everyMinutes(10).create();
}
