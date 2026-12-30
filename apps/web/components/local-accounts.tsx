import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { ManagedConversation } from './managed-conversation';
import { ManagedChat } from './managed-chat';
import type { ManagedDevice, Pairing } from './managed-channel';
import './local-rooms.css';
import './local-accounts.css';

const labels = {
  ar: {
    pair: 'فتح المحادثة', leave: 'إغلاق المحادثة', ended: 'أُغلقت المحادثة. سجّل الدخول للتحقق من صلاحية الوصول مجددًا.',
    trial: 'تستمر الجلسة المحلية حتى 15 دقيقة. تفقد هذه النافذة مفاتيح الرسائل عند إغلاق المحادثة.',
    title: 'الحسابات', note: 'تجربة محلية ببيانات وهمية فقط', login: 'تسجيل الدخول', logout: 'تسجيل الخروج',
    setup: 'إعداد المسؤول', code: 'رمز الإعداد من الطرفية', user: 'اسم المستخدم', password: 'كلمة المرور',
    fresh: 'كلمة مرور جديدة من 15 حرفًا على الأقل', confirm: 'تأكيد كلمة المرور', change: 'تغيير كلمة المرور',
    setupHelp: 'استخدم حساب admin. سيطلب المتصفح تسجيل مفتاح مرور لهذا الحساب التجريبي.',
    changed: 'تغيّرت كلمة المرور. سجّل الدخول من جديد.', created: 'تم إعداد حساب admin. سجّل الدخول بكلمة المرور ومفتاح المرور.',
    temporary: 'كلمة المرور المؤقتة', once: 'تظهر مرة واحدة. سلّمها للمستخدم عبر قناة موثوقة خلال 24 ساعة.',
    hide: 'إخفاء كلمة المرور', inbox: 'محادثات المستخدمين', provision: 'إنشاء حساب', reset: 'إعادة تعيين كلمة المرور',
    disable: 'تعطيل', enable: 'تفعيل', disabled: 'معطّل', active: 'نشط', refresh: 'تحديث', empty: 'أنشئ حسابًا لفتح محادثة خاصة بالمستخدم.',
    personal: 'محادثتك مع المسؤول', private: 'تم تسجيل الدخول. يلزم التحقق من الجهاز قبل فتح الرسائل.',
    warn: 'ستُلغى جلسات المستخدم. لا تستعيد كلمة المرور الجديدة مفاتيح الرسائل القديمة.',
    approve: 'تأكيد', cancel: 'إلغاء', busy: 'جارٍ التحقق…', invalid: 'تحقّق من البيانات والمصادقة وحاول مجددًا. إذا انتهت الجلسة، سجّل الدخول من جديد.',
    mismatch: 'كلمتا المرور غير متطابقتين.', names: 'من 3 إلى 48 حرفًا إنكليزيًا أو رقمًا أو نقطة أو شرطة عادية أو سفلية.',
    first: 'غيّر كلمة المرور المؤقتة خلال خمس دقائق. ستحتاج إلى تسجيل الدخول بكلمة المرور الجديدة.',
  },
  en: {
    pair: 'Open conversation', leave: 'Close conversation', ended: 'Conversation closed. Sign in again to check access.',
    trial: 'This local session lasts up to 15 minutes. Closing the conversation discards its message keys.',
    title: 'Accounts', note: 'Local trial · synthetic accounts only', login: 'Sign in', logout: 'Sign out',
    setup: 'Set up administrator', code: 'Setup code from your terminal', user: 'Username', password: 'Password',
    fresh: 'New password, at least 15 characters', confirm: 'Confirm password', change: 'Change password',
    setupHelp: 'Use the admin account. Your browser will ask you to register a passkey for this trial.',
    changed: 'Password changed. Sign in again.', created: 'The admin account is ready. Sign in with your password and passkey.',
    temporary: 'Temporary password', once: 'Shown once. Deliver privately over a trusted channel within 24 hours.',
    hide: 'Hide password', inbox: 'User conversations', provision: 'Create account', reset: 'Reset password',
    disable: 'Disable', enable: 'Enable', disabled: 'Disabled', active: 'Active', refresh: 'Refresh', empty: 'Create an account to open a private conversation for that user.',
    personal: 'Your conversation with the administrator', private: 'Signed in. Verify your device before opening messages.',
    warn: 'User sessions will be revoked. A new password cannot restore previous message keys.',
    approve: 'Confirm', cancel: 'Cancel', busy: 'Verifying…', invalid: 'Check the details and authentication. Sign in again if the session expired.',
    mismatch: 'Passwords do not match.', names: 'Use 3–48 letters A–Z, digits, periods, hyphens or underscores.',
    first: 'Replace your temporary password within five minutes. You will need to sign in again with the new password.',
  },
};

