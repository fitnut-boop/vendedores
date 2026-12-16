-- Toda la app pide ingreso: lo que antes leía cualquiera (sin usuario) ahora es solo para usuarios ingresados.
-- Se mantienen abiertas (con su token) las funciones que usan los Apps Script (cargar_*, *_importar, *_exportar, mails pendientes)
-- y las de recuperar contraseña / crear cuenta.
alter policy articulos_publico on articulos to authenticated;
alter policy precios_publico on precios to authenticated;
alter policy version_publico on version to authenticated;
alter policy feriados_publico on feriados to authenticated;
do $x$
declare r record;
begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'public' and p.proname in ('acciones_publicas','articulos_cat_segmento_manual','categorias_avance','ccc_avance','objetivos_vigente','pedidos_proveedor_cotizador','stock_cotizador','tablero_publico','ultima_actualizacion')
  loop
    execute format('revoke execute on function %s from public, anon', r.f);
    execute format('grant execute on function %s to authenticated', r.f);
  end loop;
end $x$;
