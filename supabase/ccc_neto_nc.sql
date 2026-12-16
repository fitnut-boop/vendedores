-- CCC por categoría: las notas de crédito que corresponden a facturas de un mes anterior no deben restar en el mes actual.
-- Sin el dato de la factura de origen, se netea por cliente + artículo dentro de cada mes: lo que una NC resta se descuenta de las
-- compras del MISMO mes del mismo artículo y lo que sobra (porque la factura era de un mes anterior) se ignora.
create or replace function ventas_neto(desde date, hasta date)
returns table (id_cliente integer, id_articulo integer, fecha date, bultos numeric)
language sql stable security definer set search_path = public as $$
  select x.id_cliente, x.id_articulo, x.m, greatest(sum(x.bultos), 0)
  from (select v.id_cliente, v.id_articulo, date_trunc('month', v.fecha)::date m, v.bultos
        from ventas_art v
        where v.fecha between (date_trunc('month', desde) - interval '1 month')::date and hasta) x
  group by 1, 2, 3
$$;
revoke execute on function ventas_neto(date, date) from public, anon, authenticated;
-- Además, en ccc_avance (ver ccc_categorias.sql) "from ventas_art v join ..." pasó a "from ventas_neto(desde, hasta) v join ..." (dos lugares).
