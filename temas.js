'use strict';
/* Temática del año: en el Resumen completa y en las demás solapas suave. En el Resumen cambia encabezado, fondo, recuadros, botones y barras, y suma dibujos y una frase.
   Depende de la fecha de hoy, no del mes elegido. Para ver una en particular: agregar ?tema=carnaval a la dirección. */

// Dibujos de 24×24. A y B son los dos colores de la temática (trazo a / b, relleno suave fa / fb)
const TEMA_DIB = {
  bola: '<path class="a" d="M12 3v3M10 6h4"/><circle class="a fa" cx="12" cy="13.5" r="6.5"/><path class="a" d="M6 12c4 2.4 8 2.4 12 0"/>',
  estrella: '<path class="b fb" d="M12 3.5l2.5 5.4 5.9.7-4.4 4 1.2 5.8L12 16.5l-5.2 2.9 1.2-5.8-4.4-4 5.9-.7z"/>',
  pino: '<path class="v fv" d="M12 3l4.5 6h-2.5l4 5h-3l4 5H5l4-5H6l4-5H7.5z"/><path class="b" d="M12 19v2.5"/>',
  campana: '<path class="b fb" d="M6 16.5c1.8-1.6 1.5-4 1.9-6.5C8.3 7.3 9.8 5.5 12 5.5s3.7 1.8 4.1 4.5c.4 2.5.1 4.9 1.9 6.5z"/><path class="b" d="M12 3.5v2M10.5 18.8a1.6 1.6 0 0 0 3 0"/>',
  copas: '<path class="b fb" d="M5 4.5l5-1 .8 5.2a2.9 2.9 0 0 1-5.7 1zM19 4.5l-5-1-.8 5.2a2.9 2.9 0 0 0 5.7 1z"/><path class="b" d="M8.4 12.1l1.2 7.4M7 20l5-.9M15.6 12.1l-1.2 7.4M17 20l-5-.9"/>',
  chispa: '<path class="a" d="M12 3v5M12 16v5M3 12h5M16 12h5M5.8 5.8l3 3M15.2 15.2l3 3M18.2 5.8l-3 3M8.8 15.2l-3 3"/>',
  reloj: '<circle class="a fa" cx="12" cy="12" r="8.5"/><path class="a" d="M12 12V6.5M12 12V8.5M12 4.6v.6M12 18.8v.6M4.6 12h.6M18.8 12h.6"/>',
  corona: '<path class="b fb" d="M4 17.5L3.2 8l5 4L12 5.5l3.8 6.5 5-4-.8 9.5z"/><path class="b" d="M4.5 20h15"/><circle class="a fa" cx="12" cy="14.8" r="1.2"/>',
  corona2: '<path class="a fa" d="M4 17.5L3.2 8l5 4L12 5.5l3.8 6.5 5-4-.8 9.5z"/><path class="a" d="M4.5 20h15"/><circle class="b fb" cx="12" cy="14.8" r="1.2"/>',
  fugaz: '<path class="b fb" d="M15.5 3.5l1.6 3.5 3.9.4-2.9 2.6.8 3.8-3.4-1.9-3.4 1.9.8-3.8L10 7.4l3.9-.4z"/><path class="b" d="M10.5 13.5L4 20M9 10.5l-4.5 4.5M13.5 15.5L10 19"/>',
  antifaz: '<path class="a fa" d="M3 9c3-1.8 6-1.6 9 .3 3-1.9 6-2.1 9-.3.3 4-1.7 7.3-4.8 7.3-2 0-3.1-1.7-4.2-1.7s-2.2 1.7-4.2 1.7C4.7 16.3 2.7 13 3 9z"/><path class="a" d="M6.3 11.5c1.2-1 2.7-.9 3.7.4-1.2.9-2.7.8-3.7-.4zM17.7 11.5c-1.2-1-2.7-.9-3.7.4 1.2.9 2.7.8 3.7-.4z"/><path class="b" d="M12 7.5c-.4-2 .4-3.5 2-4.5M9.5 7c-1-1.2-1-2.5-.4-3.8"/>',
  serpentina: '<path class="b" d="M5 5c4-2.5 7 .5 4.5 3S6 12 9.5 12.5s5 2.5 3 4.5 0 4 4 2.5"/><path class="v" d="M15.5 5.5l1.5 1M19 10l-.5 1.7M4.5 15l1.6.6"/>',
  papelitos: '<path class="a" d="M6 6l1.6 1.2M17.5 13l1.6 1M10 18.5l1.7-.8"/><path class="b" d="M12.5 5l-.6 1.8M5.5 13.5l1.9-.3M16.5 18l.5 1.8"/><path class="v" d="M17.5 6.5l1.7-.8M11.5 11.5l1.5 1.2"/>',
  corazon: '<path class="a fa" d="M12 19.5C6.5 15.5 3.8 12.6 3.8 9.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 8.2 1.8c0 3.4-2.7 6.3-8.2 10.3z"/>',
  corazonB: '<path class="b fb" d="M12 17c-3.7-2.7-5.5-4.6-5.5-6.9A2.9 2.9 0 0 1 12 8.9a2.9 2.9 0 0 1 5.5 1.2c0 2.3-1.8 4.2-5.5 6.9z"/>',
  carta: '<rect class="b fb" x="3.5" y="6" width="17" height="12.5" rx="2"/><path class="b" d="M4 7.5l8 6 8-6"/><path class="a fa" d="M12 17c-1.7-1.2-2.5-2-2.5-3.1a1.3 1.3 0 0 1 2.5-.5 1.3 1.3 0 0 1 2.5.5c0 1.1-.8 1.9-2.5 3.1z"/>',
  lapiz: '<path class="b fb" d="M4 20l1.2-4.6L16 4.6a1.7 1.7 0 0 1 2.4 0l1 1a1.7 1.7 0 0 1 0 2.4L8.6 18.8z"/><path class="b" d="M14 6.6l3.4 3.4M5.2 15.4l3.4 3.4"/>',
  cuaderno: '<rect class="a fa" x="6" y="3.5" width="13" height="17" rx="2"/><path class="a" d="M4.5 7.5h3M4.5 12h3M4.5 16.5h3M11 8h5M11 11.5h5"/>',
  manzana: '<path class="v fv" d="M12 8c-2-1.3-6.5-1.2-6.5 4.3 0 4 2.5 8 4.7 8 .8 0 1.1-.4 1.8-.4s1 .4 1.8.4c2.2 0 4.7-4 4.7-8C18.5 6.8 14 6.7 12 8z"/><path class="b" d="M12 8c0-2 .7-3.6 2.5-4.5"/>',
  hoja: '<path class="a fa" d="M5 19C3.5 10 9 4.5 19.5 4.5 20 15 14 20.5 5 19z"/><path class="a" d="M4 20.5L14.5 9.5M9 15V11M9 15h4.5"/>',
  hojaB: '<path class="b fb" d="M12 3.5c4.5 3.5 6 7 4.7 10.5-.8 2.2-2.5 3.3-4.7 3.5-2.2-.2-3.9-1.3-4.7-3.5C6 10.5 7.5 7 12 3.5z"/><path class="b" d="M12 8v13M12 13l2.5-2.3M12 15l-2.5-2.3"/>',
  bellota: '<path class="b fb" d="M6.5 11h11c0 5-2.3 8.3-5.5 9.5C8.8 19.3 6.5 16 6.5 11z"/><path class="a fa" d="M5 11c0-3.3 3-5 7-5s7 1.7 7 5z"/><path class="a" d="M12 6c0-1.2.5-2.2 1.5-3"/>',
  huevo: '<path class="a fa" d="M12 3.5c3.5 0 6.5 5.3 6.5 9.8a6.5 6.5 0 0 1-13 0C5.5 8.8 8.5 3.5 12 3.5z"/><path class="b" d="M6 11l2 1.5 2-1.5 2 1.5 2-1.5 2 1.5 2-1.5M6.3 15.5c3.8 1.3 7.6 1.3 11.4 0"/>',
  huevoB: '<path class="b fb" d="M12 3.5c3.5 0 6.5 5.3 6.5 9.8a6.5 6.5 0 0 1-13 0C5.5 8.8 8.5 3.5 12 3.5z"/><path class="a" d="M9.5 9h.01M14.5 9h.01M12 12.5h.01M8.5 15h.01M15.5 15h.01"/>',
  tulipan: '<path class="a fa" d="M7.5 4.5l2.3 2L12 3.5l2.2 3 2.3-2c.7 4.5-1 8-4.5 8s-5.2-3.5-4.5-8z"/><path class="v" d="M12 12.5V21M12 19c-3 0-4.7-1.5-5-4M12 20c2.6 0 4.2-1.3 4.6-3.5"/>',
  escarapela: '<path class="a" d="M9.5 14l-2.5 7 3-1.3 1.5 1.5L12 16M14.5 14l2.5 7-3-1.3-1.5 1.5"/><circle class="a fa" cx="12" cy="9" r="6"/><circle class="a" cx="12" cy="9" r="3.6" style="fill:var(--card)"/><circle class="a fa" cx="12" cy="9" r="1.4"/>',
  sol: '<circle class="b fb" cx="12" cy="12" r="4.3"/><path class="b" d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>',
  cinta: '<path class="a fa" d="M12 11C9 6.5 4 6 4 9.5S9 14.5 12 11zM12 11c3-4.5 8-5 8-1.5S15 14.5 12 11z"/><path class="a" d="M11.5 11.5L8 19M12.5 11.5L16 19"/>',
  copo: '<path class="a" d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.8 4.5L12 6.7l2.2-2.2M9.8 19.5l2.2-2.2 2.2 2.2M4.3 10.7l3-.8-.8-3M19.7 13.3l-3 .8.8 3M19.7 10.7l-3-.8.8-3M4.3 13.3l3 .8-.8 3"/>',
  taza: '<path class="b fb" d="M4.5 10.5h12V15a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path class="b" d="M16.5 11.7h1.3a2.4 2.4 0 0 1 0 4.8h-1.5"/><path class="a" d="M8.3 7.5c-1-1.3 1-2.2 0-3.7M12.3 7.5c-1-1.3 1-2.2 0-3.7"/>',
  choco: '<path class="b fb" d="M7 3.5h10a1 1 0 0 1 1 1V11H6V4.5a1 1 0 0 1 1-1z"/><path class="b" d="M10 3.5V11M14 3.5V11M6 7.2h12"/><path class="a fa" d="M5.5 11l1.8 1 1.6-1 1.6 1 1.5-1 1.5 1 1.6-1 1.6 1 1.8-1v8.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/>',
  grano: '<ellipse class="b fb" cx="12" cy="12" rx="5.3" ry="8" transform="rotate(35 12 12)"/><path class="b" d="M16.5 5.6c-1.7 3-3.6 3.8-4.5 6.4s-2.8 3.6-4.5 6.4"/>',
  flor: '<g class="a fa"><circle cx="12" cy="6.8" r="3"/><circle cx="17" cy="10.4" r="3"/><circle cx="15.1" cy="16.2" r="3"/><circle cx="8.9" cy="16.2" r="3"/><circle cx="7" cy="10.4" r="3"/></g><circle class="b" cx="12" cy="12" r="2.3" style="fill:var(--card)"/>',
  mariposa: '<path class="b fb" d="M12 11C10 5.5 4 4.5 4 8.5c0 3 3.5 4.5 8 2.5zM12 11c2-5.5 8-6.5 8-2.5 0 3-3.5 4.5-8 2.5zM12 12c-3.5.3-6 2-5.3 4.5S11 18.5 12 12zM12 12c3.5.3 6 2 5.3 4.5S13 18.5 12 12z"/><path class="b" d="M12 9.5v8M12 9.5l-1.8-3M12 9.5l1.8-3"/>',
  brote: '<path class="v fv" d="M12 13c-4.5.3-7-2-7-6 4.5-.3 7 2 7 6zM12 11c0-3.5 2.3-5.5 6.5-5.5C18.5 9 16.5 11 12 11z"/><path class="v" d="M12 11v9.5"/>',
  zapallo: '<path class="a fa" d="M12 8c2-1.3 8-1 8 5.2 0 4.3-3.3 6.8-5.5 6.3-1-.2-1.6-.4-2.5-.4s-1.5.2-2.5.4C7.3 20 4 17.5 4 13.2 4 7 10 6.7 12 8z"/><path class="a" d="M12 8c-1.8 3-1.8 8 0 11M12 8c1.8 3 1.8 8 0 11"/><path class="v" d="M12 8c0-2 .5-3.2 2-4"/>',
  caramelo: '<circle class="b fb" cx="12" cy="12" r="4.2"/><path class="b" d="M9 9.2L5.8 5.5 4.5 9l3.3 2M15 14.8l3.2 3.7 1.3-3.5-3.3-2M10 14.8c.5-2.3 1.8-4 4-5.3"/>',
  luna: '<path class="b fb" d="M18.5 14.5A7.5 7.5 0 1 1 10 4.5a6 6 0 0 0 8.5 10z"/>',
  helada: '<path class="a fa" d="M6.5 8h11l-1.3 12.5H7.8z"/><path class="a" d="M7 12c2 1.2 3.4-.8 5 0s3 .8 4.9 0"/><path class="b" d="M12.5 8l1.7-5h2.8"/>',
  palito: '<path class="a fa" d="M8 16V8a4 4 0 0 1 8 0v8z"/><path class="a" d="M10.8 8.5V13M13.2 8.5V13"/><path class="b" d="M12 16v5"/>'
};
// a, b y v son los colores de los dibujos; d1, d2 y d3 los fondos oscuros (con letra blanca, contraste 4.5 o más); f el fondo de la página; verde = barras en verde (en rojo parecerían atrasadas); hilo = los dibujos cuelgan de un hilo, como una guirnalda
const TEMAS = {
  navidad: { verde: 1, t: 'Felices fiestas', d1: '#8f1d22', d2: '#c23a35', d3: '#1f6b45', f: '#fdf1ec', a: '#b4433f', b: '#b8892b', v: '#3f7d58', d: ['bola', 'estrella', 'pino', 'campana', 'bola'], hilo: 1 },
  anionuevo: { t: 'Feliz año nuevo', d1: '#1b2350', d2: '#3f4fa0', d3: '#8a6414', f: '#f2f2fd', a: '#5b78b5', b: '#b8892b', v: '#5b78b5', d: ['chispa', 'estrella', 'copas', 'reloj', 'chispa'] },
  reyes: { t: 'Llegan los Reyes', d1: '#46277a', d2: '#7a4fb8', d3: '#8a6210', f: '#f7f1fd', a: '#7d62a8', b: '#b8892b', v: '#3f7d58', d: ['fugaz', 'corona2', 'corona', 'corona2', 'estrella'] },
  carnaval: { t: 'Tiempo de carnaval', d1: '#7d1f7a', d2: '#bc3d97', d3: '#0f7a78', f: '#fdf0fa', a: '#a3569a', b: '#d08a2e', v: '#2f8f8a', d: ['papelitos', 'serpentina', 'antifaz', 'serpentina', 'papelitos'] },
  enamorados: { t: 'Día de los enamorados', d1: '#9c1f47', d2: '#c0496e', d3: '#a83a62', f: '#ffeff4', a: '#c0506a', b: '#cf8e9c', v: '#3f7d58', d: ['corazonB', 'corazon', 'carta', 'corazon', 'corazonB'], hilo: 1 },
  clases: { t: 'Vuelta a clases', d1: '#1d4480', d2: '#3970be', d3: '#a8571a', f: '#f0f6fe', a: '#4a76b8', b: '#c48a2c', v: '#b4504a', d: ['lapiz', 'cuaderno', 'manzana', 'lapiz', 'cuaderno'] },
  pascua: { t: 'Felices Pascuas', d1: '#6d3f86', d2: '#975ba2', d3: '#3d7a55', f: '#fbf3fc', a: '#a56a9b', b: '#c99a3d', v: '#5c9468', d: ['tulipan', 'huevo', 'huevoB', 'huevo', 'tulipan'] },
  otonio: { t: 'Colores de otoño', d1: '#7f3413', d2: '#b05724', d3: '#7a5a12', f: '#fdf4e7', a: '#b8653a', b: '#c0902f', v: '#7c8a45', d: ['hojaB', 'hoja', 'bellota', 'hoja', 'hojaB'] },
  patria: { t: 'Mes de la Patria', d1: '#1f5f93', d2: '#3776a4', d3: '#93690f', f: '#ecf6fd', a: '#5a9bc9', b: '#c99a2e', v: '#5a9bc9', d: ['cinta', 'escarapela', 'sol', 'escarapela', 'cinta'], hilo: 1 },
  invierno: { t: 'Llega el invierno', d1: '#1d4a73', d2: '#3f75a1', d3: '#6b4028', f: '#ecf4fb', a: '#6c9bc4', b: '#85583c', v: '#6c9bc4', d: ['copo', 'taza', 'copo', 'choco', 'copo'] },
  cafe: { t: 'Tiempo de café y chocolate', d1: '#4a2a18', d2: '#8a5634', d3: '#a3552a', f: '#faf2e9', a: '#b07a52', b: '#7a4f36', v: '#7a4f36', d: ['grano', 'taza', 'choco', 'taza', 'grano'] },
  cafe2: { t: 'Café, chocolate y a vender', d1: '#5a2320', d2: '#a4524a', d3: '#4f3120', f: '#fbf0ec', a: '#a8645c', b: '#7a4f36', v: '#7a4f36', d: ['choco', 'grano', 'taza', 'grano', 'choco'] },
  primavera: { t: 'Llegó la primavera', d1: '#a3326a', d2: '#b1527d', d3: '#35784a', f: '#fdf1f6', a: '#c4678d', b: '#c79a35', v: '#5c9a68', d: ['brote', 'flor', 'mariposa', 'flor', 'tulipan'] },
  madre: { t: 'Mes de mamá', d1: '#93345a', d2: '#aa5878', d3: '#a0603a', f: '#fdf1f4', a: '#c06a86', b: '#c79a6a', v: '#5c9468', d: ['tulipan', 'corazon', 'flor', 'corazon', 'tulipan'] },
  halloween: { t: 'Dulce Halloween', d1: '#3d2564', d2: '#6f4a9c', d3: '#b4530f', f: '#fbf2e6', a: '#c9762f', b: '#75609c', v: '#64804a', d: ['caramelo', 'zapallo', 'luna', 'zapallo', 'caramelo'] },
  verano: { t: 'Se viene el verano', d1: '#0d6178', d2: '#1a7c92', d3: '#a95f08', f: '#ebf9fb', a: '#3f94ab', b: '#d0972f', v: '#3f94ab', d: ['palito', 'sol', 'helada', 'sol', 'palito'] }
};
// Domingo de Pascua (cambia todos los años)
function temaPascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), s = h + l - 7 * m + 114;
  return new Date(y, Math.floor(s / 31) - 1, s % 31 + 1);
}
function temaDe(f) {
  const m = f.getMonth() + 1, d = f.getDate(), y = f.getFullYear();
  if (m === 12) return d <= 25 ? 'navidad' : 'anionuevo';
  if (m === 1) return d === 1 ? 'anionuevo' : d <= 9 ? 'reyes' : 'carnaval';
  if (m === 2) return d === 14 ? 'enamorados' : 'carnaval';
  const p = temaPascua(y), dias = Math.round((p - new Date(y, m - 1, d)) / 864e5);
  if (dias >= 0 && dias <= 7) return 'pascua';   // Semana Santa
  if (m === 10) { const dm = 15 + (7 - new Date(y, 9, 15).getDay()) % 7; return d <= dm ? 'madre' : 'halloween'; }   // Día de la Madre: tercer domingo
  return { 3: 'clases', 4: 'otonio', 5: 'patria', 6: 'invierno', 7: 'cafe', 8: 'cafe2', 9: 'primavera', 11: 'verano' }[m];
}
// Un dibujo de la temática como imagen de fondo. cols = [a, b, v]; piezas = [[nombre, x, y, escala, giro], …]
function temaImg(piezas, w, h, cols, relleno, extra, op) {
  const st = ['a', 'b', 'v'].map((c, i) => `.${c}{stroke:${cols[i]}}.f${c},.f${c} *{fill:${cols[i]};fill-opacity:${relleno}}`).join('');
  const g = piezas.map(([n, x, y, e, r]) => `<g transform="translate(${x} ${y}) rotate(${r || 0}) scale(${e}) translate(-12 -12)">${TEMA_DIB[n].replace(/ style="[^"]*"/g, '')}</g>`).join('');
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>*{fill:none;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}${st}</style>${extra || ''}<g opacity="${op || 1}">${g}</g></svg>`)}")`;
}
function temaPintar() {
  const caja = document.querySelector('#temaRes'); if (!caja) return;
  const q = new URLSearchParams(location.search).get('tema'), k = q && Object.hasOwn(TEMAS, q) ? q : temaDe(new Date()), T = TEMAS[k];
  if (caja.dataset.tema === k) return;
  caja.dataset.tema = k;
  const R = document.documentElement.style, col = [T.a, T.b, T.v], [p, s, c] = T.d;
  for (const [n, v] of [['a', T.a], ['b', T.b], ['v', T.v], ['1', T.d1], ['2', T.d2], ['3', T.d3], ['f', T.f], ['r1', T.verde ? T.d3 : T.d1], ['r2', T.verde ? '#3f9a68' : T.d2]]) R.setProperty('--t' + n, v);
  // Fondo de la página, encabezado, guirnalda de arriba y un dibujo para cada recuadro
  R.setProperty('--t-fondo', temaImg([[c, 50, 45, 2, -12], [s, 175, 105, 1.7, 14], [p, 70, 185, 1.7, 10], [c, 205, 225, 1.4, -8]], 250, 270, col, .22));
  R.setProperty('--t-cab', temaImg([[s, 40, 28, 1.7, -14], [c, 125, 62, 2, 10], [p, 205, 26, 1.7, 14]], 240, 92, ['#fff', '#ffe2a0', '#fff'], .2, '', .17));
  R.setProperty('--t-guia', temaImg([[p, 25, 25, 1.05], [s, 75, 29, 1.05], [c, 125, 30, 1.15], [s, 175, 29, 1.05], [p, 225, 25, 1.05]], 250, 46, col, .3, `<path d="M0 6Q125 24 250 6" stroke="${T.b}"/>`));
  [p, s, c].forEach((n, i) => { R.setProperty('--t-sello' + i, temaImg([[n, 32, 32, 2.4, -10]], 64, 64, col, .3)); R.setProperty('--t-marca' + i, temaImg([[n, 32, 32, 2.4, -10]], 64, 64, ['#fff', '#fff', '#fff'], .25, '', .55)); });
  const xs = [20, 65, 110, 155, 200], ys = T.hilo ? [13, 19, 21, 19, 13] : [12, 12, 12, 12, 12];
  const hilo = T.hilo ? '<path class="hilo" d="M2 6Q110 32 218 6"/>' : [42.5, 87.5, 132.5, 177.5].map(x => `<circle class="punto" cx="${x}" cy="24" r="1.1"/>`).join('');
  // Los dibujos son fijos de este archivo: no entra nada escrito por usuarios
  caja.innerHTML = `<span></span><svg viewBox="0 0 220 48" aria-hidden="true" focusable="false">${hilo}${T.d.map((n, i) => `<g transform="translate(${xs[i] - 12} ${ys[i]})">${TEMA_DIB[n]}</g>`).join('')}</svg>`;
  caja.firstChild.textContent = T.t;
}
// Resumen abierto: temática completa (tem). Las demás solapas: versión suave (tem-s), sin tocar tablas ni recuadros
function temaVestir() {
  const res = document.querySelector('#tab-res'), c = document.body.classList, app = !c.contains('bloqueo'), on = app && !!res && !res.hidden;
  if (c.contains('tem') !== on) c.toggle('tem', on);
  if (c.contains('tem-s') !== (app && !on)) c.toggle('tem-s', app && !on);
}
temaPintar(); temaVestir();
{
  const o = new MutationObserver(temaVestir), r = document.querySelector('#tab-res');
  o.observe(document.body, { attributes: true, attributeFilter: ['class'] }); if (r) o.observe(r, { attributes: true, attributeFilter: ['hidden'] });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) temaPintar(); });
