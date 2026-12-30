type Credential = { identity: string; key: string; package: string };
type Pin = Credential & { alias: string };
type Group = { room: string; roster: Pin[] };
export interface RoomDevice {
  init(identity: string): Promise<Credential>;
  create(group: Group): Promise<string>;
  join(group: Group & { welcome: string }): Promise<void>;
  seal(text: Uint8Array): Promise<Uint8Array<ArrayBuffer>>;
  receive(frame: Uint8Array): Promise<{ identity: string; message: Uint8Array }>;
  discard(): void;
}
export type Access = { invitation: string; owner?: string; alias: string };
export type LobbyView =
  | { phase: 'connecting' | 'closed' | 'opening' }
  | { phase: 'waiting'; requests: { id: string; alias: string }[]; count: number; revision: number }
  | { phase: 'compare'; code: string; count: number; aliases: string[]; self: number }
  | { phase: 'live'; count: number };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function rosterCode(room: string, roster: Pin[], self: Pin, host: boolean) {
  if (!Array.isArray(roster) || roster.length < 2 || roster.length > 8) throw Error();
  const canonical = roster.map(p => {
    if (![p.identity, p.key, p.package, p.alias].every(value => typeof value === 'string') ||
        !p.key || !p.identity || !p.package || p.alias.length > 32 || /[\p{Cf}\p{Cc}]/u.test(p.alias)) throw Error();
    return [p.identity, p.key, p.package, p.alias];
  });
  for (const i of [0, 1, 2]) if (new Set(canonical.map(pin => pin[i])).size !== roster.length) throw Error();
  const index = roster.findIndex(p => p.identity === self.identity && p.key === self.key &&
    p.package === self.package && p.alias === self.alias);
  if (index < 0 || (index === 0) !== host) throw Error();
  const input = JSON.stringify(['sirr.lobby.v1', room, canonical]);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(input)));
  return Array.from(digest.subarray(0, 16), n => n.toString(16).padStart(2, '0')).join('')
    .toUpperCase().match(/.{4}/g)!.join(' ');
}

export function connectRoom(access: Access, device: RoomDevice, update: (view: LobbyView) => void,
  append: (value: string, sender: number, alias: string) => void, expires: (deadline: number) => void) {
  const [room, invitation] = access.invitation.split('.');
  if (!room || !invitation) throw Error();
  const host = !!access.owner;
  const socket = new WebSocket('wss://' + location.host + '/api/v1/rooms/live', 'sirr.lobby.v1');
  socket.binaryType = 'arraybuffer';
  let closed = false, sending = false, confirmed = false, opened = false, entered = false;
  let view: LobbyView = { phase: 'connecting' };
  let roster: Pin[] = [];
  let pin: Pin | undefined;
  let queue = Promise.resolve(), waiting = 0, bytes = 0;
  const timeout = setTimeout(close, 12_000);
  function show(next: LobbyView) {
    if (!closed) update(view = next);
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    window.removeEventListener('pagehide', close);
    socket.close();
    device.discard();
    pin = undefined;
    roster = [];
    access = { invitation: '', alias: '' };
    update({ phase: 'closed' });
  }
  window.addEventListener('pagehide', close, { once: true });
  socket.onclose = socket.onerror = close;
  function post(op: string, extra: object = {}) {
    if (closed) return;
    try { socket.send(JSON.stringify({ op, ...extra })); } catch { close(); }
  }
  socket.onopen = () => {
    if (socket.protocol !== 'sirr.lobby.v1' || closed) return close();
    queue = device.init(crypto.randomUUID()).then(publicKey => {
      if (closed) return device.discard();
      pin = { ...publicKey, alias: access.alias };
      post('enter', { room, invitation, owner: access.owner, ...pin });
    }).catch(close);
  };
  async function receive(data: string | ArrayBuffer) {
    if (closed || !pin) return close();
    if (data instanceof ArrayBuffer) {
      if (view.phase !== 'live' || !data.byteLength || data.byteLength > 16_384) return close();
      const { identity, message } = await device.receive(new Uint8Array(data));
      const sender = roster.findIndex(p => p.identity === identity);
      if (closed || sender < 0 || !message.length || message.length > 4096) return close();
      return append(decoder.decode(message), sender, roster[sender]!.alias);
    }
    const event = JSON.parse(data);
    if (!entered && event.op === 'entered' && Number.isFinite(event.deadline)) {
      entered = true;
      clearTimeout(timeout);
      return expires(event.deadline);
    }
    if (!entered) return close();
    if (event.op === 'waiting' && ['connecting', 'waiting'].includes(view.phase)) {
      return show({ phase: 'waiting', count: event.count, revision: event.revision, requests: event.requests });
    }
    if (event.op === 'compare' && view.phase === 'waiting') {
      roster = event.roster;
      const code = await rosterCode(room!, roster, pin, host);
      return show({ phase: 'compare', code, count: roster.length, aliases: roster.map(p => p.alias),
        self: roster.findIndex(p => p.identity === pin?.identity) });
    }
    if (view.phase !== 'opening' || !confirmed) return close();
    if (event.op === 'create' && host && !opened) {
      const welcome = await device.create({ room: room!, roster });
      if (closed) return device.discard();
      opened = true;
      return post('welcome', { welcome });
    }
    if (event.op === 'welcome' && !host && !opened) {
      await device.join({ room: room!, roster, welcome: event.welcome });
      if (closed) return device.discard();
      opened = true;
      return post('opened');
    }
    if (event.op === 'live' && opened) return show({ phase: 'live', count: roster.length });
    close();
  }
  socket.onmessage = ({ data }) => {
    const size = typeof data === 'string' ? encoder.encode(data).length : data.byteLength;
    if (closed || !size || size > 40_960 || ++waiting > 32 || (bytes += size) > 262_144) return close();
    queue = queue.then(() => receive(data)).catch(close).finally(() => { bytes -= size; waiting--; });
  };
  return {
    close,
    select(revision: number, id?: string) {
      if (host && view.phase === 'waiting' && view.revision === revision) post(id ? 'reject' : 'lock', { revision, id });
    },
    confirm() {
      if (closed || view.phase !== 'compare') return;
      confirmed = true;
      show({ phase: 'opening' });
      post('confirm');
    },
    async send(value: string) {
      if (closed || view.phase !== 'live' || sending || !value.trim() || value.length > 4096) return false;
      const plaintext = encoder.encode(value);
      if (plaintext.length > 4096 || socket.bufferedAmount) return false;
      sending = true;
      let sent = false;
      queue = queue.then(async () => {
        if (closed) return;
        const frame = await device.seal(plaintext);
        if (closed || !frame.length || frame.length > 16_384 || socket.readyState !== WebSocket.OPEN) return close();
        socket.send(frame);
        sent = true;
        append(value, -1, '');
      }).catch(close);
      await queue;
      sending = false;
      return sent;
    },
  };
}
