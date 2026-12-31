'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { accountCopy, type Locale } from '@sirr/i18n';
import type { AccountView } from '@sirr/contracts';
import styles from './account-panel.module.css';

type Command = 'disable' | 'enable' | 'reset';
type ApiReply = { csrf?: string } & (AccountView | { register: PublicKeyCredentialCreationOptionsJSON }
  | { authenticate: PublicKeyCredentialRequestOptionsJSON });
class Limited extends Error {}

async function request(payload: Record<string, unknown>, csrf: string): Promise<ApiReply> {
  const response = await fetch('/api/v1/accounts', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Sirr-CSRF': csrf },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 429) throw new Limited();
  if (!response.ok) throw new Error();
  return response.json();
}

export function AccountPanel({ locale, origin }: { locale: Locale; origin: string }) {
  const copy = accountCopy[locale];
  const [view, setView] = useState<AccountView>();
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<{ login: string; value: string }>();
  const [confirm, setConfirm] = useState<{ op: Command; target: string }>();
  const proof = useRef('');
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const guest = view?.state === 'guest';
  const changing = view?.state === 'change';

  useEffect(() => {
    if (window.location.origin === origin) {
      if (!started.current) {
        started.current = true;
        void run('start');
      }
      const readMode = () => setSetup(window.location.hash === '#setup');
      readMode();
      window.addEventListener('hashchange', readMode);
      return () => window.removeEventListener('hashchange', readMode);
    }
    else { setBusy(false); setError(copy.unavailable); }
  }, [origin]);
  useEffect(() => {
    if (!secret) return;
    const hide = () => setSecret(undefined);
    const timer = setTimeout(hide, 60_000);
    window.addEventListener('pagehide', hide);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', hide); };
  }, [secret]);
  useEffect(() => {
    const reload = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pageshow', reload);
    return () => window.removeEventListener('pageshow', reload);
  }, []);

  async function run(op: string, fields: Record<string, string> = {}) {
    setBusy(true); setNotice(''); setError(''); setSecret(undefined);
    try {
      if (!proof.current && op !== 'start') {
        const session = await request({ op: 'start' }, '');
        if (!session.csrf || !('state' in session) || session.state !== 'guest') throw new Error();
        proof.current = session.csrf;
      }
      const post = (body: Record<string, unknown>) => request(body, proof.current);
      let result = await post(op === 'setup' ? { op, code: fields.code } : { op, ...fields });
      if ('register' in result) {
        const response = await startRegistration({ optionsJSON: result.register });
        result = await post({ op: 'register', response, password: fields.password });
      } else if ('authenticate' in result) {
        const response = await startAuthentication({ optionsJSON: result.authenticate });
        result = await post({ op: 'assert', response });
      }
      if (!('state' in result)) throw new Error();
      if (result.csrf) proof.current = result.csrf;
      if (result.state === 'admin') {
        if (result.temporary && fields.target) setSecret({ login: fields.target, value: result.temporary });
        setView({ state: 'admin', accounts: result.accounts });
      } else setView(result);
      if (op === 'logout') { proof.current = ''; setNotice(copy.signedOut); }
      if (op === 'change') setNotice(copy.changed);
      if (op === 'setup') setNotice(copy.created);
      if (op !== 'start' || result.state !== 'guest') {
        setSetup(false);
        if (window.location.hash === '#setup') history.replaceState(history.state, '', location.pathname);
      }
      setConfirm(undefined);
      if (op !== 'start') heading.current?.focus();
    } catch (reason) {
      setError(reason instanceof Limited ? copy.limited : op === 'start' ? copy.unavailable :
        op === 'setup' ? copy.setupFailed : copy.failed);
    } finally { setBusy(false); }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    if (view?.state === 'admin') {
      void run('provision', { target: value('name').toLowerCase() });
    } else {
      const password = String(data.get('password'));
      if ((setup || changing) && password !== data.get('confirm')) { setError(copy.mismatch); return; }
      if (setup) void run('setup', { code: value('code'), password });
      else if (changing) void run('change', { password });
      else void run('login', { name: value('name'), password });
    }
    form.reset();
  }

  const title = view?.state === 'admin' ? copy.admin : view?.state === 'member' ? copy.account :
    changing ? copy.change : setup ? copy.setup : copy.title;
  const username = <label>{copy.login}
    <input required name="name" dir="ltr" autoCapitalize="none" spellCheck={false}
      autoComplete={guest ? 'username' : 'off'} pattern="[a-zA-Z0-9._\-]{3,48}" maxLength={48} />
  </label>;

  return <main className={styles.main} id="main">
    <section className={styles.panel} aria-busy={busy}>
      <div className={styles.top}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {view && !guest && <button className={styles.link} disabled={busy} onClick={() => run('logout')}>{copy.logout}</button>}
      </div>
      {(guest || changing) && <>
        <p>{setup ? copy.owner : changing ? copy.deadline : copy.subtitle}</p>
        <form key={setup ? 'setup' : view.state} method="post" onSubmit={submit}>
          {setup ? <label>{copy.code}<input name="code" type="password" dir="ltr" autoComplete="off"
            required pattern="[0-9a-f]{64}" maxLength={64} /></label> : !changing && username}
          <label>{setup || changing ? copy.newPassword : copy.password}
            <input name="password" type="password" required minLength={setup || changing ? 15 : 1}
              maxLength={256} autoComplete={setup || changing ? 'new-password' : 'current-password'} />
          </label>
          {(setup || changing) && <>
            <small>{copy.minimum}</small>
            <label>{copy.confirmPassword}<input name="confirm" type="password" required maxLength={256} autoComplete="new-password" /></label>
          </>}
          <button type="submit" className="button button-solid" disabled={busy}>{title}</button>
        </form>
        {guest && setup && <button disabled={busy} className={styles.link}
          onClick={() => { history.replaceState(history.state, '', location.pathname); setSetup(false); setError(''); setNotice(''); }}>{copy.back}</button>}
      </>}
      {view?.state === 'member' && <p>{copy.signedIn} <bdi>{view.login}</bdi></p>}
      {view?.state === 'admin' && <>
        <form method="post" onSubmit={submit}>
          {username}<small>{copy.hint}</small>
          <button className="button button-solid" type="submit" disabled={busy || !!confirm}>{copy.add}</button>
        </form>
        {secret && <div className={styles.notice} role="status">
          <label>{copy.temporary} · <bdi>{secret.login}</bdi>
            <input dir="ltr" readOnly autoComplete="off" value={secret.value} onFocus={e => e.currentTarget.select()} />
          </label>
          <p>{copy.once}</p><button className={styles.link} onClick={() => setSecret(undefined)}>{copy.hide}</button>
        </div>}
        <div className={styles.top}>
          <h2>{copy.users}</h2>
          <button disabled={busy || !!confirm} className={styles.link} onClick={() => run('list')}>{copy.refresh}</button>
        </div>
        {!view.accounts.length && <p>{copy.empty}</p>}
        <ul>{view.accounts.map(({ login, enabled }) => <li key={login}>
          <div className={styles.top}><bdi>{login}</bdi><small>{enabled ? copy.enabled : copy.disabled}</small></div>
          {confirm?.target === login ? <div className={styles.notice}>
            <strong>{copy[confirm.op]} · <bdi>{login}</bdi></strong>
            <p>{copy.warning}</p>
            <button disabled={busy} className={styles.link} onClick={() => run(confirm.op, { target: login })}>{copy.proceed}</button>
            <button disabled={busy} className={styles.link} onClick={() => setConfirm(undefined)}>{copy.cancel}</button>
          </div> : (enabled ? ['disable', 'reset'] as const : ['enable'] as const).map(op =>
            <button key={op} className={styles.link} disabled={busy || !!confirm}
              onClick={() => { setSecret(undefined); setConfirm({ op, target: login }); }}>{copy[op]}</button>)}
        </li>)}</ul>
      </>}
      {(notice || busy) && <p role="status">{busy ? copy.busy : notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!view && !busy && <button className="button button-outline" onClick={() => window.location.reload()}>{copy.retry}</button>}
      <p className={styles.note}>{copy.note}</p>
    </section>
  </main>;
}
