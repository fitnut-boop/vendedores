-- Cierre de matinal: quien cierra y cuando, mail con los pendientes, y quiebres de stock recientes (se excluyen los quebrados hace mas de un mes)
alter table matinales add column if not exists cerrada_por uuid;
alter table matinales add column if not exists cerrada_en timestamptz;
alter table matinales add column if not exists mail_enviado_en timestamptz;

create or replace function matinal_extra(p_fecha date, p_meses integer default 3)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare stk jsonb; alt jsonb;
  ini_mes date := date_trunc('month', p_fecha)::date;
  ini_prev date := (date_trunc('month', p_fecha) - interval '1 month')::date;
  fin_prev date;
begin
  if not es_jefe() then return null; end if;
  fin_prev := least((ini_prev + (p_fecha - ini_mes)), ini_mes - 1);

  with st as (
    select s.cod, s.descripcion, s.uxb, s.prov, s.b + case when coalesce(s.uxb, 0) > 0 then s.u / s.uxb else 0 end as bultos, s.lotes from logistica_stock s),
  vt as (select id_articulo, sum(bultos) / 30.0 as dia from ventas_art where fecha > p_fecha - 30 and fecha <= p_fecha group by 1),
  base as (
    select st.*, coalesce(vt.dia, 0) as tasa, case when coalesce(vt.dia, 0) > 0 then st.bultos / vt.dia end as dias, coalesce(ap.kg_bulto, 0) as kgb
    from st left join vt on vt.id_articulo = st.cod left join articulos_peso ap on ap.id_articulo = st.cod)
  select jsonb_build_object(
    'actualizado', (select max(actualizado) from logistica_stock),
    'articulos', (select count(*) from base where bultos > 0),
    'exceso', (select coalesce(jsonb_agg(to_jsonb(x) order by x.dias desc), '[]'::jsonb) from (
        select cod, descripcion, round(bultos, 1) as bultos, round(tasa, 2) as tasa, round(dias) as dias, round(bultos * kgb) as kg from base where bultos > 0 and dias > 60 order by dias desc limit 40) x),
    'sin_ventas', (select coalesce(jsonb_agg(to_jsonb(x) order by x.kg desc), '[]'::jsonb) from (
        select cod, descripcion, round(bultos, 1) as bultos, round(bultos * kgb) as kg from base where bultos > 0 and tasa = 0 order by bultos * kgb desc limit 25) x),
    'bajo', (select coalesce(jsonb_agg(to_jsonb(x) order by x.dias), '[]'::jsonb) from (
        select cod, descripcion, round(bultos, 1) as bultos, round(tasa, 2) as tasa, round(dias, 1) as dias from base where bultos > 0 and dias < 3 order by dias limit 40) x),
    'quiebre', (select coalesce(jsonb_agg(to_jsonb(x) order by x.tasa desc), '[]'::jsonb) from (
        select b.cod, b.descripcion, round(b.tasa, 2) as tasa, u.ult, (p_fecha - u.ult) as dias_quiebre from base b cross join lateral (select max(va.fecha) as ult from ventas_art va where va.id_articulo = b.cod and va.fecha <= p_fecha) u where b.bultos <= 0 and b.tasa > 0 and u.ult >= p_fecha - 30 order by b.tasa desc limit 40) x),
    'vencimiento', (select coalesce(jsonb_agg(to_jsonb(x) order by x.vto), '[]'::jsonb) from (
        select b.cod, b.descripcion, l->>'vto' as vto, round((l->>'b')::numeric + coalesce((l->>'u')::numeric, 0) / nullif(b.uxb, 0), 1) as bultos, ((l->>'vto')::date - p_fecha) as dias
        from base b, jsonb_array_elements(b.lotes) l
        where l->>'vto' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (l->>'vto')::date <= p_fecha + 90 and (coalesce((l->>'b')::numeric, 0) + coalesce((l->>'u')::numeric, 0)) > 0
        order by (l->>'vto')::date limit 60) x)
  ) into stk;

  with ad as (
    select c.n, coalesce(nullif(cc.subcanal, ''), nullif(cc.canal, ''), 'Sin dato') as tipo, c.fecha_alta
    from clientes c left join cliente_cat cc on cc.n = c.n
    where c.fecha_alta >= (p_fecha - make_interval(months => p_meses))::date and c.fecha_alta <= p_fecha),
  vend as (
    select distinct on (rc.id_cliente) rc.id_cliente, ru.id_vendedor
    from ruta_clientes rc join rutas ru on ru.id_sucursal = rc.id_sucursal and ru.id_fuerza = rc.id_fuerza and ru.id_modo = rc.id_modo and ru.id_ruta = rc.id_ruta
    where not coalesce(ru.anulada, false) order by rc.id_cliente, ru.id_vendedor),
  kg as (
    select ad.n, ad.tipo, ad.fecha_alta, v.id_vendedor,
      coalesce(sum(vd.kg) filter (where vd.fecha >= ini_mes and vd.fecha <= p_fecha), 0) as cur,
      coalesce(sum(vd.kg) filter (where vd.fecha >= ini_prev and vd.fecha <= fin_prev), 0) as prev,
      coalesce(sum(vd.kg) filter (where vd.fecha >= ini_prev and vd.fecha < ini_mes), 0) as prev_full,
      coalesce(sum(vd.kg) filter (where vd.fecha >= (ini_prev - interval '1 month')::date and vd.fecha < ini_prev), 0) as prev2,
      count(vd.fecha) > 0 as compro
    from ad left join vend v on v.id_cliente = ad.n left join ventas_dia vd on vd.id_cliente = ad.n
    group by ad.n, ad.tipo, ad.fecha_alta, v.id_vendedor)
  select jsonb_build_object(
    'meses', p_meses, 'total', (select count(*) from kg), 'compraron', (select count(*) filter (where compro) from kg),
    'tipos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.n desc), '[]'::jsonb) from (select tipo, count(*) as n, count(*) filter (where compro) as compraron from kg group by tipo order by count(*) desc limit 10) x),
    'por_vendedor', (select coalesce(jsonb_agg(to_jsonb(x) order by x.altas desc), '[]'::jsonb) from (
        select vc.id, vc.nombre_mostrar as nombre, count(*) as altas, count(*) filter (where k.compro) as compraron, round(sum(k.cur)) as kg_mes, round(sum(k.prev)) as kg_mes_ant
        from kg k join vendedores_config vc on vc.id = k.id_vendedor group by vc.id, vc.nombre_mostrar) x),
    'por_mes', (select coalesce(jsonb_agg(to_jsonb(x) order by x.mes), '[]'::jsonb) from (select to_char(date_trunc('month', fecha_alta), 'YYYY-MM') as mes, count(*) as n from kg group by 1) x),
    'volumen', jsonb_build_object('cur', (select round(sum(cur)) from kg), 'prev', (select round(sum(prev)) from kg), 'prev_full', (select round(sum(prev_full)) from kg), 'prev2', (select round(sum(prev2)) from kg),
        'dia', extract(day from p_fecha)::int, 'mes', to_char(ini_mes, 'YYYY-MM'), 'mes_ant', to_char(ini_prev, 'YYYY-MM'), 'mes_ant2', to_char(ini_prev - interval '1 month', 'YYYY-MM'))
  ) into alt;

  return jsonb_build_object('stock', stk, 'altas', alt);
