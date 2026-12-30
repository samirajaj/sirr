import type { Metadata } from 'next';
import { publicPageMetadata } from '../../../lib/discovery';
import { PageSchema } from '../../../components/page-schema';
import { BackendHealth } from '../../../components/backend-health';
import { AndroidMark, Arrow } from '../../../components/illustrations';
import { latestRelease, repository, setupGuide } from '../../../lib/links';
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
  const android = section === 'download';
  const hosting = section === 'self-hosting';
  return <main id="main" className="information-page wrap">
    <PageSchema locale={locale} section={section} />
    <Link className="text-link back" href={`/${locale}`}><Arrow />{dictionary.nav.home}</Link>
    <div className="page-title">
      {android && <span className="app-icon" aria-hidden="true" />}
      <h1>{copy.title}</h1>
    </div>
    <p className="information-intro">{copy.intro}</p>
    {android && <a className="button button-solid release" href={latestRelease}>
      <AndroidMark />{dictionary.android.action}
    </a>}
    <ul className="information-points">{copy.points.map(point => <li key={point}>{point}</li>)}</ul>
    {hosting && <>
      <a className="text-link" href={setupGuide}>{dictionary.developer.guide}<Arrow /></a>
      <details className="server-test">
        <summary>{dictionary.developer.checks}</summary>
        <BackendHealth copy={dictionary.health} />
      </details>
    </>}
    {section === 'security' && <a className="text-link" href={repository + '/blob/main/SECURITY.md'}>SECURITY.md<Arrow /></a>}
    {section === 'terms' && <a className="text-link" href={repository + '/blob/main/LICENSE'}>{dictionary.footer.license}<Arrow /></a>}
    {section === 'features' && <Link className="text-link" href={`/${locale}/privacy`}>{dictionary.nav.privacy}<Arrow /></Link>}
    {section === 'privacy' && <Link className="text-link" href={`/${locale}/security`}>{dictionary.footer.links.security}<Arrow /></Link>}
  </main>;
}
