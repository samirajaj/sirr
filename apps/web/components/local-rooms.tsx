'use client';

import { useEffect, useRef, useState } from 'react';
import { RoomCreator } from './room-creator';
import { connectRoom, type Access, type LobbyView, type RoomDevice } from './room-channel';
import type { Locale } from '@sirr/i18n';
import './local-rooms.css';

const labels = {
  ar: {
    title: 'غرفة مؤقتة', note: 'تجربة محلية ببيانات وهمية فقط', create: 'إنشاء غرفة', join: 'الانضمام بدعوة',
    code: 'دعوة الغرفة', alias: 'اسم مستعار (اختياري)', request: 'طلب الانضمام', start: 'العودة للبداية',
    local: 'استخدم عنوانًا ينتهي بـ ‎@example.invalid‎. ستجد الرمز في صندوق Mailpit المحلي.',
    info: 'تنتهي الجلسة عند مغادرة أي مشارك بعد تثبيت القائمة أو عند انتهاء الوقت. لا يوجد سجل للرجوع إليه.',
    end: 'إنهاء الغرفة', leave: 'مغادرة', connecting: 'جارٍ الاتصال…', waiting: 'بانتظار الحضور',
    reopen: 'استقبال طلبات جديدة', lobbyTime: 'مهلة استقبال الطلبات خمس دقائق، ثم دقيقتان للتحقق.',
    share: 'أرسل الدعوة على انفراد. ابدأ التحقق بعد وصول الجميع.', wait: 'بانتظار صاحب الغرفة ليبدأ التحقق.',
    participants: 'المشاركون', guest: 'ضيف', host: 'صاحب الغرفة', reject: 'رفض', lock: 'تثبيت الحضور ومقارنة الرمز',
    compare: 'تحقّق من الحضور', verify: 'قارنوا الرمز كاملًا في مكالمة موثوقة. اطلب من كل شخص تأكيد موقعه في القائمة. غادر الغرفة عند أي اختلاف.',
    confirm: 'تأكّدت من التطابق مع الجميع', opening: 'بانتظار تأكيد الجميع…', closed: 'الاتصال مغلق',
    reason: 'تحقق من الدعوة والوقت المتبقي. إذا تغيّر الحضور، يلزم بدء جلسة جديدة.', time: 'الوقت المتبقي',
    placeholder: 'اكتب رسالة', send: 'إرسال', empty: 'يمكنكم الآن تبادل الرسائل.', you: 'أنت',
    failed: 'تعذّر الإرسال. اختصر الرسالة أو تحقّق من الاتصال.', copy: 'نسخ الدعوة', copied: 'تم النسخ',
  },
  en: {
    title: 'Temporary room', note: 'Local trial · synthetic data only', create: 'Create a room', join: 'Join by invitation',
    code: 'Room invitation', alias: 'Alias (optional)', request: 'Request access', start: 'Back to start',
    local: 'Use an address ending in @example.invalid. Find your code in the local Mailpit inbox.',
    info: 'After verification starts, anyone leaving ends the session. Messages disappear when the session or timer ends.',
    end: 'End room', leave: 'Leave', connecting: 'Connecting…', waiting: 'Waiting for guests',
    reopen: 'Open a new lobby', lobbyTime: 'Allow five minutes for requests and two minutes for verification.',
    share: 'Share this invitation privately. Start verification when everyone is here.', wait: 'Waiting for the host to start verification.',
    participants: 'Participants', guest: 'Guest', host: 'Host', reject: 'Decline', lock: 'Lock the group and compare codes',
    compare: 'Verify the group', verify: 'Compare the entire code on a trusted call. Ask each person to confirm their place in the list. Leave if anything differs.',
    confirm: 'I verified the match with everyone', opening: 'Waiting for everyone to confirm…', closed: 'Connection closed',
    reason: 'Check the invitation and time remaining. A change in the group requires a new session.', time: 'Time left',
    placeholder: 'Write a message', send: 'Send', empty: 'You can now exchange messages.', you: 'You',
    failed: 'Could not send. Shorten the message or check your connection.', copy: 'Copy invitation', copied: 'Copied',
  },
};
type Props = { locale: Locale; device: RoomDevice };
type Host = { end(): void; busy: boolean; seconds: number; error: string };
type Item = { text: string; member: number; alias: string; id: number };

function Meeting(props: Props & Access & { host?: Host }) {
  const [attempt, retry] = useState(0);
  return <Round key={attempt} {...props} reopen={() => retry(attempt + 1)} />;
}

