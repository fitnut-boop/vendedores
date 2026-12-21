-- Copia automática de las gestiones de la app vieja "Cobranzas" (Apps Script CobranzasSync.gs).
-- Gana el cambio más nuevo: si alguien ya tocó la cuenta en la app nueva después, no se pisa.
create or replace function cc_gestion_importar(token text, p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare n int;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  with x as (
    select (e->>'c')::int codigo,
           case e->>'e' when 'm' then 'mati' when 'g' then 'gon' else 'vendedor' end estado,
           nullif(e->>'n', '') nota,
           nullif(e->>'f', '')::date compromiso,
           (e->>'t')::timestamptz t
    from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) e
  ), ins as (
    insert into cc_gestion (codigo, estado, nota, compromiso, actualizado)
    select x.codigo, x.estado, x.nota, x.compromiso, x.t from x
    where exists (select 1 from cuentas_corrientes c where c.codigo = x.codigo)
    on conflict (codigo) do update
      set estado = excluded.estado, nota = excluded.nota, compromiso = excluded.compromiso, actualizado = excluded.actualizado
      where cc_gestion.actualizado < excluded.actualizado
        and (cc_gestion.estado, cc_gestion.nota, cc_gestion.compromiso) is distinct from (excluded.estado, excluded.nota, excluded.compromiso)
    returning 1)
  select count(*) into n from ins;
  return jsonb_build_object('ok', true, 'cambios', n);
end $f$;
revoke execute on function cc_gestion_importar(text, jsonb) from public;
grant execute on function cc_gestion_importar(text, jsonb) to anon, authenticated;
