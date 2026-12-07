create table if not exists logistica_pedidos (
  pedido text primary key, dia date not null, cod text, cliente text, vendedor text, transportista text, factura text,
  importe numeric, pago text, estado text, detalle text, cargado timestamptz, actualizado timestamptz default now());
create index if not exists logistica_pedidos_dia on logistica_pedidos (dia);
alter table logistica_pedidos enable row level security;

create or replace function logistica_importar(token text, filas jsonb, p_desde date, p_hasta date)
returns integer language plpgsql security definer set search_path = public as $f$
declare n integer;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  delete from logistica_pedidos where dia between p_desde and p_hasta;
  insert into logistica_pedidos (pedido, dia, cod, cliente, vendedor, transportista, factura, importe, pago, estado, detalle, cargado)
  select distinct on (x.pedido) x.pedido, x.dia, x.cod, x.cliente, x.vendedor, x.transportista, x.factura, x.importe, x.pago, x.estado, x.detalle, x.cargado
  from jsonb_to_recordset(filas) as x(pedido text, dia date, cod text, cliente text, vendedor text, transportista text, factura text, importe numeric, pago text, estado text, detalle text, cargado timestamptz)
  where x.pedido is not null and x.pedido <> ''
  on conflict (pedido) do update set dia = excluded.dia, cod = excluded.cod, cliente = excluded.cliente, vendedor = excluded.vendedor, transportista = excluded.transportista,
    factura = excluded.factura, importe = excluded.importe, pago = excluded.pago, estado = excluded.estado, detalle = excluded.detalle, cargado = excluded.cargado, actualizado = now();
  get diagnostics n = row_count; return n;
end $f$;
revoke execute on function logistica_importar(text, jsonb, date, date) from public;
grant execute on function logistica_importar(text, jsonb, date, date) to anon, authenticated;

create or replace function _matinal_datos(p_vendedor integer, p_desde date, p_hasta date, p_fecha date, p_meses integer)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare ped jsonb; fac jsonb; ent jsonb; rut jsonb; alt jsonb; dsem text; ini_mes date := date_trunc('month', p_fecha)::date;
begin
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha_pedido, x.importe desc), '[]'::jsonb) into ped from (
    select pp.id_pedido, pp.fecha_pedido, pp.id_cliente, coalesce(nullif(c.fantasia,''), c.razon) as cliente,
           round(sum(pp.bultos),1) as bultos, round(sum(pp.importe)) as importe, min(pp.fecha_entrega) as fecha_entrega, bool_and(pp.facturado) as facturado
    from pedidos_dia pp left join clientes c on c.n = pp.id_cliente
    where pp.id_vendedor = p_vendedor and pp.fecha_pedido between p_desde and p_hasta
    group by pp.id_pedido, pp.fecha_pedido, pp.id_cliente, c.fantasia, c.razon) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha, x.importe desc), '[]'::jsonb) into fac from (
    select vd.fecha, vd.id_cliente, coalesce(nullif(c.fantasia,''), c.razon) as cliente,
           round(sum(vd.bultos),1) as bultos, round(sum(vd.importe)) as importe
    from ventas_dia vd left join clientes c on c.n = vd.id_cliente
    where vd.id_vendedor = p_vendedor and vd.fecha between p_desde and p_hasta
    group by vd.fecha, vd.id_cliente, c.fantasia, c.razon) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.dia, x.importe desc), '[]'::jsonb) into ent from (
    select lp.pedido, lp.dia, lp.cliente, lp.importe, lp.estado, lp.detalle, lp.pago, lp.transportista, lp.factura
    from logistica_pedidos lp join vendedores_config vc on vc.id = p_vendedor
    where translate(lower(lp.vendedor), 'áéíóú', 'aeiou') = translate(lower(vc.nombre_mostrar), 'áéíóú', 'aeiou')
      and lp.dia between p_desde and p_hasta) x;

  dsem := (extract(isodow from p_fecha)::int + 1)::text;
  with rc as (
    select distinct on (rc.id_cliente) rc.id_cliente, ru.descripcion
    from rutas ru
    join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada,false)
      and dsem = any (regexp_split_to_array(coalesce(ru.dias_visita,''), '[,\s]+'))
    order by rc.id_cliente, ru.descripcion),
  ult as (select vd.id_cliente, max(vd.fecha) as f, coalesce(sum(vd.importe) filter (where vd.fecha < ini_mes), 0) as prev_imp,
                 count(*) filter (where vd.fecha >= ini_mes) as este_mes
          from ventas_dia vd where vd.id_cliente in (select id_cliente from rc) group by vd.id_cliente),
  base as (
    select rc.id_cliente, rc.descripcion, coalesce(nullif(c.fantasia,''), c.razon) as cliente, u.f as ultima, u.prev_imp, coalesce(u.este_mes, 0) as este_mes
    from rc left join clientes c on c.n = rc.id_cliente left join ult u on u.id_cliente = rc.id_cliente)
  select jsonb_build_object(
    'total', (select count(*) from base),
    'inactivos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.dias_sin_comprar desc nulls first), '[]'::jsonb) from (
        select b.cliente, b.id_cliente, b.descripcion, b.ultima as ultima_compra, (p_fecha - b.ultima) as dias_sin_comprar from base b
        where b.ultima is null or p_fecha - b.ultima > 30 order by (p_fecha - b.ultima) desc nulls first limit 30) x),
    'grandes', (select coalesce(jsonb_agg(to_jsonb(x) order by x.importe_anterior desc), '[]'::jsonb) from (
        select b.cliente, b.id_cliente, b.descripcion, round(b.prev_imp) as importe_anterior, b.ultima as ultima_compra from base b
        where b.prev_imp > 0 and b.este_mes = 0 order by b.prev_imp desc limit 15) x),
    'cuentas', (select coalesce(jsonb_agg(to_jsonb(x) order by x.vencido desc), '[]'::jsonb) from (
        select b.cliente, b.id_cliente, b.descripcion, round(cc.saldo) as saldo, round(cc.vencido) as vencido, cc.antiguedad, cc.ultima_gestion
        from base b join cuentas_corrientes cc on cc.tipo = 'CL' and cc.codigo = b.id_cliente
        where coalesce(cc.vencido, 0) > 0 order by cc.vencido desc limit 25) x)
  ) into rut;

  select jsonb_build_object('desde', (p_fecha - make_interval(months => p_meses))::date, 'altas', count(*),
    'compraron', count(*) filter (where exists (select 1 from ventas_dia vd where vd.id_cliente = a.n and vd.id_vendedor = p_vendedor)),
    'detalle', coalesce(jsonb_agg(jsonb_build_object('cliente', a.nombre, 'alta', a.fecha_alta,
        'compro', exists (select 1 from ventas_dia vd where vd.id_cliente = a.n and vd.id_vendedor = p_vendedor)) order by a.fecha_alta desc), '[]'::jsonb))
  into alt from (
    select c.n, coalesce(nullif(c.fantasia,''), c.razon) as nombre, c.fecha_alta from clientes c
    where c.fecha_alta >= (p_fecha - make_interval(months => p_meses))::date
      and c.n in (select rc.id_cliente from ruta_clientes rc join rutas ru on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta
                  where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada,false))) a;

  return jsonb_build_object('pedidos', ped, 'entregas', ent, 'facturado', fac, 'ruta', rut, 'altas', alt);
end $f$;
revoke execute on function _matinal_datos(integer, date, date, date, integer) from public, anon, authenticated;

