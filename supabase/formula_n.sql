-- Fórmula N (concurso mensual de Nestlé): puntos por cliente. La mecánica cambia todos los meses: todo sale de fn_config, nada fijo en el código.
-- Reglas: especificación de Gonzalo del 23/12/2026. Las ventas las guarda sync-chess (tarea ventas) en fn_ventas.
create table if not exists fn_ventas (
  fecha date not null, id_vendedor integer not null, id_cliente integer not null, id_articulo integer not null, neto numeric not null default 0,
  primary key (fecha, id_vendedor, id_cliente, id_articulo));
create table if not exists fn_articulos (id_articulo integer primary key, descripcion text not null default '', proveedor text not null default '');
create table if not exists fn_config (periodo date primary key check (extract(day from periodo) = 1), datos jsonb not null, actualizado timestamptz not null default now(), por uuid);
create table if not exists fn_cnc (periodo date not null, id_cliente integer not null, primary key (periodo, id_cliente));
-- Clientes anulados en el padrón al cerrar el mes (el mes en curso se mira en vivo)
create table if not exists fn_anulados (periodo date not null, id_cliente integer not null, primary key (periodo, id_cliente));
alter table fn_ventas enable row level security; alter table fn_articulos enable row level security; alter table fn_config enable row level security;
alter table fn_cnc enable row level security; alter table fn_anulados enable row level security;
revoke all on fn_ventas, fn_articulos, fn_config, fn_cnc, fn_anulados from anon, authenticated;   -- solo por las funciones de abajo

create or replace function guardar_fn(p_desde date, p_hasta date, p_filas jsonb, p_articulos jsonb) returns integer
language plpgsql security definer set search_path = public as $f$
declare n integer;
begin
  delete from fn_ventas where fecha between p_desde and p_hasta;
  insert into fn_ventas select x.fecha, x.id_vendedor, x.id_cliente, x.id_articulo, x.neto
    from jsonb_to_recordset(p_filas) as x(fecha date, id_vendedor int, id_cliente int, id_articulo int, neto numeric) where x.fecha between p_desde and p_hasta;
  get diagnostics n = row_count;
  insert into fn_articulos select x.id_articulo, coalesce(x.descripcion, ''), coalesce(x.proveedor, '') from jsonb_to_recordset(p_articulos) as x(id_articulo int, descripcion text, proveedor text)
    on conflict (id_articulo) do update set descripcion = excluded.descripcion, proveedor = excluded.proveedor;
  return n;
end $f$;

-- Anulados del mes: se refresca hasta 5 días después del cierre y ahí queda fijo. Si el padrón parece incompleto no se toca.
create or replace function fn_padron(p_periodo date) returns integer
language plpgsql security definer set search_path = public as $f$
declare per date := date_trunc('month', p_periodo)::date; fin date := (date_trunc('month', p_periodo) + interval '1 month - 1 day')::date; n integer;
begin
  if (now() at time zone 'America/Argentina/Buenos_Aires')::date > fin + 5 or (select count(*) from clientes) < 500 then return -1; end if;
  delete from fn_anulados where periodo = per;
  insert into fn_anulados select distinct per, v.id_cliente from fn_ventas v where v.fecha between per and fin and not exists (select 1 from clientes c where c.n = v.id_cliente);
  get diagnostics n = row_count; return n;
end $f$;