end $f$;
revoke execute on function matinal_extra(date, integer) from public, anon;
grant execute on function matinal_extra(date, integer) to authenticated;

create or replace function matinal_mails_pendientes(token text) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
    select m.id, m.tipo, m.fecha, m.cerrada_en,
      (select u.email from auth.users u where u.id = coalesce(m.cerrada_por, m.creada_por)) as email,
      (select coalesce(jsonb_agg(jsonb_build_object('vendedor', coalesce(vc.nombre_mostrar, 'General'), 'tema', n.tema, 'texto', n.texto, 'resuelta', n.resuelta) order by n.creada_en), '[]'::jsonb)
         from matinal_notas n left join vendedores_config vc on vc.id = n.id_vendedor where n.matinal_id = m.id) as notas
    from matinales m where m.estado = 'cerrada' and m.mail_enviado_en is null and m.cerrada_en is not null) x), '[]'::jsonb);
end $f$;
revoke execute on function matinal_mails_pendientes(text) from public;
grant execute on function matinal_mails_pendientes(text) to anon, authenticated;

create or replace function matinal_mail_marcar(token text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $f$
begin
  if not exists (select 1 from secretos where clave in ('token_cuentas', 'token_objetivos') and valor = token) then raise exception 'No autorizado'; end if;
  update matinales set mail_enviado_en = now() where id = p_id;
end $f$;
revoke execute on function matinal_mail_marcar(text, uuid) from public;
grant execute on function matinal_mail_marcar(text, uuid) to anon, authenticated;
