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