-- A qué grupos pertenece cada artículo ese mes: por código y, para productos nuevos, por descripción (polvo y torrado suman y avisan; GUMS solo avisa)
create or replace function _fn_grupos(p_periodo date)
returns table (id_articulo integer, descripcion text, polvo boolean, pot boolean, torrado boolean, gums boolean, cnc boolean, aviso text)
language sql stable security definer set search_path = public as $f$
  with c as (select datos d from fn_config where periodo = p_periodo),
  a as (select f.id_articulo i, upper(btrim(f.descripcion)) t, upper(f.proveedor) p, upper(coalesce(nullif(m.segmento, ''), s.segmento, '')) seg, c.d
        from fn_articulos f cross join c left join articulos_segmento_manual m on m.id_articulo = f.id_articulo left join articulos_cat s on s.id_articulo = f.id_articulo),
  b as (select a.*, d->'polvo' @> to_jsonb(i) pc, d->'torrado' @> to_jsonb(i) tc, d->'gums' @> to_jsonb(i) gc,
          not (d->'polvo_excluidos' @> to_jsonb(i)) and t ~ '^(NESQUIK|NSQ)\y.*\yPOLVO\y' and t !~ 'COMBO' pd,
          not (d->'torrado_excluidos' @> to_jsonb(i)) and t ~ '\yDOLCA\y' and t !~ 'MIX|CAPPU|LATTE|CARAMEL|CHOCO|COOKIE|CORTADO|BANANITA|MOCHA|\y1\s*KG\y|COMBO' td,
          t ~ '^NIDO\s*[34]\y|\yGUMS?\y' and t !~ 'COMBO' gd from a)
  select i, t, pc or pd, (pc or pd) and d->'potenciador' @> to_jsonb(i), tc or td, gc,
    not (d->'cnc_segmentos_excluidos' ? seg) and not exists (select 1 from jsonb_array_elements_text(d->'cnc_proveedores_excluidos') x where position(x in p) > 0),
    case when not pc and pd then 'suma en polvo por el nombre' when not tc and td then 'suma en torrado por el nombre' when not gc and gd then 'parece GUMS pero no está en la lista: no suma' end
  from b;
$f$;

-- Puntos de cada cliente del día 1 a p_hasta. Neto de todos los vendedores > 0,005; el punto es del vendedor con mayor neto.
create or replace function _fn_puntos(p_periodo date, p_hasta date)
returns table (id_cliente integer, kpi text, id_vendedor integer)
language sql stable security definer set search_path = public as $f$
  with cfg as (select coalesce((datos->>'filtrar_padron')::boolean, true) filtra from fn_config where periodo = p_periodo),
  vivo as (select (now() at time zone 'America/Argentina/Buenos_Aires')::date < (p_periodo + interval '1 month')::date v),
  l as (
    select v.id_cliente c, v.id_vendedor w, v.neto, g.*
    from fn_ventas v join _fn_grupos(p_periodo) g on g.id_articulo = v.id_articulo cross join cfg cross join vivo
    where v.fecha between p_periodo and least(p_hasta, (p_periodo + interval '1 month - 1 day')::date) and v.id_vendedor in (select id from vendedores_config)
      and not (cfg.filtra and case when vivo.v then not exists (select 1 from clientes cl where cl.n = v.id_cliente)
                                   else exists (select 1 from fn_anulados x where x.periodo = p_periodo and x.id_cliente = v.id_cliente) end)),
  n as (
    select c, 'polvo' k, w, sum(neto) m from l where polvo group by 1, 3
    union all select c, 'potenciador', w, sum(neto) from l where pot group by 1, 3
    union all select c, 'torrado', w, sum(neto) from l where torrado group by 1, 3
    union all select c, 'gums', w, sum(neto) from l where gums group by 1, 3
    union all select c, 'cnc', w, sum(neto) from l where cnc and c in (select x.id_cliente from fn_cnc x where x.periodo = p_periodo) group by 1, 3),
  d as (
    select distinct on (n.c, n.k) n.c, n.k, n.w from n join (select c, k from n group by 1, 2 having sum(m) > 0.005) s on s.c = n.c and s.k = n.k
    where n.m > 0.005 order by n.c, n.k, n.m desc, array_position(array[10,5,1,2,3,4,13,6], n.w))
  select d.c, d.k, d.w from d where d.k <> 'potenciador'
  union all select p.c, 'potenciador', p.w from d p join d q on q.c = p.c and q.k = 'potenciador' where p.k = 'polvo';   -- el potenciador va al vendedor del punto de polvo
$f$;

