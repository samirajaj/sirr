import assert from 'node:assert/strict';

const web = 'http://127.0.0.1:' + (process.env.WEB_PORT || 3000);
const api = 'http://127.0.0.1:' + (process.env.API_PORT || 3001);
async function request(url, headers = {}) {
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200, url);
  return response;
}

const config = await request(web + '/api/runtime');
assert.match(config.headers.get('cache-control'), /no-store/);
assert.equal(config.headers.get('x-robots-tag'), 'noindex');
assert.deepEqual(await config.json(), { appName: 'Sirr', apiBaseUrl: api, stage: 'foundation' });
const assets = new Set();
for (const [lang, direction] of [['ar', 'rtl'], ['en', 'ltr']]) {
  for (const path of ['', '/features', '/security', '/privacy', '/terms', '/download', '/self-hosting']) {
    const response = await request(web + '/' + lang + path);
    const html = await response.text();
    assert.match(html, new RegExp('<html[^>]*lang="' + lang + '"'));
    assert.match(html, new RegExp('<html[^>]*dir="' + direction + '"'));
    assert.ok(html.includes('id="main"'), path);
    for (const [, file] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:css|js))"/g)) assets.add(file);
  }
}
for (const [ext, type] of [['.css', /text\/css/], ['.js', /javascript/]]) {
  const files = [...assets].filter(path => path.endsWith(ext));
  assert.ok(files.length, 'Missing frontend ' + ext);
  for (const file of files) {
    const response = await request(web + file);
    assert.match(response.headers.get('content-type'), type);
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
}
const brand = [
  ['/favicon.svg', /image\/svg/], ['/favicon.ico', /image\/(x-icon|vnd.microsoft.icon)/],
  ...['apple-touch-icon', 'icon-192', 'icon-512', 'favicon-16', 'favicon-32', 'favicon-48', 'brand/share-en', 'brand/share-ar']
    .map(name => ['/' + name + '.png', /image\/png/]),
  ...['ar', 'en', 'ar-dark', 'en-dark', 'symbol'].map(name => ['/brand/' + name + '.svg', /image\/svg/]),
  ...['geist-latin-wght', 'geist-mono-latin-wght', ...[400, 600, 700].map(weight => 'ibm-plex-sans-arabic-arabic-' + weight)]
    .map(name => ['/fonts/' + name + '.woff2', /font\/woff2/]),
];
for (const [file, type] of brand) {
  const response = await request(web + file);
  assert.match(response.headers.get('content-type'), type, file);
  assert.ok((await response.arrayBuffer()).byteLength > 0, file);
}
for (const [file, lang, name] of [['site', 'en', 'sirr'], ['site-ar', 'ar', 'سرّ']]) {
  const manifest = await (await request(web + '/' + file + '.webmanifest')).json();
  assert.equal(manifest.name, name);
  assert.equal(manifest.start_url, '/' + lang);
  assert.equal(manifest.icons.length, 2);
}
const health = await request(api + '/api/v1/health', { Origin: web });
assert.equal(health.headers.get('access-control-allow-origin'), web);
assert.deepEqual((await health.json()).capabilities, { messaging: false, endToEndEncryption: false });
const foreign = await request(api + '/api/v1/health', { Origin: 'https://foreign.example' });
assert.equal(foreign.headers.get('access-control-allow-origin'), null);
for (const path of ['rooms', 'socket-ticket', 'verification/challenges']) {
  const response = await fetch(api + '/api/v1/' + path, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 404, 'Experimental route exposed');
}
console.log('PASS 14 localized routes,', assets.size, 'chunks,', brand.length, 'brand assets, API origin, capability flags, CORS and experimental route isolation');
