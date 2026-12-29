type Frame = Uint8Array<ArrayBuffer>;
type Prepared = { object: Frame; envelope: Frame };
type Pending = Prepared & { upload: string; command: string; attachment?: string };
type Playback = { audio: Blob } | { error: 'denied' | 'failed' | 'corrupt' };
const maximum = 5_000_000;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export async function readBounded(response: Response, signal: AbortSignal) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('INCOMPLETE');
  try {
    const header = response.headers.get('content-length');
    const length = header === null ? maximum : Number(header);
    if (!Number.isSafeInteger(length) || length < 1 || length > maximum) throw new Error('INVALID_SIZE');
    const bytes = new Uint8Array(length);
    let received = 0;
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > length - received) throw new Error('INVALID_SIZE');
      bytes.set(value, received);
      received += value.byteLength;
    }
    if (!received || (header !== null && received !== length)) throw new Error('INCOMPLETE');
    return bytes.subarray(0, received);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// Instantiate per verified device and conversation. Cryptographic state belongs
// to the caller. Keep the same envelope and command across ambiguous retries.
export function voiceTransfer(room: string, csrf: string,
  seal: (blob: Blob) => Promise<Prepared>, open: (bytes: Frame, metadata: string) => Promise<Blob>) {
  if (!uuid.test(room)) throw new Error('INVALID_SCOPE');
  const base = '/api/v1/conversations/' + room + '/';
  const pending = new WeakMap<Blob, Pending>();
  let loading = false;
  let sending = false;

  async function sendEncrypted(blob: Blob, signal: AbortSignal): Promise<'sent' | 'quota'> {
    if (sending) throw new Error('BUSY');
    sending = true;
    try {
      signal.throwIfAborted();
      let frame = pending.get(blob);
      if (!frame) {
        const prepared = await seal(blob);
        if (!prepared.object.length || prepared.object.length > maximum || !prepared.envelope.length ||
            prepared.envelope.length > 16_384) return 'quota';
        frame = { ...prepared, upload: crypto.randomUUID(), command: crypto.randomUUID() };
        pending.set(blob, frame);
        signal.addEventListener('abort', () => {
          const staged = pending.get(blob)?.attachment;
          pending.delete(blob);
          if (staged) void fetch(base + 'uploads/' + staged, {
            method: 'DELETE', headers: { 'X-Sirr-CSRF': csrf }, credentials: 'same-origin',
            redirect: 'error', keepalive: true,
          }).catch(() => {});
        }, { once: true });
      }
      const post = (path: string, body: Frame, id: string, headers: Record<string, string>) => fetch(base + path, {
        signal, body, method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Sirr-CSRF': csrf, 'Idempotency-Key': id, ...headers },
      });
      if (!frame.attachment) {
        const response = await post('uploads', frame.object, frame.upload, { 'X-Sirr-Bytes': String(frame.object.length) });
        const result = await response.json();
        if (response.status === 413 || result.code === 'QUOTA') return 'quota';
        if (!response.ok || !uuid.test(result.attachmentId)) throw new Error('UPLOAD_FAILED');
        frame.attachment = result.attachmentId;
      }
      const published = await post('messages', frame.envelope, frame.command, { 'X-Sirr-Upload': frame.attachment! });
      if (!published.ok || (await published.json()).commandId !== frame.command) {
        if (published.status === 404) delete frame.attachment;
        throw new Error('SEND_FAILED');
      }
      pending.delete(blob);
      return 'sent';
    } finally { sending = false; }
  }

  async function load(id: string, metadata: string, signal: AbortSignal): Promise<Playback> {
    if (loading) return { error: 'failed' };
    if (!uuid.test(id)) return { error: 'denied' };
    loading = true;
    try {
      const response = await fetch(base + 'attachments/' + id + '/content', {
        signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
      });
      if ([401, 403, 404].includes(response.status)) return { error: 'denied' };
      if (response.status !== 200) return { error: 'failed' };
      const data = await readBounded(response, signal);
      signal.throwIfAborted();
      try {
        const audio = await open(data, metadata);
        signal.throwIfAborted();
        return { audio };
      } catch (error) {
        return { error: error instanceof RangeError || signal.aborted ? 'failed' : 'corrupt' };
      }
    } catch { return { error: 'failed' }; }
    finally { loading = false; }
  }

  return { sendEncrypted, load };
}
