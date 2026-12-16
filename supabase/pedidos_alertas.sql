-- Alertas de "Pedidos cargados".
-- 1) Posibles duplicados: mismo cliente, al menos un producto en común y pedidos con menos de 2 días de diferencia (el mismo día o el día anterior/siguiente).
-- 2) Cantidades inusuales de chocolates (segmento CHOCOLATES): una línea de 3+ bultos y al menos el triple de lo máximo que ese cliente
--    compró de ese producto en un día (últimos 180 días), o 6+ bultos de chocolates en total del cliente en el día. Referencia: en 120 días el 99% de
--    los clientes compró menos de 4 bultos de chocolates por día.
-- El jefe ve todos (o filtra por vendedor); un vendedor solo ve los de su propio código. Sin importes.
drop function if exists pedidos_duplicados(date, integer);
create or replace function pedidos_duplicados(p_fecha date, p_vendedor integer default null)
returns table (id_vendedor integer, vendedor text, id_cliente integer, cliente text, identico boolean, pedidos jsonb, comunes jsonb)
language plpgsql stable security definer set search_path = public as $$
declare mi integer;
begin
  select p.id_vendedor into mi from perfiles p where p.id = auth.uid();
  if not es_jefe() then p_vendedor := mi; end if;
  return query
  with l as (
    select pd.id_pedido, pd.id_vendedor, pd.id_cliente, pd.id_articulo, pd.hora, pd.origen, pd.bultos, pd.fecha_pedido
    from pedidos_dia pd
    where pd.fecha_pedido between p_fecha - 1 and p_fecha + 1 and (p_vendedor is null or pd.id_vendedor = p_vendedor)
  ),
  ped as (   -- un renglón por pedido
    select l.id_pedido, l.id_vendedor, l.id_cliente, min(l.fecha_pedido) fecha, min(l.hora) hora, min(l.origen) origen,
           round(sum(l.bultos * coalesce(ap.kg_bulto, 0)), 1) kg, array_agg(distinct l.id_articulo) arts
    from l left join articulos_peso ap on ap.id_articulo = l.id_articulo
    group by 1, 2, 3
  ),
  par as (   -- pares de pedidos del mismo cliente con productos en común, a menos de 2 días, y al menos uno del día consultado
    select a.id_vendedor, a.id_cliente, a.id_pedido pa, b.id_pedido pb,
           (select array_agg(x) from unnest(a.arts) x where x = any(b.arts)) comunes,
           a.arts = b.arts as igual
    from ped a join ped b on a.id_cliente = b.id_cliente and a.id_vendedor = b.id_vendedor and a.id_pedido < b.id_pedido
    where a.arts && b.arts and abs(a.fecha - b.fecha) <= 1 and (a.fecha = p_fecha or b.fecha = p_fecha)
  ),
  grp as (
    select pr.id_vendedor, pr.id_cliente, bool_and(pr.igual) igual,
           array(select distinct u from par p2, unnest(array[p2.pa, p2.pb]) u where p2.id_vendedor = pr.id_vendedor and p2.id_cliente = pr.id_cliente) ids,
           array(select distinct u from par p2, unnest(p2.comunes) u where p2.id_vendedor = pr.id_vendedor and p2.id_cliente = pr.id_cliente) arts
    from par pr group by 1, 2
  )
  select g.id_vendedor, coalesce(vc.nombre_mostrar, g.id_vendedor::text), g.id_cliente, coalesce(nullif(c.fantasia, ''), c.razon), g.igual,
         (select jsonb_agg(jsonb_build_object('fecha', p.fecha, 'hora', p.hora, 'origen', p.origen, 'kg', p.kg) order by p.fecha, p.hora) from ped p where p.id_pedido = any(g.ids)),
         (select jsonb_agg(coalesce(ac.descripcion, a::text)) from unnest(g.arts) a left join articulos_cat ac on ac.id_articulo = a)
  from grp g
  left join vendedores_config vc on vc.id = g.id_vendedor
  left join clientes c on c.n = g.id_cliente
  order by g.igual desc, g.id_vendedor, g.id_cliente;
end $$;
grant execute on function pedidos_duplicados(date, integer) to authenticated;

create or replace function pedidos_inusuales(p_fecha date, p_vendedor integer default null)
returns table (id_vendedor integer, vendedor text, id_cliente integer, cliente text, total numeric, items jsonb)
language plpgsql stable security definer set search_path = public as $$
declare mi integer;
begin
  select p.id_vendedor into mi from perfiles p where p.id = auth.uid();
  if not es_jefe() then p_vendedor := mi; end if;
  return query
  with ch as (select ac.id_articulo, ac.descripcion from articulos_cat ac where ac.segmento = 'CHOCOLATES'),
  q as (   -- bultos equivalentes por cliente y producto en el día
    select pd.id_vendedor, pd.id_cliente, pd.id_articulo,
           sum(pd.bultos + case when coalesce(a.unidades, 0) > 0 then pd.unidades::numeric / a.unidades else 0 end) b
    from pedidos_dia pd join ch on ch.id_articulo = pd.id_articulo
    left join articulos a on a.codigo::text = pd.id_articulo::text
    where pd.fecha_pedido = p_fecha and (p_vendedor is null or pd.id_vendedor = p_vendedor)
    group by 1, 2, 3
  ),
  h as (   -- lo máximo que ese cliente compró de ese producto en un día
    select v.id_cliente, v.id_articulo, max(d.b) mx
    from (select distinct id_cliente, id_articulo from q) v
    join lateral (select sum(va.bultos) b from ventas_art va
                  where va.id_cliente = v.id_cliente and va.id_articulo = v.id_articulo and va.fecha < p_fecha and va.fecha >= p_fecha - 180 and va.bultos > 0
                  group by va.fecha) d on true
    group by 1, 2
  ),
  f as (
    select q.*, coalesce(h.mx, 0) hab, q.b >= greatest(3, 3 * coalesce(h.mx, 0)) linea_rara,
           sum(q.b) over (partition by q.id_vendedor, q.id_cliente) tot
    from q left join h on h.id_cliente = q.id_cliente and h.id_articulo = q.id_articulo
  ),
  cl as (select f.id_vendedor, f.id_cliente, max(f.tot) tot from f group by 1, 2 having bool_or(f.linea_rara) or max(f.tot) >= 6)
  select cl.id_vendedor, coalesce(vc.nombre_mostrar, cl.id_vendedor::text), cl.id_cliente, coalesce(nullif(c.fantasia, ''), c.razon), round(cl.tot, 1),
         (select jsonb_agg(jsonb_build_object('articulo', ch.descripcion, 'bultos', round(f.b, 1), 'habitual', round(f.hab, 1), 'rara', f.linea_rara) order by f.b desc)
          from f join ch on ch.id_articulo = f.id_articulo where f.id_vendedor = cl.id_vendedor and f.id_cliente = cl.id_cliente)
  from cl
  left join vendedores_config vc on vc.id = cl.id_vendedor
  left join clientes c on c.n = cl.id_cliente
  order by cl.tot desc;
end $$;
revoke execute on function pedidos_inusuales(date, integer) from public, anon;
grant execute on function pedidos_inusuales(date, integer) to authenticated;
notify pgrst, 'reload schema';
