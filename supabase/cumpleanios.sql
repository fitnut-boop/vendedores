-- Cumpleaños del equipo (se muestran en el Resumen). Los nombres y fechas se cargan directo en la base: este repositorio es público.
create table if not exists cumpleanios (
  id smallint generated always as identity primary key,
  nombre text not null unique,
  dia smallint not null check (dia between 1 and 31),
  mes smallint not null check (mes between 1 and 12)
);
alter table cumpleanios enable row level security;
revoke all on cumpleanios from anon, authenticated;
grant select on cumpleanios to authenticated;
drop policy if exists cumples_leer on cumpleanios;
create policy cumples_leer on cumpleanios for select to authenticated using (es_jefe() or es_vendedor());
