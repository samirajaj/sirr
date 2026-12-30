import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const portProbe = createServer().listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const { port } = portProbe.address();
await new Promise(resolve => portProbe.close(resolve));

const profiles = [
  { api: 'https://one.example.org', site: 'https://site.one.example.org' },
  { api: 'https://two.example.org:8443', site: 'https://site.two.example.org:8443' },
  { api: 'invalid-marker', site: 'invalid-marker' },
  { vercel: true, site: 'https://sirr-website.vercel.app' },
  { vercel: true, site: '' },
];
for (const { api, site, vercel } of profiles) {
  const env = {
    ...process.env, HOSTNAME: '127.0.0.1', PORT: String(port), NEXT_TELEMETRY_DISABLED: '1',
    SIRR_PUBLIC_SITE_URL: site, VERCEL: vercel ? '1' : '0', PRIVATE_TEST_VALUE: 'never-return-this',
    DATABASE_URL: 'postgresql://test:never-return-this@db.example.invalid/synthetic',
  };
  if (api === undefined) delete env.SIRR_PUBLIC_API_URL;
  else env.SIRR_PUBLIC_API_URL = api;
  const child = spawn(process.execPath, ['.next/standalone/apps/web/server.js'], {
    cwd: new URL('../apps/web/', import.meta.url), stdio: ['ignore', 'inherit', 'inherit'], env,
  });
  try {
    let response;
    for (let i = 0; i < 80 && !response; i++) {
      assert.equal(child.exitCode, null, 'Web server exited before readiness');
      await delay(250);
      response = await fetch('http://127.0.0.1:' + port + '/api/runtime', { signal: AbortSignal.timeout(3000) }).catch(() => null);
    }
    assert.ok(response, 'Web server did not become ready');
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const body = await response.json();
    if (api !== 'invalid-marker') {
      assert.equal(response.status, 200);
      assert.deepEqual(body, { appName: 'Sirr', stage: 'foundation', apiBaseUrl: api ?? '' });
    } else {
      assert.equal(response.status, 503);
      assert.deepEqual(body, { code: 'CONFIG_UNAVAILABLE' });
    }
    async function read(path) {
      const result = await fetch('http://127.0.0.1:' + port + path, {
        headers: { 'user-agent': 'Twitterbot', 'x-forwarded-host': 'untrusted.example' },
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(result.status, 200, path);
      const content = await result.text();
      assert.doesNotMatch(content, /untrusted\.example|invalid-marker|never-return-this/);
      return content;
    }

    const sitemap = await read('/sitemap.xml');
    const robots = await read('/robots.txt');
    const published = site.startsWith('https:');
    const entries = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
    assert.equal(new Set(entries).size, published ? 14 : 0);
    assert.equal(entries.length, published ? 14 : 0);
    assert.equal(robots.includes('Sitemap:'), published);
    if (published) assert.ok(robots.includes(site + '/sitemap.xml'));
    assert.match(robots, /Disallow: \/api\//);
    for (const lang of ['ar', 'en']) {
      for (const suffix of ['', '/features', '/security', '/privacy', '/terms', '/download', '/self-hosting']) {
        const path = '/' + lang + suffix;
        const html = await read(path);
        const head = html.split('</head>')[0];
        const brand = lang === 'ar' ? 'سرّ' : 'sirr';
        const manifest = lang === 'ar' ? '/site-ar.webmanifest' : '/site.webmanifest';
        assert.ok(head.includes('name="application-name" content="' + brand + '"'), path);
        assert.ok(head.includes('rel="manifest" href="' + manifest + '"'), path);
        assert.equal(html.split('aria-label="' + brand + ' · ').length - 1, 2, path);
        assert.equal(html.includes('class="health-panel"'), suffix === '/self-hosting', path);
        const releases = 'href="https://github.com/samirajaj/sirr/releases/latest"';
        assert.equal(html.includes(releases), suffix === '' || suffix === '/download', path);
        assert.doesNotMatch(html, /href="[^"]+\.apk"/i);
        if (!published) {
          assert.match(head, /name="robots" content="noindex/);
          assert.doesNotMatch(head, /rel="canonical"|property="og:url"/);
          assert.doesNotMatch(html, /<script type="application\/ld\+json"/);
          continue;
        }
        const canonical = site + path;
        assert.ok(entries.includes(canonical), canonical);
        assert.ok(head.includes('rel="canonical" href="' + canonical + '"'), path);
        assert.match(head, /name="robots" content="index, follow"/);
        for (const locale of ['en', 'ar', 'x-default']) {
          const url = site + '/' + (locale === 'ar' ? 'ar' : 'en') + suffix;
          assert.ok(head.toLowerCase().includes('hreflang="' + locale + '" href="' + url + '"'), url);
          assert.ok(sitemap.includes('hreflang="' + locale + '" href="' + url + '"'), url);
        }
        assert.ok(head.includes('property="og:site_name" content="' + brand + '"'));
        assert.ok(head.includes('property="og:url" content="' + canonical + '"'));
        for (const key of ['og:image', 'twitter:image']) {
          assert.ok(head.includes('"' + key + '" content="' + site + '/brand/share-' + lang + '.png"'));
        }
        const json = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1];
        assert.ok(json, path);
        const page = JSON.parse(json)['@graph'][1];
        assert.equal(page.url, canonical);
        assert.equal(page.inLanguage, lang);
        if (suffix) assert.equal(page.breadcrumb.itemListElement[1].item, canonical);
        else {
          assert.equal(page.mainEntity.length, 5);
          for (const item of page.mainEntity) {
            assert.ok(html.includes('<summary>' + item.name + '</summary>'));
            assert.ok(html.includes('<p>' + item.acceptedAnswer.text + '</p>'));
          }
        }
      }
    }
  } finally {
    if (child.exitCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
  }
}
console.log('PASS one Next build, split origins, invalid configuration, Vercel production and preview, 14 localized URLs and matching structured data');
