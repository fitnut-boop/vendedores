-- Matinal virtual de 7:30 a 9:00, kg de los pedidos separados (Nestlé / Purina + Hileret) y confirmación de haber revisado los apartados al cargar el compromiso.
alter table compromisos_dia add column if not exists revisado_en timestamptz;   -- cuándo confirmó que revisó todos los apartados

do $b$
declare d text; n text;
  kg constant text := '(pp.bultos + coalesce(pp.unidades / nullif((select max(au.unidades) from articulos au where au.codigo = pp.id_articulo::text), 0), 0)) * coalesce(ap.kg_bulto, 0)';
begin
  -- Pedidos cargados: kg de Nestlé (mismo criterio que el Resumen; lo que no es Nestlé es Purina + Hileret)
  d := pg_get_functiondef('pedidos_cargados(date,integer)'::regprocedure);
  if d not like '%kg_nestle%' then
    n := replace(d, 'round(sum(' || kg || '), 1) as kg,', 'round(sum(' || kg || '), 1) as kg,' || chr(10) ||
      '           round(coalesce(sum(' || kg || ') filter (where upper(ap.proveedor) like ''%NESTLE%'' or upper(ap.proveedor) like ''%NESTLÉ%'' or upper(ap.proveedor) like ''%PROFESSIONAL%''), 0), 1) as kg_nestle,');
    if n = d then raise exception 'pedidos_cargados sin cambios'; end if; execute n;
  end if;
  -- La matinal virtual abre a las 7:30
  d := pg_get_functiondef('matinal_virtual_crear()'::regprocedure);
  if d like '%time ''08:00''%' then execute replace(d, 'time ''08:00''', 'time ''07:30'''); end if;
  -- El compromiso guarda la confirmación. La versión anterior se reemplaza; quien no mande p_reviso sigue funcionando igual
  if to_regprocedure('compromiso_guardar(date,integer,numeric,numeric,integer,numeric)') is not null then
    d := pg_get_functiondef('compromiso_guardar(date,integer,numeric,numeric,integer,numeric)'::regprocedure);
    n := replace(d, 'p_clientes_req numeric DEFAULT 0)', 'p_clientes_req numeric DEFAULT 0, p_reviso boolean DEFAULT false)');
    n := replace(n, 'clientes_minimo, creado_por)', 'clientes_minimo, creado_por, revisado_en)');
    n := replace(n, 'min_cli, auth.uid())', 'min_cli, auth.uid(), case when p_reviso then now() end)');
    n := replace(n, 'actualizado_en = now();', 'actualizado_en = now(), revisado_en = coalesce(excluded.revisado_en, compromisos_dia.revisado_en);');
    if n not like '%p_reviso boolean%' or n not like '%creado_por, revisado_en)%' or n not like '%case when p_reviso%' or n not like '%excluded.revisado_en%' then raise exception 'compromiso_guardar sin cambios'; end if;
    drop function compromiso_guardar(date, integer, numeric, numeric, integer, numeric);
    execute n;
    revoke execute on function compromiso_guardar(date, integer, numeric, numeric, integer, numeric, boolean) from public, anon;
    grant execute on function compromiso_guardar(date, integer, numeric, numeric, integer, numeric, boolean) to authenticated;
  end if;
end $b$;
-- Martes a viernes 7:30 (10:30 UTC)
select cron.schedule('matinal-virtual', '30 10 * * 2-5', $$select matinal_virtual_crear()$$);
notify pgrst, 'reload schema';
