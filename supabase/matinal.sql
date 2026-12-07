-- Matinales y vespertinas: Mati arma la reunión (temas, archivos, notas) y los vendedores la siguen desde su usuario.
-- Requiere schema.sql, roles.sql, gestion.sql y cc_por_vendedor.sql (perfiles.id_vendedor). Se puede ejecutar varias veces.

create table if not exists matinales (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null default 'matinal' check (tipo in ('matinal', 'vespertina')),
  fecha        date not null,
  estado       text not null default 'borrador' check (estado in ('borrador', 'activa', 'cerrada')),
  temas        jsonb not null default '[]'::jsonb,   -- [{k:'avance', on:true, txt:'...'}]
  creada_por   uuid default auth.uid(),
  creada_en    timestamptz not null default now(),
  activada_en  timestamptz
);

create table if not exists matinal_archivos (
  id         uuid primary key default gen_random_uuid(),
  matinal_id uuid not null references matinales(id) on delete cascade,
  tema       text not null,                 -- 'bees', 'ejecucion', 'stock', 'altas', 'concursos'
  nombre     text not null,
  ruta       text not null,                 -- ruta dentro del bucket "matinal"
  mime       text,
  subido_en  timestamptz not null default now()
);

-- Anotaciones de Mati durante la reunión (solo las ven los jefes): al final quedan como lista de pendientes.
create table if not exists matinal_notas (
  id          uuid primary key default gen_random_uuid(),
  matinal_id  uuid not null references matinales(id) on delete cascade,
  id_vendedor integer,                      -- null = nota general
  tema        text,
  texto       text not null,
  resuelta    boolean not null default false,
  creada_por  uuid default auth.uid(),
  creada_en   timestamptz not null default now()
);

alter table matinales        enable row level security;
alter table matinal_archivos enable row level security;
alter table matinal_notas    enable row level security;

drop policy if exists mat_leer  on matinales;
drop policy if exists mat_jefe  on matinales;
create policy mat_leer on matinales for select to authenticated using (es_jefe() or (estado in ('activa', 'cerrada') and es_vendedor()));
create policy mat_jefe on matinales for all    to authenticated using (es_jefe()) with check (es_jefe());

drop policy if exists matarch_leer on matinal_archivos;
drop policy if exists matarch_jefe on matinal_archivos;
create policy matarch_leer on matinal_archivos for select to authenticated using (
  es_jefe() or (es_vendedor() and exists (select 1 from matinales m where m.id = matinal_id and m.estado in ('activa', 'cerrada'))));
create policy matarch_jefe on matinal_archivos for all to authenticated using (es_jefe()) with check (es_jefe());

drop policy if exists matnotas_jefe on matinal_notas;
create policy matnotas_jefe on matinal_notas for all to authenticated using (es_jefe()) with check (es_jefe());

-- Archivos (fotos, Excel de Bees, etc.): bucket privado; los jefes suben y borran, los vendedores solo ven.
insert into storage.buckets (id, name, public, file_size_limit) values ('matinal', 'matinal', false, 52428800) on conflict (id) do nothing;
drop policy if exists matinal_obj_leer  on storage.objects;
drop policy if exists matinal_obj_subir on storage.objects;
drop policy if exists matinal_obj_borrar on storage.objects;
create policy matinal_obj_leer   on storage.objects for select to authenticated using (bucket_id = 'matinal' and es_vendedor());
create policy matinal_obj_subir  on storage.objects for insert to authenticated with check (bucket_id = 'matinal' and es_jefe());
create policy matinal_obj_borrar on storage.objects for delete to authenticated using (bucket_id = 'matinal' and es_jefe());

-- Datos de TODOS los vendedores para la reunion (la matinal es general: estan todos presentes).
-- p_desde/p_hasta = pedidos y facturado del periodo (lunes: desde el viernes) - p_fecha = dia de la reunion (ruta del dia)
drop function if exists matinal_datos(integer, date, date, integer);

