import { compare, makeSignal, parseSignal, remaining } from './direct-signal';

type Peer = {
  id: string; number: number; pc: RTCPeerConnection; channel?: RTCDataChannel;
  approved: boolean; verified: boolean; connected: boolean; active: boolean;
  until: number; start: number; count: number;
};
export type LiveLine = { id: number; sender: number; text: string };
export type Snapshot = {
  me: number; count: number; seconds: number; lines: LiveLine[];
  pending?: { phase: 'preparing' | 'invite' | 'answer' | 'connecting' | 'check' | 'approved'; value: string } | undefined;
  error?: 'connection' | undefined;
  ended?: 'left' | 'expired' | 'connection';
};

export class DirectRoom {
  private peers = new Set<Peer>();
  private pending: Peer | undefined;
  private offer = '';
  private code = '';
  private next = 1;
  private serial = 0;
  private closing = false;
  private readonly timeLeft: () => number;
  private timer: ReturnType<typeof setInterval>;
  private state: Snapshot;

  constructor(private readonly host: boolean, private readonly ends: number,
    private readonly update: (view: Snapshot) => void) {
    this.timeLeft = remaining(ends);
    this.state = { me: host ? 0 : -1, count: host ? 1 : 0, lines: [], seconds: Math.ceil(this.timeLeft() / 1000) };
    this.timer = setInterval(() => {
      if (!this.live()) return;
      if (this.pending && this.pending.until < performance.now()) return this.drop(this.pending, true);
      this.publish({ seconds: Math.ceil(this.timeLeft() / 1000) });
    }, 1000);
    this.publish({});
  }

  private live() {
    if (!this.closing && this.timeLeft() <= 0) this.end('expired');
    return !this.closing;
  }

  private publish(changes: Partial<Snapshot>) {
    if (this.closing) return;
    this.state = { ...this.state, ...changes };
    this.update(this.state);
  }

  private attach(id: string) {
    const pc = new RTCPeerConnection({ iceServers: [] });
    const peer: Peer = { id, pc, number: this.host ? this.next++ : 0, approved: false, verified: false,
      active: false, connected: false, until: performance.now() + 180_000, start: 0, count: 0 };
    this.pending = peer;
    this.peers.add(peer);
    this.publish({ pending: { phase: 'preparing', value: '' }, error: undefined });
    pc.onconnectionstatechange = () => {
      if (['closed','failed','disconnected'].includes(pc.connectionState)) this.drop(peer, true);
    };
    const connect = (channel: RTCDataChannel) => {
      if (peer.channel || channel.label !== 'sirr-text' || !this.peers.has(peer)) {
        channel.close(); this.drop(peer, true); return;
      }
      peer.channel = channel;
      channel.onclose = () => this.drop(peer);
      channel.onerror = () => this.drop(peer, true);
      channel.onmessage = event => this.receive(peer, event.data);
      channel.onopen = () => { peer.connected = true; this.check(peer); };
      if (channel.readyState === 'open') { peer.connected = true; this.check(peer); }
    };
    if (this.host) connect(pc.createDataChannel('sirr-text'));
    else pc.ondatachannel = event => connect(event.channel);
    return peer;
  }

  async invite() {
    if (!this.live() || !this.host || this.pending || this.peers.size >= 7) return;
    const peer = this.attach(crypto.randomUUID());
    try {
      const offer = await makeSignal(peer.pc, peer.id, this.ends, 'offer');
      if (peer !== this.pending || !this.live()) return;
      this.offer = offer;
      this.publish({ pending: { phase: 'invite', value: offer } });
    } catch { this.drop(peer, true); }
  }

  async join(value: string) {
    if (!this.live() || this.host || this.pending || this.peers.size) return;
    const offer = parseSignal(value, 'offer');
    const peer = this.attach(offer.id);
    try {
      await peer.pc.setRemoteDescription(offer);
      const answer = await makeSignal(peer.pc, peer.id, offer.ends, 'answer');
      const code = await compare(value, answer);
      if (peer !== this.pending || !this.live()) return;
      this.code = code;
      this.publish({ pending: { phase: 'answer', value: answer } });
      this.check(peer);
    } catch { this.drop(peer, true); }
  }

