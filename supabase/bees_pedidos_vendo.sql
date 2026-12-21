-- Pedidos cargados a mano por Vendo (Chess) en el mes, por vendedor: para comparar con los pedidos que entran por Bees
create or replace function bees_pedidos_vendo(p_mes text) returns jsonb language plpgsql stable security definer set search_path = public as $f$
begin
  if not (es_jefe() or es_vendedor()) then raise exception 'Ingresá con tu usuario'; end if;
  if p_mes !~ '^\d{4}-\d{2}$' then raise exception 'Mes inválido'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id_vendedor, 'vendo', n)) from (
    select id_vendedor, count(distinct id_pedido) n from pedidos_dia
    where lower(coalesce(origen, '')) = 'vendo' and fecha_pedido >= (p_mes || '-01')::date and fecha_pedido < ((p_mes || '-01')::date + interval '1 month')
    group by id_vendedor) a), '[]'::jsonb);
end $f$;
revoke execute on function bees_pedidos_vendo(text) from public, anon;
grant execute on function bees_pedidos_vendo(text) to authenticated;
