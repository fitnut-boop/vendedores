-- Lo que se le pidió al proveedor (Nestlé) y cuánto suele tardar, para mostrarlo en el cotizador junto al stock.
create table if not exists pedidos_proveedor (
  id_articulo integer primary key,            -- mismo código que el stock de Chess (columna ARTÍCULO del punto de pedido)
  proveedor text not null default 'NESTLE',
  bultos numeric not null default 0,          -- bultos ya pedidos y todavía sin recibir
  ultimo_pedido date,                         -- fecha del último pedido de ese artículo
  actualizado timestamptz not null default now()
);
create table if not exists lead_time_proveedor (
  proveedor text primary key,
  dias integer not null,                      -- días típicos entre el pedido y la primera entrega
  dias_min integer, dias_max integer, muestras integer,
  actualizado timestamptz not null default now()
);
alter table pedidos_proveedor enable row level security;
alter table lead_time_proveedor enable row level security;

-- La copia que hace Apps Script desde Drive (mismo token que el resto de las copias)
create or replace function pedidos_proveedor_importar(token text, p_items jsonb, p_lead jsonb)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare n integer;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  delete from pedidos_proveedor where proveedor = coalesce(p_lead->>'proveedor', 'NESTLE');
  insert into pedidos_proveedor (id_articulo, proveedor, bultos, ultimo_pedido, actualizado)
  select (x->>'a')::int, coalesce(p_lead->>'proveedor', 'NESTLE'), coalesce((x->>'b')::numeric, 0), nullif(x->>'f', '')::date, now()
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x where coalesce((x->>'b')::numeric, 0) > 0;
  get diagnostics n = row_count;
  if p_lead ? 'dias' then
    insert into lead_time_proveedor (proveedor, dias, dias_min, dias_max, muestras, actualizado)
    values (coalesce(p_lead->>'proveedor', 'NESTLE'), (p_lead->>'dias')::int, (p_lead->>'min')::int, (p_lead->>'max')::int, (p_lead->>'muestras')::int, now())
    on conflict (proveedor) do update set dias = excluded.dias, dias_min = excluded.dias_min, dias_max = excluded.dias_max, muestras = excluded.muestras, actualizado = now();
  end if;
  return jsonb_build_object('ok', true, 'articulos', n);
end $f$;
revoke execute on function pedidos_proveedor_importar(text, jsonb, jsonb) from public;
grant execute on function pedidos_proveedor_importar(text, jsonb, jsonb) to anon, authenticated;

-- Lo que lee el cotizador (como stock_cotizador, lo ve cualquiera que ya ve el stock)
create or replace function pedidos_proveedor_cotizador()
returns table(codigo text, bultos numeric, ultimo_pedido date, dias integer, actualizado timestamptz)
language sql stable security definer set search_path = public as $f$
  select p.id_articulo::text, p.bultos, p.ultimo_pedido, l.dias, p.actualizado
  from pedidos_proveedor p left join lead_time_proveedor l on l.proveedor = p.proveedor;
$f$;
revoke execute on function pedidos_proveedor_cotizador() from public;
grant execute on function pedidos_proveedor_cotizador() to anon, authenticated;

-- Segunda parte (ya ejecutada): lo facturado por el proveedor y todavía sin ingresar
alter table pedidos_proveedor add column if not exists facturado_bultos numeric not null default 0;
alter table pedidos_proveedor add column if not exists fecha_factura date;
-- pedidos_proveedor_importar: ahora inserta también facturado_bultos (x->>'fb') y fecha_factura (x->>'ff'), y guarda las filas con bultos > 0 o facturado > 0
-- pedidos_proveedor_cotizador: devuelve además facturado_bultos y fecha_factura
-- (las funciones completas viven en la base; el código que las llama está en app-compras/PedidosCotizador.gs)
