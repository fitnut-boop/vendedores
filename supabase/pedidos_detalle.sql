-- Pedidos cargados del día anterior: origen (Bees / Vendo / Oficina), hora, kg, si corresponde al día de la ruta y eficiencia de visita.
alter table pedidos_dia add column if not exists origen text;
alter table pedidos_dia add column if not exists hora text;

create or replace function reemplazar_pedidos_dia(filas jsonb)
returns void language plpgsql security definer set search_path = public as $f$
begin
  delete from pedidos_dia where true;
  insert into pedidos_dia (id_pedido, linea, fecha_pedido, fecha_entrega, id_vendedor, id_cliente, id_articulo, bultos, unidades, importe, facturado, origen, hora)
  select x.id_pedido, x.linea, x.fecha_pedido, nullif(x.fecha_entrega, '')::date, x.id_vendedor, x.id_cliente, x.id_articulo, x.bultos, x.unidades, x.importe, coalesce(x.facturado, false), x.origen, x.hora
  from jsonb_to_recordset(filas) as x(id_pedido text, linea integer, fecha_pedido date, fecha_entrega text, id_vendedor integer, id_cliente integer, id_articulo integer, bultos numeric, unidades numeric, importe numeric, facturado boolean, origen text, hora text)
  on conflict (id_pedido, linea) do nothing;
end $f$;
revoke execute on function reemplazar_pedidos_dia(jsonb) from public, anon, authenticated;
grant execute on function reemplazar_pedidos_dia(jsonb) to service_role;

-- Eficiencia de visita: clientes activos de las rutas del día (según Chess) y cuántos de ellos hicieron pedido
create or replace function _matinal_efi(p_vendedor integer, p_desde date, p_hasta date)
returns jsonb language sql stable security definer set search_path = public as $f$
  select jsonb_build_object(
    'activos', coalesce((select sum(n) from (
        select (select count(distinct rc.id_cliente) from rutas ru
                join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
                where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false)
                  and (extract(isodow from d)::int + 1)::text = any (regexp_split_to_array(coalesce(ru.dias_visita, ''), '[,\s]+'))) as n
        from generate_series(p_desde, p_hasta, interval '1 day') d) s), 0),
    'con_pedido', (select count(*) from (
        select distinct pd.fecha_pedido, pd.id_cliente from pedidos_dia pd
        where pd.id_vendedor = p_vendedor and pd.fecha_pedido between p_desde and p_hasta
          and exists (select 1 from rutas ru
                join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
                where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false) and rc.id_cliente = pd.id_cliente
                  and (extract(isodow from pd.fecha_pedido)::int + 1)::text = any (regexp_split_to_array(coalesce(ru.dias_visita, ''), '[,\s]+')))) q));
$f$;
revoke execute on function _matinal_efi(integer, date, date) from public, anon, authenticated;

create or replace function _matinal_efi_pct(p_vendedor integer, p_desde date, p_hasta date)
returns numeric language sql stable security definer set search_path = public as $f$
  select (e->>'con_pedido')::numeric * 100 / nullif((e->>'activos')::numeric, 0) from (select _matinal_efi(p_vendedor, p_desde, p_hasta) e) z;
$f$;
revoke execute on function _matinal_efi_pct(integer, date, date) from public, anon, authenticated;