type Factor = (options: { optionsJSON: unknown }) => Promise<unknown>;
type Person = { id: string; login: string; enabled: boolean; room: string };
type Action = 'disable' | 'enable' | 'reset';
type Page = 'login' | 'setup' | 'change' | 'admin' | 'member';
type Result = {
  chat?: Pairing; csrf?: string; authenticate?: unknown; register?: unknown;
  state?: 'change' | 'created' | 'changed'; admin?: boolean; accounts?: Person[]; temporary?: string;
};

function AccountApp({ register, authenticate, device }: { register: Factor; authenticate: Factor; device: ManagedDevice }) {
  const ar = document.documentElement.lang === 'ar';
  const t = ar ? labels.ar : labels.en;
  const [page, setPage] = useState<Page>('login');
  const [chat, setChat] = useState<Person>();
  const [accounts, list] = useState<Person[]>([]);
  const [temporary, show] = useState('');
  const [message, notify] = useState('');
  const [pending, confirm] = useState<{ person: Person; op: Action }>();
  const [busy, setBusy] = useState(false);
  const csrf = useRef('');
  const running = useRef(false);
  const alive = useRef(true);
  const anonymous = page === 'login' || page === 'setup';
  function clear() { setChat(undefined); list([]); confirm(undefined); show(''); notify(''); }

  useEffect(() => {
    const hide = () => { alive.current = false; csrf.current = ''; clear(); setPage('login'); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => { window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', restore); };
  }, []);
  useEffect(() => {
    if (!temporary) return;
    const timeout = setTimeout(() => show(''), 60_000);
    return () => clearTimeout(timeout);
  }, [temporary]);

  const post = useCallback(async (data: object): Promise<Result> => {
    const response = await fetch('/account', { method: 'POST', headers: {
      'Content-Type': 'application/json', 'X-Sirr-CSRF': csrf.current,
    }, cache: 'no-store', credentials: 'same-origin', redirect: 'error', body: JSON.stringify(data) });
    if (!response.ok || !alive.current) throw Error();
    const result = await response.json() as Result;
    if (result.csrf) csrf.current = result.csrf;
    return result;
  }, []);

  const call = useCallback(async (data: object) => {
    let result = await post(data);
    if (result.authenticate) result = await post({ op: 'assert', response: await authenticate({ optionsJSON: result.authenticate }) });
    if (!result.chat) throw Error();
    return result.chat;
  }, [authenticate, post]);
  const failed = useCallback(() => {
    void post({ op: 'logout' }).catch(() => {});
    clear();
    setPage('login');
    notify(t.ended);
  }, [post, t]);
  function open(person: Person) {
    show('');
    notify('');
    confirm(undefined);
    setChat(person);
  }

  async function run(op: string, values: object = {}) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    notify('');
    show('');
    confirm(undefined);
    try {
      if (!csrf.current) await post({ op: 'start' });
      let result = await post({ op, ...values });
      if (result.register) result = await post({ op: 'register', response: await register({ optionsJSON: result.register }) });
      if (result.authenticate) result = await post({ op: 'assert', response: await authenticate({ optionsJSON: result.authenticate }) });
      if (!alive.current) return;
      if (result.accounts) {
        setChat(undefined);
        setPage(result.admin ? 'admin' : 'member');
        list(result.accounts);
        show(result.temporary ?? '');
      } else {
        clear();
        setPage(result.state === 'change' ? 'change' : 'login');
        if (result.state && result.state !== 'change') notify(t[result.state]);
      }
    } catch {
      if (op === 'logout' || op === 'list' || op === 'leave' || anonymous) {
        clear();
        csrf.current = '';
        setPage('login');
      }
      notify(t.invalid);
    } finally { running.current = false; setBusy(false); }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = form.get('password');
    if (page !== 'login' && password !== form.get('confirm')) return notify(t.mismatch);
    e.currentTarget.reset();
    void run(page, { name: form.get('user'), password, code: form.get('code') });
  }

  return <div className="rooms accounts">
    <header>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcSet={ar ? '/ar-dark.svg' : '/en-dark.svg'} />
        <img src={ar ? '/ar.svg' : '/en.svg'} alt={ar ? 'سرّ' : 'sirr'} width="94" height="44" />
      </picture>
      <span>{t.note}</span>
      {anonymous ? <a href={ar ? '/en' : '/ar'}>{ar ? 'English' : 'العربية'}</a> :
        chat ? <button className="exit" onClick={() => run('leave')} disabled={busy}>{t.leave}</button> :
        <button className="exit" onClick={() => run('logout')} disabled={busy}>{t.logout}</button>}
    </header>
    {anonymous && <nav>{(['login', 'setup'] as const).map(item =>
      <button key={item} aria-pressed={page === item} disabled={busy} onClick={() => { clear(); setPage(item); }}>
        {t[item]}
      </button>)}</nav>}
    {busy && <p className="notice" role="status">{t.busy}</p>}
    {message && <p className="notice" role="alert">{message}</p>}
    {(anonymous || page === 'change') && <form className="panel" key={page} onSubmit={submit} autoComplete="off">
      <h1>{t[page]}</h1>
      {page === 'setup' && <><p>{t.setupHelp}</p><label>{t.code}
        <input type="password" dir="ltr" name="code" required autoComplete="off" /></label></>}
      {page === 'login' && <label>{t.user}<input dir="ltr" name="user" required maxLength={48} /></label>}
      {page === 'change' && <p>{t.first}</p>}
      <label>{page === 'login' ? t.password : t.fresh}
        <input name="password" type="password" dir="auto" required maxLength={256}
          minLength={page === 'login' ? 1 : 15} autoComplete="off" /></label>
      {page !== 'login' && <label>{t.confirm}<input type="password" dir="auto" name="confirm" required autoComplete="off" /></label>}
      <button type="submit" disabled={busy}>{t[page]}</button>
    </form>}
    {chat && <div className="pairing">
      <p className="notice">{t.trial}</p>
      <ManagedConversation locale={ar ? 'ar' : 'en'} scope={chat.room} administrator={page === 'admin'}>
        <ManagedChat ar={ar} admin={page === 'admin'} login={chat.login} room={chat.room}
          device={device} call={call} failed={failed} busy={busy}
          disable={() => run('disable', { target: chat.id })} />
      </ManagedConversation>
    </div>}
    {!chat && page === 'member' && <section className="panel">
      <h1>{t.personal}</h1><bdi>{accounts[0]?.login}</bdi><p>{t.private}</p>
      {accounts[0] && <button disabled={busy} onClick={() => open(accounts[0]!)}>{t.pair}</button>}
      <button className="light" disabled={busy} onClick={() => run('list')}>{t.refresh}</button>
    </section>}
    {!chat && page === 'admin' && <div className="directory">
      <div>
        <form className="panel" autoComplete="off" onSubmit={e => {
          e.preventDefault();
          const target = new FormData(e.currentTarget).get('target');
          e.currentTarget.reset();
          void run('provision', { target });
        }}>
          <h2>{t.provision}</h2><label>{t.user}<input name="target" dir="ltr" required
            pattern="[A-Za-z0-9._\-]{3,48}" aria-describedby="format" /></label>
          <p id="format">{t.names}</p>
          <button type="submit" disabled={busy}>{t.provision}</button>
        </form>
        {temporary && <section className="panel credential">
          <h2>{t.temporary}</h2><p>{t.once}</p>
          <input aria-label={t.temporary} dir="ltr" readOnly value={temporary} onFocus={e => e.currentTarget.select()} />
          <button onClick={() => show('')}>{t.hide}</button>
        </section>}
      </div>
      <section className="directoryList">
        <h1>{t.inbox}</h1>
        {!accounts.length && <p>{t.empty}</p>}
        {accounts.map(person => <section key={person.id} className="person">
          <h2><bdi>{person.login}</bdi> <small>{person.enabled ? t.active : t.disabled}</small></h2>
          {person.enabled && !pending && <button disabled={busy} onClick={() => open(person)}>{t.pair}</button>}
          {pending?.person.id === person.id ? <>
            <p>{t.warn}</p>
            <button disabled={busy} onClick={() => run(pending.op, { target: person.id })}>{t.approve}</button>
            <button className="light" onClick={() => confirm(undefined)}>{t.cancel}</button>
          </> : ([person.enabled ? 'disable' : 'enable', 'reset'] as const).map(op =>
            <button key={op} className="light" disabled={busy} onClick={() => {
              show(''); confirm({ person, op });
            }}>{t[op]}</button>)}
        </section>)}
        <button className="light" disabled={busy} onClick={() => run('list')}>{t.refresh}</button>
      </section>
    </div>}
  </div>;
}

export function mount(register: Factor, authenticate: Factor, device: ManagedDevice) {
  createRoot(document.querySelector('main')!).render(<AccountApp register={register} authenticate={authenticate} device={device} />);
}
