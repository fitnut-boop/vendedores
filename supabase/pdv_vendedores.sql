-- Gestor de puntos de venta para vendedores: cada vendedor carga su relevamiento corto y ve solo lo suyo; el supervisor ve todo.
drop policy if exists pdvges_vend_ins on pdv_gestiones;
create policy pdvges_vend_ins on pdv_gestiones for insert to authenticated with check (es_vendedor() and por = auth.uid());
drop policy if exists pdvges_vend_sel on pdv_gestiones;
create policy pdvges_vend_sel on pdv_gestiones for select to authenticated using (por = auth.uid());
drop policy if exists pdvmedia_vend_ins on pdv_media;
create policy pdvmedia_vend_ins on pdv_media for insert to authenticated with check (exists (select 1 from pdv_gestiones g where g.id = gestion_id and g.por = auth.uid()));
drop policy if exists pdvfotos_subir_v on storage.objects;
create policy pdvfotos_subir_v on storage.objects for insert to authenticated with check (bucket_id = 'pdv-fotos' and es_vendedor());

-- Repositorio de fotos de un mes: el supervisor ve las de todos, el vendedor solo las suyas
create or replace function pdv_repositorio(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare d0 timestamptz := (date_trunc('month', p_mes)::timestamp) at time zone 'America/Argentina/Buenos_Aires';
begin
  if auth.uid() is null then raise exception 'Ingresá con tu usuario'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha desc) from (
    select m.ruta, m.tipo, g.fecha, g.n, coalesce(nullif(c.fantasia, ''), c.razon) as cliente, p.nombre as cargo
    from pdv_media m join pdv_gestiones g on g.id = m.gestion_id
      left join clientes c on c.n = g.n left join perfiles p on p.id = g.por
    where g.fecha >= d0 and g.fecha < d0 + interval '1 month' and (es_jefe() or g.por = auth.uid())
    order by g.fecha desc limit 300) x), '[]'::jsonb);
end $f$;
revoke execute on function pdv_repositorio(date) from public, anon;
grant execute on function pdv_repositorio(date) to authenticated;

-- Categoría del PDV para el vendedor (no puede leer cliente_cat) y nombre de quien cargó en el repositorio: ver funciones pdv_cat_cliente(integer) y pdv_repositorio(date) en la base.
-- pdv_repositorio_dias(p_dias integer default 30): fotos de ejecucion de los ultimos N dias (la usa la matinal, tema Ejecucion).
