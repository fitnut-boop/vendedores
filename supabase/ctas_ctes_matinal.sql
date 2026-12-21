-- Ctas ctes (tema opcional de la matinal): historial diario por vendedor para comparar contra la semana y el mes anterior,
-- y gestión de cada cuenta (el vendedor la gestiona, pide ayuda a Mati o hay que hablar con Gon).
create table if not exists cc_historial (
  fecha date not null, id_vendedor integer not null,
  cuentas integer not null default 0, comprobantes integer not null default 0, saldo numeric not null default 0, vencido numeric not null default 0,
  primary key (fecha, id_vendedor)
);
alter table cc_historial enable row level security;
drop policy if exists cch_leer on cc_historial;
create policy cch_leer on cc_historial for select to authenticated using (es_jefe() or (es_vendedor() and id_vendedor = mi_vendedor()));

create or replace function cc_snapshot() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  insert into cc_historial (fecha, id_vendedor, cuentas, comprobantes, saldo, vencido)
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date, coalesce(id_vendedor, 0), count(*), coalesce(sum(comprobantes), 0), coalesce(sum(saldo), 0), coalesce(sum(vencido), 0)
  from cuentas_corrientes group by coalesce(id_vendedor, 0)
  on conflict (fecha, id_vendedor) do update set cuentas = excluded.cuentas, comprobantes = excluded.comprobantes, saldo = excluded.saldo, vencido = excluded.vencido;
  delete from cc_historial h where h.fecha = (now() at time zone 'America/Argentina/Buenos_Aires')::date and not exists (select 1 from cuentas_corrientes c where coalesce(c.id_vendedor, 0) = h.id_vendedor);
  return null;
end $f$;
drop trigger if exists cc_snapshot_t on cuentas_corrientes;
create trigger cc_snapshot_t after insert on cuentas_corrientes for each statement execute function cc_snapshot();

create table if not exists cc_gestion (
  codigo integer primary key,
  estado text not null default 'vendedor' check (estado in ('vendedor', 'mati', 'gon')),
  nota text, compromiso date,
  por uuid default auth.uid(), actualizado timestamptz not null default now()
);
alter table cc_gestion enable row level security;
drop policy if exists ccg_todo on cc_gestion;
create policy ccg_todo on cc_gestion for all to authenticated
  using (es_jefe() or (es_vendedor() and exists (select 1 from cuentas_corrientes c where c.codigo = cc_gestion.codigo and c.id_vendedor = mi_vendedor())))
  with check (es_jefe() or (es_vendedor() and exists (select 1 from cuentas_corrientes c where c.codigo = cc_gestion.codigo and c.id_vendedor = mi_vendedor())));

-- primera foto de hoy
insert into cc_historial (fecha, id_vendedor, cuentas, comprobantes, saldo, vencido)
select (now() at time zone 'America/Argentina/Buenos_Aires')::date, coalesce(id_vendedor, 0), count(*), coalesce(sum(comprobantes), 0), coalesce(sum(saldo), 0), coalesce(sum(vencido), 0)
from cuentas_corrientes group by coalesce(id_vendedor, 0)
on conflict (fecha, id_vendedor) do nothing;
