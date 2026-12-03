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

-- ===== Visitas a potenciales: resultado (va a comprar / no / volver) + observacion. Los "no compra" dejan de aparecer. =====
create table if not exists potenciales_visitas (
  id          uuid primary key default gen_random_uuid(),
  pot_id      integer not null,
  fecha       timestamptz not null default now(),
  por         uuid default auth.uid(),
  resultado   text not null check (resultado in ('compra', 'no_compra', 'volver')),
  observacion text,
  razon       text, fantasia text, cuit text, domicilio text, localidad text, canal text, subcanal text, propension text,
  lat         double precision, lng double precision,
  visita_lat  double precision, visita_lng double precision
);
create index if not exists potenciales_visitas_pot on potenciales_visitas (pot_id, fecha desc);
alter table potenciales_visitas enable row level security;
drop policy if exists potvis_jefes on potenciales_visitas;
create policy potvis_jefes on potenciales_visitas for select to authenticated using (es_jefe());

create or replace function registrar_visita_potencial(p_id int, p_resultado text, p_obs text, p_lat float8 default null, p_lng float8 default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_vendedor() then raise exception 'Ingresa con tu usuario'; end if;
  if p_resultado not in ('compra', 'no_compra', 'volver') then raise exception 'Resultado invalido'; end if;
  insert into potenciales_visitas (pot_id, resultado, observacion, razon, fantasia, cuit, domicilio, localidad, canal, subcanal, propension, lat, lng, visita_lat, visita_lng)
  select p.id, p_resultado, nullif(trim(p_obs), ''), p.razon, p.fantasia, p.cuit, p.domicilio, p.localidad, p.canal, p.subcanal, p.propension, p.lat, p.lng, p_lat, p_lng
  from potenciales p where p.id = p_id;
  if not found then raise exception 'No encontre ese potencial'; end if;
end $$;
revoke execute on function registrar_visita_potencial(int, text, text, float8, float8) from public, anon;
grant  execute on function registrar_visita_potencial(int, text, text, float8, float8) to authenticated;

create or replace function potenciales_visitas_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select v.id, v.fecha, v.pot_id, v.resultado, v.observacion, v.razon, v.fantasia, v.cuit, v.domicilio, v.localidad, v.canal, v.subcanal, v.propension, v.lat, v.lng, v.visita_lat, v.visita_lng,
      p.nombre as usuario, p.email as email,
      case when v.visita_lat is not null then round(2 * 6371000 * asin(sqrt(sin(radians(v.lat - v.visita_lat) / 2) ^ 2 + cos(radians(v.visita_lat)) * cos(radians(v.lat)) * sin(radians(v.lng - v.visita_lng) / 2) ^ 2)))::int end as dist_m,
      (exists (select 1 from cliente_cuit cc where length(coalesce(v.cuit, '')) >= 10 and cc.cuit = regexp_replace(v.cuit, '\D', '', 'g'))) as ya_es_cliente
    from potenciales_visitas v left join perfiles p on p.id = v.por) x), '[]'::jsonb);
end $$;
revoke execute on function potenciales_visitas_exportar(text) from public;
grant  execute on function potenciales_visitas_exportar(text) to anon, authenticated;

-- cerca_de: oculta los potenciales cuya ultima visita fue "no compra" y devuelve la ultima visita de cada uno
create or replace function cerca_de(p_lat float8, p_lng float8, p_radio int default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  dl float8 := p_radio / 111000.0;
  dg float8 := p_radio / (111000.0 * greatest(cos(radians(p_lat)), 0.2));
  cli jsonb; pot jsonb;
begin
  if not es_vendedor() then raise exception 'Ingresa con tu usuario'; end if;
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
    select p.id, p.razon, p.fantasia, p.domicilio, p.localidad, p.canal, p.subcanal, p.propension, p.lat, p.lng, q.dist,
      (select jsonb_build_object('resultado', v.resultado, 'obs', v.observacion, 'fecha', v.fecha, 'usuario', pf.nombre)
         from potenciales_visitas v left join perfiles pf on pf.id = v.por where v.pot_id = p.id order by v.fecha desc limit 1) as visita
    from potenciales p
    cross join lateral (select round(2 * 6371000 * asin(sqrt(sin(radians(p.lat - p_lat) / 2) ^ 2 + cos(radians(p_lat)) * cos(radians(p.lat)) * sin(radians(p.lng - p_lng) / 2) ^ 2)))::int as dist) q
    where p.lat between p_lat - dl and p_lat + dl and p.lng between p_lng - dg and p_lng + dg and q.dist <= p_radio
      and not (length(regexp_replace(coalesce(p.cuit, ''), '\D', '', 'g')) >= 10
               and exists (select 1 from cliente_cuit cc where cc.cuit = regexp_replace(p.cuit, '\D', '', 'g')))
      and coalesce((select v.resultado from potenciales_visitas v where v.pot_id = p.id order by v.fecha desc limit 1), '') <> 'no_compra'
    order by q.dist limit 25) x;
  return jsonb_build_object('clientes', cli, 'potenciales', pot);
end $$;
revoke execute on function cerca_de(float8, float8, int) from public, anon;
grant  execute on function cerca_de(float8, float8, int) to authenticated;
