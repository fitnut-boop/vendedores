-- Datos de Bees por mes (los carga Mati desde la matinal; la app los procesa en el navegador).
-- bees_datos: resumen por vendedor, lo ven todos los usuarios. bees_horario: horario de ruta, solo supervisión.
create table if not exists bees_datos (
  mes text primary key,
  datos jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);
create table if not exists bees_horario (
  mes text primary key,
  datos jsonb not null default '[]'::jsonb,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);
alter table bees_datos enable row level security;
alter table bees_horario enable row level security;
drop policy if exists bees_datos_leer on bees_datos;
create policy bees_datos_leer on bees_datos for select to authenticated using (es_jefe() or es_vendedor());
drop policy if exists bees_datos_ins on bees_datos;
create policy bees_datos_ins on bees_datos for insert to authenticated with check (es_jefe());
drop policy if exists bees_datos_upd on bees_datos;
create policy bees_datos_upd on bees_datos for update to authenticated using (es_jefe()) with check (es_jefe());
drop policy if exists bees_horario_leer on bees_horario;
create policy bees_horario_leer on bees_horario for select to authenticated using (es_jefe());
drop policy if exists bees_horario_ins on bees_horario;
create policy bees_horario_ins on bees_horario for insert to authenticated with check (es_jefe());
drop policy if exists bees_horario_upd on bees_horario;
create policy bees_horario_upd on bees_horario for update to authenticated using (es_jefe()) with check (es_jefe());
grant select, insert, update on bees_datos, bees_horario to authenticated;

-- Copia automática desde Drive (Apps Script "Compras proveedores", BeesSync.gs; mismo token que el resto de las copias).
-- Suma los tipos de archivo que llegan (visitas / gps / ventas) a lo que ya haya del mes.
create or replace function bees_importar(token text, p_mes text, p_datos jsonb, p_horario jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  if p_mes !~ '^\d{4}-\d{2}$' then raise exception 'Mes inválido'; end if;
  insert into bees_datos (mes, datos, actualizado_en) values (p_mes, coalesce(p_datos, '{}'::jsonb), now())
  on conflict (mes) do update set datos = bees_datos.datos || excluded.datos, actualizado_en = now();
  if p_horario is not null then
    insert into bees_horario (mes, datos, actualizado_en) values (p_mes, p_horario, now())
    on conflict (mes) do update set datos = excluded.datos, actualizado_en = now();
  end if;
  return jsonb_build_object('ok', true, 'mes', p_mes, 'tipos', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(coalesce(p_datos, '{}'::jsonb)) k));
end $f$;
revoke execute on function bees_importar(text, text, jsonb, jsonb) from public;
grant execute on function bees_importar(text, text, jsonb, jsonb) to anon, authenticated;

-- Los importes en pesos de Bees no se usan en la app: se sacan de lo ya guardado (los vendedores leen esta tabla)
update bees_datos set datos = jsonb_set(datos, '{ventas,v}', (select coalesce(jsonb_agg(x - 'ventas'), '[]'::jsonb) from jsonb_array_elements(datos->'ventas'->'v') x))
where datos ? 'ventas' and jsonb_typeof(datos->'ventas'->'v') = 'array';
