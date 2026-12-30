const deny = () => { throw Error('DENIED'); };
const supported = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2'];
function field(value, max) {
  if (typeof value !== 'string' || value.length > max || !/^[A-Za-z0-9+/]+={0,2}$/.test(value) ||
      Buffer.from(value, 'base64').toString('base64') !== value) deny();
  return value;
}

// A pending pair is immutable once both slots are taken. Leaving invalidates
// the whole exchange, including the other browser's messaging cookie.
export function pairing(db, managed) {
  const groups = new Map();
  function current(group) {
    const now = performance.now();
    return group && groups.get(group.room) === group && now < group.until &&
      group.peers.every(({ session }) => now < Math.min(session.idle, session.until));
  }
  const valid = group => { if (!current(group)) deny(); };
  async function close(group) {
    if (!group || groups.get(group.room) !== group) return;
    groups.delete(group.room);
    for (const peer of group.peers) {
      delete peer.session.group;
      if (peer.handle) managed.revoke(peer.handle);
    }
    if (group.live) await db.revoke(group.peers.map(peer => peer.device));
  }
  async function sweep(account) {
    for (const group of groups.values()) {
      if (!current(group) || group.peers.some(peer => peer.actor.id === account)) await close(group);
    }
  }
  async function join(session, target) {
    if (!session.actor || session.actor.temporary || !target?.pin) deny();
    const { room, pin, formats } = target;
    if (session.group || !Array.isArray(formats) || formats.length > supported.length) deny();
    const actor = session.actor;
    const { accounts } = await db.list(actor);
    if (!accounts.some(row => row.room === room && row.enabled) || session.group ||
        performance.now() >= Math.min(session.idle, session.until)) deny();
    const group = groups.get(room) ?? { room, peers: [], until: performance.now() + 300_000 };
    if (groups.has(room)) valid(group);
    if (group.peers.some(p => p.actor.admin === actor.admin || p.pin.identity === pin.identity ||
        p.pin.key === pin.key || p.pin.package === pin.package)) deny();
    const identity = field(pin.identity, 64);
    const device = Buffer.from(identity, 'base64').toString('utf8');
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(device)) deny();
    const peer = { session, actor, device, formats: supported.filter(f => formats.includes(f)),
      pin: { identity, key: field(pin.key, 128), package: field(pin.package, 2048), alias: '' } };
    if (actor.admin) group.peers.unshift(peer);
    else group.peers.push(peer);
    groups.set(room, group);
    session.group = group;
    return { chat: { stage: 'waiting' } };
  }
  async function step(session, { action, welcome }) {
    const group = session.group;
    valid(group);
    const peers = group.peers;
    const self = peers.find(p => p.session === session);
    const other = peers.find(p => p !== self);
    if (!self || (group.live && action !== 'poll')) deny();
    if (!other) {
      if (action !== 'poll') deny();
      return { chat: { stage: 'waiting' } };
    }
    const admin = self.actor.admin;
    if (action === 'confirm' && !self.confirmed && self.presented) {
      self.confirmed = true;
    } else if (action === 'welcome' && admin && self.confirmed && other.confirmed && !group.welcome) {
      group.welcome = field(welcome, 24_576);
    } else if (action === 'opened' && !admin && group.welcome && !group.live) {
      await db.enroll(group.room, peers, () => valid(group));
      try { valid(group); } catch (error) {
        await db.revoke(peers.map(peer => peer.device));
        throw error;
      }
      group.live = true;
      group.until = performance.now() + 900_000;
      delete group.welcome;
    } else if (action !== 'poll') deny();
    if (group.live) {
      if (self.handle) deny();
      try { await db.checkDevices(group.room, peers); }
      catch (error) { await close(group); throw error; }
      valid(group);
      const { id, generation } = self.actor;
      const { csrf, cookie } = managed.issue({ accountId: id, generation: BigInt(generation), deviceId: self.device });
      self.handle = managed.handle(cookie);
      return { cookie, chat: { stage: 'live', csrf, formats: other.formats } };
    }
    if (!self.confirmed) {
      self.presented = true;
      return { chat: { stage: 'compare', roster: peers.map(p => p.pin) } };
    }
    if (admin && other.confirmed && !group.welcome) return { chat: { stage: 'create' } };
    if (!admin && group.welcome) return { chat: { stage: 'join', welcome: group.welcome } };
    return { chat: { stage: 'waiting' } };
  }
  return { join, step, sweep, leave: session => close(session?.group) };
}
