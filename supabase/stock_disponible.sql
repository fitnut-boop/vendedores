-- Stock DISPONIBLE = stock físico de Chess menos lo comprometido en pedidos todavía no facturados (pedidos_dia).
-- Comprometido por artículo, en bultos (unidades sueltas convertidas con las unidades por bulto de articulos).
create or replace function _comprometido()
returns table (id_articulo integer, bultos numeric)
language sql stable security definer set search_path = public as $$
  select pd.id_articulo::integer, sum(pd.bultos + case when coalesce(a.unidades, 0) > 0 then pd.unidades::numeric / a.unidades else 0 end)
  from pedidos_dia pd left join articulos a on a.codigo::text = pd.id_articulo::text
  where not coalesce(pd.facturado, false)
  group by 1
$$;
revoke execute on function _comprometido() from public, anon, authenticated;

-- Cotizador: el estado (sin / poco / ok) y los bultos salen del disponible
create or replace function stock_cotizador()
returns table (codigo text, estado text, bultos numeric, actualizado timestamptz)
language sql stable security definer set search_path = public as $$
  with t as (
    select s.id_articulo, s.actualizado,
           s.bultos + case when coalesce(a.unidades, 0) > 0 then s.unidades::numeric / a.unidades else 0 end - coalesce(c.bultos, 0) as disp
    from stock s
    left join articulos a on a.codigo::text = s.id_articulo::text
    left join _comprometido() c on c.id_articulo = s.id_articulo)
  select t.id_articulo::text,
         case when t.disp <= 0 then 'sin' when t.disp < 5 then 'poco' else 'ok' end,
         case when es_vendedor() then greatest(floor(t.disp), 0) else null end,
         t.actualizado
  from t
$$;

-- Análisis de stock de la matinal (matinal_extra, ver matinal_cierre.sql): se aplicó con un parche en la base,
-- reemplazando el cálculo de "bultos" de la CTE st por:
--   greatest(s.b + case when coalesce(s.uxb, 0) > 0 then s.u / s.uxb else 0 end
--            - coalesce((select c.bultos from _comprometido() c where c.id_articulo = s.cod), 0), 0) as bultos