  async accept(value: string) {
    const peer = this.pending;
    if (!this.live() || !this.host || !peer || this.state.pending?.phase !== 'invite') return;
    const response = parseSignal(value, 'answer');
    if (response.id !== peer.id || response.ends !== this.ends) throw Error();
    this.publish({ pending: { phase: 'connecting', value: '' } });
    try {
      const code = await compare(this.offer, value);
      if (peer !== this.pending || !this.live()) return;
      this.code = code;
      await peer.pc.setRemoteDescription(response);
      this.check(peer);
    } catch { this.drop(peer, true); }
  }

  private check(peer: Peer) {
    if (!this.live() || this.pending !== peer || !this.code || !peer.connected || peer.approved) return;
    this.publish({ pending: { phase: 'check', value: this.code } });
  }

  approve() {
    const peer = this.pending;
    if (!this.live() || !peer || this.state.pending?.phase !== 'check') return;
    if (!this.write(peer, { kind: 'ok' })) return;
    peer.approved = true;
    this.publish({ pending: { phase: 'approved', value: '' } });
    this.activate(peer);
  }

  private activate(peer: Peer) {
    if (this.pending !== peer || !peer.approved || !peer.verified) return;
    peer.active = true;
    this.pending = undefined;
    this.offer = this.code = '';
    this.publish({ pending: undefined });
    if (this.host) this.roster();
  }

  private roster() {
    const active = [...this.peers].filter(peer => peer.active);
    const count = active.length + 1;
    this.publish({ count });
    for (const peer of active) this.write(peer, { kind: 'roster', me: peer.number, count });
  }

  private write(peer: Peer, message: object) {
    const channel = peer.channel;
    if (!this.live()) return false;
    try {
      if (!channel || channel.readyState !== 'open' || channel.bufferedAmount > 64 * 1024) throw Error();
      channel.send(JSON.stringify(message));
      return true;
    } catch { this.drop(peer, true); return false; }
  }

  private receive(peer: Peer, data: unknown) {
    if (!this.live() || !this.peers.has(peer)) return;
    if (performance.now() - peer.start >= 10000) { peer.start = performance.now(); peer.count = 0; }
    if (++peer.count > (this.host ? 32 : 240) || typeof data !== 'string' || data.length > 7000) return this.drop(peer, true);
    try {
      const frame = JSON.parse(data);
      if (frame.kind === 'ok' && this.pending === peer && !peer.verified) {
        peer.verified = true;
        this.activate(peer);
        return;
      }
      if (!peer.active) throw Error();
      if (!this.host && frame.kind === 'roster' && Number.isSafeInteger(frame.me) && frame.me > 0 &&
          Number.isInteger(frame.count) && frame.count >= 2 && frame.count <= 8) {
        this.publish({ me: frame.me, count: frame.count });
        return;
      }
      if (frame.kind !== 'text' || typeof frame.text !== 'string' || !frame.text.trim() || frame.text.length > 1024) throw Error();
      const sender = this.host ? peer.number : frame.sender;
      if (!Number.isSafeInteger(sender) || sender < 0) throw Error();
      this.display(sender, frame.text);
    } catch { this.drop(peer, true); }
  }

  private display(sender: number, text: string) {
    if (this.host) {
      for (const peer of this.peers) {
        if (peer.active) this.write(peer, { kind: 'text', sender, text });
      }
    }
    this.publish({ lines: [...this.state.lines.slice(-99), { id: ++this.serial, sender, text }] });
  }

  send(text: string) {
    if (!this.live() || this.state.count < 2 || !text.trim() || text.length > 1024) return false;
    if (this.host) this.display(0, text);
    else {
      const peer = [...this.peers][0];
      if (!peer?.active || !this.write(peer, { kind: 'text', text })) return false;
    }
    return true;
  }

  cancel() { if (this.pending) this.drop(this.pending); }

  private drop(peer: Peer, failed = false) {
    if (!this.peers.delete(peer)) return;
    peer.pc.close();
    if (!this.host) return this.end(failed ? 'connection' : 'left');
    if (this.pending === peer) {
      this.pending = undefined;
      this.offer = this.code = '';
      this.publish({ pending: undefined });
    }
    if (failed) this.publish({ error: 'connection' });
    if (peer.active) this.roster();
  }

  end(reason: Snapshot['ended'] = 'left') {
    if (this.closing) return;
    this.closing = true;
    clearInterval(this.timer);
    this.offer = this.code = '';
    this.pending = undefined;
    const peers = [...this.peers];
    this.peers.clear();
    for (const peer of peers) peer.pc.close();
    this.state = { me: -1, count: 0, lines: [], seconds: 0, ended: reason };
    this.update(this.state);
  }
}
