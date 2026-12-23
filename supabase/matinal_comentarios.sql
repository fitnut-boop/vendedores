-- Comentarios de los vendedores en la matinal virtual, por solapa. Cada vendedor ve y escribe los suyos (solo el mismo día); el supervisor ve los de todos.
create table if not exists matinal_comentarios (
  id uuid primary key default gen_random_uuid(),
  matinal_id uuid not null references matinales(id) on delete cascade,
  id_vendedor integer not null,
  tema text not null check (tema in ('avance', 'pedidos', 'entregas', 'ruta', 'compromiso')),
  texto text not null check (length(btrim(texto)) between 1 and 1000),
  creado_en timestamptz not null default now()
);
create index if not exists matinal_comentarios_m on matinal_comentarios (matinal_id);
alter table matinal_comentarios enable row level security;
revoke all on matinal_comentarios from anon, authenticated;
grant select, delete on matinal_comentarios to authenticated;
grant insert (matinal_id, id_vendedor, tema, texto) on matinal_comentarios to authenticated;
drop policy if exists mcom_leer on matinal_comentarios;
create policy mcom_leer on matinal_comentarios for select to authenticated using (es_jefe() or (es_vendedor() and id_vendedor = mi_vendedor()));
drop policy if exists mcom_crear on matinal_comentarios;
create policy mcom_crear on matinal_comentarios for insert to authenticated with check (
  es_vendedor() and id_vendedor = mi_vendedor() and exists (select 1 from matinales m where m.id = matinal_id and m.tipo = 'virtual'
    and m.fecha = (now() at time zone 'America/Argentina/Buenos_Aires')::date and (m.participantes is null or mi_vendedor() = any (m.participantes))));
drop policy if exists mcom_borrar on matinal_comentarios;
create policy mcom_borrar on matinal_comentarios for delete to authenticated using (
  es_vendedor() and id_vendedor = mi_vendedor() and (creado_en at time zone 'America/Argentina/Buenos_Aires')::date = (now() at time zone 'America/Argentina/Buenos_Aires')::date);
notify pgrst, 'reload schema';
