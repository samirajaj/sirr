import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arabic, latin, lockup, palette } from './art.mjs';

const web = 'apps/web/public';
const native = 'apps/mobile/assets';
const read = file => readFileSync(new URL('../../' + file, import.meta.url));
const json = file => JSON.parse(read(file).toString());

function png(file, width, height = width) {
  const bytes = read(file);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file);
  assert.equal(bytes.readUInt32BE(16), width, file);
  assert.equal(bytes.readUInt32BE(20), height, file);
  return bytes.length;
}

for (const folder of [web, native]) {
  assert.deepEqual(json(folder + '/brand/colors.json'), palette);
  for (const family of ['Geist', 'GeistMono', 'IBMPlexSansArabic']) {
    assert.match(read(folder + '/fonts/' + family + '-OFL.txt').toString(), /SIL OPEN FONT LICENSE/i);
  }
}
const css = read(web + '/brand/colors.css').toString();
for (const [token, value] of Object.entries(palette)) assert.ok(css.includes('--brand-' + token + ': ' + value));
for (const layout of ['symbol', 'horizontal', 'stacked', 'signature']) {
  for (const variant of ['light', 'dark', 'mono', 'reverse']) {
    if (layout === 'symbol' && variant === 'dark') continue;
    const suffix = variant === 'light' ? '' : '-' + variant;
    const svg = read(web + '/brand/' + layout + suffix + '.svg').toString();
    assert.equal(svg.replaceAll('\r\n', '\n').trim(), lockup(layout, variant));
  }
}
for (const lang of ['ar', 'en']) {
  png(web + '/brand/share-' + lang + '.png', 1200, 630);
  for (const theme of ['light', 'dark']) {
    const suffix = theme === 'dark' ? '-dark' : '';
    const svg = read(web + '/brand/' + lang + suffix + '.svg').toString().replaceAll('\r\n', '\n').trim();
    assert.equal(svg, lockup(lang, theme));
    assert.equal(svg.includes(arabic), lang === 'ar');
    assert.equal(svg.includes(latin), lang === 'en');
  }
}
for (const size of [16, 32, 48]) png(web + '/favicon-' + size + '.png', size);
png(web + '/apple-touch-icon.png', 180);
const manifest = json(web + '/site.webmanifest');
assert.equal(manifest.theme_color, palette.primary);
for (const icon of manifest.icons) png(web + icon.src, ...icon.sizes.split('x').map(Number));
const { expo } = json('apps/mobile/app.json');
const splash = expo.plugins.find(plugin => plugin[0] === 'expo-splash-screen')[1];
const { foregroundImage, monochromeImage } = expo.android.adaptiveIcon;
for (const file of [expo.icon, ...Object.values(expo.ios.icon), foregroundImage, monochromeImage, splash.image, splash.dark.image]) {
  png('apps/mobile/' + file, 1024);
}
assert.equal(splash.backgroundColor, palette.background);
assert.equal(splash.dark.backgroundColor, palette.base);
for (const mode of ['light', 'dark']) png(native + '/brand/stacked-' + mode + '.png', 408, 860);
png('docs/brand/identity.png', 1500, 1090);
const previewSize = png('docs/brand/github-social-preview.png', 1280, 640);
assert.ok(previewSize < 1_000_000, 'GitHub social preview must be under 1 MB');
console.log('PASS branded artwork, palette, licenses and web/mobile icon dimensions');
