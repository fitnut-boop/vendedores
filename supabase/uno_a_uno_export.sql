-- El mail y la exportación a Drive también traen de qué vendedor es el 1 a 1.
create or replace function matinal_mails_pendientes(token text) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select m.id, m.tipo, m.fecha, m.cerrada_en, (select vc.nombre_mostrar from vendedores_config vc where vc.id = m.id_vendedor) as vendedor_1a1,
      (select u.email from auth.users u where u.id = coalesce(m.cerrada_por, m.creada_por)) as email,
      (select coalesce(jsonb_agg(jsonb_build_object('vendedor', coalesce(vc.nombre_mostrar, 'General'), 'tema', n.tema, 'texto', n.texto, 'resuelta', n.resuelta) order by n.creada_en), '[]'::jsonb)
         from matinal_notas n left join vendedores_config vc on vc.id = n.id_vendedor where n.matinal_id = m.id) as notas
    from matinales m where m.estado = 'cerrada' and m.mail_enviado_en is null and m.cerrada_en is not null) x), '[]'::jsonb);
end $f$;
revoke execute on function matinal_mails_pendientes(text) from public;
grant execute on function matinal_mails_pendientes(text) to anon, authenticated;

create or replace function matinales_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha, x.creada_en) from (
    select m.id, m.tipo, m.fecha, m.estado, m.temas, m.creada_en, m.activada_en, m.snapshot_en, m.snapshot, m.id_vendedor,
      (select vc.nombre_mostrar from vendedores_config vc where vc.id = m.id_vendedor) as vendedor_1a1,
      (select coalesce(jsonb_agg(jsonb_build_object('id_vendedor', n.id_vendedor, 'tema', n.tema, 'texto', n.texto, 'resuelta', n.resuelta, 'usuario', p.nombre, 'fecha', n.creada_en) order by n.creada_en), '[]'::jsonb)
         from matinal_notas n left join perfiles p on p.id = n.creada_por where n.matinal_id = m.id) as notas,
      (select coalesce(jsonb_agg(jsonb_build_object('tema', a.tema, 'nombre', a.nombre, 'subido', a.subido_en) order by a.subido_en), '[]'::jsonb)
         from matinal_archivos a where a.matinal_id = m.id) as archivos
    from matinales m) x), '[]'::jsonb);
end $f$;
revoke execute on function matinales_exportar(text) from public;
grant execute on function matinales_exportar(text) to anon, authenticated;
