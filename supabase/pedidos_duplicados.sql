-- Posibles pedidos duplicados: mismo cliente, mismo día de pedido y al menos un producto en común.
-- El jefe ve todos (o filtra por vendedor); un vendedor solo ve los de su propio código. Sin importes.
create or replace function pedidos_duplicados(p_fecha date, p_vendedor integer default null)
returns table (id_vendedor integer, vendedor text, id_cliente integer, cliente text, identico boolean, pedidos jsonb, comunes jsonb)
language plpgsql stable security definer set search_path = public as $$
declare mi integer;
begin
  select p.id_vendedor into mi from perfiles p where p.id = auth.uid();
  if not es_jefe() then p_vendedor := mi; end if;
  return query
  with l as (
    select pd.id_pedido, pd.id_vendedor, pd.id_cliente, pd.id_articulo, pd.hora, pd.origen, pd.bultos
    from pedidos_dia pd
    where pd.fecha_pedido = p_fecha and (p_vendedor is null or pd.id_vendedor = p_vendedor)
  ),
  ped as (   -- un renglón por pedido
    select l.id_pedido, l.id_vendedor, l.id_cliente, min(l.hora) hora, min(l.origen) origen,
           round(sum(l.bultos * coalesce(ap.kg_bulto, 0)), 1) kg, array_agg(distinct l.id_articulo) arts
    from l left join articulos_peso ap on ap.id_articulo = l.id_articulo
    group by 1, 2, 3
  ),
  par as (   -- pares de pedidos del mismo cliente con productos en común
    select a.id_vendedor, a.id_cliente, a.id_pedido pa, b.id_pedido pb,
           (select array_agg(x) from unnest(a.arts) x where x = any(b.arts)) comunes,
           a.arts = b.arts as igual
    from ped a join ped b on a.id_cliente = b.id_cliente and a.id_vendedor = b.id_vendedor and a.id_pedido < b.id_pedido
    where a.arts && b.arts
  ),
  grp as (
    select pr.id_vendedor, pr.id_cliente, bool_and(pr.igual) igual,
           array(select distinct u from par p2, unnest(array[p2.pa, p2.pb]) u where p2.id_vendedor = pr.id_vendedor and p2.id_cliente = pr.id_cliente) ids,
           array(select distinct u from par p2, unnest(p2.comunes) u where p2.id_vendedor = pr.id_vendedor and p2.id_cliente = pr.id_cliente) arts
    from par pr group by 1, 2
  )
  select g.id_vendedor, coalesce(vc.nombre_mostrar, g.id_vendedor::text), g.id_cliente, coalesce(nullif(c.fantasia, ''), c.razon), g.igual,
         (select jsonb_agg(jsonb_build_object('hora', p.hora, 'origen', p.origen, 'kg', p.kg) order by p.hora) from ped p where p.id_pedido = any(g.ids)),
         (select jsonb_agg(coalesce(ac.descripcion, a::text)) from unnest(g.arts) a left join articulos_cat ac on ac.id_articulo = a)
  from grp g
  left join vendedores_config vc on vc.id = g.id_vendedor
  left join clientes c on c.n = g.id_cliente
  order by g.igual desc, g.id_vendedor, g.id_cliente;
end $$;
grant execute on function pedidos_duplicados(date, integer) to authenticated;
