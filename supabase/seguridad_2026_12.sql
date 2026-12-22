-- Revisión de seguridad (22/12/2026). Se puede ejecutar varias veces.
-- 1) Funciones internas de la revisión de segmentos: devolvían clientes por vendedor a cualquiera, sin ingresar. Solo las usan otras funciones.
revoke execute on function _seg_lista(date, integer), _seg_de(integer), _seg_ciclo(date) from public, anon, authenticated;

-- 2) Las cuentas sin aprobar (o dadas de baja) no leen nada: el control corre antes de cada pedido a la API.
--    Solo pueden leer su propio perfil, para que la app les muestre "pendiente de aprobación".
create or replace function control_acceso() returns void language plpgsql stable security definer set search_path = public as $f$
begin
  if coalesce(auth.role(), '') = 'authenticated' and not es_vendedor() and coalesce(current_setting('request.path', true), '') not like '%/perfiles' then
    raise exception 'Tu cuenta todavía no está aprobada' using errcode = '42501';
  end if;
end $f$;
revoke execute on function control_acceso() from public;
grant execute on function control_acceso() to anon, authenticated, service_role;
alter role authenticator set pgrst.db_pre_request = 'public.control_acceso';
notify pgrst, 'reload config';
alter policy articulos_publico on articulos using (es_vendedor());
alter policy precios_publico on precios using (es_vendedor());
alter policy version_publico on version using (es_vendedor());

-- 3) Las tablas de claves no se tocan nunca desde la app, ni siquiera por error de una regla futura.
revoke all on secretos, recuperaciones from anon, authenticated;

-- 4) Los archivos de las reuniones solo se abren si la persona puede ver esa reunión (los de un 1 a 1, solo supervisión).
drop policy if exists matinal_obj_leer on storage.objects;
create policy matinal_obj_leer on storage.objects for select to authenticated using (
  bucket_id = 'matinal' and (es_jefe() or exists (select 1 from public.matinal_archivos a where a.ruta = storage.objects.name)));
-- Las fotos de puntos de venta solo aceptan imágenes y videos.
update storage.buckets set allowed_mime_types = array['image/*', 'video/*'] where id = 'pdv-fotos';
