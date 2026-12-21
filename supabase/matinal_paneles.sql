-- Matinal por paneles + compromiso de clientes + ruta con todos los clientes (ejecutado en Supabase)
-- 1) Panel que Mati liberó para los vendedores (cantidad de paneles visibles, en el orden de la reunión)
alter table matinales add column if not exists pagina_liberada integer not null default 1;

-- 2) Compromiso de clientes con compra, además del de kg
alter table compromisos_dia add column if not exists clientes_compromiso integer;
alter table compromisos_dia add column if not exists clientes_requerido numeric not null default 0;
alter table compromisos_dia add column if not exists clientes_minimo integer not null default 0;
drop function if exists compromiso_guardar(date, integer, numeric, numeric);
create or replace function compromiso_guardar(p_fecha date, p_vendedor integer, p_kg numeric, p_requerido numeric, p_clientes integer default null, p_clientes_req numeric default 0)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare mi integer; minimo numeric; previo numeric; prev_cli integer; min_cli integer; hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if auth.uid() is null then raise exception 'Ingresa con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  if not (es_jefe() or mi = p_vendedor) then raise exception 'Solo podes cargar tu propio compromiso'; end if;
  if not es_jefe() and p_fecha < hoy then raise exception 'El compromiso de un dia que ya paso no se puede cargar'; end if;
  minimo := ceil(greatest(coalesce(p_requerido, 0), 0) * 0.75);
  if p_kg is null or p_kg <= 0 or p_kg < minimo then raise exception 'El compromiso no puede ser menor a % kg (el 75%% de lo que hay que vender por dia)', greatest(minimo, 1); end if;
  min_cli := ceil(greatest(coalesce(p_clientes_req, 0), 0) * 0.75);
  if p_clientes is not null and (p_clientes <= 0 or p_clientes < min_cli) then raise exception 'Los clientes con compra no pueden ser menos de % (el 75%% de lo que hay que lograr por dia)', greatest(min_cli, 1); end if;
  select kg_compromiso, clientes_compromiso into previo, prev_cli from compromisos_dia where fecha = p_fecha and id_vendedor = p_vendedor;
  if previo is not null and not es_jefe() and p_kg < previo then raise exception 'Ya te comprometiste con % kg: solo lo podes subir', previo; end if;
  if prev_cli is not null and p_clientes is not null and not es_jefe() and p_clientes < prev_cli then raise exception 'Ya te comprometiste con % clientes: solo lo podes subir', prev_cli; end if;
  insert into compromisos_dia (fecha, id_vendedor, kg_compromiso, kg_requerido, kg_minimo, clientes_compromiso, clientes_requerido, clientes_minimo, creado_por)
  values (p_fecha, p_vendedor, p_kg, greatest(coalesce(p_requerido, 0), 0), minimo, p_clientes, greatest(coalesce(p_clientes_req, 0), 0), min_cli, auth.uid())
  on conflict (fecha, id_vendedor) do update set kg_compromiso = excluded.kg_compromiso, kg_requerido = excluded.kg_requerido, kg_minimo = excluded.kg_minimo,
    clientes_compromiso = coalesce(excluded.clientes_compromiso, compromisos_dia.clientes_compromiso), clientes_requerido = excluded.clientes_requerido, clientes_minimo = excluded.clientes_minimo, actualizado_en = now();
  return jsonb_build_object('ok', true, 'kg', p_kg, 'minimo', minimo, 'clientes', p_clientes);
end $f$;
revoke execute on function compromiso_guardar(date, integer, numeric, numeric, integer, numeric) from public, anon;
grant execute on function compromiso_guardar(date, integer, numeric, numeric, integer, numeric) to authenticated;

