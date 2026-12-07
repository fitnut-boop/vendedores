-- Reuniones 1 a 1 (supervisor con cada vendedor, una por mes). Solo las ven jefes y administradores.
alter table matinales add column if not exists id_vendedor integer;
alter table matinales drop constraint if exists matinales_tipo_check;
alter table matinales add constraint matinales_tipo_check check (tipo in ('matinal', 'vespertina', 'uno_a_uno'));
grant select (id_vendedor) on matinales to authenticated;

-- Los vendedores nunca ven un 1 a 1 (ni sus archivos ni su foto de datos)
drop policy if exists mat_leer on matinales;
create policy mat_leer on matinales for select to authenticated using (es_jefe() or (tipo <> 'uno_a_uno' and estado in ('activa', 'cerrada') and es_vendedor()));
drop policy if exists matarch_leer on matinal_archivos;
create policy matarch_leer on matinal_archivos for select to authenticated using (
  es_jefe() or (es_vendedor() and exists (select 1 from matinales m where m.id = matinal_id and m.tipo <> 'uno_a_uno' and m.estado in ('activa', 'cerrada'))));

create or replace function matinal_snapshot(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare s jsonb; mi integer;
begin
  if not es_vendedor() then raise exception 'Ingresa con tu usuario'; end if;
  select m.snapshot into s from matinales m where m.id = p_id and (es_jefe() or (m.estado in ('activa', 'cerrada') and m.tipo <> 'uno_a_uno'));
  if s is null then return null; end if;
  if es_jefe() then return s; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  return jsonb_build_object('generado', s->'generado', 'periodo', s->'periodo',
    'datos', coalesce((select jsonb_agg(d) from jsonb_array_elements(s->'datos') d where (d->>'id')::int = mi), '[]'::jsonb));
end $f$;
revoke execute on function matinal_snapshot(uuid) from public, anon;
grant execute on function matinal_snapshot(uuid) to authenticated;

-- Datos del vendedor para el 1 a 1 (mes de p_fecha, hasta p_fecha). p_prev_ids = clientes sugeridos en el 1 a 1 anterior, para ver cuántos se resolvieron.
create or replace function uno_a_uno_datos(p_vendedor integer, p_fecha date, p_prev_ids integer[] default '{}')
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare
  ini date := date_trunc('month', p_fecha)::date;
  ini_p date := (date_trunc('month', p_fecha) - interval '1 month')::date;
  fin_p date;
  nom text; cats jsonb; cuen jsonb; perd jsonb; frec jsonb; efi jsonb; rech jsonb; comp jsonb;
begin
  if not es_jefe() then raise exception 'Solo supervision'; end if;
  fin_p := least(ini_p + (p_fecha - ini), ini - 1);
  select nombre_mostrar into nom from vendedores_config where id = p_vendedor;

  -- Categorías: kg por categoría contra el mes anterior al mismo día
  select coalesce(jsonb_agg(to_jsonb(x) order by x.kg desc nulls last), '[]'::jsonb) into cats from (
    select coalesce(mc.cat, 'Sin categoría') as cat,
      round(coalesce(sum(va.bultos * coalesce(ap.kg_bulto, 0)) filter (where va.fecha between ini and p_fecha), 0)) as kg,
      round(coalesce(sum(va.bultos * coalesce(ap.kg_bulto, 0)) filter (where va.fecha between ini_p and fin_p), 0)) as kg_ant,
      round(coalesce(sum(va.bultos * coalesce(ap.kg_bulto, 0)) filter (where va.fecha between ini_p and ini - 1), 0)) as kg_ant_total
    from ventas_art va
    left join articulos_peso ap on ap.id_articulo = va.id_articulo
    left join mapa_categorias() mc on mc.id_articulo = va.id_articulo
    where va.id_vendedor = p_vendedor and va.fecha between ini_p and p_fecha
    group by 1) x where x.kg > 0 or x.kg_ant > 0;

  -- Cuentas corrientes de los clientes de su ruta: puntaje = 65% monto vencido + 35% antigüedad (tope 120 días)
  with cl as (
    select distinct rc.id_cliente from ruta_clientes rc
    join rutas ru on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false)),
  cc as (
    select c.codigo as id_cliente, coalesce(nullif(k.fantasia, ''), k.razon, 'Cliente ' || c.codigo) as cliente, coalesce(c.saldo, 0) as saldo, coalesce(c.vencido, 0) as vencido, coalesce(c.antiguedad, 0) as antiguedad, c.ultima_gestion
    from cuentas_corrientes c join cl on cl.id_cliente = c.codigo left join clientes k on k.n = c.codigo
    where c.tipo = 'CL' and coalesce(c.vencido, 0) > 0),
  mx as (select greatest(max(vencido), 1) as m from cc),
  pt as (select cc.*, round(100 * (0.65 * cc.vencido / mx.m + 0.35 * least(cc.antiguedad, 120) / 120.0)) as puntaje from cc, mx)
  select jsonb_build_object(
    'archivo', (select fecha_archivo from cuentas_meta where id = 1),
    'clientes', (select count(*) from pt), 'vencido', (select coalesce(round(sum(vencido)), 0) from pt), 'saldo', (select coalesce(round(sum(saldo)), 0) from pt),
    'sugeridas', (select coalesce(jsonb_agg(to_jsonb(y) order by y.puntaje desc), '[]'::jsonb) from (select id_cliente, cliente, round(saldo) as saldo, round(vencido) as vencido, antiguedad, ultima_gestion, puntaje from pt order by puntaje desc limit 10) y),
    'previas', (select coalesce(jsonb_agg(jsonb_build_object('id_cliente', i, 'cliente', coalesce(nullif(k.fantasia, ''), k.razon), 'vencido', coalesce((select round(c2.vencido) from cuentas_corrientes c2 where c2.tipo = 'CL' and c2.codigo = i), 0))), '[]'::jsonb)
                from unnest(p_prev_ids) as i left join clientes k on k.n = i))
  into cuen;

  -- Clientes perdidos: compraban y hace más de 30 días que no compran (hasta 180 días)
  with cl as (
    select distinct rc.id_cliente from ruta_clientes rc
    join rutas ru on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false)),
  u as (select vd.id_cliente, max(vd.fecha) as ult, sum(vd.importe) as hist, count(distinct vd.fecha) as compras
        from ventas_dia vd where vd.id_cliente in (select id_cliente from cl) and vd.fecha <= p_fecha group by 1),
  p as (select u.*, coalesce(nullif(k.fantasia, ''), k.razon, 'Cliente ' || u.id_cliente) as cliente from u left join clientes k on k.n = u.id_cliente where u.ult < p_fecha - 30 and u.ult >= p_fecha - 180)
  select jsonb_build_object('total', (select count(*) from p), 'lista', (select coalesce(jsonb_agg(to_jsonb(y) order by y.hist desc), '[]'::jsonb)
         from (select id_cliente, cliente, ult as ultima, (p_fecha - ult) as dias, round(hist) as hist, compras from p order by hist desc limit 25) y))
  into perd;

  -- Frecuencia de compra (días distintos con compra por cliente) contra el mes anterior al mismo día
  select jsonb_build_object(
    'actual', (select jsonb_build_object('clientes', count(*), 'prom', coalesce(round(avg(d), 2), 0), 'una', count(*) filter (where d = 1), 'dos', count(*) filter (where d = 2), 'tres', count(*) filter (where d = 3), 'cuatro_mas', count(*) filter (where d >= 4))
               from (select count(distinct vd.fecha) as d from ventas_dia vd where vd.id_vendedor = p_vendedor and vd.fecha between ini and p_fecha group by vd.id_cliente) z),
    'anterior', (select jsonb_build_object('clientes', count(*), 'prom', coalesce(round(avg(d), 2), 0), 'una', count(*) filter (where d = 1), 'dos', count(*) filter (where d = 2), 'tres', count(*) filter (where d = 3), 'cuatro_mas', count(*) filter (where d >= 4))
               from (select count(distinct vd.fecha) as d from ventas_dia vd where vd.id_vendedor = p_vendedor and vd.fecha between ini_p and fin_p group by vd.id_cliente) z))
  into frec;

  -- Eficiencia por ruta: clientes de la ruta y cuántos compraron en el mes
  select coalesce(jsonb_agg(to_jsonb(y) order by y.descripcion), '[]'::jsonb) into efi from (
    select ru.descripcion, ru.dias_visita, count(distinct rc.id_cliente) as clientes,
      count(distinct rc.id_cliente) filter (where exists (select 1 from ventas_dia vd where vd.id_cliente = rc.id_cliente and vd.fecha between ini and p_fecha)) as compraron
    from rutas ru join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false)
    group by ru.id_sucursal, ru.id_fuerza, ru.id_modo, ru.id_ruta, ru.descripcion, ru.dias_visita) y;

  -- Rechazos y pedidos con problemas de los ultimos 30 dias (de la app de logística)
  select jsonb_build_object(
    'pedidos', (select count(*) from logistica_pedidos lp where translate(lower(lp.vendedor), 'áéíóú', 'aeiou') = translate(lower(nom), 'áéíóú', 'aeiou') and lp.dia between p_fecha - 29 and p_fecha),
    'detalle', (select coalesce(jsonb_agg(to_jsonb(y) order by y.dia desc), '[]'::jsonb) from (
        select lp.pedido, lp.dia, lp.cliente, round(lp.importe) as importe, lp.estado, lp.detalle from logistica_pedidos lp
        where translate(lower(lp.vendedor), 'áéíóú', 'aeiou') = translate(lower(nom), 'áéíóú', 'aeiou') and lp.dia between p_fecha - 29 and p_fecha and lp.estado in ('parcial', 'total', 'noSalio')) y))
  into rech;

  -- Compromisos de venta diaria del mes
  select coalesce(jsonb_agg(to_jsonb(y) order by y.fecha), '[]'::jsonb) into comp from (
    select c.fecha, c.kg_compromiso as compromiso, c.kg_requerido as requerido,
      coalesce((select round(sum(vd.kg)) from ventas_dia vd where vd.fecha = c.fecha and vd.id_vendedor = c.id_vendedor), 0) as vendido
    from compromisos_dia c where c.id_vendedor = p_vendedor and c.fecha between ini and p_fecha) y;

  return jsonb_build_object('vendedor', nom, 'fecha', p_fecha, 'categorias', cats, 'cuentas', cuen, 'perdidos', perd, 'frecuencia', frec, 'eficiencia', efi, 'rechazos', rech, 'compromisos', comp);
end $f$;
revoke execute on function uno_a_uno_datos(integer, date, integer[]) from public, anon;
grant execute on function uno_a_uno_datos(integer, date, integer[]) to authenticated;
