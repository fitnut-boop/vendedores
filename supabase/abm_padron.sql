create table if not exists padron_mensual (mes date primary key, altas integer not null, bajas integer not null, padron_fin integer not null);
alter table padron_mensual enable row level security;
-- (valores cargados por unica vez desde Chess: altas y bajas por mes y padron a fin de mes; sin datos de clientes)
create or replace function abm_padron() returns jsonb
language plpgsql stable security definer set search_path = public as $f$
begin
  if not es_jefe() then return null; end if;
  return jsonb_build_object(
    'actual', (select count(*) from clientes),
    'serie', (select coalesce(jsonb_agg(to_jsonb(x) order by x.mes), '[]'::jsonb) from (select to_char(mes, 'YYYY-MM') as mes, altas, bajas, padron_fin from padron_mensual order by mes desc limit 10) x));
end $f$;
revoke execute on function abm_padron() from public, anon;
grant execute on function abm_padron() to authenticated;

-- Vista del mes (matinal): padron dia a dia. padron_diario(fecha, altas, bajas, padron_fin) cargada desde Chess (solo conteos).
-- abm_mes(p_fecha date) -> { actual, inicio, dias[] } (solo jefe).
-- abm_mes ahora tambien devuelve por_vendedor (altas del mes y cuantas ya compraron).
