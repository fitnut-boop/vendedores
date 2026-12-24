-- Semana del ciclo de las rutas (quincenales / cada N semanas): se cuenta corrido desde el lunes 29/12/2025 (semana 1),
-- no con el número de semana del año, porque 2026 tiene 53 semanas y se repetía la semana 1 al pasar a 2027.
-- Durante 2026 da lo mismo que antes. Misma cuenta que cicloDe() en gestion.js.
create or replace function _ruta_toca(per integer, sem integer, d date)
returns boolean language sql immutable as $f$
  select coalesce(per, 1) <= 1 or coalesce(sem, 1) = mod(mod(floor((d - date '2025-12-29') / 7.0)::int, per) + per, per) + 1;
$f$;
