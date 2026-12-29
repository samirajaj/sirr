'use client';

import { useState, type ReactNode } from 'react';
import { managedDisclosure, type Locale } from '@sirr/i18n';

type Props = { locale: Locale; scope: string; children: ReactNode };

export function ManagedConversation(props: Props) {
  return <Disclosure key={props.scope} {...props} />;
}

function Disclosure({ locale, children }: Props) {
  const [accepted, setAccepted] = useState(false);
  if (accepted) return children;
  return <section lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    <p>{managedDisclosure[locale]}</p>
    <button className="button button-solid" type="button" onClick={() => setAccepted(true)}>
      {locale === 'ar' ? 'متابعة إلى المحادثة' : 'Continue to conversation'}
    </button>
  </section>;
}
