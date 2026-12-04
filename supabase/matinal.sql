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

-- Datos propios de un vendedor para la reunión. Un vendedor solo pide los suyos; un jefe, los de cualquiera.
--   p_dia   = día anterior (pedidos y facturación) · p_fecha = día de la reunión (ruta del día)
create or replace function matinal_datos(p_vendedor integer, p_dia date, p_fecha date, p_meses integer default 3)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  mi integer; ped jsonb; fac jsonb; rut jsonb; alt jsonb; dsem text;
begin
  if not es_vendedor() then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  if not es_jefe() and (mi is null or mi <> p_vendedor) then raise exception 'Solo podés ver tus propios datos'; end if;

  -- Pedidos cargados ese día que todavía no se facturaron (Chess)
  select coalesce(jsonb_agg(to_jsonb(x) order by x.importe desc), '[]'::jsonb) into ped from (
    select pp.id_pedido, pp.id_cliente, coalesce(nullif(c.fantasia, ''), c.razon) as cliente,
           round(sum(pp.bultos), 1) as bultos, round(sum(pp.importe)) as importe, min(pp.fecha_entrega) as fecha_entrega
    from pedidos_pend pp left join clientes c on c.n = pp.id_cliente
    where pp.id_vendedor = p_vendedor and pp.fecha_pedido = p_dia
    group by pp.id_pedido, pp.id_cliente, c.fantasia, c.razon) x;

  -- Facturado ese día
  select coalesce(jsonb_agg(to_jsonb(x) order by x.importe desc), '[]'::jsonb) into fac from (
    select vd.id_cliente, coalesce(nullif(c.fantasia, ''), c.razon) as cliente,
           round(sum(vd.bultos), 1) as bultos, round(sum(vd.importe)) as importe
    from ventas_dia vd left join clientes c on c.n = vd.id_cliente
    where vd.id_vendedor = p_vendedor and vd.fecha = p_dia
    group by vd.id_cliente, c.fantasia, c.razon) x;

  -- Ruta del día: clientes de las rutas que se visitan ese día de la semana (Chess: 2 = lunes … 7 = sábado)
  dsem := (extract(isodow from p_fecha)::int + 1)::text;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.descripcion, x.dias_sin_comprar desc nulls first), '[]'::jsonb) into rut from (
    select ru.descripcion, rc.id_cliente, coalesce(nullif(c.fantasia, ''), c.razon) as cliente,
           (select max(vd.fecha) from ventas_dia vd where vd.id_cliente = rc.id_cliente) as ultima_compra,
           (p_fecha - (select max(vd.fecha) from ventas_dia vd where vd.id_cliente = rc.id_cliente)) as dias_sin_comprar
    from rutas ru
    join ruta_clientes rc on rc.id_sucursal = ru.id_sucursal and rc.id_fuerza = ru.id_fuerza and rc.id_modo = ru.id_modo and rc.id_ruta = ru.id_ruta
    left join clientes c on c.n = rc.id_cliente
    where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false)
      and dsem = any (regexp_split_to_array(coalesce(ru.dias_visita, ''), '[,\s]+'))) x;

  -- Altas del período (por defecto 3 meses) y cuántas ya compraron
  select jsonb_build_object(
    'desde', (p_fecha - make_interval(months => p_meses))::date,
    'altas', count(*),
    'compraron', count(*) filter (where exists (select 1 from ventas_dia vd where vd.id_cliente = a.n and vd.id_vendedor = p_vendedor)),
    'detalle', coalesce(jsonb_agg(jsonb_build_object('cliente', a.nombre, 'alta', a.fecha_alta,
        'compro', exists (select 1 from ventas_dia vd where vd.id_cliente = a.n and vd.id_vendedor = p_vendedor)) order by a.fecha_alta desc), '[]'::jsonb))
  into alt from (
    select c.n, coalesce(nullif(c.fantasia, ''), c.razon) as nombre, c.fecha_alta
    from clientes c
    where c.fecha_alta >= (p_fecha - make_interval(months => p_meses))::date
      and c.n in (select rc.id_cliente from ruta_clientes rc join rutas ru
                  on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta
                  where ru.id_vendedor = p_vendedor and not coalesce(ru.anulada, false))) a;

  return jsonb_build_object('pedidos', ped, 'facturado', fac, 'ruta', rut, 'altas', alt);
end $$;

revoke execute on function matinal_datos(integer, date, date, integer) from public, anon;
grant  execute on function matinal_datos(integer, date, date, integer) to authenticated;
