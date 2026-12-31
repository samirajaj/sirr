// Manual signaling keeps host candidates and invitation data out of HTTP requests.
// WebRTC provides DTLS, SCTP, congestion control and ordered delivery.
export interface Signal {
  version: 1;
  id: string;
  ends: number;
  type: 'offer' | 'answer';
  sdp: string;
}

export function remaining(ends: number) {
  const started = performance.now();
  const budget = ends - Date.now();
  return () => Math.max(0, Math.min(ends - Date.now(), budget - (performance.now() - started)));
}

function localAddress(host: string) {
  if (/^[a-f0-9-]{16,64}\.local$/i.test(host)) return true;
  if (/^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):[a-f0-9:]{2,36}$/i.test(host)) return true;
  const bytes = host.split('.');
  if (bytes.length !== 4 || bytes.some(n => !/^(?:0|[1-9]\d{0,2})$/.test(n) || +n > 255)) return false;
  return bytes[0] === '10' || (bytes[0] === '192' && bytes[1] === '168') ||
    (bytes[0] === '172' && +bytes[1]! >= 16 && +bytes[1]! <= 31);
}

function localCandidate(line: string) {
  const parts = line.split(' ');
  return parts[1] === '1' && parts[2]?.toLowerCase() === 'udp' && localAddress(parts[4] ?? '') &&
    Number(parts[5]) >= 1024 && Number(parts[5]) <= 65535 && parts[6] === 'typ' && parts[7] === 'host';
}

export function parseSignal(value: string, type: Signal['type']): Signal {
  if (value.length > 12000 || !/^[\w-]+$/.test(value)) throw Error();
  const signal = JSON.parse(atob(value.replaceAll('-', '+').replaceAll('_', '/')));
  if (signal?.version !== 1 || signal.type !== type || typeof signal.id !== 'string' ||
      !/^[0-9a-f-]{36}$/.test(signal.id) || !Number.isSafeInteger(signal.ends) ||
      signal.ends <= Date.now() || signal.ends > Date.now() + 86_400_000 ||
      typeof signal.sdp !== 'string' || /[^\x20-\x7e\r\n]/.test(signal.sdp)) throw Error();
  const lines: string[] = signal.sdp.split('\r\n');
  const media = lines.filter(line => line.startsWith('m='));
  const candidates = lines.filter(line => line.startsWith('a=candidate:'));
  if (media.length !== 1 || !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0]!) ||
      !candidates.length || candidates.length > 12 || !candidates.every(localCandidate) ||
      lines.some(line => /[\r\n]/.test(line) || (/candidate:/i.test(line) && !line.startsWith('a=candidate:'))) ||
      !lines.some(line => /^a=fingerprint:sha-256 ([0-9a-f]{2}:){31}[0-9a-f]{2}$/i.test(line))) throw Error();
  return signal;
}

export async function makeSignal(pc: RTCPeerConnection, id: string, ends: number, type: Signal['type']) {
  await pc.setLocalDescription(type === 'offer' ? await pc.createOffer() : await pc.createAnswer());
  if (pc.iceGatheringState !== 'complete') await new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', changed);
      if (pc.iceGatheringState === 'complete') resolve(); else reject(Error());
    };
    const changed = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, 5500);
    pc.addEventListener('icegatheringstatechange', changed);
  });
  const sdp = pc.localDescription!.sdp.split('\r\n')
    .filter(line => !line.startsWith('a=candidate:') || localCandidate(line))
    .map(line => line.startsWith('c=IN ') ? 'c=IN IP4 0.0.0.0' : line)
    .join('\r\n');
  const value = btoa(JSON.stringify({ version: 1, id, type, ends, sdp }))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  parseSignal(value, type);
  return value;
}

export async function compare(offer: string, answer: string) {
  const input = new TextEncoder().encode(JSON.stringify(['sirr-direct-v1', offer, answer]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return Array.from(hash.slice(0, 16), n => n.toString(16).padStart(2, '0')).join('').toUpperCase().match(/.{4}/g)!.join(' ');
}