-- En _matinal_datos: el detalle de pedidos pasa a kg, con origen, hora y "corresponde al día"; y se suma la eficiencia con la posición entre vendedores
do $b$ declare d text; d2 text; a integer; z integer; nuevo text; begin
  d := pg_get_functiondef('_matinal_datos(integer,date,date,date,integer)'::regprocedure);
  a := position('select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha_pedido' in d);
  z := position('c.fantasia, c.razon) x;' in d) + length('c.fantasia, c.razon) x;');
  if a = 0 or z = 0 then raise exception 'no encontre el bloque de pedidos'; end if;
  nuevo := $q$select coalesce(jsonb_agg(to_jsonb(x) order by x.kg desc nulls last), '[]'::jsonb) into ped from (
    select pp.id_pedido, pp.fecha_pedido, pp.id_cliente, coalesce(nullif(c.fantasia,''), c.razon) as cliente,
           round(sum(pp.bultos),1) as bultos, round(sum(pp.bultos * coalesce(ap.kg_bulto, 0)), 1) as kg,
           min(pp.fecha_entrega) as fecha_entrega, bool_and(pp.facturado) as facturado,
           max(nullif(lp.pago, '')) as pago, max(lp.estado) as estado_log, max(lp.detalle) as detalle_log, max(lp.cargado) as cargado,
           max(pp.origen) as origen, max(pp.hora) as hora,
           exists (select 1 from rutas ru join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
                   where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false) and rc.id_cliente = pp.id_cliente
                     and (extract(isodow from pp.fecha_pedido)::int + 1)::text = any (regexp_split_to_array(coalesce(ru.dias_visita, ''), '[,\s]+'))) as corresponde,
           (select string_agg(distinct (array['DOM','LUN','MAR','MIÉ','JUE','VIE','SÁB'])[dd::int - 0], ',') from rutas ru2
              join ruta_clientes rc2 on rc2.id_sucursal = ru2.id_sucursal and rc2.id_fuerza = ru2.id_fuerza and rc2.id_modo = ru2.id_modo and rc2.id_ruta = ru2.id_ruta,
              unnest(regexp_split_to_array(coalesce(ru2.dias_visita, ''), '[,\s]+')) dd
            where ru2.id_vendedor = p_vendedor and not coalesce(ru2.anulada, false) and rc2.id_cliente = pp.id_cliente and dd ~ '^[1-7]$') as ruta_dias
    from pedidos_dia pp left join clientes c on c.n = pp.id_cliente
         left join articulos_peso ap on ap.id_articulo = pp.id_articulo
         left join logistica_pedidos lp on lp.pedido = pp.id_pedido
    where pp.id_vendedor = p_vendedor and pp.fecha_pedido between p_desde and p_hasta
    group by pp.id_pedido, pp.fecha_pedido, pp.id_cliente, c.fantasia, c.razon) x;$q$;
  d2 := substr(d, 1, a - 1) || nuevo || substr(d, z);
  d2 := replace(d2, 'declare ped jsonb;', 'declare efi_j jsonb; ped jsonb;');
  d2 := replace(d2, 'return jsonb_build_object(''pedidos'', ped',
    $q$efi_j := _matinal_efi(p_vendedor, p_desde, p_hasta) || jsonb_build_object('posicion', 1 + (select count(*) from vendedores_config vc where vc.en_tablero and vc.nombre_mostrar !~* 'supervisor' and vc.id <> p_vendedor
        and coalesce(_matinal_efi_pct(vc.id, p_desde, p_hasta), -1) > coalesce(_matinal_efi_pct(p_vendedor, p_desde, p_hasta), -1)),
      'de', (select count(*) from vendedores_config vc where vc.en_tablero and vc.nombre_mostrar !~* 'supervisor'));
  return jsonb_build_object('efi', efi_j, 'pedidos', ped$q$);
  if d2 = d then raise exception 'no cambio nada'; end if;
  execute d2;
end $b$;

-- Ajuste: una ruta quincenal / cada N semanas solo cuenta en la semana del ciclo que le toca (igual que la solapa Rutas)
create or replace function _ruta_toca(per integer, sem integer, d date)
returns boolean language sql immutable as $f$
  select coalesce(per, 1) <= 1 or coalesce(sem, 1) = ((extract(week from d)::int - 1) % per) + 1;
$f$;

create or replace function _matinal_efi(p_vendedor integer, p_desde date, p_hasta date)
returns jsonb language sql stable security definer set search_path = public as $f$
  select jsonb_build_object(
    'activos', coalesce((select sum(n) from (
        select (select count(distinct rc.id_cliente) from rutas ru
                join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
                where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false) and _ruta_toca(ru.periodicidad, ru.semana, d::date)
                  and (extract(isodow from d)::int + 1)::text = any (regexp_split_to_array(coalesce(ru.dias_visita, ''), '[,\s]+'))) as n
        from generate_series(p_desde, p_hasta, interval '1 day') d) s), 0),
    'con_pedido', (select count(*) from (
        select distinct pd.fecha_pedido, pd.id_cliente from pedidos_dia pd
        where pd.id_vendedor = p_vendedor and pd.fecha_pedido between p_desde and p_hasta
          and exists (select 1 from rutas ru
                join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
                where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false) and rc.id_cliente = pd.id_cliente and _ruta_toca(ru.periodicidad, ru.semana, pd.fecha_pedido)
                  and (extract(isodow from pd.fecha_pedido)::int + 1)::text = any (regexp_split_to_array(coalesce(ru.dias_visita, ''), '[,\s]+')))) q));
$f$;
revoke execute on function _matinal_efi(integer, date, date) from public, anon, authenticated;

do $b$ declare d text; d2 text; begin
  d := pg_get_functiondef('_matinal_datos(integer,date,date,date,integer)'::regprocedure);
  d2 := replace(d, 'and (extract(isodow from pp.fecha_pedido)::int + 1)::text = any', 'and _ruta_toca(ru.periodicidad, ru.semana, pp.fecha_pedido) and (extract(isodow from pp.fecha_pedido)::int + 1)::text = any');
  if d2 = d then raise exception 'sin cambios'; end if;
  execute d2;
end $b$;
