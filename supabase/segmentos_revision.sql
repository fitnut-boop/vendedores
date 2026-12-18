-- Revisión de segmentos de clientes (tema opcional de la matinal).
-- Ciclo de 5 semanas: cada semana se revisan los clientes de la ruta de UN día (lunes, martes... viernes), a partir del lunes 2026-12-14.
-- El segmento es la categoría del punto de venta que se ve al cargar una ejecución: Kiosco / Almacén / Autoservicio
-- (la corregida por el supervisor en pdv_categoria o, si no hay, la que sale del canal/subcanal de Chess).
-- Por defecto se da por bueno; el vendedor marca los que no y dice cuál sería el correcto. Los que hay que cambiar le llegan por mail a Administración y Comercial.
drop table if exists segmento_revisiones;
create table segmento_revisiones (
  id_cliente integer not null, ciclo date not null,            -- ciclo = lunes de la semana de la revisión
  id_vendedor integer not null, segmento_actual text not null,
  correcto boolean not null, segmento_correcto text,
  creado timestamptz not null default now(), mail_enviado boolean not null default false,
  primary key (id_cliente, ciclo),
  check (segmento_actual in ('Kiosco', 'Almacén', 'Autoservicio')),
  check (segmento_correcto is null or segmento_correcto in ('Kiosco', 'Almacén', 'Autoservicio')),
  check (correcto or (segmento_correcto is not null and segmento_correcto <> segmento_actual))
);
alter table segmento_revisiones enable row level security;   -- se accede solo por las funciones de abajo

create or replace function _seg_de(p_n integer) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select pc.categoria from pdv_categoria pc where pc.n = p_n and pc.categoria in ('Kiosco', 'Almacén', 'Autoservicio')),
    (select case when upper(coalesce(cc.subcanal, '') || ' ' || coalesce(cc.canal, '')) ~ 'KIOSC' then 'Kiosco'
                 when upper(coalesce(cc.subcanal, '') || ' ' || coalesce(cc.canal, '')) ~ 'AUTOSERV|SELF|SUPER' then 'Autoservicio' else 'Almacén' end
     from cliente_cat cc where cc.n = p_n), 'Almacén') $$;

-- Semana de la revisión y día que toca (2=lunes ... 6=viernes, como en dias_visita de Chess)
create or replace function _seg_ciclo(p_fecha date) returns jsonb language sql immutable as $$
  select jsonb_build_object('ciclo', m, 'semana', n + 1, 'dia', 2 + n)
  from (select date_trunc('week', p_fecha)::date m, (((date_trunc('week', p_fecha)::date - date '2026-12-14') / 7) % 5 + 5) % 5 n) x $$;

-- Clientes a revisar de un vendedor en la semana de p_fecha (con lo ya revisado)
create or replace function _seg_lista(p_fecha date, p_vend integer) returns jsonb language sql stable security definer set search_path = public as $$
  with c as (select _seg_ciclo(p_fecha) j),
  dias as (
    -- ruta de un solo día: ese día (el sábado cuenta como viernes); ruta de varios días: se reparte parejo entre lunes y viernes según el número de cliente
    select r.id_vendedor, rc.id_cliente,
      min(case when cardinality(string_to_array(r.dias_visita, ',')) > 1 then 2 + (rc.id_cliente % 5)
               else least(greatest(nullif(trim(r.dias_visita), '')::integer, 2), 6) end) dia
    from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
    where not coalesce(r.anulada, false) and r.id_vendedor is not null and r.dias_visita ~ '^[0-9]+(,[0-9]+)*$' and (p_vend is null or r.id_vendedor = p_vend)
    group by r.id_vendedor, rc.id_cliente)
  select coalesce(jsonb_agg(jsonb_build_object('id_vendedor', d.id_vendedor, 'vendedor', coalesce(vc.nombre_mostrar, 'Vendedor ' || d.id_vendedor),
      'id_cliente', d.id_cliente, 'razon', coalesce(nullif(cl.fantasia, ''), cl.razon), 'segmento_actual', coalesce(sr.segmento_actual, _seg_de(cl.n)),
      'revisado', sr.id_cliente is not null, 'correcto', coalesce(sr.correcto, true), 'segmento_correcto', sr.segmento_correcto) order by vc.orden, cl.razon), '[]'::jsonb)
  from dias d join c on d.dia = (c.j->>'dia')::integer
  join clientes cl on cl.n = d.id_cliente
  left join vendedores_config vc on vc.id = d.id_vendedor
  left join segmento_revisiones sr on sr.id_cliente = d.id_cliente and sr.ciclo = (c.j->>'ciclo')::date $$;

