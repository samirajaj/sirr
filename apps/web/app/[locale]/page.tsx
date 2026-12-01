import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDictionary, isLocale } from '@sirr/i18n';
import { BackendHealth } from '../../components/backend-health';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const copy = getDictionary(locale);
  return { title: copy.meta.title, description: copy.meta.description, alternates: { canonical: `/${locale}`, languages: { en: '/en', ar: '/ar' } } };
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = getDictionary(locale);
  return <main id="main">
    <section className="hero wrap">
      <div className="hero-copy">
        <span className="stage-badge"><span aria-hidden="true" />{copy.hero.badge}</span>
        <h1>{copy.hero.first}<br /><span>{copy.hero.second}</span></h1>
        <p className="hero-description">{copy.hero.description}</p>
        <div className="hero-actions"><a className="button button-solid" href="#modes">{copy.hero.primary}</a><a className="button button-outline" href="https://github.com/users/samirajaj/projects/1">{copy.hero.secondary}</a></div>
        <p className="preview-note">{copy.hero.note}</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
        <div className="art-token token-one"><span className="token-line" /><span className="token-line short" /></div>
        <div className="art-seal">سرّ</div>
        <div className="art-token token-two"><span className="token-line" /><span className="token-line short" /></div>
        <div className="art-grain" />
      </div>
    </section>
    <section className="modes-section wrap" id="modes">
      <div className="section-heading"><span className="eyebrow">{copy.modes.eyebrow}</span><h2>{copy.modes.title}</h2><p>{copy.modes.intro}</p></div>
      <div className="mode-grid">
        {(['ephemeral', 'managed'] as const).map((mode, index) => <article className={`mode-card ${mode}`} key={mode}>
          <div className="mode-top"><span className="mode-symbol" aria-hidden="true">{index === 0 ? '◌' : '∞'}</span><span className="planned-tag">{copy.modes.planned}</span></div>
          <h3>{copy.modes[mode].title}</h3><p>{copy.modes[mode].intro}</p>
          <ul>{copy.modes[mode].points.map(point => <li key={point}>{point}</li>)}</ul>
        </article>)}
      </div>
    </section>
    <section className="principles wrap"><h2>{copy.principles.title}</h2><div className="principle-grid">{copy.principles.items.map(item => <article key={item.title}><span className="principle-rule" /><h3>{item.title}</h3><p>{item.text}</p></article>)}</div></section>
    <section className="development-section" id="development"><div className="wrap">
      <div className="development-top"><div><span className="eyebrow">{copy.progress.eyebrow}</span><h2>{copy.progress.title}</h2></div><p>{copy.progress.text}</p></div>
      <ol className="progress-list">{[[copy.progress.now, copy.progress.current], [copy.progress.next, copy.progress.nextTitle], [copy.progress.later, copy.progress.laterTitle]].map(([label, title], index) => <li className={index === 0 ? 'current' : ''} key={label}><span>{label}</span><h3>{title}</h3></li>)}</ol>
      <Link className="text-link" href="https://github.com/users/samirajaj/projects/1">{copy.progress.project}</Link>
      <BackendHealth copy={copy.health} />
    </div></section>
  </main>;
}
