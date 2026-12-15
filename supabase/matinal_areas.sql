-- Comentarios de la matinal con area/persona responsable (maximo 2 por comentario) y mails por area al cerrar.
alter table matinal_notas add column if not exists areas text[] not null default '{}';
alter table matinal_notas drop constraint if exists matinal_notas_areas_max2;
alter table matinal_notas add constraint matinal_notas_areas_max2 check (cardinality(areas) <= 2);

create table if not exists matinal_areas (
  clave text primary key, nombre text not null, persona text not null, email text, orden integer not null default 0);
alter table matinal_areas enable row level security;
drop policy if exists matareas_jefe on matinal_areas;
create policy matareas_jefe on matinal_areas for all to authenticated using (es_jefe()) with check (es_jefe());
insert into matinal_areas (clave, nombre, persona, orden) values
  ('comercial', 'Comercial', 'Mati', 1),
  ('gerencia', 'Gerencia', 'Gonzalo', 2),
  ('administracion', 'Administración y Cobranzas', 'Vico', 3),
  ('logistica', 'Logística y depósito', 'Facu', 4),
  ('sistema', 'Mejora y sistema', 'Cata', 5)
on conflict (clave) do update set nombre = excluded.nombre, persona = excluded.persona, orden = excluded.orden;

-- La lista de pendientes que lee el Apps Script: cada nota con sus areas + el directorio de areas (nombre, persona, mail)
create or replace function matinal_mails_pendientes(token text) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select m.id, m.tipo, m.fecha, m.cerrada_en,
      (select u.email from auth.users u where u.id = coalesce(m.cerrada_por, m.creada_por)) as email,
      (select vc.nombre_mostrar from vendedores_config vc where vc.id = m.id_vendedor) as vendedor_1a1,
      (select coalesce(jsonb_agg(jsonb_build_object('vendedor', coalesce(vc.nombre_mostrar, 'General'), 'tema', n.tema, 'texto', n.texto, 'resuelta', n.resuelta, 'areas', to_jsonb(n.areas)) order by n.creada_en), '[]'::jsonb)
         from matinal_notas n left join vendedores_config vc on vc.id = n.id_vendedor where n.matinal_id = m.id) as notas,
      (select coalesce(jsonb_agg(jsonb_build_object('clave', a.clave, 'nombre', a.nombre, 'persona', a.persona, 'email', a.email) order by a.orden), '[]'::jsonb) from matinal_areas a) as areas
    from matinales m where m.estado = 'cerrada' and m.mail_enviado_en is null and m.cerrada_en is not null) x), '[]'::jsonb);
end $f$;
revoke execute on function matinal_mails_pendientes(text) from public;
grant execute on function matinal_mails_pendientes(text) to anon, authenticated;

-- Los mails de cada persona se cargan una vez (solo se guardan aca, no en el repo):
--   update matinal_areas set email = '...' where clave = 'comercial';  (idem gerencia, administracion, logistica, sistema)

-- Obligatorio: en matinales y vespertinas cada comentario nuevo debe llevar al menos 1 area (los 1 a 1 son privados y no se reparten)
create or replace function matinal_notas_exige_area() returns trigger language plpgsql as $f$
begin
  if coalesce(cardinality(new.areas), 0) = 0 and exists (select 1 from matinales m where m.id = new.matinal_id and m.tipo <> 'uno_a_uno') then
    raise exception 'Elegi con que area o persona hay que hablar este comentario (al menos 1).';
  end if;
  return new;
end $f$;
drop trigger if exists matinal_notas_area on matinal_notas;
create trigger matinal_notas_area before insert on matinal_notas for each row execute function matinal_notas_exige_area();
