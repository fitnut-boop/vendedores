-- Gestor de puntos de venta (supervisor y jefes). Se puede ejecutar varias veces.
-- Requiere roles.sql (es_jefe) y geo.sql.

-- Categoría que trae Chess de cada cliente (canal / subcanal de marketing) + domicilio
create table if not exists cliente_cat (
  n         integer primary key,
  canal     text,
  subcanal  text,
  calle     text,
  localidad text,
  telefono  text
);
alter table cliente_cat enable row level security;
drop policy if exists cat_leer on cliente_cat;
create policy cat_leer on cliente_cat for select to authenticated using (es_jefe());

create or replace function reemplazar_cliente_cat(filas jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'Solo los administradores pueden cargar datos'; end if;
  delete from cliente_cat where true;
  insert into cliente_cat (n, canal, subcanal, calle, localidad, telefono)
  select n, canal, subcanal, calle, localidad, telefono from jsonb_to_recordset(filas) as x(n int, canal text, subcanal text, calle text, localidad text, telefono text)
  on conflict (n) do nothing;
end $$;
revoke execute on function reemplazar_cliente_cat(jsonb) from public, anon;
grant  execute on function reemplazar_cliente_cat(jsonb) to authenticated, service_role;

-- Categoría corregida por el supervisor (manda sobre la de Chess)
create table if not exists pdv_categoria (
  n          integer primary key,
  categoria  text not null,
  por        uuid default auth.uid(),
  actualizado timestamptz not null default now()
);
alter table pdv_categoria enable row level security;
drop policy if exists pdvcat_todo on pdv_categoria;
create policy pdvcat_todo on pdv_categoria for all to authenticated using (es_jefe()) with check (es_jefe());

-- Cada gestión (visita) a un punto de venta
create table if not exists pdv_gestiones (
  id          uuid primary key default gen_random_uuid(),
  n           integer not null,
  fecha       timestamptz not null default now(),
  por         uuid default auth.uid(),
  categoria   text,
  situacion   text,
  pop         boolean,
  pop_foto    text,
  precios     jsonb,
  secundaria  boolean,
  primaria_ok boolean,
  comentario  text
);
create index if not exists pdv_gestiones_n on pdv_gestiones (n, fecha desc);
alter table pdv_gestiones enable row level security;
drop policy if exists pdvges_todo on pdv_gestiones;
create policy pdvges_todo on pdv_gestiones for all to authenticated using (es_jefe()) with check (es_jefe());

-- Fotos del material POP
insert into storage.buckets (id, name, public) values ('pdv-fotos', 'pdv-fotos', false) on conflict (id) do nothing;
drop policy if exists pdvfotos_subir on storage.objects;
create policy pdvfotos_subir on storage.objects for insert to authenticated with check (bucket_id = 'pdv-fotos' and es_jefe());
drop policy if exists pdvfotos_ver on storage.objects;
create policy pdvfotos_ver on storage.objects for select to authenticated using (bucket_id = 'pdv-fotos' and es_jefe());

-- Fotos del POP guardadas en la base (JPEG en base64) para poder exportarlas a Drive
create table if not exists pdv_fotos (
  id      uuid primary key default gen_random_uuid(),
  n       integer not null,
  creado  timestamptz not null default now(),
  por     uuid default auth.uid(),
  foto    text not null
);
create index if not exists pdv_fotos_n on pdv_fotos (n, creado desc);
alter table pdv_fotos enable row level security;
drop policy if exists pdvfoto_todo on pdv_fotos;
create policy pdvfoto_todo on pdv_fotos for all to authenticated using (es_jefe()) with check (es_jefe());

-- Exportación a Drive (Apps Script pdv-drive.gs): se valida con el mismo secreto que las cuentas corrientes
create or replace function pdv_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select g.id, g.fecha, g.n, c.razon, cc.canal, cc.subcanal, cc.calle, cc.localidad, g.categoria, g.situacion, g.pop, g.pop_foto, g.precios, g.secundaria, g.primaria_ok, g.comentario, p.nombre as supervisor
    from pdv_gestiones g left join clientes c on c.n = g.n left join cliente_cat cc on cc.n = g.n left join perfiles p on p.id = g.por) x), '[]'::jsonb);
end $$;
revoke execute on function pdv_exportar(text) from public;
grant  execute on function pdv_exportar(text) to anon, authenticated;

create or replace function pdv_foto_ext(token text, p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return (select foto from pdv_fotos where id = p_id);
end $$;
revoke execute on function pdv_foto_ext(text, uuid) from public;
grant  execute on function pdv_foto_ext(text, uuid) to anon, authenticated;

-- Fotos y videos de la situación del punto de venta (archivos en el bucket público 'pdv-fotos', nombres con uuid)
update storage.buckets set public = true, file_size_limit = 52428800 where id = 'pdv-fotos';
create table if not exists pdv_media (
  id          uuid primary key default gen_random_uuid(),
  gestion_id  uuid not null,
  n           integer not null,
  tipo        text not null,
  ruta        text not null,
  orden       integer,
  creado      timestamptz not null default now()
);
create index if not exists pdv_media_n on pdv_media (n);
alter table pdv_media enable row level security;
drop policy if exists pdvmedia_todo on pdv_media;
create policy pdvmedia_todo on pdv_media for all to authenticated using (es_jefe()) with check (es_jefe());

create or replace function pdv_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select g.id, g.fecha, g.n, c.razon, cc.canal, cc.subcanal, cc.calle, cc.localidad, g.categoria, g.situacion, g.pop, g.pop_foto, g.precios, g.secundaria, g.primaria_ok, g.comentario, p.nombre as supervisor,
      coalesce((select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'ruta', m.ruta) order by m.orden) from pdv_media m where m.gestion_id = g.id), '[]'::jsonb) as media
    from pdv_gestiones g left join clientes c on c.n = g.n left join cliente_cat cc on cc.n = g.n left join perfiles p on p.id = g.por) x), '[]'::jsonb);
end $$;

-- Afiche en puerta y POP liviano / pesado
alter table pdv_gestiones add column if not exists afiche_puerta boolean;
alter table pdv_gestiones add column if not exists pop_liviano boolean;
alter table pdv_gestiones add column if not exists pop_pesado boolean;

create or replace function pdv_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select g.id, g.fecha, g.n, c.razon, cc.canal, cc.subcanal, cc.calle, cc.localidad, g.categoria, g.situacion, g.afiche_puerta, g.pop_liviano, g.pop_pesado, g.pop, g.pop_foto, g.precios, g.secundaria, g.primaria_ok, g.comentario, p.nombre as supervisor,
      coalesce((select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'ruta', m.ruta) order by m.orden) from pdv_media m where m.gestion_id = g.id), '[]'::jsonb) as media
    from pdv_gestiones g left join clientes c on c.n = g.n left join cliente_cat cc on cc.n = g.n left join perfiles p on p.id = g.por) x), '[]'::jsonb);
end $$;
