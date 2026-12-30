'use client';

import { useState, type ReactNode } from 'react';
import { managedDisclosure, type Locale } from '@sirr/i18n';

type Props = { locale: Locale; scope: string; children: ReactNode; administrator?: boolean };

export function ManagedConversation(props: Props) {
  return <Disclosure key={props.scope} {...props} />;
}

function Disclosure({ locale, children, administrator }: Props) {
  const [accepted, setAccepted] = useState(false);
  if (accepted) return children;
  return <section lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    <p>{administrator ? (locale === 'ar'
      ? 'أنت المسؤول. يشاركك في هذه المحادثة مستخدم واحد. تبقى الرسائل والمرفقات المشفّرة طوال عمر حسابه، وقد تبقى النسخ الاحتياطية 30 يومًا بعد حذفه. قد يحتفظ المستخدم بنسخ منها.'
      : 'As administrator, you share this conversation with one user. Encrypted messages and attachments remain for the life of their account. Backups may remain for 30 days after removal. The user may keep copies.')
      : managedDisclosure[locale]}</p>
    <button className="button button-solid" type="button" onClick={() => setAccepted(true)}>
      {locale === 'ar' ? 'متابعة إلى المحادثة' : 'Continue to conversation'}
    </button>
  </section>;
}
