type Group = {
  seal(input: Uint8Array): Promise<Uint8Array<ArrayBuffer>>;
  open(frame: Uint8Array): Promise<Uint8Array>;
  discard(): void;
};

export function temporarySession(invitation: string, ticket: string, group: Group,
  display: (text: string) => void, ended: () => void) {
  const socket = new WebSocket('wss://' + location.host + '/api/v1/rooms/live', 'sirr.v1');
  socket.binaryType = 'arraybuffer';
  let active = false;
  let sending = false;
  let closed = false;
  let processing = Promise.resolve();
  let waiting = 0;
  let bytes = 0;
  const close = () => {
    if (closed) return;
    closed = true;
    active = false;
    socket.close();
    window.removeEventListener('pagehide', close);
    group.discard();
    ended();
  };
  window.addEventListener('pagehide', close, { once: true });
  socket.addEventListener('close', close);
  socket.addEventListener('error', close);
  const ready = new Promise<boolean>(resolve => {
    socket.addEventListener('open', () => {
      socket.send(invitation + '.' + ticket);
      ticket = invitation = '';
    }, { once: true });
    socket.addEventListener('close', () => resolve(false), { once: true });
    socket.addEventListener('message', ({ data }) => {
      if (closed) return;
      if (!active) {
        if (data !== 'joined') return close();
        active = true;
        resolve(true);
        return;
      }
      if (!(data instanceof ArrayBuffer) || data.byteLength > 16_384 ||
          waiting >= 32 || bytes + data.byteLength > 262_144) return close();
      waiting++;
      bytes += data.byteLength;
      processing = processing.then(async () => {
        if (closed) return;
        const plaintext = await group.open(new Uint8Array(data));
        if (plaintext.byteLength > 4096) return close();
        if (!closed) display(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
      }).catch(close).finally(() => { waiting--; bytes -= data.byteLength; });
    });
  });
  return {
    ready, close,
    async send(text: string) {
      if (!active || sending || !text || text.length > 4096 || socket.bufferedAmount > 0) return false;
      const input = new TextEncoder().encode(text);
      if (input.length > 4096) return false;
      sending = true;
      try {
        // Serialize local and remote state transitions on a single group.
        let sent = false;
        processing = processing.then(async () => {
          if (closed) return;
          const frame = await group.seal(input);
          if (closed || frame.length > 16_384 || socket.readyState !== WebSocket.OPEN) return close();
          socket.send(frame);
          sent = true;
        }).catch(close);
        await processing;
        return sent;
      } finally { sending = false; }
    },
  };
}