function Round({ locale, device, invitation, owner, alias, host, reopen }: Props & Access & { host?: Host; reopen(): void }) {
  const t = labels[locale];
  const [view, update] = useState<LobbyView>({ phase: 'connecting' });
  const [messages, setMessages] = useState<Item[]>([]);
  const [duration, setDuration] = useState(0);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const channel = useRef<ReturnType<typeof connectRoom> | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let n = 0, active = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    function change(next: LobbyView) {
      if (!active) return;
      if (next.phase === 'closed') {
        clearInterval(timer);
        setMessages([]);
      }
      update(next);
    }
    try {
      channel.current = connectRoom({ invitation, alias, ...(owner ? { owner } : {}) }, device, change,
        (text, member, name) => {
          const item = { text, member, alias: name, id: ++n };
          if (active) setMessages(prev => [...prev.slice(-99), item]);
        }, deadline => {
          const until = performance.now() + deadline - Date.now();
          const tick = () => {
            const remaining = Math.ceil((until - performance.now()) / 1000);
            if (remaining <= 0) channel.current?.close();
            else setDuration(remaining);
          };
          timer = setInterval(tick, 500);
          tick();
        });
    } catch { change({ phase: 'closed' }); }
    return () => { active = false; clearInterval(timer); channel.current?.close(); };
  }, [invitation, owner, alias, device]);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);

  if (view.phase === 'closed') return <div className="panel" role="status">
    <h1>{t.closed}</h1><p>{t.reason}</p>
    {host ? <>
      <button disabled={host.busy} onClick={reopen}>{t.reopen}</button>
      <button className="exit" disabled={host.busy} onClick={host.end}>{t.end}</button>
      {host.error && <p role="alert">{host.error}</p>}
    </> : <a href={'/' + locale}>{t.start}</a>}
  </div>;
  const seconds = host?.seconds ?? duration;
  const count = 'count' in view ? view.count : 0;
  const person = (i: number) => i === 0 ? t.host : t.guest + ' ' + i;
  return <section className="meeting">
    <div className="status">
      <time aria-label={t.time} dir="ltr">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>
      {count > 0 && <span>{t.participants} <b>{count}</b></span>}
      <button className="exit" disabled={host?.busy} onClick={() => host ? host.end() : channel.current?.close()}>
        {host ? t.end : t.leave}
      </button>
    </div>
    {host?.error && <p role="alert">{host.error}</p>}
    {view.phase === 'waiting' && <div className="panel">
      <h1>{t.waiting}</h1>
      {host ? <>
        <p>{t.share}</p>
        <textarea readOnly aria-label={t.code} dir="ltr" value={invitation} onFocus={e => e.target.select()} />
        <button className="light" onClick={async () => {
          try { await navigator.clipboard.writeText(invitation); setCopied(true); }
          catch { document.querySelector('textarea')?.select(); }
        }}>{copied ? t.copied : t.copy}</button>
        {view.requests.map(({ id, alias }, index) => <div key={id} className="request">
          <span>{person(index + 1)} <bdi>{alias}</bdi></span>
          <button className="exit" onClick={() => channel.current?.select(view.revision, id)}>{t.reject}</button>
        </div>)}
        <button disabled={view.count < 2} onClick={() => channel.current?.select(view.revision)}>{t.lock}</button>
      </> : <p>{t.wait}</p>}
      <p>{t.lobbyTime}</p>
    </div>}
    {view.phase === 'compare' && <div className="panel">
      <h1>{t.compare}</h1>
      <p>{t.verify}</p>
      <ul>{view.aliases.map((name, i) => <li key={i}>
        {person(i)} <bdi>{name}</bdi> {i === view.self && <strong>({t.you})</strong>}
      </li>)}</ul>
      <output dir="ltr">{view.code}</output>
      <button onClick={() => channel.current?.confirm()}>{t.confirm}</button>
    </div>}
    {(view.phase === 'connecting' || view.phase === 'opening') &&
      <div className="panel" role="status"><h2>{t[view.phase]}</h2></div>}
    {view.phase === 'live' && <div className="chat">
      <div className="transcript" ref={list} role="log" aria-label={t.title}>
        {!messages.length && <p>{t.empty}</p>}
        {messages.map(item => <article key={item.id} className={item.member < 0 ? 'mine' : ''}>
          <strong>{item.member < 0 ? t.you : person(item.member)} <bdi>{item.alias}</bdi></strong>
          <div dir="auto">{item.text}</div>
        </article>)}
      </div>
      {failed && <p role="alert">{t.failed}</p>}
      <form className="composer" onSubmit={async e => {
        e.preventDefault();
        const field = e.currentTarget.elements.namedItem('message') as HTMLInputElement;
        setSending(true);
        const sent = await channel.current?.send(field.value);
        if (sent) field.value = '';
        setFailed(!sent);
        setSending(false);
        field.focus();
      }}>
        <input autoComplete="off" dir="auto" spellCheck={false} aria-label={t.placeholder} placeholder={t.placeholder}
          name="message" maxLength={4096} required readOnly={sending} />
        <button disabled={sending}>{t.send}</button>
      </form>
    </div>}
  </section>;
}

export function LocalRooms({ locale, device }: Props) {
  const t = labels[locale];
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [guest, setGuest] = useState<Access>();
  const [hosting, setHosting] = useState(false);
  const active = guest || hosting;
  const other = locale === 'ar' ? 'en' : 'ar';
  return <div className="rooms">
    <header>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcSet={'/' + locale + '-dark.svg'} />
        <img src={'/' + locale + '.svg'} alt={locale === 'ar' ? 'سرّ' : 'sirr'} width="94" height="44" />
      </picture>
      <span>{t.note}</span>
      {!active && <a href={'/' + other} lang={other}>{other === 'ar' ? 'العربية' : 'English'}</a>}
    </header>
    {!active && <nav>{(['create', 'join'] as const).map(item =>
      <button key={item} aria-pressed={mode === item} onClick={() => setMode(item)}>{t[item]}</button>)}</nav>}
    {mode === 'create' ? <div className={hosting ? '' : 'panel'}>
      <RoomCreator locale={locale} onActiveChange={setHosting} renderRoom={access =>
        <Meeting locale={locale} device={device} invitation={access.invitation} owner={access.owner} alias="" host={access} />
      } />
      {!hosting && <p>{t.local}</p>}
    </div> : guest ? <Meeting locale={locale} device={device} {...guest} /> :
      <form className="panel" autoComplete="off" onSubmit={e => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setGuest({ invitation: String(form.get('invite')).trim(), alias: String(form.get('alias')).trim() });
      }}>
        <h1>{t.join}</h1>
        <label>{t.code}<input name="invite" dir="ltr" required pattern="[A-Za-z0-9_\-]{43}\.[A-Za-z0-9_\-]{43}" maxLength={87} /></label>
        <label>{t.alias}<input name="alias" dir="auto" maxLength={32} /></label>
        <button>{t.request}</button>
      </form>}
    <footer>{t.info}</footer>
  </div>;
}
