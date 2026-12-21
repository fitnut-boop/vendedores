-- Agenda de Mati (tema opcional de la matinal): lo que hace en el día, salidas con los vendedores, etc. Lo edita solo el jefe; la leen los vendedores.
create table if not exists agenda_mati (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  hora_ini time,
  hora_fin time,
  titulo text not null,
  tipo text not null default 'otro' check (tipo in ('salida', 'reunion', 'otro')),
  vendedores integer[] not null default '{}',
  notas text,
  orden integer not null default 0,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now()
);
create index if not exists agenda_mati_fecha on agenda_mati (fecha);
alter table agenda_mati enable row level security;
drop policy if exists agenda_leer on agenda_mati;
create policy agenda_leer on agenda_mati for select to authenticated using (es_jefe() or es_vendedor());
drop policy if exists agenda_jefe on agenda_mati;
create policy agenda_jefe on agenda_mati for all to authenticated using (es_jefe()) with check (es_jefe());
