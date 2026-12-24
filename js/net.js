// TEKA! — transport. Public MQTT brokers relay messages (works on any
// Wi-Fi or mobile data, no server to run). Every private message between the
// host device and a player is end-to-end encrypted (ECDH P-256 + AES-GCM), so
// nobody listening on the broker can read the secret word.
/* global mqtt */

export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt', // port 443: gets through networks that block odd ports
  'wss://broker-cn.emqx.io:8084/mqtt', // spare: alive on 2026-12-24 when mosquitto and eclipse were both down
];
const PREFIX = 'teka-lukis-v1';

const CLIENT_TAG = 'tk_';

const te = new TextEncoder();
const td = new TextDecoder();

export function b64(bytes) {
  const u = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

// ---------- crypto ----------
export async function genKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  return {
    pub: await crypto.subtle.exportKey('jwk', kp.publicKey),
    priv: await crypto.subtle.exportKey('jwk', kp.privateKey),
  };
}
const importPriv = (jwk) => crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
const importPub = (jwk) => crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);

export async function deriveKey(privJwk, pubJwk) {
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: await importPub(pubJwk) },
    await importPriv(privJwk),
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}
export async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}
export async function unseal(key, { iv, ct }) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
  return JSON.parse(td.decode(pt));
}

// ---------- MQTT bus ----------
// Everyone stays connected to EVERY broker they can reach, so one broker dying mid-game changes
// nothing; copies of the same message arriving from several brokers are dropped. The host also
// bridges them:
// everything the host sends goes out on every broker, and player-to-player topics (photos etc.)
// are copied across, so a player whose network only reaches one broker still finds the table
// and sees everyone. Indexes in BROKERS must never change order (they go into invite links and
// saved games), so new brokers are only ever appended.
const RELAY = /\/(av\/[^/]+|ink|inkq)$/; // player-to-player topics the host copies between brokers
// Drawing is many small messages, so the host waits a moment and copies only to brokers that did not get it.
const LAZY = /\/(ink|inkq)$/;
// Photos are heavy: players send and receive them on their main broker only, and the host copies
// a photo to the other brokers only when it is new. (Sending every photo on every broker to every
// phone flooded the public brokers when several people changed photos at once.)
const HEAVY = /\/av\/(\+|[^/]+)$/;
// Only the host sends these, so one arriving proves that the line really reaches the host.
const FROM_HOST = /\/(hb|meta|fx|dn\/[^/]+)$/;

// A relay we could not reach is tried again soon, then less and less often (a dead one must not keep the phone busy).
const retryIn = (n) => Math.min(30000, 2000 * 2 ** n);

function openClient(idx, timeoutMs) {
  // Relays sometimes leave one connection hanging, so after 1.8 s a second try runs beside the first; the faster one is kept.
  return new Promise((resolve, reject) => {
    const tries = [];
    let done = false, last;
    const drop = (c) => { try { c.end(true); } catch (_) {} };
    const finish = (c, e) => {
      if (done) return;
      done = true; clearTimeout(timer); clearTimeout(second);
      for (const t of tries) if (t !== c) drop(t);
      if (c) resolve(c); else reject(e || new Error('timeout'));
    };
    const start = () => {
      const c = mqtt.connect(BROKERS[idx], {
        clientId: CLIENT_TAG + Math.random().toString(36).slice(2, 12),
        clean: true, connectTimeout: timeoutMs, reconnectPeriod: 2000, keepalive: 20,
        protocolVersion: 4,
      });
      tries.push(c); c.failed = false;
      c.once('connect', () => finish(c));
      c.on('error', (e) => { if (done) return; last = e; c.failed = true; drop(c); if (tries.every((t) => t.failed)) finish(null, last); });
    };
    const timer = setTimeout(() => finish(null, last), timeoutMs + 500);
    const second = setTimeout(start, 1800);
    start();
  });
}

export class Bus {
  constructor(code) {
    this.code = code;
    this.client = null;      // first broker (players: the only one)
    this.clients = new Map(); // idx -> mqtt client
    this.handlers = [];
    this.subs = new Set();    // full topics, replayed on brokers that connect later
    this.retained = new Map(); // full topic -> payload, replayed on brokers that connect later
    this.seen = new Map();    // topic\npayload -> { idx, t }: drops copies echoed back by other brokers
    this.brokerIdx = -1;
    this.bridge = false;      // host: copy player-to-player topics between brokers
    this.multi = false;       // connected (or connecting) to several brokers
    this.closed = false;
    this.heard = new Map();   // idx -> when this line last brought us anything
    this.up = new Map();      // idx -> when this line last (re)connected
    this.live = new Map();    // idx -> when the host was last heard live on this line (gone when the line drops)
    this.deaf = new Map();    // idx -> how many times in a row we re-dialled it without hearing the host
    this.status = null;
    this.onStatus = () => {};
    this.onLine = () => {};
  }
  topic(sub) { return `${PREFIX}/${this.code}/${sub}`; }