-- Tablero del concurso (lo ven todos los vendedores: el premio es de equipo). Los avisos, solo jefes.
create or replace function fn_tablero(p_periodo date, p_hasta date default null) returns jsonb
language sql stable security definer set search_path = public as $f$
  with f as (select date_trunc('month', p_periodo)::date per, (now() at time zone 'America/Argentina/Buenos_Aires')::date hoy, (date_trunc('month', p_periodo) + interval '1 month - 1 day')::date fin),
  z as (select f.*, least(coalesce(p_hasta, hoy), hoy, fin) h, (select datos from fn_config where periodo = per) d, exists (select 1 from fn_cnc where periodo = per) hay_cnc from f),
  p as materialized (select x.* from z, _fn_puntos(z.per, z.h) x),
  pa as materialized (select count(*) n from z, _fn_puntos(z.per, z.h - 1) x),
  k as (select u.k, u.o, (select count(*) from p where p.kpi = u.k) pts, nullif((z.d->'objetivos'->>u.k)::numeric, 0) obj from z, unnest(array['polvo','potenciador','torrado','gums','cnc']) with ordinality u(k, o)),
  t as (select sum(pts) tot, sum(obj) obj from k),
  v as (select c.id, c.nombre_mostrar nom, c.orden, jsonb_object_agg(k.k, (select count(*) from p where p.kpi = k.k and p.id_vendedor = c.id)) pts, (select count(*) from p where p.id_vendedor = c.id) tot
        from vendedores_config c cross join k where c.en_tablero or exists (select 1 from p where p.id_vendedor = c.id) group by 1, 2, 3)
  select case when not es_vendedor() then null else jsonb_build_object(
    'periodo', z.per, 'hasta', z.h, 'datos_al', (select max(y.fecha) from fn_ventas y where y.fecha between z.per and z.h), 'fin', z.fin, 'hay_cnc', z.hay_cnc,
    'config', case when z.d is null then null when es_jefe() then z.d else z.d - 'nota' end,
    'sugerida', case when z.d is null and es_jefe() then (select datos from fn_config where periodo < z.per order by periodo desc limit 1) end,
    'kpis', (select jsonb_agg(jsonb_build_object('k', k, 'puntos', pts, 'objetivo', obj) order by o) from k),
    'vendedores', (select jsonb_agg(jsonb_build_object('id', id, 'nombre', nom, 'puntos', pts, 'total', tot) order by tot desc, orden) from v),
    'total', t.tot, 'objetivo', t.obj, 'ayer', case when z.h > z.per then t.tot - pa.n end,
    'pct', case when t.obj > 0 then t.tot / t.obj * 100 end,
    'premio', case when t.obj > 0 then case
        when z.d->'extra'->>'desde' is not null and t.tot / t.obj * 100 >= (z.d->'extra'->>'desde')::numeric then (z.d->'extra'->>'premio')::numeric
        when t.tot >= t.obj then (z.d->>'premio')::numeric
        when t.tot / t.obj >= 0.8 then round(t.tot / t.obj * (z.d->>'premio')::numeric, -3) else 0 end end,
    'productos', case when z.d is not null then (select jsonb_build_object('polvo', coalesce(jsonb_agg(initcap(g.descripcion) order by g.descripcion) filter (where g.polvo), '[]'), 'potenciador', coalesce(jsonb_agg(initcap(g.descripcion)) filter (where g.pot), '[]'),
        'torrado', coalesce(jsonb_agg(initcap(g.descripcion) order by g.descripcion) filter (where g.torrado), '[]'), 'gums', coalesce(jsonb_agg(initcap(g.descripcion) order by g.descripcion) filter (where g.gums), '[]')) from _fn_grupos(z.per) g) end,
    'cnc_total', (select count(*) from fn_cnc where periodo = z.per),
    'avisos', case when es_jefe() and z.d is not null then jsonb_build_object(
        'articulos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id_articulo, 'desc', g.descripcion, 'que', g.aviso) order by g.id_articulo), '[]'::jsonb) from _fn_grupos(z.per) g where g.aviso is not null and exists (select 1 from fn_ventas y where y.id_articulo = g.id_articulo and y.fecha between z.per and z.h)),
        'sin_vendedor', (select coalesce(jsonb_agg(distinct y.id_vendedor), '[]'::jsonb) from fn_ventas y where y.fecha between z.per and z.h and y.id_vendedor not in (select id from vendedores_config))) end)
  end from z, t, pa;
$f$;

