-- La matinal virtual cierra a las 9:00: desde esa hora el vendedor no puede cargar ni cambiar el compromiso del día; el supervisor sí.
-- Si la virtual es para todos pero ese día también hay una matinal presencial activa, no se bloquea.
create or replace function _virtual_cerrada(p_vendedor integer, p_fecha date, p_ahora timestamp) returns boolean language sql stable security definer set search_path = public as $f$
  select p_fecha = p_ahora::date and p_ahora::time >= time '09:00' and exists (
    select 1 from matinales m where m.tipo = 'virtual' and m.fecha = p_fecha
      and (p_vendedor = any (m.participantes)
        or (m.participantes is null and not exists (select 1 from matinales q where q.tipo = 'matinal' and q.fecha = p_fecha and q.estado = 'activa'))));
$f$;
revoke execute on function _virtual_cerrada(integer, date, timestamp) from public, anon, authenticated;
do $b$
declare d text; n text;
begin
  d := pg_get_functiondef('compromiso_guardar(date,integer,numeric,numeric,integer,numeric,boolean)'::regprocedure);
  if d not like '%_virtual_cerrada%' then
    n := replace(d, '  minimo := ceil(', '  if not es_jefe() and _virtual_cerrada(p_vendedor, p_fecha, now() at time zone ''America/Argentina/Buenos_Aires'') then raise exception ''La matinal virtual cerró a las 9:00: ya no se puede cargar ni cambiar el compromiso. Avisale a Mati.''; end if;' || chr(10) || '  minimo := ceil(');
    if n = d then raise exception 'compromiso_guardar sin cambios'; end if; execute n;
  end if;
end $b$;