  emitStatus() {
    const s = [...this.clients.values()].some((c) => c.connected) ? 'online' : 'reconnecting';
    if (s !== this.status) { this.status = s; this.onStatus(s); }
  }

  adopt(c, idx) {
    if (this.closed) { try { c.end(true); } catch (_) {} return idx; }
    this.clients.set(idx, c); this.heard.set(idx, Date.now());
    const opened = () => {
      this.heard.set(idx, Date.now()); this.up.set(idx, Date.now()); this.live.delete(idx);
      if (this.multi && !this.bridge) setTimeout(() => { if (!this.closed && !this.live.has(idx)) this.ask('meta'); }, 700); // make the host speak on it
    };
    c.on('connect', opened); c.on('close', () => this.live.delete(idx)); opened();
    if (!this.client) { this.client = c; this.brokerIdx = idx; }
    c.on('message', (t, payload, pkt) => this.onMessage(idx, t, payload, pkt));
    for (const ev of ['reconnect', 'offline', 'close', 'connect']) c.on(ev, () => this.emitStatus());
    const main = c === this.client;
    for (const t of this.subs) if (main || this.bridge || !HEAVY.test(t)) c.subscribe(t, { qos: 1 });
    for (const [t, p] of this.retained) if (main || this.bridge || !HEAVY.test(t)) c.publish(t, p, { qos: 1, retain: true });
    this.emitStatus();
    if (!main) this.onLine(); // one more relay is up
    return idx;
  }

  async connectTo(idx, timeoutMs = 7000) {
    return this.adopt(await openClient(idx, timeoutMs), idx);
  }

  // Race every broker; keep the first that connects (players).
  connectAny(preferred = 0, timeoutMs = 8000) {
    const order = [preferred, ...BROKERS.map((_, i) => i).filter((i) => i !== preferred)];
    return new Promise((resolve, reject) => {
      let won = false, failed = 0, last;
      for (const idx of order) {
        openClient(idx, timeoutMs).then((c) => {
          if (won) { try { c.end(true); } catch (_) {} return; }
          won = true; resolve(this.adopt(c, idx));
        }, (e) => {
          last = e;
          if (++failed === order.length && !won) reject(last || new Error('No broker reachable'));
        });
      }
    });
  }

  // Host: connect to EVERY broker. Resolves as soon as one is up; the rest join in the
  // background and brokers that failed are retried (see retryIn).
  connectAll(preferred = 0, timeoutMs = 12000) {
    this.bridge = true; this.multi = true;
    const order = [preferred, ...BROKERS.map((_, i) => i).filter((i) => i !== preferred)];
    this.answerAsks(); this.watch(true);
    this.subscribeRaw(this.topic('av/+')); 
    return new Promise((resolve, reject) => {
      let first = false, last;
      const giveUp = setTimeout(() => { if (!first) { this.closed = true; reject(last || new Error('No broker reachable')); } }, 25000);
      const tryOne = (idx, n = 0) => {
        if (this.closed || this.clients.has(idx)) return;
        openClient(idx, timeoutMs).then((c) => {
          this.adopt(c, idx);
          if (!first) { first = true; clearTimeout(giveUp); resolve(idx); }
        }, (e) => {
          last = e;
          if (!this.closed) setTimeout(() => tryOne(idx, n + 1), first ? retryIn(n) : 1500); // no line at all yet: keep trying
        });
      };
      for (const idx of order) tryOne(idx);
    });
  }

