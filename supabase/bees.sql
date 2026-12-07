-- Datos de Bees por mes (los carga Mati desde la matinal; la app los procesa en el navegador).
-- bees_datos: resumen por vendedor, lo ven todos los usuarios. bees_horario: horario de ruta, solo supervisión.
create table if not exists bees_datos (
  mes text primary key,
  datos jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);
create table if not exists bees_horario (
  mes text primary key,
  datos jsonb not null default '[]'::jsonb,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);
alter table bees_datos enable row level security;
alter table bees_horario enable row level security;
drop policy if exists bees_datos_leer on bees_datos;
create policy bees_datos_leer on bees_datos for select to authenticated using (es_jefe() or es_vendedor());
drop policy if exists bees_datos_ins on bees_datos;
create policy bees_datos_ins on bees_datos for insert to authenticated with check (es_jefe());
drop policy if exists bees_datos_upd on bees_datos;
create policy bees_datos_upd on bees_datos for update to authenticated using (es_jefe()) with check (es_jefe());
drop policy if exists bees_horario_leer on bees_horario;
create policy bees_horario_leer on bees_horario for select to authenticated using (es_jefe());
drop policy if exists bees_horario_ins on bees_horario;
create policy bees_horario_ins on bees_horario for insert to authenticated with check (es_jefe());
drop policy if exists bees_horario_upd on bees_horario;
create policy bees_horario_upd on bees_horario for update to authenticated using (es_jefe()) with check (es_jefe());
grant select, insert, update on bees_datos, bees_horario to authenticated;
