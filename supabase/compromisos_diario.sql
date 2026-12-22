-- Base de compromisos para el Excel de Drive: una fila por día hábil y vendedor (cargó o no), con lo vendido y lo logrado.
create or replace function compromisos_diario(token text, p_desde date) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; d date; salida jsonb := '[]'::jsonb; cum jsonb;
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  for d in select g::date from generate_series(p_desde, hoy, interval '1 day') g
           where extract(isodow from g) < 6 and not exists (select 1 from feriados f where f.fecha = g::date) loop
    cum := coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(_compromiso_cumplimiento(d + 1, null) -> 'filas', '[]'::jsonb)) x where (x ->> 'fecha')::date = d), '[]'::jsonb);
    salida := salida || coalesce((
      select jsonb_agg(jsonb_build_object('fecha', d, 'id_vendedor', v.id, 'nombre', v.nombre_mostrar, 'creado_en', c.creado_en,
        'kg_compromiso', c.kg_compromiso, 'clientes_compromiso', c.clientes_compromiso,
        'kg_vendido', coalesce((select sum(vd.kg) from ventas_dia vd where vd.fecha = d and vd.id_vendedor = v.id), 0),
        'clientes_logrados', (select (x ->> 'clientes_logrados')::int from jsonb_array_elements(cum) x where (x ->> 'id_vendedor')::int = v.id limit 1)) order by v.orden)
      from vendedores_config v left join compromisos_dia c on c.fecha = d and c.id_vendedor = v.id
      where v.en_tablero and v.nombre_mostrar !~* 'supervisor'), '[]'::jsonb);
  end loop;
  return salida;
end $f$;
revoke execute on function compromisos_diario(text, date) from public;
grant execute on function compromisos_diario(text, date) to anon, authenticated;