create or replace function segmento_revision(p_fecha date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mi integer;
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  if es_jefe() then return _seg_ciclo(p_fecha) || jsonb_build_object('filas', _seg_lista(p_fecha, null)); end if;
  if mi is null then raise exception 'Tu usuario no tiene un vendedor asignado'; end if;
  return _seg_ciclo(p_fecha) || jsonb_build_object('filas', _seg_lista(p_fecha, mi));
end $$;

-- Guarda la revisión completa de un vendedor. p_items: [{id_cliente, correcto, segmento_correcto}]. El jefe puede indicar p_vendedor (vista "como vendedor").
create or replace function segmento_revision_guardar(p_fecha date, p_items jsonb, p_vendedor integer default null) returns integer language plpgsql security definer set search_path = public as $$
declare mi integer; v integer; cic date := (_seg_ciclo(p_fecha)->>'ciclo')::date; n integer := 0; x record; l jsonb; fila jsonb;
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  v := case when es_jefe() then coalesce(p_vendedor, mi) else mi end;
  if v is null then raise exception 'Tu usuario no tiene un vendedor asignado'; end if;
  l := _seg_lista(p_fecha, v);
  for x in select (i->>'id_cliente')::integer id, coalesce((i->>'correcto')::boolean, true) ok, nullif(i->>'segmento_correcto', '') sc from jsonb_array_elements(p_items) i loop
    select f into fila from jsonb_array_elements(l) f where (f->>'id_cliente')::integer = x.id limit 1;
    if fila is null then continue; end if;
    if not x.ok and (x.sc is null or x.sc = fila->>'segmento_actual') then raise exception 'Falta indicar el segmento correcto de %', fila->>'razon'; end if;
    insert into segmento_revisiones (id_cliente, ciclo, id_vendedor, segmento_actual, correcto, segmento_correcto)
      values (x.id, cic, v, fila->>'segmento_actual', x.ok, case when x.ok then null else x.sc end)
    on conflict (id_cliente, ciclo) do update set correcto = excluded.correcto, segmento_correcto = excluded.segmento_correcto,
      mail_enviado = segmento_revisiones.mail_enviado and segmento_revisiones.correcto = excluded.correcto and segmento_revisiones.segmento_correcto is not distinct from excluded.segmento_correcto;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Lo que lee el Apps Script: por vendedor y semana, los clientes a cambiar que todavía no se mandaron, y los mails de Administración y Comercial
create or replace function segmento_mails_pendientes(token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return jsonb_build_object(
    'destinos', coalesce((select jsonb_agg(a.email) from matinal_areas a where a.clave in ('administracion', 'comercial') and coalesce(a.email, '') <> ''), '[]'::jsonb),
    'revisiones', coalesce((select jsonb_agg(to_jsonb(g)) from (
      select s.id_vendedor, coalesce(vc.nombre_mostrar, 'Vendedor ' || s.id_vendedor) vendedor, s.ciclo,
        (select count(*) from segmento_revisiones t where t.id_vendedor = s.id_vendedor and t.ciclo = s.ciclo) revisados,
        jsonb_agg(jsonb_build_object('id_cliente', s.id_cliente, 'cliente', coalesce(nullif(cl.fantasia, ''), cl.razon), 'actual', s.segmento_actual, 'correcto', s.segmento_correcto) order by cl.razon) clientes
      from segmento_revisiones s left join vendedores_config vc on vc.id = s.id_vendedor left join clientes cl on cl.n = s.id_cliente
      where not s.correcto and not s.mail_enviado group by s.id_vendedor, vc.nombre_mostrar, s.ciclo) g), '[]'::jsonb));
end $$;
create or replace function segmento_mail_marcar(token text, p_vendedor integer, p_ciclo date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  update segmento_revisiones set mail_enviado = true where id_vendedor = p_vendedor and ciclo = p_ciclo and not correcto;
end $$;

revoke execute on function segmento_revision(date), segmento_revision_guardar(date, jsonb, integer), segmento_mails_pendientes(text), segmento_mail_marcar(text, integer, date) from public;
grant execute on function segmento_revision(date), segmento_revision_guardar(date, jsonb, integer), segmento_mails_pendientes(text), segmento_mail_marcar(text, integer, date) to anon, authenticated;

-- ===== Apartado "Segmentos" en Vendedores: cada vendedor ve todos sus clientes y pide cambiar el segmento cuando quiere =====
-- Usa la misma tabla y el mismo mail (Administración y Comercial) que la revisión semanal de la matinal: ciclo = lunes de la semana actual.
create or replace function segmento_mis_clientes(p_vendedor integer default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mi integer; v integer;
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  v := case when es_jefe() then p_vendedor else mi end;
  if v is null and not es_jefe() then raise exception 'Tu usuario no tiene un vendedor asignado'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id_vendedor', x.id_vendedor, 'vendedor', coalesce(vc.nombre_mostrar, 'Vendedor ' || x.id_vendedor),
      'id_cliente', cl.n, 'razon', coalesce(nullif(cl.fantasia, ''), cl.razon), 'segmento_actual', _seg_de(cl.n),
      'pendiente', (select sr.segmento_correcto from segmento_revisiones sr where sr.id_cliente = cl.n and not sr.correcto and sr.creado > now() - interval '45 days' order by sr.creado desc limit 1)) order by vc.orden, coalesce(nullif(cl.fantasia, ''), cl.razon))
    from (select distinct on (rc.id_cliente) r.id_vendedor, rc.id_cliente
          from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
          where not coalesce(r.anulada, false) and r.id_vendedor is not null and (v is null or r.id_vendedor = v)
          order by rc.id_cliente, r.id_vendedor) x
    join clientes cl on cl.n = x.id_cliente left join vendedores_config vc on vc.id = x.id_vendedor), '[]'::jsonb);
