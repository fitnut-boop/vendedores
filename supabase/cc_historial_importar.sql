-- Rellena cc_historial con los Excel viejos de cobranzas (Apps Script rellenarHistorialCtasCtes): para que la comparación con la semana y el mes anterior aparezca desde ya.
-- No pisa los días que ya existen.
create or replace function cc_historial_fechas(token text) returns jsonb language plpgsql stable security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(distinct fecha) from cc_historial), '[]'::jsonb);
end $f$;
create or replace function cc_historial_importar(token text, p_fecha date, p_filas jsonb) returns integer language plpgsql security definer set search_path = public as $f$
declare n integer;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  insert into cc_historial (fecha, id_vendedor, cuentas, comprobantes, saldo, vencido)
  select p_fecha, (x->>'v')::int, (x->>'c')::int, coalesce((x->>'p')::int, 0), coalesce((x->>'s')::numeric, 0), coalesce((x->>'e')::numeric, 0) from jsonb_array_elements(p_filas) x
  on conflict (fecha, id_vendedor) do nothing;
  get diagnostics n = row_count; return n;
end $f$;
revoke execute on function cc_historial_fechas(text), cc_historial_importar(text, date, jsonb) from public;
grant execute on function cc_historial_fechas(text), cc_historial_importar(text, date, jsonb) to anon, authenticated;
