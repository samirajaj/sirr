import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { accountOrigin } from '@sirr/contracts';
import { accountCopy, getDictionary, isLocale } from '@sirr/i18n';
import { AccountPanel } from '../../../components/account-panel';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: accountCopy[locale].title + ' · ' + getDictionary(locale).name,
    robots: { index: false, follow: false }, referrer: 'no-referrer',
  };
}

export default async function Accounts({ params }: Props) {
  const { locale } = await params;
  const origin = accountOrigin(process.env);
  if (!isLocale(locale) || !origin) notFound();
  return <AccountPanel locale={locale} origin={origin} />;
}
