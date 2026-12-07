-- Compromiso de venta diaria: cada vendedor se compromete a cuantos kilos vende en el dia (minimo 75% de lo que hay que vender por dia para llegar al objetivo)
create table if not exists compromisos_dia (
  fecha date not null, id_vendedor integer not null,
  kg_compromiso numeric not null, kg_requerido numeric not null default 0, kg_minimo numeric not null default 0,
  creado_en timestamptz default now(), actualizado_en timestamptz default now(), creado_por uuid,
  primary key (fecha, id_vendedor));
alter table compromisos_dia enable row level security;
drop policy if exists compromisos_ver on compromisos_dia;
create policy compromisos_ver on compromisos_dia for select to authenticated
  using (es_jefe() or id_vendedor = (select p.id_vendedor from perfiles p where p.id = auth.uid()));

create or replace function compromiso_guardar(p_fecha date, p_vendedor integer, p_kg numeric, p_requerido numeric)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare mi integer; minimo numeric; previo numeric; hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if auth.uid() is null then raise exception 'Ingresa con tu usuario'; end if;
  select id_vendedor into mi from perfiles where id = auth.uid();
  if not (es_jefe() or mi = p_vendedor) then raise exception 'Solo podes cargar tu propio compromiso'; end if;
  if not es_jefe() and p_fecha < hoy then raise exception 'El compromiso de un dia que ya paso no se puede cargar'; end if;
  minimo := ceil(greatest(coalesce(p_requerido, 0), 0) * 0.75);
  if p_kg is null or p_kg <= 0 or p_kg < minimo then raise exception 'El compromiso no puede ser menor a % kg (el 75%% de lo que hay que vender por dia)', greatest(minimo, 1); end if;
  select kg_compromiso into previo from compromisos_dia where fecha = p_fecha and id_vendedor = p_vendedor;
  if previo is not null and not es_jefe() and p_kg < previo then raise exception 'Ya te comprometiste con % kg: solo lo podes subir', previo; end if;
  insert into compromisos_dia (fecha, id_vendedor, kg_compromiso, kg_requerido, kg_minimo, creado_por)
  values (p_fecha, p_vendedor, p_kg, greatest(coalesce(p_requerido, 0), 0), minimo, auth.uid())
  on conflict (fecha, id_vendedor) do update set kg_compromiso = excluded.kg_compromiso, kg_requerido = excluded.kg_requerido, kg_minimo = excluded.kg_minimo, actualizado_en = now();
  return jsonb_build_object('ok', true, 'kg', p_kg, 'minimo', minimo);
end $f$;
revoke execute on function compromiso_guardar(date, integer, numeric, numeric) from public, anon;
grant execute on function compromiso_guardar(date, integer, numeric, numeric) to authenticated;

create or replace function compromisos_exportar(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha, x.nombre) from (
    select c.fecha, c.id_vendedor, coalesce(vc.nombre_mostrar, 'Vendedor ' || c.id_vendedor) as nombre, c.kg_requerido, c.kg_minimo, c.kg_compromiso, c.creado_en, c.actualizado_en,
      coalesce((select sum(vd.kg) from ventas_dia vd where vd.fecha = c.fecha and vd.id_vendedor = c.id_vendedor), 0) as vendido
    from compromisos_dia c left join vendedores_config vc on vc.id = c.id_vendedor) x), '[]'::jsonb);
end $f$;
revoke execute on function compromisos_exportar(text) from public;
grant execute on function compromisos_exportar(text) to anon, authenticated;