end $$;

-- p_items: [{id_cliente, segmento_nuevo}]. Solo se aceptan clientes del vendedor (el jefe puede indicar p_vendedor).
create or replace function segmento_cambiar(p_items jsonb, p_vendedor integer default null) returns integer language plpgsql security definer set search_path = public as $$
declare mi integer; v integer; cic date := date_trunc('week', current_date)::date; n integer := 0; x record; act text;
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  v := case when es_jefe() then coalesce(p_vendedor, mi) else mi end;
  if v is null then raise exception 'Tu usuario no tiene un vendedor asignado'; end if;
  for x in select (i->>'id_cliente')::integer id, i->>'segmento_nuevo' nuevo from jsonb_array_elements(p_items) i loop
    if x.nuevo not in ('Kiosco', 'Almacén', 'Autoservicio') then continue; end if;
    if not exists (select 1 from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
                   where rc.id_cliente = x.id and r.id_vendedor = v and not coalesce(r.anulada, false)) then continue; end if;
    act := _seg_de(x.id);
    if act = x.nuevo then continue; end if;
    insert into segmento_revisiones (id_cliente, ciclo, id_vendedor, segmento_actual, correcto, segmento_correcto) values (x.id, cic, v, act, false, x.nuevo)
    on conflict (id_cliente, ciclo) do update set correcto = false, segmento_actual = excluded.segmento_actual, segmento_correcto = excluded.segmento_correcto, mail_enviado = false, creado = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function segmento_mis_clientes(integer), segmento_cambiar(jsonb, integer) from public, anon;
grant execute on function segmento_mis_clientes(integer), segmento_cambiar(jsonb, integer) to authenticated;
-- ===== v2 (2026-12-18): solo clientes activos (no anulados), razón social siempre, confirmaciones, marca de 7 días, día/semana de la ruta =====
create or replace function _seg_lista(p_fecha date, p_vend integer) returns jsonb language sql stable security definer set search_path = public as $$
  with c as (select _seg_ciclo(p_fecha) j),
  dias as (
    select r.id_vendedor, rc.id_cliente,
      min(case when cardinality(string_to_array(r.dias_visita, ',')) > 1 then 2 + (rc.id_cliente % 5)
               else least(greatest(nullif(trim(r.dias_visita), '')::integer, 2), 6) end) dia
    from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
    where not coalesce(r.anulada, false) and r.id_vendedor is not null and r.dias_visita ~ '^[0-9]+(,[0-9]+)*$' and (p_vend is null or r.id_vendedor = p_vend)
    group by r.id_vendedor, rc.id_cliente)
  select coalesce(jsonb_agg(jsonb_build_object('id_vendedor', d.id_vendedor, 'vendedor', coalesce(vc.nombre_mostrar, 'Vendedor ' || d.id_vendedor),
      'id_cliente', d.id_cliente, 'razon', coalesce(nullif(cl.razon, ''), cl.fantasia), 'segmento_actual', coalesce(sr.segmento_actual, _seg_de(cl.n)),
      'revisado', sr.id_cliente is not null, 'correcto', coalesce(sr.correcto, true), 'segmento_correcto', sr.segmento_correcto) order by vc.orden, cl.razon), '[]'::jsonb)
  from dias d join c on d.dia = (c.j->>'dia')::integer
  join clientes cl on cl.n = d.id_cliente and not exists (select 1 from clientes_anulados ca where ca.n = cl.n)
  left join vendedores_config vc on vc.id = d.id_vendedor
  left join segmento_revisiones sr on sr.id_cliente = d.id_cliente and sr.ciclo = (c.j->>'ciclo')::date $$;

