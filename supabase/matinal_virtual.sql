-- (Horario actual: 7:30, ver matinal_virtual_revision.sql.)
-- Matinal virtual: se crea sola a las 8:00 (martes a viernes, sin feriados) y los vendedores tienen hasta las 9:00 para revisar su ruta y cargar su compromiso.
-- Martes y jueves participan todos; miércoles y viernes solo Javier (id 1). Lunes no hay (Javier viene a la oficina). Fuera de las 9:00 se puede cargar igual y queda marcado como tarde.
alter table matinales add column if not exists participantes integer[];   -- null = todos los vendedores
alter table matinales drop constraint if exists matinales_tipo_check;
alter table matinales add constraint matinales_tipo_check check (tipo in ('matinal', 'vespertina', 'uno_a_uno', 'virtual'));
grant select (participantes) on matinales to authenticated;
create unique index if not exists matinales_virtual_dia on matinales (fecha) where tipo = 'virtual';

drop policy if exists mat_leer on matinales;
create policy mat_leer on matinales for select to authenticated using (
  es_jefe() or (tipo <> 'uno_a_uno' and estado in ('activa', 'cerrada') and es_vendedor() and (tipo <> 'virtual' or participantes is null or mi_vendedor() = any (participantes))));

create or replace function matinal_virtual_crear() returns uuid language plpgsql security definer set search_path = public as $f$
declare ar timestamp := now() at time zone 'America/Argentina/Buenos_Aires'; hoy date := ar::date; dow int := extract(isodow from ar)::int; vid uuid;
begin
  if dow not in (2, 3, 4, 5) or ar::time < time '08:00' or exists (select 1 from feriados where fecha = hoy) then return null; end if;
  insert into matinales (tipo, fecha, estado, temas, participantes, activada_en)
  values ('virtual', hoy, 'activa', '[]'::jsonb, case when dow in (2, 4) then null else array[1] end, now())
  on conflict (fecha) where tipo = 'virtual' do nothing;
  select id into vid from matinales where tipo = 'virtual' and fecha = hoy;
  return vid;
end $f$;
revoke execute on function matinal_virtual_crear() from public, anon;
grant execute on function matinal_virtual_crear() to authenticated;

-- Todos los días hábiles a las 8:00 (11:00 UTC)
select cron.schedule('matinal-virtual', '0 11 * * 2-5', $$select matinal_virtual_crear()$$);
