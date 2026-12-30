// The approved board uses an asymmetric S. Coordinates are in a 188 x 198 box.
// Counters are transparent so the same geometry works on paper and dark surfaces.
export const palette = {
  primary: '#526BDF', accent: '#A5B4FC', base: '#14161C',
  surface: '#20232C', background: '#F7F8FA', card: '#FFFFFF',
};

export const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
export const place = (x, y, scale, body) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;

// The two three-dot bubbles share a narrow horizontal opening.
const top = 'M56.5 126.5C25.8 124.9 3 97.5 3 68C3 30.4 33.3 0 70.5 0H152.4C170.1 0 183.8 13.5 183.8 31.1S169.9 62.6 152.4 62.6H70.8C62.8 62.6 56.5 68.4 56.5 76.2Z';
const bottom = 'M64.4 80.5Q64.4 74.5 70.5 74.5H128C161.1 74.5 188 101.9 188 135.1C188 169.9 160.4 198 125.5 198H11.3Q0 198 0 186.6C0 159.8 21.3 138.1 48.6 138.1H128.9A5.9 5.9 0 0 0 128.9 126.3H70.2Q64.4 126.3 64.4 120.3Z';
const dots = (x, y) => [0, 24.6, 49.2].map(dx =>
  `M${x + dx} ${y}a6.45 6.45 0 1 0 12.9 0a6.45 6.45 0 1 0-12.9 0Z`).join('');

export const gradients = `<defs>
<linearGradient id="top" x2="0.32" y2="1"><stop stop-color="#405CF0"/><stop offset="1" stop-color="#3049D9"/></linearGradient>
<linearGradient id="bottom" x1="0.69" y1="0" x2="0.31" y2="1"><stop stop-color="#94AAFF"/><stop offset="1" stop-color="#6385FF"/></linearGradient>
</defs>`;
export function symbol(ink) {
  return `<g fill-rule="evenodd"><path fill="${ink ?? 'url(#top)'}" d="${top}${dots(82, 34.4)}"/><path fill="${ink ?? 'url(#bottom)'}" d="${bottom}${dots(56.4, 166.1)}"/></g>`;
}

// Hand-traced display lettering is independent of system fonts and text direction.
const r = 'M0 26H18V34Q25 23 42 25V44C26 41 19 46 19 59V90H0Z';
export const latin = `<path d="M1 80L11 68Q20 76 30 76Q39 76 39 71C39 62 4 68 4 45C4 25 32 16 55 32L46 44Q37 37 28 38Q21 38 21 42C21 51 56 44 56 69C56 92 21 99 1 80Z"/><circle cx="72" cy="10.5" r="10.4"/><path d="M62.5 26H81.5V90H62.5Z"/>${place(92,0,1,`<path d="${r}"/>`)}${place(138,0,1,`<path d="${r}"/>`)}`;
export const arabic = `<path d="M0 75C16 77 23 72 22 59L20 29L35 27L37 42Q38 50 48 50H79Q86 50 86 43V32H102V44Q102 51 110 51Q118 51 118 43V32H133V44Q133 51 140 51Q146 51 145 43L143 24L158.5 23L161 43C163 69 138 74 125 60Q111 76 94 61Q89 67 77 67H47Q41 67 38 64C37 85 24 94 1 91Z"/><path d="M11 2L17 1V6C17 11 22 11 22 6V2L28 1V6C28 11 33 11 33 6V1L39 0C42 14 35 19 26 14Q23 18 18 17Q10 16 11 2ZM91 87L123 77V87L91 97Z"/>`;

export function lockup(layout, variant = 'light') {
  const text = variant === 'dark' ? palette.card : palette.base;
  const ink = variant === 'mono' ? text : variant === 'reverse' ? palette.card : undefined;
  const mark = symbol(ink);
  const letters = ink ?? text;
  const body = (word) => `<g fill="${letters}">${word}</g>`;
  const defs = ink ? '' : gradients;
  if (layout === 'symbol') return svg(188,198,defs + mark);
  if (layout === 'en') return svg(448,198,defs + mark + body(place(224,39,1.24,latin)));
  if (layout === 'ar') return svg(426,198,defs + mark + body(place(224,39,1.24,arabic)));
  if (layout === 'signature') return svg(446,200,defs + place(0,2,1,mark) +
    body('<path d="M226 23h2v156h-2z"/>' + place(266,0,1,latin) + place(273,103,1,arabic)));
  if (layout === 'stacked') return svg(204,430,defs + place(8,0,1,mark) +
    body(place(3,213,1.1,latin) + place(21.5,331,1,arabic)));
  if (layout === 'horizontal') return svg(650,198,defs + mark +
    body(place(219,50,1.075,latin) + '<path d="M456 39h4v120h-4z"/>' + place(494,52,0.96,arabic)));
  throw new Error('Unknown layout');
}
