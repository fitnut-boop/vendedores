-- Contactos internos para emergencias. Los teléfonos se cargan directo en la base: este repositorio es público.
create table if not exists contactos_empresa (
  id smallint generated always as identity primary key,
  nombre text not null unique,
  cargo text not null default '',
  telefono text not null check (telefono ~ '^[0-9]{10}$'),   -- 10 dígitos: área + número
  nota text not null default '',
  orden smallint not null default 0
);
alter table contactos_empresa enable row level security;
revoke all on contactos_empresa from anon, authenticated;
grant select on contactos_empresa to authenticated;
drop policy if exists contactos_leer on contactos_empresa;
create policy contactos_leer on contactos_empresa for select to authenticated using (es_jefe() or es_vendedor());
