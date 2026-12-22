-- Feriados nacionales 2027 (Ley 27.399). Faltan los puentes turísticos: agregarlos cuando salga el decreto, si FitNut no trabaja esos días.
insert into feriados (fecha, descripcion) values
  ('2027-01-01', 'Año Nuevo'),
  ('2027-02-08', 'Carnaval'),
  ('2027-02-09', 'Carnaval'),
  ('2027-03-24', 'Día Nacional de la Memoria'),
  ('2027-03-26', 'Viernes Santo'),
  ('2027-04-02', 'Día del Veterano y de los Caídos en Malvinas'),
  ('2027-05-01', 'Día del Trabajador'),
  ('2027-05-25', 'Revolución de Mayo'),
  ('2027-06-20', 'Paso a la Inmortalidad del Gral. Belgrano'),
  ('2027-06-21', 'Paso a la Inmortalidad del Gral. Güemes (trasladado del 17/6)'),
  ('2027-07-09', 'Día de la Independencia'),
  ('2027-08-16', 'Paso a la Inmortalidad del Gral. San Martín (trasladado del 17/8)'),
  ('2027-10-11', 'Día del Respeto a la Diversidad Cultural (trasladado del 12/10)'),
  ('2027-11-20', 'Día de la Soberanía Nacional'),
  ('2027-12-08', 'Inmaculada Concepción de María'),
  ('2027-12-25', 'Navidad')
on conflict (fecha) do nothing;
