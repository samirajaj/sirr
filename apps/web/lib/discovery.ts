import type { Metadata, MetadataRoute } from 'next';
import { isIP } from 'node:net';
import { getDictionary, locales, sections, type Locale, type Section } from '@sirr/i18n';

// Only the operator can opt in. Request hosts and proxy headers are never a source of public URLs.
export function siteOrigin(value = process.env['SIRR_PUBLIC_SITE_URL']): string | null {
  if (!value || !/^https:\/\/[^\s/?#@\\]+\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (isIP(host) || !host.includes('.') || /\.(localhost|local|internal)$/.test(host) ||
        host.split('.').some(part => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return null;
    return url.origin;
  } catch { return null; }
}

function pageUrl(origin: string, locale: Locale, section?: Section) {
  return origin + '/' + locale + (section ? '/' + section : '');
}

function languages(origin: string, section?: Section) {
  const en = pageUrl(origin, 'en', section);
  return { en, ar: pageUrl(origin, 'ar', section), 'x-default': en };
}

export function publicPages(origin: string | null): MetadataRoute.Sitemap {
  if (!origin) return [];
  return [undefined, ...sections].flatMap(section => locales.map(locale => ({
    url: pageUrl(origin, locale, section),
    alternates: { languages: languages(origin, section) },
  })));
}

function pageCopy(locale: Locale, section?: Section) {
  const copy = getDictionary(locale);
  if (!section) return copy.meta;
  return {
    title: copy.pages[section].title + (locale === 'ar' ? ' | سرّ' : ' | Sirr'),
    description: copy.pages[section].intro,
  };
}

export function publicPageMetadata(locale: Locale, section?: Section): Metadata {
  const origin = siteOrigin();
  const copy = getDictionary(locale);
  const text = pageCopy(locale, section);
  const base: Metadata = {
    ...text,
    applicationName: 'Sirr',
    manifest: '/site.webmanifest',
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { url: '/favicon-16.png', type: 'image/png', sizes: '16x16' },
        { url: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
        { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
      ],
      apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
    },
    robots: { index: !!origin, follow: true },
  };
  if (!origin) return base;
  const url = pageUrl(origin, locale, section);
  const images = [{
    url: origin + '/brand/share-' + locale + '.png', type: 'image/png', width: 1200, height: 630,
    alt: 'Sirr · ' + copy.hero.first + ' ' + copy.hero.second + ' · ' + copy.hero.badge,
  }];
  return {
    ...base,
    alternates: { canonical: url, languages: languages(origin, section) },
    openGraph: {
      ...text, type: 'website', siteName: 'Sirr', url, images,
      locale: locale === 'ar' ? 'ar_AR' : 'en_US', alternateLocale: locale === 'ar' ? 'en_US' : 'ar_AR',
    },
    twitter: { ...text, card: 'summary_large_image', images },
  };
}

export function structuredData(locale: Locale, section?: Section) {
  const origin = siteOrigin();
  if (!origin) return null;
  const copy = getDictionary(locale);
  const text = pageCopy(locale, section);
  const home = pageUrl(origin, locale);
  const url = pageUrl(origin, locale, section);
  const site = { '@id': origin + '/#website' };
  const page = {
    name: text.title, description: text.description, url, inLanguage: locale, isPartOf: site,
  };
  const graph = [
    { ...site, '@type': 'WebSite', url: origin + '/', name: 'Sirr', alternateName: 'سرّ', inLanguage: locales },
    section ? {
      ...page, '@type': 'WebPage',
      breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: copy.nav.home, item: home },
        { '@type': 'ListItem', position: 2, name: copy.pages[section].title, item: url },
      ] },
    } : {
      ...page, '@type': 'FAQPage',
      mainEntity: copy.faq.items.map(({ question, answer }) => ({
        '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    },
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}
