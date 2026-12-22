-- La gestión de las cuentas corrientes (estado, fecha de pago, comentario) solo la carga y modifica el supervisor; los vendedores la ven (solo lo propio).
drop policy if exists ccg_todo on cc_gestion;
drop policy if exists ccg_leer on cc_gestion;
drop policy if exists ccg_jefe on cc_gestion;
create policy ccg_leer on cc_gestion for select to authenticated
  using (es_jefe() or (es_vendedor() and exists (select 1 from cuentas_corrientes c where c.codigo = cc_gestion.codigo and c.id_vendedor = mi_vendedor())));
create policy ccg_jefe on cc_gestion for all to authenticated using (es_jefe()) with check (es_jefe());
