-- Ventas de meses viejos (antes de lo que guarda ventas_dia), solo para comparar el Resumen contra el mes y el año anterior.
-- Va en una tabla aparte para no cambiar "última compra", ABM, rutas, etc. La llena sync-chess (?tarea=historico&mes=AAAA-MM&meses=N).
create table if not exists ventas_hist (
  fecha date not null, id_vendedor integer not null, id_cliente integer not null, proveedor text not null default '',
  kg numeric not null default 0, importe numeric not null default 0, bultos numeric not null default 0,
  primary key (fecha, id_vendedor, id_cliente, proveedor));
alter table ventas_hist enable row level security;   -- sin políticas: solo la leen las funciones security definer
revoke all on ventas_hist from anon, authenticated;

create or replace function guardar_ventas_hist(p_desde date, p_hasta date, p_filas jsonb) returns integer
language plpgsql security definer set search_path = public as $f$
declare n integer;
begin
  delete from ventas_hist where fecha between p_desde and p_hasta;
  insert into ventas_hist (fecha, id_vendedor, id_cliente, proveedor, kg, importe, bultos)
  select x.fecha, x.id_vendedor, x.id_cliente, coalesce(x.proveedor, ''), coalesce(x.kg, 0), coalesce(x.importe, 0), coalesce(x.bultos, 0)
  from jsonb_to_recordset(p_filas) as x(fecha date, id_vendedor int, id_cliente int, proveedor text, kg numeric, importe numeric, bultos numeric)
  on conflict do nothing;
  get diagnostics n = row_count; return n;
end $f$;
revoke execute on function guardar_ventas_hist(date, date, jsonb) from public, anon, authenticated;
grant execute on function guardar_ventas_hist(date, date, jsonb) to service_role;

-- Totales por vendedor de un período pasado, con las mismas reglas que tablero_publico. Usa ventas_dia y, para los meses que no tiene, ventas_hist.
-- Vacío = no hay datos de ese período (no es lo mismo que haber vendido 0).
create or replace function tablero_comparar(desde date, hasta date)
returns table (id_vendedor integer, kg_total numeric, kg_nestle numeric, kg_otros numeric, clientes_con_compra bigint, altas bigint)
language sql stable security definer set search_path = public as $f$
  with corte as (select coalesce(date_trunc('month', min(fecha))::date, 'infinity'::date) as d from ventas_dia),
  vt as (
    select vd.fecha, vd.id_vendedor, vd.id_cliente, vd.proveedor, vd.kg, vd.importe, vd.bultos from ventas_dia vd where vd.fecha between desde and hasta
    union all
    select h.fecha, h.id_vendedor, h.id_cliente, h.proveedor, h.kg, h.importe, h.bultos from ventas_hist h, corte where h.fecha between desde and hasta and h.fecha < corte.d),
  k as (
    select vt.id_vendedor, sum(vt.kg) as tot,
      coalesce(sum(vt.kg) filter (where upper(vt.proveedor) like '%NESTLE%' or upper(vt.proveedor) like '%NESTLÉ%' or upper(vt.proveedor) like '%PROFESSIONAL%'), 0) as nes
    from vt group by 1),
  cc as (select t.id_vendedor, count(*) as n from (select vt.id_vendedor, vt.id_cliente from vt group by 1, 2 having max(vt.importe) > 0) t group by 1),
  a as (
    select vt.id_vendedor, count(distinct cq.cuit) as n
    from vt join cliente_cuit cq on cq.id_cliente = vt.id_cliente join cuit_primera cp on cp.cuit = cq.cuit
    where cp.primera between desde and hasta and vt.fecha = cp.primera and (vt.importe > 0 or vt.kg > 0 or vt.bultos > 0) group by 1)
  select k.id_vendedor, k.tot, k.nes, k.tot - k.nes, coalesce(cc.n, 0), coalesce(a.n, 0)
  from k left join cc using (id_vendedor) left join a using (id_vendedor)
  where auth.uid() is not null;
$f$;
revoke execute on function tablero_comparar(date, date) from public, anon;
grant execute on function tablero_comparar(date, date) to authenticated;
notify pgrst, 'reload schema';
