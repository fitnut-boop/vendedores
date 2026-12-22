-- Ctas ctes: cada vez que alguien carga o modifica la gestión de una cuenta (estado, fecha de pago, comentario) le llega un mail a Administración y Cobranzas (Vico).
-- No avisa lo que importa la copia automática de la app vieja (esa corre sin usuario). Los mails los manda el Apps Script (enviarMailsCtasCtes).
create table if not exists cc_gestion_cambios (
  id bigserial primary key, codigo integer not null, cliente text, id_vendedor integer, vendedor text,
  estado text, compromiso date, nota text, estado_antes text, compromiso_antes date, nota_antes text,
  por text, creado timestamptz not null default now(), mail_enviado boolean not null default false);
alter table cc_gestion_cambios enable row level security;   -- sin políticas: solo lo toca el trigger y las funciones del mail

create or replace function cc_gestion_registrar() returns trigger language plpgsql security definer set search_path = public as $f$
declare c record; quien text;
begin
  if auth.uid() is null then return new; end if;   -- la importación automática no genera mails
  if tg_op = 'UPDATE' and (old.estado, old.compromiso, old.nota) is not distinct from (new.estado, new.compromiso, new.nota) then return new; end if;
  select cc.nombre, cc.id_vendedor, cc.vendedor into c from cuentas_corrientes cc where cc.codigo = new.codigo limit 1;
  select coalesce(vc.nombre_mostrar, u.email) into quien from auth.users u left join perfiles p on p.id = u.id left join vendedores_config vc on vc.id = p.id_vendedor where u.id = auth.uid();
  insert into cc_gestion_cambios (codigo, cliente, id_vendedor, vendedor, estado, compromiso, nota, estado_antes, compromiso_antes, nota_antes, por)
  values (new.codigo, c.nombre, c.id_vendedor, c.vendedor, new.estado, new.compromiso, new.nota,
          case when tg_op = 'UPDATE' then old.estado end, case when tg_op = 'UPDATE' then old.compromiso end, case when tg_op = 'UPDATE' then old.nota end, quien);
  return new;
end $f$;
drop trigger if exists cc_gestion_registrar_tg on cc_gestion;
create trigger cc_gestion_registrar_tg after insert or update on cc_gestion for each row execute function cc_gestion_registrar();

create or replace function cc_mails_pendientes(token text) returns jsonb language plpgsql stable security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return jsonb_build_object(
    'destinos', coalesce((select jsonb_agg(a.email) from matinal_areas a where a.clave = 'administracion' and coalesce(a.email, '') <> ''), '[]'::jsonb),
    'cambios', coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (
      select id, codigo, cliente, vendedor, estado, compromiso, nota, estado_antes, compromiso_antes, nota_antes, por, creado
      from cc_gestion_cambios where not mail_enviado order by id limit 200) x), '[]'::jsonb));
end $f$;
create or replace function cc_mail_marcar(token text, p_ids bigint[]) returns void language plpgsql security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  update cc_gestion_cambios set mail_enviado = true where id = any(p_ids);
end $f$;
revoke execute on function cc_mails_pendientes(text), cc_mail_marcar(text, bigint[]) from public;
grant execute on function cc_mails_pendientes(text), cc_mail_marcar(text, bigint[]) to anon, authenticated;