create or replace function segmento_mis_clientes(p_vendedor integer default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mi integer; v integer;
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  v := case when es_jefe() then p_vendedor else mi end;
  if v is null and not es_jefe() then raise exception 'Tu usuario no tiene un vendedor asignado'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id_vendedor', x.id_vendedor, 'vendedor', coalesce(vc.nombre_mostrar, 'Vendedor ' || x.id_vendedor),
      'id_cliente', cl.n, 'razon', coalesce(nullif(cl.razon, ''), cl.fantasia), 'segmento_actual', _seg_de(cl.n),
      'dias', x.dias_visita, 'periodicidad', x.periodicidad, 'semana', x.semana,
      'marca', m.marca, 'marca_seg', m.sc, 'marca_fecha', m.creado) order by vc.orden, cl.razon)
    from (select distinct on (rc.id_cliente) r.id_vendedor, rc.id_cliente, r.dias_visita, r.periodicidad, r.semana
          from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
          where not coalesce(r.anulada, false) and r.id_vendedor is not null and (v is null or r.id_vendedor = v)
          order by rc.id_cliente, (coalesce(r.dias_visita, '') ~ '[2-7]') desc, r.id_ruta) x
    join clientes cl on cl.n = x.id_cliente and not exists (select 1 from clientes_anulados ca where ca.n = cl.n)
    left join vendedores_config vc on vc.id = x.id_vendedor
    left join lateral (select case when sr.correcto then 'confirmado' else 'cambio' end marca, sr.segmento_correcto sc, sr.creado
                       from segmento_revisiones sr where sr.id_cliente = cl.n and sr.creado > now() - interval '7 days' order by sr.creado desc limit 1) m on true), '[]'::jsonb);
end $$;

-- p_items: [{id_cliente, segmento_nuevo, confirmado}]. Si el segmento nuevo es distinto del actual se pide el cambio (mail); si es igual y confirmado = true, queda confirmado.
create or replace function segmento_cambiar(p_items jsonb, p_vendedor integer default null) returns integer language plpgsql security definer set search_path = public as $$
declare mi integer; v integer; cic date := date_trunc('week', current_date)::date; n integer := 0; x record; act text;
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  v := case when es_jefe() then coalesce(p_vendedor, mi) else mi end;
  if v is null then raise exception 'Tu usuario no tiene un vendedor asignado'; end if;
  for x in select (i->>'id_cliente')::integer id, i->>'segmento_nuevo' nuevo, coalesce((i->>'confirmado')::boolean, false) conf from jsonb_array_elements(p_items) i loop
    if x.nuevo not in ('Kiosco', 'Almacén', 'Autoservicio') then continue; end if;
    if not exists (select 1 from rutas r join ruta_clientes rc on (rc.id_sucursal, rc.id_fuerza, rc.id_modo, rc.id_ruta) = (r.id_sucursal, r.id_fuerza, r.id_modo, r.id_ruta)
                   where rc.id_cliente = x.id and r.id_vendedor = v and not coalesce(r.anulada, false)) then continue; end if;
    act := _seg_de(x.id);
    if act = x.nuevo then
      if not x.conf then continue; end if;
      insert into segmento_revisiones (id_cliente, ciclo, id_vendedor, segmento_actual, correcto, segmento_correcto) values (x.id, cic, v, act, true, null)
      on conflict (id_cliente, ciclo) do update set correcto = true, segmento_actual = excluded.segmento_actual, segmento_correcto = null, mail_enviado = true, creado = now();
    else
      insert into segmento_revisiones (id_cliente, ciclo, id_vendedor, segmento_actual, correcto, segmento_correcto) values (x.id, cic, v, act, false, x.nuevo)
      on conflict (id_cliente, ciclo) do update set correcto = false, segmento_actual = excluded.segmento_actual, segmento_correcto = excluded.segmento_correcto, mail_enviado = false, creado = now();
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Razón social primero (en vez del nombre de fantasía) en todas las funciones que armaban el nombre del cliente con coalesce(nullif(x.fantasia, ''), x.razon)
do $$ declare r record; d text; nd text;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ 'nullif\(\w+\.fantasia' loop
    d := pg_get_functiondef(r.oid);
    nd := regexp_replace(d, 'coalesce\(nullif\((\w+)\.fantasia\s*,\s*''''\)\s*,\s*\1\.razon', 'coalesce(nullif(\1.razon, ''''), \1.fantasia', 'g');
    if nd <> d then execute nd; raise notice 'actualizada %', r.oid::regprocedure; end if;
  end loop;
end $$;
