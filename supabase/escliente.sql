-- "¿Es cliente?": consulta por ubicación. Clientes de Chess cercanos (con su vendedor) y potenciales (Nestlé Fase 3) que todavía no están dados de alta.
-- Requiere geo.sql, gestion.sql y cliente_cuit. Se puede ejecutar varias veces.
create table if not exists potenciales (
  id        integer primary key,
  lat       double precision not null,
  lng       double precision not null,
  razon     text,
  fantasia  text,
  cuit      text,
  domicilio text,
  localidad text,
  canal     text,
  subcanal  text,
  propension text
);
alter table potenciales enable row level security;   -- sin política: solo se lee con cerca_de()

create or replace function reemplazar_potenciales(filas jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo los administradores pueden cargar datos'; end if;
  delete from potenciales where true;
  insert into potenciales (id, lat, lng, razon, fantasia, cuit, domicilio, localidad, canal, subcanal, propension)
  select id, lat, lng, razon, fantasia, cuit, domicilio, localidad, canal, subcanal, propension
  from jsonb_to_recordset(filas) as x(id int, lat float8, lng float8, razon text, fantasia text, cuit text, domicilio text, localidad text, canal text, subcanal text, propension text)
  on conflict (id) do nothing;
end $$;
revoke execute on function reemplazar_potenciales(jsonb) from public, anon;
grant  execute on function reemplazar_potenciales(jsonb) to authenticated, service_role;

-- Carga automática desde Drive (Apps Script potenciales-drive.gs): se valida con el mismo secreto que las cuentas corrientes.
create or replace function cargar_potenciales_ext(token text, filas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  delete from potenciales where true;
  insert into potenciales (id, lat, lng, razon, fantasia, cuit, domicilio, localidad, canal, subcanal, propension)
  select id, lat, lng, razon, fantasia, cuit, domicilio, localidad, canal, subcanal, propension
  from jsonb_to_recordset(filas) as x(id int, lat float8, lng float8, razon text, fantasia text, cuit text, domicilio text, localidad text, canal text, subcanal text, propension text)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function cargar_potenciales_ext(text, jsonb) from public;
grant  execute on function cargar_potenciales_ext(text, jsonb) to anon, authenticated;

create or replace function cerca_de(p_lat float8, p_lng float8, p_radio int default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  dl float8 := p_radio / 111000.0;
  dg float8 := p_radio / (111000.0 * greatest(cos(radians(p_lat)), 0.2));
  cli jsonb; pot jsonb;
begin
  if not es_vendedor() then raise exception 'Ingresá con tu usuario'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.dist), '[]'::jsonb) into cli from (
    select g.n, c.razon, c.fantasia, q.dist,
      (select string_agg(distinct v.nombre, ', ') from ruta_clientes rc
         join rutas ru on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta and not coalesce(ru.anulada, false)
         join vendedores v on v.id = ru.id_vendedor
       where rc.id_cliente = g.n) as vendedor
    from cliente_geo g join clientes c on c.n = g.n
    cross join lateral (select round(2 * 6371000 * asin(sqrt(sin(radians(g.lat - p_lat) / 2) ^ 2 + cos(radians(p_lat)) * cos(radians(g.lat)) * sin(radians(g.lng - p_lng) / 2) ^ 2)))::int as dist) q
    where g.lat between p_lat - dl and p_lat + dl and g.lng between p_lng - dg and p_lng + dg and q.dist <= p_radio
    order by q.dist limit 25) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.dist), '[]'::jsonb) into pot from (
    select p.id, p.razon, p.fantasia, p.domicilio, p.localidad, p.canal, p.subcanal, p.propension, p.lat, p.lng, q.dist
    from potenciales p
    cross join lateral (select round(2 * 6371000 * asin(sqrt(sin(radians(p.lat - p_lat) / 2) ^ 2 + cos(radians(p_lat)) * cos(radians(p.lat)) * sin(radians(p.lng - p_lng) / 2) ^ 2)))::int as dist) q
    where p.lat between p_lat - dl and p_lat + dl and p.lng between p_lng - dg and p_lng + dg and q.dist <= p_radio
      and not (length(regexp_replace(coalesce(p.cuit, ''), '\D', '', 'g')) >= 10
               and exists (select 1 from cliente_cuit cc where cc.cuit = regexp_replace(p.cuit, '\D', '', 'g')))
    order by q.dist limit 25) x;
  return jsonb_build_object('clientes', cli, 'potenciales', pot);
end $$;
revoke execute on function cerca_de(float8, float8, int) from public, anon;
grant  execute on function cerca_de(float8, float8, int) to authenticated;
