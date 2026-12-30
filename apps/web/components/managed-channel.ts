import { rosterCode, type RoomDevice } from './room-channel';
import { voiceTransfer } from './voice-transfer';

type Frame = Uint8Array<ArrayBuffer>;
type Pin = Parameters<typeof rosterCode>[2];
export interface ManagedDevice extends RoomDevice {
  sealVoice(blob: Blob): Promise<{ object: Frame; envelope: Frame }>;
  openVoice(data: Frame, metadata: string): Promise<Blob>;
}
export type Pairing =
  | { stage: 'waiting' | 'create' }
  | { stage: 'compare'; roster: Pin[] }
  | { stage: 'join'; welcome: string }
  | { stage: 'live'; csrf: string; formats: string[] };
export type View = { stage: 'waiting' } | { stage: 'compare'; code: string } |
  { stage: 'live'; formats: string[]; voice: ReturnType<typeof voiceTransfer> };
type Item = { sequence: string; ciphertext: string; attachmentId: string | null };
export type Line = { sequence: string; mine: boolean; text?: string; recording?: Item };
type Call = (data: object) => Promise<Pairing>;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const encode = (data: Frame) => btoa(String.fromCharCode(...data))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const audio = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2'];

// Mounted exclusively by the disposable loopback account UI. Keep handshake,
// sends, history and on-demand voice operations on one device state queue.
export function connectManaged(room: string, admin: boolean, device: ManagedDevice, call: Call,
  update: (next: View) => void, append: (lines: Line[]) => void, failed: () => void) {
  const controller = new AbortController();
  const { signal } = controller;
  const path = '/api/v1/conversations/' + room + '/messages';
  const sent = new Map<string, string | null>();
  let queue = Promise.resolve();
  let timer: ReturnType<typeof setTimeout>;
  const deadline = setTimeout(stop, 300_000);
  let pin: Pin, roster: Pin[] = [];
  let comparing = false, confirmed = false, opened = false, sending = false;
  let token = '', last = 0n;

  function close() {
    clearTimeout(deadline);
    clearTimeout(timer);
    controller.abort();
    sent.clear();
    device.discard();
  }
  function stop() {
    if (!signal.aborted) { close(); failed(); }
  }
  function enqueue<T>(work: () => Promise<T>) {
    const task = queue.then(() => {
      signal.throwIfAborted();
      return work();
    });
    queue = task.then(() => {}, stop).finally(() => { if (signal.aborted) device.discard(); });
    return task;
  }
  function remember(frame: Frame, value: string | null) {
    signal.throwIfAborted();
    if (frame.length > 16_384 || sent.size >= 32) throw Error();
    sent.set(encode(frame), value);
  }
  async function history() {
    const pending: Item[] = [];
    let cursor = '';
    for (let page = 0; ; page++) {
      if (page >= 8) throw Error();
      const response = await fetch(path + cursor, { cache: 'no-store', signal, redirect: 'error' });
      if (!response.ok) throw Error();
      const { messages, next } = await response.json() as { messages: Item[]; next: string | null };
      const unseen = messages.filter(item => BigInt(item.sequence) > last);
      pending.push(...unseen);
      if (!next || unseen.length < messages.length) break;
      cursor = '?before=' + encodeURIComponent(next);
    }
    const lines: Line[] = [];
    for (const item of pending.reverse()) {
      signal.throwIfAborted();
      const { sequence, ciphertext } = item;
      if ((last && BigInt(sequence) !== last + 1n) || ciphertext.length > 21_846) throw Error();
      const own = sent.get(ciphertext);
      if (own !== undefined) {
        sent.delete(ciphertext);
        lines.push(own === null ? { sequence, mine: true } : { sequence, mine: true, text: own });
      } else if (item.attachmentId) {
        lines.push({ sequence, mine: false, recording: item });
      } else {
        const { message, identity } = await device.receive(decode(ciphertext));
        if (identity !== roster[admin ? 1 : 0]?.identity || !message.length || message.length > 4096) throw Error();
        lines.push({ sequence, mine: false, text: decoder.decode(message) });
      }
      last = BigInt(sequence);
    }
    if (lines.length && !signal.aborted) append(lines);
  }
  async function advance(state: Pairing) {
    signal.throwIfAborted();
    if (state.stage === 'compare') {
      if (roster.length || state.roster.length !== 2) throw Error();
      roster = state.roster;
      const code = await rosterCode(room, roster, pin, admin);
      signal.throwIfAborted();
      comparing = true;
      update({ stage: 'compare', code });
      const checkRoster = async () => {
        if (!comparing) return;
        const status = await call({ op: 'chat', action: 'poll' });
        if (status.stage !== 'compare' || status.roster.length !== 2 ||
            await rosterCode(room, status.roster, pin, admin) !== code) throw Error();
        if (comparing && !signal.aborted) timer = setTimeout(() => { void enqueue(checkRoster); }, 1500);
      };
      timer = setTimeout(() => { void enqueue(checkRoster); }, 1500);
      return;
    }
    if (state.stage === 'waiting') {
      timer = setTimeout(() => { void enqueue(async () => advance(await call({ op: 'chat', action: 'poll' }))); }, 400);
      return;
    }
    if (!confirmed) throw Error();
    if (!opened && state.stage === 'create' && admin) {
      const welcome = await device.create({ room, roster });
      signal.throwIfAborted();
      opened = true;
      return advance(await call({ op: 'chat', action: 'welcome', welcome }));
    }
    if (!opened && state.stage === 'join' && !admin) {
      await device.join({ room, roster, welcome: state.welcome });
      signal.throwIfAborted();
      opened = true;
      return advance(await call({ op: 'chat', action: 'opened' }));
    }
    if (state.stage !== 'live' || !opened || token) throw Error();
    clearTimeout(deadline);
    token = state.csrf;
    const voice = voiceTransfer(room, token, blob => enqueue(async () => {
      const prepared = await device.sealVoice(blob);
      remember(prepared.envelope, null);
      return prepared;
    }), (bytes, metadata) => enqueue(() => device.openVoice(bytes, metadata)), 1_000_000);
    const refresh = async () => {
      await history();
      if (!signal.aborted) timer = setTimeout(() => { void enqueue(refresh); }, 900);
    };
    await refresh();
    if (!signal.aborted) update({ stage: 'live', formats: state.formats, voice });
  }
  void enqueue(async () => {
    pin = { ...await device.init(crypto.randomUUID()), alias: '' };
    signal.throwIfAborted();
    const formats = audio.filter(type => document.createElement('audio').canPlayType(type));
    await advance(await call({ op: 'pair', target: { room, pin, formats } }));
  });
  return {
    close,
    confirm() {
      if (!comparing || signal.aborted) return;
      clearTimeout(timer);
      comparing = false;
      confirmed = true;
      update({ stage: 'waiting' });
      void enqueue(async () => advance(await call({ op: 'chat', action: 'confirm' })));
    },
    async send(value: string) {
      const data = encoder.encode(value);
      if (sending || !token || signal.aborted || !value.trim() || data.length > 4096) return false;
      sending = true;
      try {
        await enqueue(async () => {
          const body = await device.seal(data);
          remember(body, value);
          const id = crypto.randomUUID();
          const response = await fetch(path, { method: 'POST', body, signal, redirect: 'error', cache: 'no-store',
            headers: { 'Content-Type': 'application/octet-stream', 'X-Sirr-CSRF': token, 'Idempotency-Key': id } });
          if (!response.ok || (await response.json()).commandId !== id) throw Error();
          await history();
        });
        return true;
      } catch { return false; }
      finally { sending = false; }
    },
  };
}
