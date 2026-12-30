import type { Metadata } from 'next';
import { publicPageMetadata } from '../../../lib/discovery';
import { PageSchema } from '../../../components/page-schema';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDictionary, isLocale, isSection } from '@sirr/i18n';

export async function generateMetadata({ params }: { params: Promise<{ locale: string; section: string }> }): Promise<Metadata> {
  const { locale, section } = await params;
  if (!isLocale(locale) || !isSection(section)) return {};
  return publicPageMetadata(locale, section);
}

export default async function InformationPage({ params }: { params: Promise<{ locale: string; section: string }> }) {
  const { locale, section } = await params;
  if (!isLocale(locale) || !isSection(section)) notFound();
  const dictionary = getDictionary(locale);
  const copy = dictionary.pages[section];
  return <main id="main" className="information-page wrap">
    <PageSchema locale={locale} section={section} />
    <span className="stage-badge"><span aria-hidden="true" />{dictionary.hero.badge}</span>
    <h1>{copy.title}</h1>
    <p className="information-intro">{copy.intro}</p>
    <ul className="information-points">{copy.points.map(point => <li key={point}>{point}</li>)}</ul>
    <div className="hero-actions">
      <Link className="button button-solid" href={`/${locale}`}>{dictionary.nav.home}</Link>
      <a className="button button-outline" href="https://github.com/samirajaj/sirr">{dictionary.nav.source}</a>
    </div>
  </main>;
}
