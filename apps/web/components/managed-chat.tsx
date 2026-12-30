import { useEffect, useRef, useState, type FormEvent } from 'react';
import { connectManaged, type Line, type ManagedDevice, type Pairing, type View } from './managed-channel';
import { VoiceComposer } from './voice-composer';
import { VoicePlayer } from './voice-player';

type Props = {
  ar: boolean; admin: boolean; login: string; room: string; device: ManagedDevice;
  call: (data: object) => Promise<Pairing>; failed: () => void;
  disable: () => void; busy: boolean;
};

const copy = {
  ar: {
    administrator: 'المسؤول', waiting: 'بانتظار الطرف الآخر…', verify: 'تحقّق من الجهازين',
    compare: 'قارن الرمز كاملًا مع الطرف الآخر في مكالمة موثوقة أو وجهًا لوجه. أغلق المحادثة إذا اختلف أي جزء منه.',
    match: 'قارنت الرمز وهو مطابق', paired: 'تم التحقق من الجهازين', me: 'أنت', voice: 'رسالة صوتية',
    empty: 'ستظهر هنا الرسائل الجديدة بينكما.', message: 'اكتب رسالة', send: 'إرسال النص',
    limit: 'الحد الأقصى للرسالة 4096 بايت.', disable: 'تعطيل', confirm: 'تأكيد', cancel: 'إلغاء',
    warn: 'سيُقطع الاتصال فورًا وتُلغى جلسات هذا المستخدم.',
  },
  en: {
    administrator: 'Administrator', waiting: 'Waiting for the other person…', verify: 'Verify both devices',
    compare: 'Compare the entire code in person or over a trusted call. Close the conversation if any part differs.',
    match: 'I compared the code and it matches', paired: 'Both devices verified', me: 'You', voice: 'Voice message',
    empty: 'New messages between you will appear here.', message: 'Write a message', send: 'Send text',
    limit: 'Use at most 4,096 bytes per message.', disable: 'Disable', confirm: 'Confirm', cancel: 'Cancel',
    warn: 'This will disconnect the user and revoke their sessions.',
  },
};

export function ManagedChat({ ar, admin, login, room, device, call, failed, disable, busy }: Props) {
  const locale = ar ? 'ar' : 'en';
  const t = copy[locale];
  const peer = admin ? login : t.administrator;
  const [view, update] = useState<View>({ stage: 'waiting' });
  const [lines, list] = useState<Line[]>([]);
  const [invalid, warn] = useState(false);
  const [pending, confirm] = useState(false);
  const [sending, setSending] = useState(false);
  const channel = useRef<ReturnType<typeof connectManaged> | null>(null);
  const transcript = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = connectManaged(room, admin, device, call, update,
      batch => list(previous => [...previous, ...batch].slice(-150)), failed);
    channel.current = active;
    window.addEventListener('pagehide', active.close);
    return () => {
      active.close();
      channel.current = null;
      window.removeEventListener('pagehide', active.close);
    };
  }, [room, admin, device, call, failed]);
  useEffect(() => {
    const log = transcript.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [lines]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('text') as HTMLInputElement;
    const value = input.value;
    if (sending || !value.trim()) return;
    if (new TextEncoder().encode(value).length > 4096) return warn(true);
    warn(false);
    setSending(true);
    if (await channel.current?.send(value) && input.value === value) input.value = '';
    setSending(false);
    input.focus();
  }

  if (view.stage !== 'live') return <section className="panel">
    <h1><bdi>{peer}</bdi></h1>
    {view.stage === 'waiting' ? <p role="status">{t.waiting}</p> : <>
      <h2>{t.verify}</h2><p>{t.compare}</p>
      <output dir="ltr">{view.code}</output>
      <button onClick={() => channel.current?.confirm()}>{t.match}</button>
    </>}
  </section>;
  return <section className="meeting">
    <div className="status">
      <h1><bdi>{peer}</bdi></h1>
      <span>{t.paired}</span>
      {admin && (pending ? <>
        <p>{t.warn}</p>
        <button onClick={disable} disabled={busy}>{t.confirm}</button>
        <button className="light" onClick={() => confirm(false)} disabled={busy}>{t.cancel}</button>
      </> : <button className="exit" onClick={() => confirm(true)}>{t.disable}</button>)}
    </div>
    <div className="chat">
      <div role="log" aria-live="polite" ref={transcript} className="transcript">
        {!lines.length && <p>{t.empty}</p>}
        {lines.map(({ mine, text, sequence, recording }) =>
          <article key={sequence} className={mine ? 'mine' : undefined}>
            <strong><bdi>{mine ? t.me : peer}</bdi></strong>
            {recording ? <VoicePlayer scope={room + sequence} locale={locale}
              loadVerified={signal => view.voice.load(recording.attachmentId!, recording.ciphertext, signal)} />
              : <bdi dir="auto">{text ?? t.voice}</bdi>}
          </article>)}
      </div>
      <form className="composer" onSubmit={send} autoComplete="off">
        <input name="text" dir="auto" aria-label={t.message} placeholder={t.message} maxLength={4096} required />
        <button disabled={sending}>{t.send}</button>
      </form>
      {invalid && <p role="alert">{t.limit}</p>}
      <VoiceComposer scope={room} locale={locale} maxPlaintextBytes={990_000}
        receiverFormats={view.formats} sendEncrypted={view.voice.sendEncrypted} />
    </div>
  </section>;
}
