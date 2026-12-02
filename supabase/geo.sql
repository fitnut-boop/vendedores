-- Coordenadas de los clientes (de Chess: latitudGeo / longitudGeo) para ordenar las rutas por cercanía y ver el mapa.
-- Se puede ejecutar varias veces.
create table if not exists cliente_geo (
  n   integer primary key,           -- número de cliente
  lat double precision not null,
  lng double precision not null
);
alter table cliente_geo enable row level security;
drop policy if exists geo_leer on cliente_geo;
create policy geo_leer on cliente_geo for select to authenticated using (es_vendedor());

create or replace function reemplazar_geo(filas jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo los administradores pueden cargar datos'; end if;
  delete from cliente_geo where true;
  insert into cliente_geo (n, lat, lng)
  select n, lat, lng from jsonb_to_recordset(filas) as x(n int, lat float8, lng float8)
  on conflict (n) do nothing;
end $$;

revoke execute on function reemplazar_geo(jsonb) from public, anon;
grant  execute on function reemplazar_geo(jsonb) to authenticated, service_role;
