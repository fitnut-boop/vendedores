-- Al cerrar la matinal virtual (9:00) Mati recibe un mail con el compromiso de cada vendedor y quién no lo cargó.
-- Lo manda el Apps Script (enviarMailVirtual, cada 10 minutos). Solo entre las 9:00 y las 12:00 del mismo día, una sola vez.
alter table matinales add column if not exists mail_compromisos_en timestamptz;
create or replace function _virtual_mail_datos(p_id uuid) returns jsonb language sql stable security definer set search_path = public as $f$
  select jsonb_build_object('id', m.id, 'fecha', m.fecha, 'email', (select a.email from matinal_areas a where a.clave = 'comercial'),
    'filas', (select coalesce(jsonb_agg(jsonb_build_object('nombre', v.nombre_mostrar, 'kg', c.kg_compromiso, 'clientes', c.clientes_compromiso, 'kg_requerido', c.kg_requerido,
        'hora', to_char(c.creado_en at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'), 'reviso', c.revisado_en is not null) order by v.orden), '[]'::jsonb)
      from vendedores_config v left join compromisos_dia c on c.fecha = m.fecha and c.id_vendedor = v.id
      where v.en_tablero and v.nombre_mostrar !~* 'supervisor' and (m.participantes is null or v.id = any (m.participantes))))
  from matinales m where m.id = p_id;
$f$;
revoke execute on function _virtual_mail_datos(uuid) from public, anon, authenticated;
create or replace function virtual_mail_pendiente(token text) returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare ar timestamp := now() at time zone 'America/Argentina/Buenos_Aires';
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  if ar::time < time '09:00' or ar::time >= time '12:00' then return null; end if;
  return (select _virtual_mail_datos(m.id) from matinales m where m.tipo = 'virtual' and m.fecha = ar::date and m.mail_compromisos_en is null limit 1);
end $f$;
create or replace function virtual_mail_marcar(token text, p_id uuid) returns void language plpgsql security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  update matinales set mail_compromisos_en = now() where id = p_id and tipo = 'virtual';
end $f$;
revoke execute on function virtual_mail_pendiente(text), virtual_mail_marcar(text, uuid) from public;
grant execute on function virtual_mail_pendiente(text), virtual_mail_marcar(text, uuid) to anon, authenticated;
notify pgrst, 'reload schema';
