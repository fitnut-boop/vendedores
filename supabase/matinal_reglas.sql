-- Reglas de las reuniones: una sola matinal y una sola vespertina por día; solo se puede eliminar una reunión del día (fecha de hoy o creada hoy)
create or replace function matinales_reglas() returns trigger language plpgsql as $f$
declare hoy date := (now() at time zone 'America/Argentina/Cordoba')::date;
begin
  if tg_op = 'INSERT' then
    if new.tipo in ('matinal', 'vespertina') and exists (select 1 from matinales m where m.tipo = new.tipo and m.fecha = new.fecha) then
      raise exception 'Ya hay una % para ese día. Abrila desde la lista de reuniones.', new.tipo;
    end if;
    return new;
  end if;
  if old.fecha <> hoy and (old.creada_en at time zone 'America/Argentina/Cordoba')::date <> hoy then
    raise exception 'Solo se puede eliminar una reunión del día.';
  end if;
  return old;
end $f$;
drop trigger if exists matinales_reglas_ins on matinales;
create trigger matinales_reglas_ins before insert on matinales for each row execute function matinales_reglas();
drop trigger if exists matinales_reglas_del on matinales;
create trigger matinales_reglas_del before delete on matinales for each row execute function matinales_reglas();
