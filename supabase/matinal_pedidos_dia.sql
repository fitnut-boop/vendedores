-- Todos los pedidos por fecha de alta (facturados o no), para la matinal
create table if not exists pedidos_dia (
  id_pedido text not null, linea integer not null, fecha_pedido date not null, fecha_entrega date,
  id_vendedor integer, id_cliente integer, id_articulo integer,
  bultos numeric default 0, unidades numeric default 0, importe numeric default 0, facturado boolean default false,
  primary key (id_pedido, linea));
create index if not exists pedidos_dia_fecha on pedidos_dia (fecha_pedido, id_vendedor);
alter table pedidos_dia enable row level security;

create or replace function reemplazar_pedidos_dia(filas jsonb)
returns void language plpgsql security definer set search_path = public as $f$
begin
  delete from pedidos_dia where true;
  insert into pedidos_dia (id_pedido, linea, fecha_pedido, fecha_entrega, id_vendedor, id_cliente, id_articulo, bultos, unidades, importe, facturado)
  select x.id_pedido, x.linea, x.fecha_pedido, nullif(x.fecha_entrega, '')::date, x.id_vendedor, x.id_cliente, x.id_articulo, x.bultos, x.unidades, x.importe, coalesce(x.facturado, false)
  from jsonb_to_recordset(filas) as x(id_pedido text, linea integer, fecha_pedido date, fecha_entrega text, id_vendedor integer, id_cliente integer, id_articulo integer, bultos numeric, unidades numeric, importe numeric, facturado boolean)
  on conflict (id_pedido, linea) do nothing;
end $f$;
revoke execute on function reemplazar_pedidos_dia(jsonb) from public, anon, authenticated;
grant execute on function reemplazar_pedidos_dia(jsonb) to service_role;
