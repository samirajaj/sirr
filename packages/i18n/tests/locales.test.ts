import assert from 'node:assert/strict';
import test from 'node:test';
import { direction, getDictionary, isLocale, locales, roomErrors, sections } from '../src/index.js';

test('all room errors have matching Arabic and English outcomes', () => {
  assert.deepEqual(Object.keys(roomErrors.en), Object.keys(roomErrors.ar));
  for (const copy of Object.values(roomErrors.ar)) assert.match(copy, /\p{Script=Arabic}/u);
});

test('both supported locales have complete nonempty copy for every public section', () => {
  for (const locale of locales) {
    assert.ok(getDictionary(locale).hero.note.length > 20);
    for (const section of sections) {
      const page = getDictionary(locale).pages[section];
      assert.ok(page.title && page.intro && page.points.length >= 3);
    }
  }
});
test('route locale validation and direction are explicit', () => {
  assert.equal(isLocale('fr'), false);
  assert.equal(isLocale('ar'), true);
  assert.equal(direction('ar'), 'rtl');
  assert.equal(direction('en'), 'ltr');
});

test('each public answer has a distinct localized question', () => {
  const count = getDictionary('en').faq.items.length;
  for (const locale of locales) {
    const { items } = getDictionary(locale).faq;
    assert.equal(items.length, count);
    assert.equal(new Set(items.map(item => item.question)).size, count);
    for (const { question, answer } of items) {
      assert.ok(question.endsWith(locale === 'ar' ? '؟' : '?'));
      assert.match(answer, locale === 'ar' ? /\p{Script=Arabic}/u : /[a-z]/);
    }
  }
});

test('the public introduction explains the product and keeps display controls out of feature copy', () => {
  for (const locale of locales) {
    const { name, hero, modes, faq, pages, android } = getDictionary(locale);
    assert.equal(name, locale === 'ar' ? 'سرّ' : 'sirr');
    const text = JSON.stringify([hero, modes, faq, pages.features, android]);
    assert.doesNotMatch(text, /bilingual|english|arabic|theme|dark mode|rtl|اللغتين|العربية|الإنجليزية|المظهر الداكن/i);
    assert.ok(hero.shareAlt.startsWith(name));
    assert.ok(android.title.includes(name));
  }
});
