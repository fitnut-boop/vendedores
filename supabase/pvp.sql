-- Precio de venta sugerido al publico (PVP) de la lista de Nestle, para comparar en el Gestor de puntos de venta.
-- Lo carga solo el Apps Script pvp-nestle-drive.gs desde el Excel de la lista (LP) en Drive. Se puede ejecutar varias veces.
create table if not exists pvp_sugerido (
  codigo      text primary key,
  ean         text,
  descripcion text,
  formato     text,
  sugerido    numeric,
  oferta      numeric,
  archivo     text,
  actualizado timestamptz not null default now()
);
alter table pvp_sugerido enable row level security;
drop policy if exists pvp_leer on pvp_sugerido;
create policy pvp_leer on pvp_sugerido for select to authenticated using (es_vendedor());

create or replace function cargar_pvp_ext(token text, filas jsonb, p_archivo text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  delete from pvp_sugerido where true;
  insert into pvp_sugerido (codigo, ean, descripcion, formato, sugerido, oferta, archivo)
  select codigo, ean, descripcion, formato, sugerido, oferta, p_archivo
  from jsonb_to_recordset(filas) as x(codigo text, ean text, descripcion text, formato text, sugerido numeric, oferta numeric)
  on conflict (codigo) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function cargar_pvp_ext(text, jsonb, text) from public;
grant  execute on function cargar_pvp_ext(text, jsonb, text) to anon, authenticated;
