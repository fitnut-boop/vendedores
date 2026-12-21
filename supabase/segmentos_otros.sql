-- Segmento "Otros": el cliente no es kiosco/almacén/autoservicio. Se guarda como "Otros - Pollería", etc.
do $$ declare r record; begin
  for r in select conname from pg_constraint where conrelid = 'segmento_revisiones'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ 'segmento_correcto' loop
    execute format('alter table segmento_revisiones drop constraint %I', r.conname);
  end loop;
end $$;
alter table segmento_revisiones add constraint segmento_revisiones_sc_ok check (segmento_correcto is null or segmento_correcto in ('Kiosco', 'Almacén', 'Autoservicio') or segmento_correcto ~ '^Otros - (Pollería|Verdulería|Farmacia|Cantina|Peluquería|Panadería|Oficina|Varios)$');
alter table segmento_revisiones add constraint segmento_revisiones_cambio_ok check (correcto or (segmento_correcto is not null and segmento_correcto <> segmento_actual));

do $$ declare d text; begin
  d := pg_get_functiondef('segmento_cambiar(jsonb, integer)'::regprocedure);
  d := replace(d, $q$if x.nuevo not in ('Kiosco', 'Almacén', 'Autoservicio') then continue; end if;$q$,
                  $q$if x.nuevo not in ('Kiosco', 'Almacén', 'Autoservicio') and x.nuevo !~ '^Otros - (Pollería|Verdulería|Farmacia|Cantina|Peluquería|Panadería|Oficina|Varios)$' then continue; end if;$q$);
  if d !~ 'Otros - ' then raise exception 'no se pudo actualizar segmento_cambiar'; end if;
  execute d;
end $$;