  // Some relays forget "retained" messages (emqx did on 2026-12-24), so the host also answers live:
  // "ask" with q 'meta' = is this room open?, q 'av' = send everyone's photos again.
  answerAsks() {
    const last = {};
    this.subscribe('ask', (d) => {
      const q = d && (d.q === 'meta' || d.q === 'av') ? d.q : null;
      if (!q || Date.now() - (last[q] || 0) < (q === 'av' ? 2500 : 300)) return;
      last[q] = Date.now();
      const head = this.topic(q === 'av' ? 'av/' : 'meta');
      for (const [t, p] of this.retained) if (t.startsWith(head)) for (const c of this.clients.values()) c.publish(t, p, { qos: 1, retain: true });
    });
  }
  // Heartbeat: the host beats on every line. A line that looks connected but brings nothing for 30 s
  // is cut, and mqtt.js opens a fresh one by itself.
  watch(host) {
    if (this.beat || this.closed) return;
    this.subscribeRaw(this.topic('hb'));
    let n = 0;
    this.beat = setInterval(() => {
      if (host && ++n % 2 === 0) this.publish('hb', { at: Date.now() }, { qos: 0 });
      const now = Date.now();
      for (const [i, c] of this.clients) if (c.connected && (now - (this.heard.get(i) || 0) > 30000 || (!host && this.isDeaf(i, now)))) this.recut(i, c);
    }, host ? 5000 : 2000);
  }
  // Some relays accept a line and then never deliver on it (half of emqx's did on 2026-12-25). Players notice
  // that the host is missing on that line and dial again, which usually lands on a working part of the relay.
  isDeaf(i, now) {
    const at = this.live.get(i);
    if (at) {
      this.deaf.delete(i);
      return now - at > 14000 && [...this.live.values()].some((t) => now - t < 5000); // the others still hear the host
    }
    const n = this.deaf.get(i) || 0;
    if (now - (this.up.get(i) || now) < (n < 8 ? 5000 : 30000)) return false;
    this.deaf.set(i, n + 1);
    return true;
  }
  recut(i, c) { this.heard.set(i, Date.now()); try { c.stream.destroy(); } catch (_) {} }
  // Nobody answers: open the lines again, first those where the host was never heard. A line that just opened gets its chance.
  renew() {
    const on = [...this.clients].filter(([i, c]) => c.connected && Date.now() - (this.up.get(i) || 0) > 4000), mute = on.filter(([i]) => !this.live.has(i));
    for (const [i, c] of mute.length ? mute : on) this.recut(i, c);
  }

  ask(q) { this.publish('ask', { q, at: Date.now(), r: Math.random() }, { qos: 0 }); }

  // Player: after finding the table on one broker, also connect to all the others in the
  // background (retrying, see retryIn), so the game survives that broker going down.
  joinRest(timeoutMs = 12000) {
    this.multi = true; this.watch(false);
    const tryOne = (idx, n = 0) => {
      if (this.closed || this.clients.has(idx)) return;
      openClient(idx, timeoutMs).then((c) => this.adopt(c, idx), () => { if (!this.closed) setTimeout(() => tryOne(idx, n + 1), retryIn(n)); });
    };
    BROKERS.forEach((_, i) => tryOne(i));
  }

  onMessage(idx, t, payload, pkt) {
    this.heard.set(idx, Date.now());
    const live = !(pkt && pkt.retain); // false = an old copy the relay had stored
    if (live && FROM_HOST.test(t)) this.live.set(idx, Date.now());
    const str = payload && payload.length ? td.decode(payload) : '';
    if (this.multi) {
      const key = t + '\n' + str, now = Date.now(), s = this.seen.get(key);
      if (s && s.from) s.from.add(idx);
      // Our own copy coming back from another broker. A sealed message has a one-time iv, so the very same one
      // again is always a repeat, even from the same broker or from one that lags far behind: remember it longer.
      const sealed = str.includes('"iv"'), keep = sealed ? 60000 : 8000;
      if (s && now - s.t < keep && (sealed || s.idx !== idx)) return;
      const from = new Set([idx]);
      this.seen.set(key, { idx, t: now, keep, from });
      if (this.seen.size > 400) for (const [k, v] of this.seen) if (now - v.t > (v.keep || 60000)) this.seen.delete(k);
      if (this.bridge && RELAY.test(t)) {
        const retain = !!(pkt && pkt.retain) || HEAVY.test(t); // photos are always retained (brokers clear the flag on live delivery)
        let copy = true;
        if (retain) {
          copy = str ? this.retained.get(t) !== str : this.retained.has(t); // only copy a photo that changed
          if (str) this.retained.set(t, str); else this.retained.delete(t);
        }
        if (LAZY.test(t)) setTimeout(() => { if (!this.closed) for (const [i, c] of this.clients) if (!from.has(i)) c.publish(t, str, { qos: 0 }); }, 300);
        else if (copy) for (const [i, c] of this.clients) if (i !== idx) c.publish(t, str, { qos: retain ? 1 : 0, retain });
      }
    }
    this.dispatch(t, str, live);
  }

  dispatch(t, str, live = true) {
    let data = null;
    if (str) { try { data = JSON.parse(str); } catch (_) { return; } }
    for (const h of this.handlers) {
      const m = h.re.exec(t);
      if (m) h.fn(data, m[1], t, live);
    }
  }

  // the clients a topic goes through: everything for the host; photos only on a player's main broker
  via(full) {
    if (this.bridge || !HEAVY.test(full) || !this.client) return [...this.clients.values()];
    return [this.client];
  }

