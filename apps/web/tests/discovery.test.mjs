import assert from 'node:assert/strict';
import test from 'node:test';
import { publicPages, siteOrigin } from '../lib/discovery.ts';

test('only explicit HTTPS DNS origins enable public discovery', () => {
  assert.equal(siteOrigin('https://SIRR.example:443/'), 'https://sirr.example');
  assert.equal(siteOrigin('https://test.example:8443'), 'https://test.example:8443');
  for (const invalid of [
    '', '  ', 'https://invalid', 'https://localhost', 'http://127.0.0.1:3000',
    'https://127.1', 'https://[::1]', 'https://dev.localhost', 'https://preview.local',
    'http://sirr.example', 'https://a.example/test', 'https://a.example/../',
    'https://a.example#', 'https://a.example?', 'https://me:pass@a.example',
    'https://a.example:65536', 'https://a.example\\bad', 'https://bad..example',
  ]) assert.equal(siteOrigin(invalid), null, invalid);
});

test('only the two public locale trees have reciprocal sitemap alternates', () => {
  assert.deepEqual(publicPages(null), []);
  const site = 'https://sirr.example';
  const pages = publicPages(site);
  const urls = new Set(pages.map(page => page.url));
  assert.equal(urls.size, 14);
  for (const { url, alternates } of pages) {
    assert.match(url, /^https:\/\/sirr\.example\/(ar|en)(\/(features|privacy|terms|security|download|self-hosting))?$/);
    const { languages } = alternates;
    assert.equal(languages['x-default'], languages.en);
    for (const lang of ['en', 'ar']) {
      assert.ok(urls.has(languages[lang]));
      assert.equal(languages[lang], url.replace(/\/(ar|en)\b/, '/' + lang));
    }
  }
});