-- 3) Ruta del dia: la ruta respeta la semana del ciclo y se devuelve la lista de TODOS los clientes (con marcas para los filtros)
do $b$ declare d text; d2 text; begin
  d := pg_get_functiondef('_matinal_datos(integer,date,date,date,integer)'::regprocedure);
  d2 := replace(d, 'and dsem = any (regexp_split_to_array(coalesce(ru.dias_visita,''''), ''[,\s]+''))', 'and _ruta_toca(ru.periodicidad, ru.semana, p_fecha) and dsem = any (regexp_split_to_array(coalesce(ru.dias_visita,''''), ''[,\s]+''))');
  d2 := replace(d2, '''total'', (select count(*) from base),', '''total'', (select count(*) from base), ''clientes'', (select coalesce(jsonb_agg(to_jsonb(x) order by x.cliente), ''[]''::jsonb) from (select b.cliente, b.id_cliente, b.ultima as ultima_compra, (p_fecha - b.ultima) as dias_sin_comprar, b.este_mes > 0 as compro_mes, (b.ultima is null or p_fecha - b.ultima > 30) as inactivo, (b.prev_imp > 0 and b.este_mes = 0) as grande, exists (select 1 from cuentas_corrientes cc where cc.tipo = ''CL'' and cc.codigo = b.id_cliente and coalesce(cc.vencido, 0) > 0) as deuda from base b) x),');
  if d2 = d then raise exception 'no se pudo parchar'; end if;
  execute d2;
end $b$;

-- La tabla matinales solo deja leer columnas permitidas: sumar la nueva
grant select (pagina_liberada) on matinales to authenticated;

-- Kilos vendidos por día de un vendedor (para repartir el objetivo semanal según el peso de cada día en la matinal)
create or replace function kg_por_dia(p_vendedor integer, p_desde date, p_hasta date)
returns table (fecha date, kg numeric) language sql stable security definer set search_path = public as $$
  select vd.fecha, sum(vd.kg) from ventas_dia vd where vd.id_vendedor = p_vendedor and vd.fecha between p_desde and p_hasta group by vd.fecha
$$;
revoke execute on function kg_por_dia(integer, date, date) from public, anon;
grant execute on function kg_por_dia(integer, date, date) to authenticated;

-- ===== 2026-12-21: el supervisor puede editar compromisos sin el mínimo del 75%; categorías por vendedor =====
create or replace function compromiso_guardar(p_fecha date, p_vendedor integer, p_kg numeric, p_requerido numeric, p_clientes integer default null, p_clientes_req numeric default 0)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare mi integer; minimo numeric; previo numeric; prev_cli integer; min_cli integer; hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if auth.uid() is null then raise exception 'Ingresa con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  if not (es_jefe() or mi = p_vendedor) then raise exception 'Solo podes cargar tu propio compromiso'; end if;
  if not es_jefe() and p_fecha < hoy then raise exception 'El compromiso de un dia que ya paso no se puede cargar'; end if;
  minimo := ceil(greatest(coalesce(p_requerido, 0), 0) * 0.75);
  if p_kg is null or p_kg <= 0 or (not es_jefe() and p_kg < minimo) then raise exception 'El compromiso no puede ser menor a % kg (el 75%% de lo que hay que vender por dia)', greatest(minimo, 1); end if;
  min_cli := ceil(greatest(coalesce(p_clientes_req, 0), 0) * 0.75);
  if p_clientes is not null and (p_clientes <= 0 or (not es_jefe() and p_clientes < min_cli)) then raise exception 'Los clientes con compra no pueden ser menos de % (el 75%% de lo que hay que lograr por dia)', greatest(min_cli, 1); end if;
  select kg_compromiso, clientes_compromiso into previo, prev_cli from compromisos_dia where fecha = p_fecha and id_vendedor = p_vendedor;
  if previo is not null and not es_jefe() and p_kg < previo then raise exception 'Ya te comprometiste con % kg: solo lo podes subir', previo; end if;
  if prev_cli is not null and p_clientes is not null and not es_jefe() and p_clientes < prev_cli then raise exception 'Ya te comprometiste con % clientes: solo lo podes subir', prev_cli; end if;
  insert into compromisos_dia (fecha, id_vendedor, kg_compromiso, kg_requerido, kg_minimo, clientes_compromiso, clientes_requerido, clientes_minimo, creado_por)
  values (p_fecha, p_vendedor, p_kg, greatest(coalesce(p_requerido, 0), 0), minimo, p_clientes, greatest(coalesce(p_clientes_req, 0), 0), min_cli, auth.uid())
  on conflict (fecha, id_vendedor) do update set kg_compromiso = excluded.kg_compromiso, kg_requerido = excluded.kg_requerido, kg_minimo = excluded.kg_minimo,
    clientes_compromiso = coalesce(excluded.clientes_compromiso, compromisos_dia.clientes_compromiso), clientes_requerido = excluded.clientes_requerido, clientes_minimo = excluded.clientes_minimo, actualizado_en = now();
  return jsonb_build_object('ok', true, 'kg', p_kg, 'minimo', minimo, 'clientes', p_clientes);
end $f$;

-- Categorías por vendedor (kg acumulados del mes y del mes anterior hasta el mismo día). Cada cliente se atribuye al vendedor de su ruta.
create or replace function categorias_por_vendedor(desde date, hasta date)
returns table (id_vendedor integer, categoria text, kg_acum numeric, kg_mes_ant numeric)
language sql stable security definer set search_path = public as $$
  with cv as (
    select distinct on (rc.id_cliente) rc.id_cliente, r.id_vendedor
    from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
    where not coalesce(r.anulada, false) and r.id_vendedor is not null order by rc.id_cliente, r.id_ruta),
  seg as (
    select a.id_articulo, categoria_de(coalesce(nullif(ac.segmento, ''), mm.segmento)) cat
    from (select id_articulo from articulos_cat union select id_articulo from articulos_segmento_manual union select id_articulo from articulo_mes) a
    left join articulos_cat ac on ac.id_articulo = a.id_articulo left join articulos_segmento_manual mm on mm.id_articulo = a.id_articulo),
  lim as (select date_trunc('month', desde)::date m0, (date_trunc('month', desde) - interval '1 month')::date a0,
          least((date_trunc('month', desde) - interval '1 month')::date + (hasta - date_trunc('month', desde)::date), (date_trunc('month', desde) - interval '1 day')::date) a1)
  select cv.id_vendedor, s.cat,
         coalesce(sum(a.bultos * p.kg_bulto) filter (where a.fecha between lim.m0 and hasta), 0),
         coalesce(sum(a.bultos * p.kg_bulto) filter (where a.fecha between lim.a0 and lim.a1), 0)
  from ventas_art a join articulos_peso p on p.id_articulo = a.id_articulo join seg s on s.id_articulo = a.id_articulo
  join cv on cv.id_cliente = a.id_cliente cross join lim
  where a.fecha >= lim.a0 and a.fecha <= hasta and s.cat is not null
  group by cv.id_vendedor, s.cat
$$;
revoke execute on function categorias_por_vendedor(date, date) from public, anon;
grant execute on function categorias_por_vendedor(date, date) to authenticated;


-- Desglose de una categoría: por segmento, por producto y por vendedor (kg del mes y del mes anterior hasta el mismo día)
create or replace function categoria_detalle(desde date, hasta date, p_cat text)
returns table (tipo text, clave text, nombre text, kg_acum numeric, kg_mes_ant numeric)
language plpgsql stable security definer set search_path = public as $f$
begin
  if not es_jefe() then raise exception 'Solo supervisores'; end if;
  return query
  with cv as (
    select distinct on (rc.id_cliente) rc.id_cliente, r.id_vendedor
    from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
    where not coalesce(r.anulada, false) and r.id_vendedor is not null order by rc.id_cliente, r.id_ruta),
  seg as (
    select a.id_articulo, coalesce(nullif(ac.segmento, ''), mm.segmento) sg, ac.descripcion
    from (select id_articulo from articulos_cat union select id_articulo from articulos_segmento_manual) a
    left join articulos_cat ac on ac.id_articulo = a.id_articulo left join articulos_segmento_manual mm on mm.id_articulo = a.id_articulo),
  lim as (select date_trunc('month', desde)::date m0, (date_trunc('month', desde) - interval '1 month')::date a0,
          least((date_trunc('month', desde) - interval '1 month')::date + (hasta - date_trunc('month', desde)::date), (date_trunc('month', desde) - interval '1 day')::date) a1),
  v as (
    select s.id_articulo, s.sg, s.descripcion, cv.id_vendedor,
           a.bultos * p.kg_bulto kg, (a.fecha between lim.m0 and hasta) es_act
    from ventas_art a join articulos_peso p on p.id_articulo = a.id_articulo join seg s on s.id_articulo = a.id_articulo
    left join cv on cv.id_cliente = a.id_cliente cross join lim
    where categoria_de(s.sg) = upper(p_cat) and ((a.fecha between lim.m0 and hasta) or (a.fecha between lim.a0 and lim.a1)))
  select 'seg'::text, coalesce(v.sg, '—'), coalesce(v.sg, 'Sin segmento'), coalesce(sum(kg) filter (where es_act), 0), coalesce(sum(kg) filter (where not es_act), 0) from v group by v.sg
  union all
  select 'art', v.id_articulo::text, coalesce(v.descripcion, 'Artículo ' || v.id_articulo), coalesce(sum(kg) filter (where es_act), 0), coalesce(sum(kg) filter (where not es_act), 0) from v group by v.id_articulo, v.descripcion
  union all
  select 'vend', coalesce(v.id_vendedor::text, '—'), coalesce(vc.nombre_mostrar, 'Sin vendedor'), coalesce(sum(kg) filter (where es_act), 0), coalesce(sum(kg) filter (where not es_act), 0) from v left join vendedores_config vc on vc.id = v.id_vendedor group by v.id_vendedor, vc.nombre_mostrar;
end $f$;
revoke execute on function categoria_detalle(date, date, text) from public, anon;
grant execute on function categoria_detalle(date, date, text) to authenticated;
