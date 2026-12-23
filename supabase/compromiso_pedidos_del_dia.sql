-- El compromiso se compara con los PEDIDOS TOMADOS ese mismo día (facturados o no), no con lo facturado ese día (que son los pedidos del día anterior).
-- pedidos_dia solo guarda el mes en curso y los últimos 12 días: pedidos_resumen conserva el total por día para comparar más atrás.
create table if not exists pedidos_resumen (fecha date not null, id_vendedor integer not null, kg numeric not null default 0, clientes integer not null default 0, primary key (fecha, id_vendedor));
alter table pedidos_resumen enable row level security;
revoke all on pedidos_resumen from anon, authenticated;

create or replace function _pedidos_resumir() returns void language sql security definer set search_path = public as $f$
  delete from pedidos_resumen where fecha between (select min(fecha_pedido) from pedidos_dia) and (select max(fecha_pedido) from pedidos_dia);
  insert into pedidos_resumen (fecha, id_vendedor, kg, clientes)
  select p.fecha_pedido, p.id_vendedor,
         round(sum((p.bultos + coalesce(p.unidades / nullif(u.unidades, 0), 0)) * coalesce(w.kg_bulto, 0)), 1), count(distinct p.id_cliente)
  from pedidos_dia p
    left join (select codigo, max(unidades) unidades from articulos group by codigo) u on u.codigo = p.id_articulo::text
    left join articulos_peso w on w.id_articulo = p.id_articulo
  where p.id_vendedor is not null group by p.fecha_pedido, p.id_vendedor;
$f$;
revoke execute on function _pedidos_resumir() from public, anon, authenticated;

do $b$
declare d text; n text; r record; q text;
  uni constant text := 'coalesce(@.unidades / nullif((select max(au.unidades) from articulos au where au.codigo = @.id_articulo::text), 0), 0)';
begin
  -- Cada vez que se copian los pedidos de Chess se actualiza el resumen
  d := pg_get_functiondef('reemplazar_pedidos_dia(jsonb)'::regprocedure);
  if d not like '%_pedidos_resumir%' then
    n := replace(d, 'on conflict (id_pedido, linea) do nothing;', 'on conflict (id_pedido, linea) do nothing;' || chr(10) || '  perform _pedidos_resumir();');
    if n = d then raise exception 'reemplazar_pedidos_dia sin cambios'; end if; execute n;
  end if;
  -- Cumplimiento
  d := pg_get_functiondef('_compromiso_cumplimiento(date,integer)'::regprocedure);
  if d like '%ventas_dia%' then
    n := replace(d, '(select round(sum(vd.kg), 1) from ventas_dia vd where vd.fecha = c.fecha and vd.id_vendedor = c.id_vendedor)', '(select pr.kg from pedidos_resumen pr where pr.fecha = c.fecha and pr.id_vendedor = c.id_vendedor)');
    n := replace(n, '(select count(*) from (select vd.id_cliente from ventas_dia vd where vd.fecha = c.fecha and vd.id_vendedor = c.id_vendedor group by vd.id_cliente having max(vd.importe) > 0) q)', '(select pr.clientes from pedidos_resumen pr where pr.fecha = c.fecha and pr.id_vendedor = c.id_vendedor)');
    if n like '%ventas_dia%' then raise exception '_compromiso_cumplimiento incompleta'; end if; execute n;
  end if;
  -- Planilla de Drive, exportación y 1 a 1
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('compromisos_diario', 'compromisos_exportar', 'uno_a_uno_datos') loop
    d := pg_get_functiondef(r.oid);
    n := regexp_replace(d, '\(select (round\()?sum\(vd\.kg\)\)? from ventas_dia vd where vd\.fecha = (c\.fecha|d) and vd\.id_vendedor = ([cv]\.(id_vendedor|id))\)', '(select round(pr.kg) from pedidos_resumen pr where pr.fecha = \2 and pr.id_vendedor = \3)', 'g');
    if n = d and d not like '%pedidos_resumen%' then raise exception '% sin cambios', r.proname; end if; execute n;
  end loop;
  -- Los kilos de los pedidos no sumaban las unidades sueltas
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_matinal_datos', 'pedidos_cargados') loop
    d := pg_get_functiondef(r.oid);
    n := replace(d, 'pp.bultos * coalesce(ap.kg_bulto, 0)', '(pp.bultos + ' || replace(uni, '@', 'pp') || ') * coalesce(ap.kg_bulto, 0)');
    if n = d and d not like '%pp.unidades /%' then raise exception '% sin cambios', r.proname; end if; execute n;
  end loop;
  select p.oid into r from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'pedidos_duplicados';
  d := pg_get_functiondef(r.oid);
  if d not like '%l.unidades%' then
    n := replace(replace(d, 'pd.bultos, pd.fecha_pedido', 'pd.bultos, pd.unidades, pd.fecha_pedido'), 'l.bultos * coalesce(ap.kg_bulto, 0)', '(l.bultos + ' || replace(uni, '@', 'l') || ') * coalesce(ap.kg_bulto, 0)');
    if n not like '%pd.unidades%' or n not like '%l.unidades /%' then raise exception 'pedidos_duplicados sin cambios'; end if; execute n;
  end if;
end $b$;
select _pedidos_resumir();