-- Clientes de las rutas de un vendedor donde todavía hay puntos para ganar. Cada vendedor ve los suyos; los jefes, los de cualquiera.
create or replace function fn_oportunidades(p_periodo date, p_vendedor integer) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare per date := date_trunc('month', p_periodo)::date; ant date := (date_trunc('month', p_periodo) - interval '1 month')::date; r jsonb;
begin
  if not (es_jefe() or (es_vendedor() and p_vendedor = mi_vendedor())) then raise exception 'Solo podés ver tus propios clientes'; end if;
  with rc as (
    select x.id_cliente c, jsonb_agg(distinct jsonb_build_object('dias', ru.dias_visita, 'per', ru.periodicidad, 'sem', ru.semana)) rutas
    from rutas ru join ruta_clientes x on x.id_sucursal = ru.id_sucursal and x.id_fuerza = ru.id_fuerza and x.id_modo = ru.id_modo and x.id_ruta = ru.id_ruta
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false) group by 1),
  p as materialized (select id_cliente, array_agg(kpi) ks from _fn_puntos(per, (per + interval '1 month - 1 day')::date) group by 1),
  q as materialized (select v.id_cliente, bool_or(g.polvo) polvo, bool_or(g.torrado) torrado, bool_or(g.gums) gums
    from fn_ventas v join _fn_grupos(per) g on g.id_articulo = v.id_articulo where v.fecha between ant and per - 1 and v.neto > 0 group by 1),
  f as (
    select cl.n, coalesce(nullif(btrim(cl.fantasia), ''), cl.razon) nom, rc.rutas, array_remove(array[
      case when exists (select 1 from fn_cnc x where x.periodo = per and x.id_cliente = cl.n) and not coalesce('cnc' = any(p.ks), false) then 'cnc' end,
      case when 'polvo' = any(p.ks) and not 'potenciador' = any(p.ks) then 'potenciador' end,
      case when q.polvo and not coalesce('polvo' = any(p.ks), false) then 'polvo' end,
      case when q.torrado and not coalesce('torrado' = any(p.ks), false) then 'torrado' end,
      case when q.gums and not coalesce('gums' = any(p.ks), false) then 'gums' end], null) falta
    from rc join clientes cl on cl.n = rc.c left join p on p.id_cliente = cl.n left join q on q.id_cliente = cl.n)
  select coalesce(jsonb_agg(jsonb_build_object('id', n, 'nombre', nom, 'rutas', rutas, 'falta', to_jsonb(falta)) order by cardinality(falta) desc, nom), '[]'::jsonb) into r from f where cardinality(falta) > 0;
  return r;
end $f$;

-- Carga del mes (jefes): mecánica + objetivos + lista CNC. p_cnc null = no tocar la lista.
create or replace function fn_guardar_config(p_periodo date, p_datos jsonb, p_cnc integer[] default null) returns void
language plpgsql security definer set search_path = public as $f$
declare per date := date_trunc('month', p_periodo)::date; k text;
begin
  if not es_jefe() then raise exception 'Solo los jefes pueden cargar la Fórmula N'; end if;
  foreach k in array array['polvo','polvo_excluidos','potenciador','torrado','torrado_excluidos','gums','cnc_segmentos_excluidos','cnc_proveedores_excluidos'] loop
    if jsonb_typeof(p_datos->k) is distinct from 'array' then raise exception 'Falta %', k; end if;
  end loop;
  if jsonb_typeof(p_datos->'objetivos') is distinct from 'object' or jsonb_typeof(p_datos->'premio') is distinct from 'number' then raise exception 'Faltan los objetivos o el premio'; end if;
  insert into fn_config values (per, p_datos, now(), auth.uid()) on conflict (periodo) do update set datos = excluded.datos, actualizado = now(), por = excluded.por;
  if p_cnc is not null then
    delete from fn_cnc where periodo = per;
    insert into fn_cnc select distinct per, x from unnest(p_cnc) x where x is not null;
  end if;
end $f$;

revoke execute on function guardar_fn(date, date, jsonb, jsonb), fn_padron(date), _fn_grupos(date), _fn_puntos(date, date) from public, anon, authenticated;
grant execute on function guardar_fn(date, date, jsonb, jsonb), fn_padron(date) to service_role;
revoke execute on function fn_tablero(date, date), fn_oportunidades(date, integer), fn_guardar_config(date, jsonb, integer[]) from public, anon;
grant execute on function fn_tablero(date, date), fn_oportunidades(date, integer), fn_guardar_config(date, jsonb, integer[]) to authenticated;
-- Comentarios de la matinal virtual: también en la solapa Fórmula N
alter table matinal_comentarios drop constraint if exists matinal_comentarios_tema_check;
alter table matinal_comentarios add constraint matinal_comentarios_tema_check check (tema in ('avance', 'pedidos', 'entregas', 'ruta', 'concursos', 'compromiso'));
notify pgrst, 'reload schema';
