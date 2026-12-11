-- Guarda tambien el registro completo que devuelve la app de logistica (hora de llegada, forma de pago real, etc.)
alter table logistica_pedidos add column if not exists raw jsonb;
do $b$ declare d text; d2 text; begin
  d := pg_get_functiondef('logistica_importar(text,jsonb,date,date)'::regprocedure);
  d2 := replace(d, 'cargado, tarde, nc)', 'cargado, tarde, nc, raw)');
  d2 := replace(d2, 'coalesce(x.nc, 0) from', 'coalesce(x.nc, 0), x.raw from');
  d2 := replace(d2, 'tarde boolean, nc numeric)', 'tarde boolean, nc numeric, raw jsonb)');
  d2 := replace(d2, 'nc = excluded.nc,', 'nc = excluded.nc, raw = excluded.raw,');
  if d2 = d or position('x.raw' in d2) = 0 or position('raw = excluded.raw' in d2) = 0 or position('raw jsonb)' in d2) = 0 or position('nc, raw)' in d2) = 0 then raise exception 'no se pudo parchar'; end if;
  execute d2;
end $b$;
select 'ok';

-- _matinal_datos: sumar el detalle de la entrega (pago real, hora de llegada y de salida) a pedidos y entregas
do $b$ declare d text; d2 text; begin
  d := pg_get_functiondef('_matinal_datos(integer,date,date,date,integer)'::regprocedure);
  d2 := regexp_replace(d, 'max\(lp\.cargado\) as cargado', 'max(lp.cargado) as cargado, (array_agg(lp.raw->''det''))[1] as det');
  d2 := regexp_replace(d2, 'lp\.tarde,\s*lp\.nc', 'lp.tarde, lp.nc, lp.raw->''det'' as det');
  if d2 = d or position('as det' in d2) = 0 then raise exception 'sin cambios'; end if;
  execute d2;
end $b$;