  subscribeRaw(full) {
    this.subs.add(full);
    const acks = this.via(full).map((c) => new Promise((res) => {
      const tm = setTimeout(res, 4000);
      try { c.subscribe(full, { qos: 1 }, () => { clearTimeout(tm); res(); }); } catch (_) { clearTimeout(tm); res(); }
    }));
    // Never hangs: if a broker drops before acknowledging we carry on (mqtt.js re-subscribes on reconnect).
    return acks.length ? Promise.race(acks) : Promise.resolve();
  }

  // sub may end with '+' wildcard; handler gets (data, wildcardValue)
  subscribe(sub, fn) {
    const full = this.topic(sub);
    const re = new RegExp('^' + full.replace(/[.*?^${}()|[\]\\]/g, '\\$&').replace('\\+', '([^/]+)').replace('+', '([^/]+)') + '$');
    this.handlers.push({ re, fn });
    return this.subscribeRaw(full);
  }

  publish(sub, obj, { retain = false, qos = 1 } = {}) {
    if (!this.clients.size) return;
    const t = this.topic(sub);
    const payload = obj == null ? '' : JSON.stringify(obj);
    if (retain) { if (payload) this.retained.set(t, payload); else this.retained.delete(t); }
    if (HEAVY.test(t) && retain && this.lastSent === t + '\n' + payload) return; // same photo again: nothing to send
    if (HEAVY.test(t)) this.lastSent = t + '\n' + payload;
    for (const c of this.via(t)) c.publish(t, payload, { qos, retain });
    if (this.multi) { // deliver our own copy once, drop the echoes from every broker
      this.seen.set(t + '\n' + payload, { idx: -1, t: Date.now() });
      setTimeout(() => this.dispatch(t, payload), 0);
    }
  }

  close() {
    this.closed = true; clearInterval(this.beat);
    for (const c of this.clients.values()) { try { c.end(true); } catch (_) {} }
    this.clients.clear(); this.client = null;
  }
}

// Find which broker a lobby lives on: listen for its retained "meta" message and keep asking the host.
// All brokers are searched at once; the first one holding the lobby wins. A broker that hangs, drops us or
// stays silent is tried again on a new line until the time is up; the new line opens beside the silent one, so a
// slow line still gets its chance. A stored "meta" only proves the relay remembers the room, so for a moment we
// prefer a line on which the host itself answers.
// `wanted` turning false (the player pressed Cancel) stops the search at once, so it can't slow the next one down.
export function findLobby(code, preferred = null, waitMs = 24000, wanted = () => true) {
  const order = preferred != null && BROKERS[preferred] ? [preferred, ...BROKERS.map((_, i) => i).filter((i) => i !== preferred)] : BROKERS.map((_, i) => i);
  const until = Date.now() + waitMs;
  return new Promise((resolve) => {
    let over = false;
    const live = new Set();
    const finish = (r) => {
      if (over) return;
      over = true; clearTimeout(timer); clearInterval(poll);
      for (const b of live) if (!r || b !== r.bus) b.close();
      if (r) {
        r.bus.joinRest();
        for (const ms of [1500, 6000]) setTimeout(() => { if (!r.bus.closed) r.bus.ask('av'); }, ms);
      }
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), waitMs);
    const poll = setInterval(() => { if (!wanted()) finish(null); }, 200);
    const search = (idx) => {
      if (over || Date.now() > until - 1000) return;
      const bus = new Bus(code), t0 = Date.now();
      live.add(bus);
      let asking, more, seen = false, held = false; // later meta updates (e.g. the game starting) must not touch this bus again
      const again = () => {
        clearInterval(asking); live.delete(bus); bus.close();
        if (!more) setTimeout(() => search(idx), Date.now() - t0 < 2000 ? 4000 : 200);
      };
      bus.connectTo(idx, 10000).then(() => {
        if (over) { bus.close(); return; }
        const quiet = setTimeout(again, 7000);
        more = setTimeout(() => { if (!seen) search(idx); }, 2500);
        asking = setInterval(() => { if (bus.closed) clearInterval(asking); else bus.ask('meta'); }, 900);
        bus.subscribe('meta', (data, _, __, fresh) => {
          if (seen || !data || !data.pub) return;
          if (!fresh) { if (!held) { held = true; setTimeout(() => { if (!seen && !bus.closed) { seen = true; clearTimeout(quiet); clearInterval(asking); finish({ bus, meta: data }); } }, 3000); } return; }
          seen = true; clearTimeout(quiet); clearInterval(asking);
          if (!over) finish({ bus, meta: data });
        }).then(() => { if (!seen && !bus.closed) bus.ask('meta'); });
      }, again);
    };
    order.forEach(search);
  });
}
