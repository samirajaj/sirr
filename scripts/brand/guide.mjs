import { gradients, lockup, palette as p, place, svg, symbol } from './art.mjs';

const sans = 'Geist';
const mono = 'Geist Mono';
const plex = 'IBM Plex Sans Arabic';
const muted = '#535B73';
const box = (x, y, w, h, fill = p.card, r = 24) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const text = (x, y, str, size = 22, family = sans, fill = p.base, weight = 400, align = 'start') =>
  `<text x="${x}" y="${y}" text-anchor="${align}" font-size="${size}" font-weight="${weight}" font-family="${family}" fill="${fill}">${str}</text>`;
const label = (x, y, str) => text(x, y, str, 18, mono, muted);
const title = (x, y, str) => text(x, y, str, 28, sans, p.base, 700);
const shape = (type, variant) => lockup(type, variant)
  .replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(gradients, '');

export function guide() {
  const colors = Object.entries(p).map(([name, hex], i) => {
    const x = 76 + i * 119;
    return box(x - 1, 788, 103, 108, '#E0E4F0', 15) + box(x, 789, 101, 106, hex, 14) +
      text(x, 930, hex, 19, mono) + text(x, 963, name[0].toUpperCase() + name.slice(1), 18, sans, muted);
  }).join('');
  return svg(1500, 1090, [
    box(0, 0, 1500, 1090, p.background, 0), gradients,
    label(40, 49, 'SIRR  /  VISUAL IDENTITY'), label(1232, 49, 'WEB + MOBILE    01'),
    box(40, 82, 1420, 300),
    '<path fill="#E4E9FF" d="M1170 82H1436Q1460 82 1460 106V206H1294A124 124 0 0 1 1170 82Z"/>',
    '<path fill="#C7D2FF" d="M1460 140V358Q1460 382 1436 382H1212Q1306 197 1460 140Z"/>',
    '<path fill="#879FFF" d="M1460 240V358Q1460 382 1436 382H1332Q1372 279 1460 240Z"/>',
    place(116, 131, 1, shape('signature')),
    box(628, 142, 2, 180, '#DDE1EE', 1),
    text(1094, 160, 'محادثات آمنة ومؤقتة', 40, plex, p.base, 700, 'end'),
    text(1094, 214, 'بسهولة وخصوصية.\u200F', 40, plex, p.base, 700, 'end'),
    text(700, 277, 'Temporary and private', 32, sans, muted),
    text(700, 319, 'conversations, with ease.', 32, sans, muted),
    box(40, 406, 878, 260), title(76, 458, 'Logo variants'),
    place(78, 510, 0.44, shape('horizontal')), place(418, 513, 0.41, shape('horizontal', 'mono')),
    place(777, 479, 0.3, shape('stacked')),
    label(77, 631, 'Primary'), label(418, 631, 'Monochrome'), label(770, 631, 'Stacked'),
    box(942, 406, 518, 260), title(978, 458, 'App icons'),
    box(980, 489, 119, 119, '#E2E6F1', 29), box(982, 491, 115, 115, p.card, 27),
    place(1004, 511, 0.38, symbol()), box(1142, 489, 119, 119, p.base, 29),
    place(1166, 511, 0.38, symbol('#91A7FF')), box(1324, 516, 68, 68, p.background, 15),
    place(1334, 525, 0.25, symbol()), label(1010, 635, 'Light'), label(1177, 635, 'Dark'), label(1319, 635, 'Favicon'),
    box(40, 690, 778, 318), title(76, 746, 'Color palette'), colors,
    box(842, 690, 618, 318), title(878, 746, 'Typography'),
    text(878, 812, 'Geist', 34, sans, p.base, 700), text(1120, 811, 'Headings and interface', 20, sans, muted),
    text(878, 888, 'أبجد هوز حطي', 32, plex, p.base, 700), text(1120, 885, 'IBM Plex Sans Arabic', 20, sans, muted),
    text(878, 960, 'Geist Mono', 29, mono), text(1120, 958, 'Code and technical labels', 20, sans, muted),
    label(40, 1059, 'Keep one corner radius clear on every side. Preserve the artwork in both reading directions.'),
  ].join(''));
}
