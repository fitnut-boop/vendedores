-- Análisis de rechazos (Resumen > Rechazos, solo jefes): pedidos de la app de logística con rechazo parcial/total o que no salieron.
create or replace function analisis_rechazos(p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer set search_path = public as $f$
begin
  if not es_jefe() then raise exception 'Solo supervisores'; end if;
  return jsonb_build_object(
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object('vendedor', vendedor, 'n', n)) from (
        select lp.vendedor, count(*) n from logistica_pedidos lp where lp.dia between p_desde and p_hasta group by 1) a), '[]'::jsonb),
    'detalle', coalesce((select jsonb_agg(jsonb_build_object('dia', lp.dia, 'vendedor', lp.vendedor, 'cod', lp.cod, 'cliente', lp.cliente, 'importe', round(coalesce(lp.importe, 0)), 'rechazado', round(case when lp.estado = 'parcial' then coalesce(nullif(lp.raw->'det'->>'montoRechazado','')::numeric, nullif(lp.raw->>'nc','')::numeric, 0) else coalesce(lp.importe, 0) end), 'estado', lp.estado, 'detalle', lp.detalle) order by lp.dia desc)
        from logistica_pedidos lp where lp.dia between p_desde and p_hasta and lp.estado in ('parcial', 'total', 'noSalio')), '[]'::jsonb));
end $f$;
revoke execute on function analisis_rechazos(date, date) from public, anon;
grant execute on function analisis_rechazos(date, date) to authenticated;
