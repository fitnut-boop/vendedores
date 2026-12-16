-- Consulta de stock por producto para vendedores: disponible (físico menos comprometido) y vencimientos por lote.
-- Los lotes salen de logistica_stock.lotes ([{vto, b, u}]); solo se listan los que tienen existencia.
create or replace function stock_consulta()
returns table (codigo text, descripcion text, bultos numeric, vencimientos jsonb, actualizado timestamptz)
language sql stable security definer set search_path = public as $$
  select s.cod::text, s.descripcion,
         greatest(s.b + case when coalesce(s.uxb, 0) > 0 then s.u / s.uxb else 0 end
                  - coalesce((select c.bultos from _comprometido() c where c.id_articulo = s.cod), 0), 0),
         coalesce((select jsonb_agg(jsonb_build_object('vto', l->>'vto',
                     'bultos', round(coalesce((l->>'b')::numeric, 0) + case when coalesce(s.uxb, 0) > 0 then coalesce((l->>'u')::numeric, 0) / s.uxb else 0 end, 1)) order by l->>'vto')
                   from jsonb_array_elements(case when jsonb_typeof(s.lotes) = 'array' then s.lotes else '[]'::jsonb end) l
                   where l->>'vto' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (coalesce((l->>'b')::numeric, 0) + coalesce((l->>'u')::numeric, 0)) > 0), '[]'::jsonb),
         null::timestamptz
  from logistica_stock s
  where es_vendedor()
$$;
revoke execute on function stock_consulta() from public, anon;
grant execute on function stock_consulta() to authenticated;
notify pgrst, 'reload schema';
