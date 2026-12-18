-- Avance por categoría (Resumen > Categorías): objetivos por categoría, kilos por categoría y comparaciones.
-- Objetivos: Excel "Objetivos Plan Comercial Nestlé <Mes> <Año>.xlsx" (sección "Carga bot"), cargado por Apps Script (cargar_objetivos_categoria_ext).
-- Los meses sin objetivos usan los del último mes cargado. NHSCIENCE se cuenta dentro de FORMULAS (como en el plan de Nestlé).
-- (El SQL completo aplicado en la base está en el historial del proyecto; acá queda el resumen de objetos creados.)
--   tablas: objetivos_categoria(periodo, categoria, obj_kg), categoria_mes(periodo, categoria, kg)  -- esta última para el año anterior
--   funciones: categoria_de(seg), categorias_avance(desde, hasta), cargar_objetivos_categoria_ext(p_token, p_periodo, filas)
--   historial por artículo (para comparar con el año anterior): tabla articulo_mes(periodo, id_articulo, art, kg), cargada por sync-chess ?tarea=categorias&mes=AAAA-MM
--   (guardar_articulo_mes). La categoría se resuelve al consultar: articulos_cat.segmento, o articulos_segmento_manual para artículos dados de baja.
--   clientes con compra: tablas objetivos_ccc(periodo, clave, obj) y segmento_plan(id_articulo, clave); funcion ccc_avance(desde, hasta).
--   Segmentos del plan Nestlé (objetivo nov-26): CAPSULAS DG 179, TORRADOS 712, BEBIDAS POLVO 567. Las categorías no tienen objetivo de clientes cargado todavía.

-- 2026-12-18: NH Science (Nutren) pasa a ser categoría propia (antes se sumaba a FORMULAS).
create or replace function public.categoria_de(seg text) returns text language sql immutable as $$ select nullif(upper(coalesce(seg, '')), '') $$;
