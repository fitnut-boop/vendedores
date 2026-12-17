-- Consulta de stock por producto para vendedores: disponible (físico menos pedidos pendientes) y vencimientos por lote.
-- Los pedidos pendientes se descuentan de los lotes del más viejo al más nuevo (primero lo que vence antes),
-- así que la suma de los lotes coincide con el disponible. Lotes de logistica_stock.lotes ([{vto, b, u}]).
create or replace function stock_consulta()
returns table (codigo text, descripcion text, bultos numeric, vencimientos jsonb, actualizado timestamptz)
language sql stable security definer set search_path = public as $$
  with base as (
    select s.cod, s.descripcion, s.uxb, s.lotes,
           s.b + case when coalesce(s.uxb, 0) > 0 then s.u / s.uxb else 0 end as fis,
           coalesce((select c.bultos from _comprometido() c where c.id_articulo = s.cod), 0) as com
    from logistica_stock s where es_vendedor()),
  lot as (
    select b.cod, l->>'vto' as vto,
           coalesce((l->>'b')::numeric, 0) + case when coalesce(b.uxb, 0) > 0 then coalesce((l->>'u')::numeric, 0) / b.uxb else 0 end as lb
    from base b, jsonb_array_elements(case when jsonb_typeof(b.lotes) = 'array' then b.lotes else '[]'::jsonb end) l
    where l->>'vto' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  acum as (select lot.*, sum(lot.lb) over (partition by lot.cod order by lot.vto rows unbounded preceding) as cum from lot),
  rest as (select a.cod, a.vto, greatest(0, least(a.lb, a.cum - b.com)) as r from acum a join base b on b.cod = a.cod)
  select base.cod::text, base.descripcion, greatest(base.fis - base.com, 0),
         coalesce((select jsonb_agg(jsonb_build_object('vto', r.vto, 'bultos', round(r.r, 1)) order by r.vto) from rest r where r.cod = base.cod and r.r >= 0.05), '[]'::jsonb),
         null::timestamptz
  from base
$$;
revoke execute on function stock_consulta() from public, anon;
grant execute on function stock_consulta() to authenticated;
notify pgrst, 'reload schema';
