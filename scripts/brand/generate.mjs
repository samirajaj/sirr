import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gradients, lockup, palette, place, svg, symbol } from './art.mjs';
import { guide } from './guide.mjs';
import { repositoryCard } from './repository-card.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tools = resolve(root, '.local/brand-tools');
const { Resvg } = createRequire(resolve(tools, 'package.json'))('@resvg/resvg-js');
const web = 'apps/web/public';
const mobile = 'apps/mobile/assets';
function save(file, bytes) {
  const target = resolve(root, file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}
function vendor(from, to) {
  const bytes = readFileSync(resolve(tools, 'node_modules', from));
  save(to, to.endsWith('.txt') ? bytes.toString().replace(/[ \t]+$/gm, '').trimEnd() + '\n' : bytes);
}
const families = [
  ['geist', 'Geist', ['400Regular', '700Bold']],
  ['geist-mono', 'GeistMono', ['400Regular']],
  ['ibm-plex-sans-arabic', 'IBMPlexSansArabic', ['400Regular', '700Bold']],
];
const fontFiles = [];
for (const [pkg, name, weights] of families) {
  const source = pkg === 'ibm-plex-sans-arabic' ? '@fontsource' : '@fontsource-variable';
  vendor(`${source}/${pkg}/LICENSE`, `${web}/fonts/${name}-OFL.txt`);
  vendor(`@expo-google-fonts/${pkg}/LICENSE_FONT`, `${mobile}/fonts/${name}-OFL.txt`);
  for (const weight of weights) {
    const out = `${mobile}/fonts/${name}-${weight.slice(0, 3)}.ttf`;
    vendor(`@expo-google-fonts/${pkg}/${weight}/${name}_${weight}.ttf`, out);
    fontFiles.push(resolve(root, out));
  }
  const slices = pkg === 'ibm-plex-sans-arabic' ? ['arabic-400', 'arabic-600', 'arabic-700'] : ['latin-wght'];
  for (const slice of slices) {
    vendor(`${source}/${pkg}/files/${pkg}-${slice}-normal.woff2`, `${web}/fonts/${pkg}-${slice}.woff2`);
  }
}
const raster = (source, width) => new Resvg(source, {
  fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false, fontFiles },
}).render().asPng();
const rect = (size, fill) => `<rect width="${size}" height="${size}" fill="${fill}"/>`;
const icon = (height, background, color) => svg(1024, 1024,
  (background ? rect(1024, background) : '') + (color ? '' : gradients) +
  place(512 - 94 * height / 198, 512 - height / 2, height / 198, symbol(color)));

for (const layout of ['symbol', 'horizontal', 'stacked', 'signature']) {
  for (const variant of ['light', 'dark', 'mono', 'reverse']) {
    if (layout === 'symbol' && variant === 'dark') continue;
    const file = layout + (variant === 'light' ? '' : '-' + variant);
    const artwork = lockup(layout, variant);
    save(`${web}/brand/${file}.svg`, artwork + '\n');
    if (variant === 'light' || variant === 'dark') {
      const width = { horizontal: 1950, stacked: 612, symbol: 1128, signature: 1784 }[layout];
      save(`${web}/brand/${file}.png`, raster(artwork, width));
    }
  }
}
save(`${web}/brand/colors.json`, JSON.stringify(palette, null, 2) + '\n');
for (const locale of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    const name = locale + (theme === 'dark' ? '-dark' : '');
    save(`${web}/brand/${name}.svg`, lockup(locale, theme) + '\n');
  }
}
save(`${mobile}/brand/colors.json`, JSON.stringify(palette, null, 2) + '\n');
save(`${web}/brand/colors.css`, ':root {\n' + Object.entries(palette).map(([key, value]) =>
  '  --brand-' + key + ': ' + value + ';').join('\n') + '\n}\n');
for (const variant of ['light', 'dark']) {
  save(`${mobile}/brand/stacked-${variant}.png`, raster(lockup('stacked', variant), 408));
}
const light = icon(642, palette.card);
const dark = icon(642, palette.base, '#91A7FF');
const mobileImages = {
  'icon': light, 'icon-dark': dark, 'icon-tinted': icon(642, '#000000', '#ffffff'),
  'adaptive-foreground': icon(536), 'adaptive-monochrome': icon(536, null, '#000000'),
  'splash': icon(792), 'splash-dark': icon(792, null, '#91A7FF'),
};
for (const [name, art] of Object.entries(mobileImages)) {
  save(`${mobile}/brand/${name}.png`, raster(art, 1024));
}
for (const size of [180, 192, 512]) {
  save(`${web}/${size === 180 ? 'apple-touch-icon' : 'icon-' + size}.png`, raster(light, size));
}
const favicon = svg(256, 256, gradients + '<rect width="256" height="256" rx="56" fill="#fff"/>' +
  place(34,29,1,symbol()));
save(`${web}/favicon.svg`, favicon + '\n');
const sizes = [16, 32, 48];
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
const icons = sizes.map((size, index) => {
  const png = raster(favicon, size);
  save(`${web}/favicon-${size}.png`, png);
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
  return png;
});
save(`${web}/favicon.ico`, Buffer.concat([header, ...icons]));

function card(ar) {
  const lines = ar ? ['محادثات آمنة ومؤقتة', 'بسهولة وخصوصية.\u200F'] :
    ['Temporary and private', 'conversations, with ease.'];
  const note = ar ? 'مشروع مراسلة مفتوح المصدر قيد التطوير' : 'Open-source messaging in development';
  const family = ar ? 'IBM Plex Sans Arabic' : 'Geist';
  const x = ar ? 1118 : 82;
  const text = (y, size, label, weight = 700, fill = palette.base) =>
    `<text x="${x}" y="${y}" text-anchor="${ar ? 'end' : 'start'}" font-family="${family}" font-weight="${weight}" font-size="${size}" fill="${fill}">${label}</text>`;
  return svg(1200, 630, rect(1200, palette.background) + gradients +
    `<g ${ar ? 'transform="translate(1200 0) scale(-1 1)"' : ''}>
    <path fill="#E3E8FF" d="M690 0H1200V122H846C760 122 703 75 690 0Z"/>
    <path fill="#CCD6FF" d="M1200 35V630H741C826 461 1090 543 1148 305C1162 240 1156 122 1200 35Z"/>
    <path fill="#A5B4FC" d="M1200 397V630H897C947 524 1070 457 1200 397Z"/>
    </g>` + place(ar ? 48 : 843, 154, 1.62, symbol()) +
    place(ar ? 935 : 82, 74, 0.43, lockup(ar ? 'ar' : 'en').replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(gradients, '')) +
    text(312, ar ? 76 : 55, lines[0]) + text(ar ? 404 : 386, ar ? 76 : 55, lines[1]) + text(516, 30, note, 400, palette.surface));
}
for (const lang of ['ar', 'en']) save(`${web}/brand/share-${lang}.png`, raster(card(lang === 'ar'), 1200));
save('docs/brand/github-social-preview.png', raster(repositoryCard(), 1280));
save('docs/brand/identity.png', raster(guide(), 1500));