create or replace function _matinal_datos(p_vendedor integer, p_desde date, p_hasta date, p_fecha date, p_meses integer)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare ped jsonb; fac jsonb; rut jsonb; alt jsonb; dsem text;
begin
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha_pedido, x.importe desc), '[]'::jsonb) into ped from (
    select pp.id_pedido, pp.fecha_pedido, pp.id_cliente, coalesce(nullif(c.fantasia,''), c.razon) as cliente,
           round(sum(pp.bultos),1) as bultos, round(sum(pp.importe)) as importe, min(pp.fecha_entrega) as fecha_entrega
    from pedidos_pend pp left join clientes c on c.n = pp.id_cliente
    where pp.id_vendedor = p_vendedor and pp.fecha_pedido between p_desde and p_hasta
    group by pp.id_pedido, pp.fecha_pedido, pp.id_cliente, c.fantasia, c.razon) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha, x.importe desc), '[]'::jsonb) into fac from (
    select vd.fecha, vd.id_cliente, coalesce(nullif(c.fantasia,''), c.razon) as cliente,
           round(sum(vd.bultos),1) as bultos, round(sum(vd.importe)) as importe
    from ventas_dia vd left join clientes c on c.n = vd.id_cliente
    where vd.id_vendedor = p_vendedor and vd.fecha between p_desde and p_hasta
    group by vd.fecha, vd.id_cliente, c.fantasia, c.razon) x;

  dsem := (extract(isodow from p_fecha)::int + 1)::text;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.descripcion, x.dias_sin_comprar desc nulls first), '[]'::jsonb) into rut from (
    with ult as (select vd.id_cliente, max(vd.fecha) as f from ventas_dia vd group by vd.id_cliente)
    select ru.descripcion, rc.id_cliente, coalesce(nullif(c.fantasia,''), c.razon) as cliente,
           u.f as ultima_compra, (p_fecha - u.f) as dias_sin_comprar
    from rutas ru
    join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
    left join clientes c on c.n = rc.id_cliente
    left join ult u on u.id_cliente = rc.id_cliente
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada,false)
      and dsem = any (regexp_split_to_array(coalesce(ru.dias_visita,''), '[,\s]+'))) x;

  select jsonb_build_object('desde', (p_fecha - make_interval(months => p_meses))::date, 'altas', count(*),
    'compraron', count(*) filter (where exists (select 1 from ventas_dia vd where vd.id_cliente = a.n and vd.id_vendedor = p_vendedor)),
    'detalle', coalesce(jsonb_agg(jsonb_build_object('cliente', a.nombre, 'alta', a.fecha_alta,
        'compro', exists (select 1 from ventas_dia vd where vd.id_cliente = a.n and vd.id_vendedor = p_vendedor)) order by a.fecha_alta desc), '[]'::jsonb))
  into alt from (
    select c.n, coalesce(nullif(c.fantasia,''), c.razon) as nombre, c.fecha_alta from clientes c
    where c.fecha_alta >= (p_fecha - make_interval(months => p_meses))::date
      and c.n in (select rc.id_cliente from ruta_clientes rc join rutas ru on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta
                  where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada,false))) a;

  return jsonb_build_object('pedidos', ped, 'facturado', fac, 'ruta', rut, 'altas', alt);
end $f$;
revoke execute on function _matinal_datos(integer, date, date, date, integer) from public, anon, authenticated;

create or replace function matinal_general(p_desde date, p_hasta date, p_fecha date, p_meses integer default 3)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare r jsonb;
begin
  if not es_vendedor() then raise exception 'Ingresa con tu usuario'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre_mostrar) || _matinal_datos(v.id, p_desde, p_hasta, p_fecha, p_meses) order by v.orden), '[]'::jsonb)
  into r from vendedores_config v where v.en_tablero and v.nombre_mostrar !~* '^supervisor';
  return r;
end $f$;
revoke execute on function matinal_general(date, date, date, integer) from public, anon;
grant execute on function matinal_general(date, date, date, integer) to authenticated;
alter table matinales add column if not exists snapshot jsonb;
alter table matinales add column if not exists snapshot_en timestamptz;

create or replace function matinales_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha, x.creada_en) from (
    select m.id, m.tipo, m.fecha, m.estado, m.temas, m.creada_en, m.activada_en, m.snapshot_en, m.snapshot,
      (select coalesce(jsonb_agg(jsonb_build_object('id_vendedor', n.id_vendedor, 'tema', n.tema, 'texto', n.texto, 'resuelta', n.resuelta, 'usuario', p.nombre, 'fecha', n.creada_en) order by n.creada_en), '[]'::jsonb)
         from matinal_notas n left join perfiles p on p.id = n.creada_por where n.matinal_id = m.id) as notas,
      (select coalesce(jsonb_agg(jsonb_build_object('tema', a.tema, 'nombre', a.nombre, 'subido', a.subido_en) order by a.subido_en), '[]'::jsonb)
         from matinal_archivos a where a.matinal_id = m.id) as archivos
    from matinales m) x), '[]'::jsonb);
end $f$;
revoke execute on function matinales_exportar(text) from public;
grant execute on function matinales_exportar(text) to anon, authenticated;
