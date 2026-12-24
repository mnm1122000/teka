// TEKA! — app: networking, host loop, screens. The drawing itself lives in board.js, rules in engine.js.
import { Game, MODES, SECS, ROUNDS, MAX_PLAYERS } from './engine.js?v=6';
import { CAT_MS } from './words.js';
import * as net from './net.js?v=7';
import { sfx, vibrate } from './sfx.js?v=6';
import { openCrop } from './crop.js?v=6';
import { Ink, Board, CHALKS, SIZES, paintInks, toPicture, writeTitle } from './board.js';
import { think } from './bots.js';

// ======================================================================
// utils
// ======================================================================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const DEV = params.has('dev');
const SLOT = params.get('slot') ? '_' + params.get('slot') : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const CODE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => CODE_ALPHA[b % CODE_ALPHA.length]).join('');
const store = {
  get(k, d = null) { try { const v = localStorage.getItem('teka_' + k + SLOT); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('teka_' + k + SLOT, JSON.stringify(v)); } catch (_) {} },
  del(k) { try { localStorage.removeItem('teka_' + k + SLOT); } catch (_) {} },
};
const AV = ['#d3323a', '#e2762b', '#d9a514', '#2f8f57', '#178a8a', '#2b6fc2', '#7353bd', '#bb3f86'];
const TEAMS = [['Yellow', '#e0ab12'], ['Blue', '#2b6fc2'], ['Red', '#d3323a'], ['Green', '#2f8f57'], ['Purple', '#7353bd'], ['Orange', '#e2762b']];
const teamName = (id, mode) => (mode === 'sehati' ? 'Pair ' + (id + 1) : TEAMS[id][0]);
const ICO = {
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M5 18l5-5 3 3 2-2 4 4"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v7h14v-7"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 16V5a1 1 0 0 1 1-1h9"/>',
  book: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>',
  undo: '<path d="M9 6L4 11l5 5"/><path d="M4 11h10a5 5 0 0 1 0 10h-3"/>',
  back: '<path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/>',
  tick: '<path d="M4 13l5 5L20 6"/>',
  cross: '<path d="M6 6l12 12M18 6L6 18"/>',
  shuffle: '<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.5 4-3M13 9c1-1.3 2-2 4-2h3"/><path d="M17 4l3 3-3 3M17 14l3 3-3 3"/>',
  save: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>',
  pen: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
};
const ico = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>`;

let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}
function netBanner(msg) { const n = $('#net'); n.classList.toggle('hidden', !msg); if (msg) n.textContent = msg; }

const App = {
  mode: null, code: null, me: null, bus: null, game: null, hostKeys: null, pubs: {}, keyP: {}, chain: {}, seen: {}, lastSent: {},
  ident: null, hostKey: null, hostPub: null, view: null, lastViewAt: 0, endAt: 0,
  profile: (() => { const p = store.get('profile', { name: '' }); if (!/^c\d$/.test(p.emoji || '')) p.emoji = 'c' + Math.floor(Math.random() * 8); return p; })(),
  screen: 'home', data: {}, avatars: {}, typed: '', tool: { c: 0, w: 1, duster: false },
  inks: {}, out: null, need: {}, album: [], custom: store.get('custom', ''),
};
const P = (id) => App.view && App.view.players.find((p) => p.id === id);
const nameOf = (id) => (id === App.me ? 'You' : P(id)?.name || '?');
const names = (ids) => ids.map(nameOf).join(' & ');

// ======================================================================
// profile photos — shared on a retained relay topic per player
// ======================================================================
const avColor = (key) => AV[Number((/^c(\d)$/.exec(key || '') || [0, 0])[1]) % AV.length];
function avHTML(id, cls = '') {
  const p = P(id), img = id === App.me ? App.profile.photo || App.avatars[id] : App.avatars[id];
  const name = id === App.me ? App.profile.name : p?.name || '';
  return img ? `<i class="av ${cls}" style="background-image:url('${img}')"></i>` : `<i class="av ${cls}" style="background-color:${avColor(p?.emoji)}">${esc((name.trim()[0] || '?').toUpperCase())}</i>`;
}
const publishPhoto = () => App.bus && App.me && App.bus.publish('av/' + App.me, App.profile.photo ? { img: App.profile.photo } : null, { retain: true });
function onAvatar(d, id) {
  if (d ? d.img === App.avatars[id] : !(id in App.avatars)) return; // same photo again (another relay)
  if (d && typeof d.img === 'string' && /^data:image\/(jpeg|png);base64,[\w+/=]+$/.test(d.img) && d.img.length < 60000) App.avatars[id] = d.img;
  else if (!d) delete App.avatars[id]; else return;
  R.cache = {}; render();
}
async function onPicked(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const out = await openCrop(url);
  URL.revokeObjectURL(url);
  if (!out) return;
  App.profile.photo = out.photo; store.set('profile', App.profile);
  publishPhoto(); R.key = null; render();
}
for (const id of ['#filePick', '#camPick']) $(id).addEventListener('change', (e) => { onPicked(e.target.files[0]); e.target.value = ''; });

// ======================================================================
// wake lock + audio unlock
// ======================================================================
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (_) {}
}
for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, () => { if (!sfx.ready || (sfx.mediaEl && sfx.mediaEl.paused)) sfx.unlock(); keepAwake(); }, true);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  keepAwake(); if (sfx.ctx) sfx.unlock();
  if (App.mode === 'client' && App.bus) sendHost({ type: 'sync' });
});
function testSound() {
  sfx.unlock(); if (sfx.muted) sfx.setMuted(false);
  setTimeout(() => { sfx.play('bell', { dur: 0.7 }); sfx.play('right', { delay: 1 }); }, 80);
  vibrate([120, 60, 120]);
  setTimeout(() => toast(sfx.ready ? 'Sound is ON. Hear nothing? Raise the media volume and turn Silent mode off.' : 'Sound is blocked. Tap again.', 5000), 700);
}

// ======================================================================
// CHALK OVER THE NETWORK — whoever owns a layer publishes its lines straight to the room
// ======================================================================
function inkOf(layer, by) { const k = layer + '|' + by; return (App.inks[k] ||= new Ink(layer, by)); }
function localInk(layer, by, ops) {
  const ink = inkOf(layer, by);
  if (!App.out || App.out.l !== layer || App.out.by !== by) { flushInk(); App.out = { l: layer, by, n: ink.n, ops: [] }; }
  for (const op of ops) {
    ink.apply(op);
    const last = App.out.ops[App.out.ops.length - 1];
    if (op[0] === 'p' && last && last[0] === 'p') { last.push(...op.slice(1)); ink.n--; } else App.out.ops.push(op.slice());
  }
  paintInk(ink);
}
function flushInk() {
  const o = App.out;
  if (o && o.ops.length && App.bus) App.bus.publish('ink', o, { qos: 0 });
  App.out = null;
}
setInterval(flushInk, 70);
function onInk(d) {
  if (!d || typeof d.l !== 'string' || typeof d.by !== 'string' || !Array.isArray(d.ops) || d.by === App.me) return;
  if (App.mode === 'host' && App.game?.p(d.by)?.bot) return;
  if (Object.keys(App.inks).length > 4000) return;
  const ink = inkOf(d.l, d.by);
  if (d.full) { if (d.n > ink.n || App.need[ink.id]) { ink.restore(d.ops, d.n); delete App.need[ink.id]; paintInk(ink); } return; }
  if (d.n > ink.n) { askInk(d.l, d.by); return; }
  if (d.n < ink.n) return;
  for (const op of d.ops) if (Array.isArray(op)) ink.apply(op);
  paintInk(ink);
  const o = d.ops[d.ops.length - 1];
  if (isShown(ink) && o && o[0] === 'p') sfx.scratch(20, true);
}
function askInk(l, by) {
  if (by === App.me || Date.now() - (App.need[l] || 0) < 900) return;
  App.need[l] = Date.now();
  App.bus?.publish('inkq', { l, by }, { qos: 0 });
}
function onInkAsk(q) {
  if (!q || (q.by !== App.me && !(App.mode === 'host' && App.game?.p(q.by)?.bot))) return;
  const ink = App.inks[q.l + '|' + q.by];
  if (!ink || ink.empty || Date.now() - (ink.sentAt || 0) < 500) return;
  flushInk(); ink.sentAt = Date.now();
  App.bus.publish('ink', { l: q.l, by: q.by, full: true, n: ink.n, ops: ink.snapshot() });
}
const isShown = (ink) => Object.values(R.boards).some((b) => b.layers.includes(ink));
let thumbTimer = null;
function paintInk(ink) {
  for (const b of Object.values(R.boards)) b.update(ink);
  if ($('[data-thumb]')) { clearTimeout(thumbTimer); thumbTimer = setTimeout(paintThumbs, 120); }
}
const inkList = (s) => s.split(',').filter(Boolean).map((x) => { const i = x.indexOf('|'); return inkOf(x.slice(0, i), x.slice(i + 1)); });
function paintThumbs() {
  for (const c of $$('canvas[data-thumb]')) {
    const inks = inkList(c.dataset.thumb);
    if (!c.width || c.width === 300) c.width = c.height = 300;
    paintInks(c, inks);
    inks.forEach((i) => { if (i.empty) askInk(i.id, i.by); });
  }
}
const layerKey = (ls) => ls.map((l) => l.id + '|' + l.by).join();

// ======================================================================
// HOST
// ======================================================================
async function hostCreate() {
  Object.assign(App, { mode: 'host', code: genCode(), me: 'h_' + rid(8), hostKeys: await net.genKeys() });
  App.game = Game.create(App.code, { id: App.me, name: App.profile.name, emoji: App.profile.emoji });
  App.game.handle(App.me, { type: 'settings', patch: { ...store.get('settings', {}), custom: customList() } }, Date.now());
  App.bus = new net.Bus(App.code);
  await App.bus.connectAll(0);
  await hostWire();
}
async function hostResume(saved) {
  Object.assign(App, { mode: 'host', code: saved.code, me: saved.me, hostKeys: saved.hostKeys, pubs: saved.pubs || {}, game: new Game(saved.state) });
  App.bus = new net.Bus(App.code);
  await App.bus.connectAll(saved.broker ?? 0);
  await hostWire();
}
async function hostWire() {
  const bus = App.bus;
  bus.onStatus = (s) => netBanner(s === 'online' ? null : 'Connection lost. Reconnecting…');
  await bus.subscribe('up', onHostUp);
  await bus.subscribe('av/+', onAvatar);
  await bus.subscribe('ink', onInk);
  await bus.subscribe('inkq', onInkAsk);
  publishMeta(true); publishPhoto();
  store.set('last', { code: App.code, host: true, at: Date.now() });
  clearInterval(App.loop); clearInterval(App.beat);
  App.loop = setInterval(hostTick, 120);
  App.beat = setInterval(() => broadcast(true), 4000);
  afterChange();
}
function publishMeta(force = false) {
  const open = App.game.s.phase === 'lobby';
  if (!force && App._metaOpen === open && Date.now() - (App._metaAt || 0) < 60000) return;
  App._metaOpen = open; App._metaAt = Date.now();
  App.bus.publish('meta', { v: 1, pub: App.hostKeys.pub, open, at: Date.now() }, { retain: true });
}
function keyFor(pid) {
  if (!App.keyP[pid] && App.pubs[pid]) App.keyP[pid] = net.deriveKey(App.hostKeys.priv, App.pubs[pid]);
  return App.keyP[pid] || null;
}
async function onHostUp(data) {
  if (!data || typeof data.pid !== 'string' || data.pid.length > 40) return;
  const pid = data.pid, g = App.game;
  const reject = (reason) => App.bus.publish('dn/' + pid, { t: 'reject', reason });
  if (data.t === 'hello') {
    if (!data.pub || !data.pub.x) return;
    const known = App.pubs[pid];
    if (known && (known.x !== data.pub.x || known.y !== data.pub.y)) return reject('This identity is already in use.');
    if (!g.p(pid) && g.s.phase !== 'lobby') return reject('This game has already started. Ask the host to go back to the lobby.');
    if (!g.p(pid) && g.s.players.length >= MAX_PLAYERS) return reject('The room is full.');
    if (!known) { App.pubs[pid] = data.pub; saveHost(); }
    keyFor(pid);
    return;
  }
  if (data.t !== 'm') return;
  const kp = keyFor(pid);
  if (!kp) { App.bus.publish('dn/' + pid, { t: 'who' }); return; }
  let msg;
  try { msg = await net.unseal(await kp, data); } catch (_) { return; }
  App.seen[pid] = Date.now();
  if (msg.type === 'join') {
    const res = g.addPlayer({ id: pid, name: msg.name, emoji: msg.emoji });
    if (!res.ok) { sendTo(pid, { type: 'error', error: res.error, fatal: true }); return; }
    afterChange(); sendView(pid, true);
  } else if (msg.type === 'sync') sendView(pid, true);
  else if (msg.type === 'ping') { if (!App.lastSent[pid]) sendView(pid, true); } else if (msg.type === 'act') {
    if (!g.p(pid)) return;
    const res = g.handle(pid, msg.a || {}, Date.now());
    if (!res.ok && res.error) sendTo(pid, { type: 'error', error: res.error });
    afterChange();
  }
}
// messages to one phone are sealed and sent strictly in order
function sendTo(pid, obj) {
  const kp = keyFor(pid);
  if (!kp) return Promise.resolve();
  const p = (App.chain[pid] || Promise.resolve()).then(async () => {
    const sealed = await net.seal(await kp, obj);
    App.bus && App.bus.publish('dn/' + pid, { t: 'm', ...sealed });
  }).catch(() => {});
  App.chain[pid] = p;
  return p;
}
function decorate(v) {
  const now = Date.now();
  v.players.forEach((p) => { p.online = p.id === App.game.s.hostId || !!p.bot || !!(App.seen[p.id] && now - App.seen[p.id] < 16000); });
  return v;
}
// phones don't share a clock, so a view carries "milliseconds left", not a time of day
const leftNow = () => (App.game.s.endsAt ? Math.max(0, App.game.s.endsAt - Date.now()) : 0);
function sendView(pid, force = false) {
  const v = App.game.viewFor(pid);
  if (!v) return;
  const key = JSON.stringify(decorate(v)) + App.game.s.endsAt;
  if (!force && App.lastSent[pid] === key) return;
  App.lastSent[pid] = key;
  sendTo(pid, { type: 'view', v: { ...v, left: leftNow() } });
}
function broadcast(force = false) {
  if (!App.game) return;
  for (const p of App.game.s.players) if (!p.bot && p.id !== App.me) sendView(p.id, force);
  if (force) publishMeta();
}
let saveTimer = null;
function saveHost() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (App.game) store.set('host', { code: App.code, me: App.me, hostKeys: App.hostKeys, pubs: App.pubs, state: App.game.s, broker: App.bus ? App.bus.brokerIdx : 0, savedAt: Date.now() });
  }, 300);
}
function afterChange() {
  const g = App.game;
  if (!g) return;
  for (const e of g.drainEvents()) { App.bus.publish('fx', e, { qos: 0 }); onFx(e); } // events never carry a word
  saveHost(); publishMeta(); broadcast();
  applyView({ ...decorate(g.viewFor(App.me)), left: leftNow() });
}
function hostTick() {
  const g = App.game;
  if (!g) return;
  const now = Date.now();
  if (g.tick(now)) afterChange();
  if (DEV) for (const b of g.s.players) if (b.bot) think(g, b.id, now, (App.mem ||= {})[b.id] ||= {}, (a) => { if (App.game === g) { g.handle(b.id, a, Date.now()); afterChange(); } }, (layer, ops) => localInk(layer, b.id, ops));
}
function addBot() {
  const used = new Set(App.game.s.players.map((p) => p.name));
  const name = ['Ali', 'Badrul', 'Chloe', 'Dina', 'Eiman', 'Farah', 'Ganesh', 'Hana', 'Irfan', 'Jia', 'Kumar'].find((n) => !used.has(n)) || 'Bot';
  App.game.addPlayer({ id: 'b_' + rid(6), name, emoji: 'c' + Math.floor(Math.random() * 8), bot: true });
  afterChange();
}
async function closeRoom() {
  if (App.mode !== 'host') return;
  for (const p of App.game.s.players) if (!p.bot && p.id !== App.me) sendTo(p.id, { type: 'error', error: 'The host closed the room.', fatal: true });
  App.bus.publish('meta', null, { retain: true });
  for (const p of App.game.s.players) App.bus.publish('av/' + p.id, null, { retain: true });
  store.del('host'); store.del('last');
  await sleep(900);
  teardown();
}
const customList = () => App.custom.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

// ======================================================================
// CLIENT
// ======================================================================
async function clientJoin(code, preferredBroker = null) {
  App.mode = 'client'; App.code = code;
  go('connecting', { msg: `Looking for room ${code}…` });
  const attempt = App.attempt = (App.attempt || 0) + 1;
  const found = await net.findLobby(code, preferredBroker, undefined, () => App.mode === 'client' && App.attempt === attempt);
  if (App.mode !== 'client' || App.attempt !== attempt) { found?.bus.close(); return; } // cancelled, or searching again
  if (!found) { App.mode = null; go('home', { code }); toast('Room not found. Check the code.'); return; }
  App.bus = found.bus;
  let ident = store.get('id_' + code);
  if (!ident) { ident = { pid: 'p_' + rid(10), keys: await net.genKeys() }; store.set('id_' + code, ident); }
  App.ident = ident; App.me = ident.pid; App.hostPub = found.meta.pub;
  App.hostKey = await net.deriveKey(ident.keys.priv, found.meta.pub);
  const bus = App.bus;
  bus.onStatus = (s) => { if (s === 'online') { netBanner(null); clientHello(); } else netBanner('Connection lost. Reconnecting…'); };
  await bus.subscribe('dn/' + App.me, onClientDn);
  bus.onLine = () => { if (!App.view && App.mode === 'client' && App.bus === bus) clientHello(); };
  await bus.subscribe('av/+', onAvatar);
  await bus.subscribe('ink', onInk);
  await bus.subscribe('inkq', onInkAsk);
  await bus.subscribe('fx', (e) => { if (e && typeof e.type === 'string' && App.view) onFx(e); });
  await bus.subscribe('meta', async (m) => {
    if (!m) { if (App.view && App.mode === 'client') { toast('The host closed the room.', 3500); store.del('last'); teardown(); } return; }
    if (m.pub && m.pub.x !== App.hostPub.x) { App.hostPub = m.pub; App.hostKey = await net.deriveKey(ident.keys.priv, m.pub); clientHello(); }
  });
  publishPhoto();
  store.set('last', { code, broker: bus.brokerIdx, at: Date.now() });
  await clientHello();
  if (!App.view) go('connecting', { msg: 'Finding you a seat…' });
  clearInterval(App.beat);
  App.beat = setInterval(() => {
    sendHost({ type: 'ping' });
    if (App.view && Date.now() - App.lastViewAt > 13000) { netBanner('Waiting for the host…'); sendHost({ type: 'sync' }); }
  }, 5000);
  // A relay can swallow a message without telling us, so keep knocking until the host lets us in.
  const waiting = () => !App.view && App.mode === 'client' && App.bus === bus;
  let knocks = 0;
  const knock = setInterval(() => {
    if (!waiting() || ++knocks > 20) { clearInterval(knock); return; }
    if (knocks > 2) netBanner('The host is not answering…');
    if (knocks % 4 === 0) bus.renew();
    clientHello();
  }, 2500);
}
async function clientHello() {
  if (!App.bus || !App.ident) return;
  App.bus.publish('up', { t: 'hello', pid: App.me, pub: App.ident.keys.pub });
  await sleep(250);
  await sendHost({ type: 'join', name: App.profile.name, emoji: App.profile.emoji });
}
async function sendHost(obj) {
  if (!App.hostKey || !App.bus) return;
  const sealed = await net.seal(App.hostKey, obj);
  App.bus?.publish('up', { t: 'm', pid: App.me, ...sealed });
}
let dnChain = Promise.resolve();
const onClientDn = (d) => { dnChain = dnChain.then(() => handleDn(d)).catch((e) => console.error(e)); };
async function handleDn(d) {
  if (!d) return;
  if (d.t === 'reject') { toast(String(d.reason), 4000); store.del('last'); teardown(); return; }
  if (d.t === 'who') { clientHello(); return; }
  if (d.t !== 'm') return;
  let msg;
  try { msg = await net.unseal(App.hostKey, d); } catch (_) { return; }
  if (msg.type === 'view') { App.lastViewAt = Date.now(); netBanner(null); applyView(msg.v); } else if (msg.type === 'error') {
    toast(msg.error, 3500); sfx.play('wrong');
    if (msg.fatal) { store.del('last'); teardown(); }
  }
}
function teardown() {
  clearInterval(App.loop); clearInterval(App.beat);
  if (App.bus) App.bus.close();
  Object.assign(App, { mode: null, code: null, me: null, bus: null, game: null, view: null, pubs: {}, keyP: {}, chain: {}, seen: {}, lastSent: {}, ident: null, hostKey: null, inks: {}, album: [], out: null, endAt: 0 });
  closeSheet(); netBanner(null); go('home');
}
function act(a) {
  if (App.mode === 'host') {
    const res = App.game.handle(App.me, a, Date.now());
    if (!res.ok && res.error) { toast(res.error); sfx.play('wrong'); }
    afterChange();
  } else if (App.mode === 'client') sendHost({ type: 'act', a });
}

// ======================================================================
// view + reactions
// ======================================================================
function applyView(v) {
  const prev = App.view;
  App.view = v; App.screen = 'game';
  App.endAt = v.left ? Date.now() + v.left : 0;
  if (!prev || prev.phase !== v.phase) { App.peek = false; if (v.phase === 'lobby' || (prev && prev.phase === 'lobby') || prev?.phase === 'over') { App.album = []; if (v.phase !== 'over') App.inks = {}; } }
  const mine = drawingNow(v), was = prev && drawingNow(prev);
  if (mine && !was) { sfx.play('chalk'); vibrate([50, 40, 50]); }
  addAlbum(v);
  render();
}
// the layer this phone may draw on right now
function drawingNow(v) {
  const me = App.me;
  if (v.phase === 'draw' && v.turn.drawer === me) return v.turn.layer;
  if (v.phase === 'race' && v.race.drawer === me) return v.race.layer;
  if (v.phase === 'pdraw' && v.pair.drawer === me && !v.pair.done) return v.pair.layer;
  if (v.phase === 'pboth') return v.pair.mine;
  if (v.phase === 'line' && v.fk.turn === me) return v.fk.layers[v.fk.layers.length - 1].id;
  return null;
}
// every finished drawing goes into the album shown at the end
function addAlbum(v) {
  const put = (layers, title, by) => { const key = layerKey(layers); if (!App.album.some((a) => a.key === key)) App.album.push({ key, title, by }); };
  if (v.phase === 'reveal') put([{ id: v.turn.layer, by: v.turn.drawer }], v.turn.word.a, v.turn.drawer);
  if (v.phase === 'raceover') for (const t of v.race.teams) for (const l of t.log) put([{ id: l.layer, by: l.by }], l.a, l.by);
  if (v.phase === 'pairover') for (const b of v.pair.board) for (const l of b.layers) put([l], v.pair.word.a, l.by);
  if (v.phase === 'fakeover') put(v.fk.layers, v.fk.word.a, null);
}
function onFx(e) {
  const v = App.view, me = App.me;
  switch (e.type) {
    case 'join': sfx.play('join'); break;
    case 'shuffled': sfx.play('reveal'); break;
    case 'start': closeSheet(); sfx.play('bell', { dur: 0.9 }); break;
    case 'draw': case 'go': sfx.play('chalk'); break;
    case 'ready': sfx.play('reveal'); [0, 1.6, 2.6, 3.6].forEach((d) => d && sfx.play('tick', { delay: d, vol: 1.3 })); break;
    case 'hint': sfx.play('chalk'); break;
    case 'close': if (e.by === me) { sfx.play('close'); vibrate(30); } break;
    case 'right': sfx.play('right', { vol: e.by === me ? 1 : 0.5 }); if (e.by === me) redTick(); else say(`${nameOf(e.by)} got it`); break;
    case 'point': if (v && v.myTeam === e.team) { sfx.play('right'); redTick(); } else sfx.play('pop'); break;
    case 'pass': if (v && v.myTeam === e.team) sfx.play('wipe'); break;
    case 'reveal': sfx.play(e.any ? 'reveal' : 'wrong'); if (e.any) sfx.play('clap', { delay: 0.5 }); break;
    case 'bell': sfx.play('bell'); vibrate([300, 100, 300]); break;
    case 'match': sfx.play('reveal'); break;
    case 'role': sfx.play('suspense'); break;
    case 'line': sfx.play('chalk'); break;
    case 'vote': sfx.play('bell', { dur: 0.6 }); break;
    case 'voted': sfx.play('stamp', { vol: e.by === me ? 1 : 0.5 }); break;
    case 'caught': sfx.play('suspense'); vibrate([200, 80, 200]); break;
    case 'fakeover': sfx.play(e.win === 'fake' ? 'suspense' : 'clap'); break;
    case 'over': sfx.play('win'); sfx.play('clap', { delay: 1.2 }); break;
    default: break;
  }
}
// the teacher's red tick, drawn across the board
function redTick() {
  vibrate([60, 40, 120]);
  const el = document.createElement('div');
  el.className = 'redtick';
  el.innerHTML = '<svg viewBox="0 0 200 200"><path d="M28 112 C44 122 62 146 74 168 C96 112 134 62 182 30"/></svg>';
  $('#fx').append(el); setTimeout(() => el.remove(), 1150);
}
function say(text) {
  const el = document.createElement('div');
  el.className = 'say'; el.textContent = text;
  $('#fx').append(el); setTimeout(() => el.remove(), 1500);
}

// ======================================================================
// RENDER — a screen is mounted once per situation; after that only the regions that changed are
// rewritten, so the board under your finger is never touched while you draw.
// ======================================================================
const R = { key: null, cache: {}, boards: {} };
function go(name, data = {}) { App.screen = name; App.data = data; R.key = null; render(); }
function mount(key, html) {
  if (R.key === key) return false;
  R.key = key; R.cache = {};
  Object.values(R.boards).forEach((b) => b.destroy()); R.boards = {};
  App.stopTitle?.(); App.stopTitle = null;
  $('#screen').innerHTML = html;
  document.body.dataset.wall = html.includes('id="feed"') ? 'low' : /<footer|id="heads"|id="dock"/.test(html) ? (html.includes('<footer') ? 'foot' : 'dock') : 'plain'; // where the painted lower wall starts
  for (const el of $$('.slate[data-b]')) {
    R.boards[el.dataset.b] = new Board(el, {
      start: (t) => sfx.play(t.c === 'e' ? 'wipe' : 'chalk', { vol: 0.7 }),
      drag: (d, t) => { if (t.c !== 'e') sfx.scratch(d); },
    });
  }
  return true;
}
function fill(id, html) {
  if (R.cache[id] === html) return;
  R.cache[id] = html;
  const el = $('#' + id);
  if (el) { el.innerHTML = html; if (html.includes('data-thumb')) paintThumbs(); }
  if (el && id === 'foot') document.body.style.setProperty('--ft', innerHeight - el.getBoundingClientRect().top + 'px'); // the painted wall stops where the footer starts, so text never lands on it
}
function render() {
  if (App.screen === 'connecting') { mount('c' + App.data.msg, `<div class="mid"><div class="loader"><i></i></div><h2>${esc(App.data.msg)}</h2><button class="btn ghost" data-act="cancel">Cancel</button></div>`); return; }
  if (App.screen !== 'game' || !App.view) { rHome(); return; }
  const v = App.view;
  ({ lobby: rLobby, pick: rPick, draw: rDraw, reveal: rReveal, ready: rReady, race: rRace, raceover: rRaceOver, pdraw: rPair, pboth: rBoth, pmatch: rMatch, pairover: rPairOver, role: rRole, line: rLine, vote: rVote, last: rLast, fakeover: rFakeOver, over: rOver })[v.phase](v);
  document.body.classList.toggle('hosting', App.mode === 'host');
}
const FRAME = (b = 'main', cls = '') => `<div class="frame ${cls}"><div class="slate" data-b="${b}"></div><div class="over" id="over-${b}"></div></div>`;
const thumb = (layers, cls = '') => `<div class="th ${cls}"><canvas data-thumb="${esc(typeof layers === 'string' ? layers : layerKey(layers))}"></canvas></div>`;

// ---------- home ----------
function trayHTML(tools) {
  return `<div class="ledge"><div class="sticks">${CHALKS.map((c, i) => `<button class="stick ${!App.tool.duster && App.tool.c === i ? 'on' : ''}" style="--c:${c}" data-tool="c${i}" aria-label="chalk colour ${i + 1}"><i></i></button>`).join('')}<button class="duster ${App.tool.duster ? 'on' : ''}" data-tool="d" aria-label="duster"><i></i></button></div></div>${tools ? `<div class="tools">${tools}</div>` : ''}`;
}
const curTool = () => (App.tool.duster ? { c: 'e', w: [40, 80, 150][App.tool.w] } : { c: CHALKS[App.tool.c], w: SIZES[App.tool.w] });
function rHome() {
  const pr = App.profile, code = App.data.code || '';
  const saved = store.get('host'), last = store.get('last');
  const canResume = saved && Date.now() - saved.savedAt < 6 * 3600e3 && saved.state && saved.state.phase !== 'lobby';
  const canRejoin = last && !last.host && Date.now() - last.at < 6 * 3600e3 && store.get('id_' + last.code);
  const fresh = mount('home' + code, `<div class="home">
    <div class="frame wide"><div class="slate" data-b="home"></div><span class="beta">BETA</span></div><div id="htray"></div>
    <p class="lead">One draws, the rest guess. Go on, try the chalk.</p>
    ${canResume ? `<button class="btn primary block" data-act="resumeHost">Resume hosting ${esc(saved.code)}</button>` : ''}
    ${canRejoin && !code ? `<button class="btn primary block" data-act="rejoin">Rejoin room ${esc(last.code)}</button>` : ''}
    <section class="paper you">
      <button class="me" data-act="pickGallery" id="meav" aria-label="Choose a photo"></button>
      <div class="grow"><label for="nameIn">Your name</label><input id="nameIn" maxlength="16" value="${esc(pr.name)}" autocomplete="off" placeholder="Write it here">
      <div class="row"><button class="btn sm" data-act="pickCamera">${ico('camera')}Selfie</button><button class="btn sm" data-act="pickGallery">${ico('image')}Gallery</button><span id="swatch"></span></div></div>
    </section>
    ${code ? `<section class="paper"><label for="codeIn">Room code</label><input id="codeIn" class="code" maxlength="5" value="${esc(code)}" autocomplete="off" spellcheck="false"><button class="btn primary block" data-act="doJoin">Join this room</button></section><button class="btn ghost block" data-act="hostInstead">Host a new room instead</button>`
    : `<button class="btn primary block big" data-act="doCreate">Host a room</button>
    <section class="paper"><label for="codeIn">Join a room</label><div class="row"><input id="codeIn" class="code" maxlength="5" placeholder="CODE" autocomplete="off" spellcheck="false"><button class="btn" data-act="doJoin">Join</button></div><small>Or scan the QR code on the host's phone.</small></section>`}
    <div class="row center"><button class="btn ghost sm" data-act="rules">${ico('book')}Rules</button><button class="btn ghost sm" data-act="testSound">${ico('sound')}Test sound</button></div>
    <p class="made">Made by mnm</p></div>`);
  if (fresh) {
    const ink = new Ink('home', 'me'), b = R.boards.home;
    b.show([ink]);
    const start = () => { App.stopTitle = writeTitle(ink, 90, { onOp: () => b.update(ink) }); };
    if ($('#splash')) App.afterSplash = start; else start();
    b.input = { tool: curTool, op: (op) => { App.stopTitle?.(); ink.apply(op); b.update(ink); }, up: () => {} };
  }
  fill('htray', trayHTML(''));
  fill('meav', pr.photo ? `<i class="av xl" style="background-image:url('${pr.photo}')"></i>` : `<i class="av xl" style="background-color:${avColor(pr.emoji)}">${esc((pr.name.trim()[0] || '?').toUpperCase())}</i>`);
  fill('swatch', pr.photo ? '<button class="btn sm ghost" data-act="clearPhoto">Remove</button>' : `<button class="btn sm ghost" data-act="nextColor">Colour</button>`);
}

// ---------- lobby ----------
const ART = { // one little chalk scene per mode
  bebas: '<path d="M18 14h64v40H18z"/><path d="M34 44c4-18 10-18 14-6s10 8 18-10" class="y"/><circle cx="28" cy="70" r="7"/><circle cx="50" cy="72" r="7"/><circle cx="72" cy="70" r="7"/><path d="M50 62v-4M72 60l4-4M28 60l-4-4" class="y"/>',
  duo: '<path d="M8 22h32v32H8zM60 22h32v32H60z"/><path d="M54 12L44 40h12L46 68" class="y"/><path d="M16 44l8-12 8 12M68 32h16v14H68z"/><circle cx="16" cy="70" r="5"/><circle cx="32" cy="70" r="5"/><circle cx="68" cy="70" r="5"/><circle cx="84" cy="70" r="5"/>',
  sehati: '<circle cx="28" cy="50" r="15"/><circle cx="72" cy="50" r="15"/><path d="M50 40c-5-11-19-7-16 4 2 7 10 12 16 17 6-5 14-10 16-17 3-11-11-15-16-4z" class="y"/>',
  penyamar: '<path d="M16 32c12-8 24-6 34 0 10-6 22-8 34 0 0 18-6 30-18 30-8 0-12-7-16-13-4 6-8 13-16 13C22 62 16 50 16 32z"/><path d="M28 40c5-4 10-3 13 2M72 40c-5-4-10-3-13 2" class="y"/>',
};
const modeArt = (m) => `<svg class="art" viewBox="0 0 100 84" aria-hidden="true">${ART[m]}</svg>`;
const MODE_TXT = {
  bebas: ['3 to 12 players', 'One draws, everyone else types. Faster guess, more points.'],
  duo: ['2 against 2, or bigger', 'Both teams race through the same words. Most words guessed wins.'],
  sehati: ['Pairs', 'How well do you two click? Find out your chemistry, in percent.'],
  penyamar: ['4 to 12 players', 'Everyone draws one line. One of you has no idea what the word is.'],
};
function rLobby(v) {
  const host = App.mode === 'host', s = v.settings, m = s.mode;
  if (mount('lobby', `<div class="lobby"><header id="top"></header><div class="scroll">
      <section class="codebox"><div class="frame slim"><div class="cb"><small>ROOM CODE</small><b>${esc(v.code)}</b><span>${esc((location.host + location.pathname).replace(/index\.html$/, ''))}</span></div></div><div class="qr" id="qr"></div>
      <div class="row"><button class="btn sm" data-act="share">${ico('share')}Share link</button><button class="btn sm ghost" data-act="copy">${ico('copy')}Copy</button></div></section>
      <h2>${host ? 'Choose a game' : 'The game'}</h2><div id="modes" class="modes"></div>
      <div id="people"></div><section class="paper" id="sets"></section></div><footer id="foot"></footer></div>`)) drawQR();
  fill('top', topHTML(`${v.players.length} of ${MAX_PLAYERS} here`));
  fill('modes', Object.keys(MODES).map((k) => `<button class="mode ${k === m ? 'on' : ''}" ${host ? `data-act="set" data-k="mode" data-v="${k}"` : 'disabled'}>${modeArt(k)}<b>${MODES[k].name}</b><small>${MODE_TXT[k][0]}</small><span>${MODE_TXT[k][1]}</span></button>`).join(''));
  const who = (p) => `<div class="who ${p.online ? '' : 'off'} ${App.held === p.id ? 'held' : ''}" ${host ? `data-act="hold" data-id="${esc(p.id)}"` : ''}>${avHTML(p.id)}<b>${esc(nameOf(p.id))}</b>${p.id === v.hostId ? '<em>host</em>' : ''}${host && p.id !== v.hostId ? `<button class="x" data-act="kick" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">${ico('cross')}</button>` : ''}</div>`;
  const teams = m === 'duo' || m === 'sehati';
  fill('people', (teams ? `<h2>${m === 'duo' ? 'Teams' : 'Pairs'}</h2><p class="note">${host ? (App.held ? `Now tap where <b>${esc(nameOf(App.held))}</b> should go.` : 'Tap a player, then tap a team to move them.') : 'Tap a team to switch to it.'}</p>
      <div class="teams">${Array.from({ length: v.teamCount }, (_, i) => `<div class="team" style="--t:${TEAMS[i][1]}" data-act="toTeam" data-t="${i}"><h3>${teamName(i, m)}</h3>${v.players.filter((p) => p.team === i).map(who).join('') || '<small>Empty</small>'}</div>`).join('')}</div>${host ? `<button class="btn sm ghost" data-act="shuffleTeams">${ico('shuffle')}Shuffle ${m === 'duo' ? 'teams' : 'pairs'}</button>` : ''}`
    : `<h2>Seats</h2><p class="note">${host ? 'Drag everyone to where they really sit. Turns go clockwise.' : 'The host places everyone where they really sit.'}</p>${v.players.length > 1 ? arrangerHTML(v) : ''}<div class="list">${v.players.map(who).join('')}</div>`)
    + (DEV && host ? '<button class="btn sm ghost" data-act="addBot">Add bot</button>' : ''));
  const chips = (k, opts) => `<div class="chips">${opts.map(([val, t]) => `<button class="chip ${s[k] === val ? 'on' : ''}" ${host ? `data-act="set" data-k="${k}" data-v="${val}"` : 'disabled'}>${t}</button>`).join('')}</div>`;
  const line = (t, h) => `<div class="set"><b>${t}</b>${h}</div>`;
  fill('sets', [
    line('Words in', chips('lang', [['ms', 'Bahasa Melayu'], ['en', 'English']])) + '<small>Guesses count in both languages.</small>',
    m === 'penyamar' ? '' : line('Time', chips('secs', SECS.map((x) => [x, x + ' s']))),
    line({ bebas: 'Everyone draws', duo: 'Everyone draws', sehati: 'Length', penyamar: 'Pictures' }[m], chips('rounds', ROUNDS.map((x) => [x, { bebas: x + 'x', duo: x + 'x', sehati: ['Short', 'Medium', 'Long'][x - 1], penyamar: String(x * 2) }[m]]))),
    m === 'duo' ? line('Teams', chips('teams', [[2, '2'], [3, '3'], [4, '4']])) : '',
    m === 'bebas' ? line('Answer by', chips('answer', [['type', 'Typing'], ['shout', 'Shouting']])) + `<small>${s.answer === 'shout' ? 'No typing. Yell it, and the artist taps whoever was first.' : 'Type the answer secretly on your own phone.'}</small>` : '',
    m === 'bebas' ? line('Twists', chips('twist', [[false, 'Off'], [true, 'On']])) + '<small>Every artist gets a handicap: chalk they can\'t see, one line only, or a mirror hand.</small>' : '',
    host ? line('Your own words', `<button class="btn sm" data-act="ownWords">${ico('pen')}${s.customN ? s.customN + ' added' : 'Add'}</button>`) : s.customN ? `<small>The host added ${s.customN} words of their own.</small>` : '',
  ].join(''));
  fill('foot', host ? `<button class="btn primary block big" data-act="start" ${v.blocker ? 'disabled' : ''}>Ring the bell</button>${v.blocker ? `<small>${esc(v.blocker)}</small>` : ''}` : '<small>Waiting for the host to ring the bell…</small>');
}
function topHTML(sub) { return `<div class="grow"><b class="logo">TEKA!</b><small>${sub}</small></div><button class="ib" data-act="mute" aria-label="Sound">${ico(sfx.muted ? 'mute' : 'sound')}</button><button class="ib" data-act="menu" aria-label="Menu">${ico('menu')}</button>`; }
function seatsOf(v) {
  if (App.arr) return App.arr.seats;
  const s = v.settings.seats;
  if (s && v.players.every((p) => s[p.id])) return s;
  return Object.fromEntries(v.players.map((p, k) => { const a = Math.PI / 2 + (k * 2 * Math.PI) / v.players.length; return [p.id, [0.5 + 0.42 * Math.cos(a), 0.5 + 0.4 * Math.sin(a)]]; }));
}
function arrangerHTML(v) {
  const q = seatsOf(v);
  return `<div class="arranger ${App.mode === 'host' ? 'host' : ''}" id="arranger"><div class="desk"></div>${v.players.map((p) => `<div class="seat" data-pid="${esc(p.id)}" style="left:${q[p.id][0] * 100}%;top:${q[p.id][1] * 100}%">${avHTML(p.id)}<b>${esc(nameOf(p.id))}</b></div>`).join('')}</div>`;
}

// ---------- the playing screen (shared by every mode) ----------
const LETTERS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const KB = `<div class="typed" id="typed"></div><div class="kb">${LETTERS.map((r, i) => `<div>${i === 2 ? '<button class="k w" data-key="space">space</button>' : ''}${[...r].map((c) => `<button class="k" data-key="${c}">${c}</button>`).join('')}${i === 2 ? `<button class="k w" data-key="back" aria-label="Delete">${ico('back')}</button>` : ''}</div>`).join('')}<button class="send" data-key="send">TEKA</button></div>`;
function toolsHTML(extra = '') {
  return `<div class="sizes">${SIZES.map((_, i) => `<button class="${App.tool.w === i ? 'on' : ''}" data-tool="w${i}" aria-label="size ${i + 1}"><i style="--d:${[5, 11, 20][i]}px"></i></button>`).join('')}</div><button class="tb" data-tool="undo">${ico('undo')}Undo</button><button class="tb hold" data-tool="wipe">Hold to wipe</button>${extra}`;
}
// scene = { key, bar, word, heads, layers, draw: layerId|null, twist, single, feed, dock: 'tray'|'kb'|html, tools }
function play(sc) {
  mount(sc.key, `<div class="play"><div id="bar" class="bar"></div><div id="word" class="word"></div><div id="heads" class="heads"></div><div class="wall">${FRAME()}</div><div id="feed" class="feed"></div><div id="dock" class="dock"></div></div>`) && (App.typed = '');
  fill('bar', `<div class="grow">${sc.bar}</div><div class="timer" id="tm"><i></i><b></b></div><button class="ib" data-act="menu" aria-label="Menu">${ico('menu')}</button>`);
  fill('word', sc.word || ''); fill('heads', sc.heads || ''); fill('feed', sc.feed || '');
  fill('over-main', sc.over || '');
  const b = R.boards.main;
  b.show(sc.layers.map((l) => inkOf(l.id, l.by)), !!sc.draw && sc.twist === 'blind');
  sc.layers.forEach((l) => { if (l.by !== App.me && inkOf(l.id, l.by).empty && App.view.total && App.endAt - Date.now() < App.view.total - 6000 && !App.need[l.id]) askInk(l.id, l.by); });
  b.el.classList.toggle('can', !!sc.draw);
  if (sc.draw && b.input?.layer !== sc.draw) {
    let lines = 0;
    const single = sc.single || sc.twist === 'oneline';
    b.input = {
      layer: sc.draw, mirror: sc.twist === 'mirror',
      tool: () => (sc.single ? { c: sc.single, w: SIZES[1] } : single ? { c: CHALKS[App.tool.c], w: SIZES[App.tool.w] } : curTool()),
      locked: () => { if (single && lines) { if (!sc.single) toast('One line only. That was it!'); return true; } return false; },
      op: (op) => localInk(sc.draw, App.me, [op]),
      up: (len) => {
        if (!single) return;
        if (len < 40) { localInk(sc.draw, App.me, [['u']]); toast('Too short. Draw one longer line.'); return; } // an accidental tap
        lines++;
        if (sc.single) { flushInk(); act({ type: 'line', layer: sc.draw }); }
      },
      undo: () => { lines = 0; },
    };
  } else if (!sc.draw) b.input = null;
  App.mayWipe = sc.draw && !sc.single;
  if (sc.dock === 'kb') { fill('dock', KB); paintTyped(); } else fill('dock', sc.dock === 'tray' ? trayHTML(toolsHTML(sc.tools)) : sc.dock || '');
}
function paintTyped() { const el = $('#typed'); if (el) el.innerHTML = App.typed ? `${esc(App.typed)}<i></i>` : '<i></i><small>Type your guess</small>'; }
const blanksHTML = (t) => (t ? `<div class="blanks" style="--n:${t.length}">${t.split(' ').map((w) => `<span>${[...w].map((c) => (c === '_' ? '<u></u>' : `<u class="${/[\p{L}\p{N}]/u.test(c) ? 'given' : 'mark'}">${esc(c)}</u>`)).join('')}</span>`).join('')}</div>` : '');
const wordHTML = (w, pre = 'Draw') => `<div class="secret"><small>${pre}</small><b>${esc(w.a)}</b>${w.b ? `<em>${esc(w.b)}</em>` : ''}</div>`;
const catHTML = (c) => (c ? `<small class="cat">${esc(App.view.settings.lang === 'ms' ? CAT_MS[c] || c : c === 'Custom' ? 'Our own words' : c)}</small>` : '');
const feedHTML = (list) => list.slice(-4).map((f) => `<span class="${f.kind}"><b>${esc(nameOf(f.pid))}</b> ${f.kind === 'right' ? 'got it' : f.text ? esc(f.text) : ''}${f.kind === 'close' ? ' <em>so close</em>' : ''}</span>`).join('');
const headsHTML = (v, o = {}) => v.players.map((p) => `<div class="hd ${o.got?.includes(p.id) ? 'got' : ''} ${o.turn === p.id ? 'turn' : ''} ${p.online ? '' : 'off'}">${avHTML(p.id)}<small>${o.label ? o.label(p) : p.score}</small></div>`).join('');
const nextBtn = (t) => (App.mode === 'host' ? `<button class="btn primary block" data-act="next">${t}</button>` : '');
const gainRows = (v, gains, note = () => '') => `<div class="gains">${[...v.players].sort((a, b) => b.score - a.score).map((p) => `<div>${avHTML(p.id)}<b>${esc(nameOf(p.id))}</b><span>${note(p)}</span><em class="${gains?.[p.id] ? 'up' : ''}">${gains?.[p.id] ? '+' + gains[p.id] : ''}</em><strong>${p.score}</strong></div>`).join('')}</div>`;

// ---------- Bebas ----------
const TWIST = { blind: 'Blind chalk: you can\'t see your lines', oneline: 'One line only: don\'t lift your finger', mirror: 'Mirror hand: left is right' };
const TWIST_PUB = { blind: 'can\'t see the chalk', oneline: 'has one line only', mirror: 'draws in a mirror' };
function rPick(v) {
  const t = v.turn, mine = t.drawer === App.me;
  mount('pick' + t.no, '<div class="play"><div id="bar" class="bar"></div><div class="mid grow" id="mid"></div><div id="heads" class="heads"></div></div>');
  fill('bar', `<div class="grow"><b>Drawing ${t.no}</b><small>of ${t.of}</small></div><div class="timer" id="tm"><i></i><b></b></div><button class="ib" data-act="menu" aria-label="Menu">${ico('menu')}</button>`);
  fill('mid', mine ? `<h1>Your chalk</h1><p>Pick a word. Harder words pay more.</p><div class="picks">${t.choices.map((w, i) => `<button data-act="pick" data-i="${i}" style="--i:${i}"><b>${esc(w.a)}</b><small>${esc(w.b)}</small><em>x${[1, 1.5, 2][i]}</em></button>`).join('')}</div>` : `${avHTML(t.drawer, 'xl')}<h1>${esc(nameOf(t.drawer))}</h1><p>is choosing what to draw</p>`);
  fill('heads', headsHTML(v, { turn: t.drawer }));
}
function rDraw(v) {
  const t = v.turn, mine = t.drawer === App.me, got = t.got.includes(App.me), shout = v.settings.answer === 'shout';
  play({
    key: 'draw' + t.layer, layers: [{ id: t.layer, by: t.drawer }], draw: mine ? t.layer : null, twist: t.twist,
    bar: `<b>${mine ? 'You draw' : esc(nameOf(t.drawer)) + ' draws'}</b><small>${t.twist && !mine ? TWIST_PUB[t.twist] : `${t.no} of ${t.of}${t.mult > 1 ? ` · points x${t.mult}` : ''}`}</small>`,
    word: mine ? wordHTML(t.word) : got ? wordHTML(t.word, 'You got it') : catHTML(t.cat) + blanksHTML(t.blanks),
    heads: headsHTML(v, { got: t.got, turn: t.drawer }), feed: shout && mine ? '' : feedHTML(t.feed),
    over: mine && t.twist ? `<p class="tw">${TWIST[t.twist]}</p>` : '',
    dock: mine ? 'tray' : got ? '<p class="wait">Keep a straight face. The others are still guessing.</p>' : shout ? '<div class="shout">Shout it!</div><p class="wait">The artist taps whoever says it first.</p>' : 'kb',
    tools: shout ? '' : '<button class="tb" data-act="giveup">Give up</button>',
  });
  if (mine && shout) fill('feed', `<span class="ask">Who said it first?</span>${v.players.filter((p) => p.id !== App.me).map((p) => `<button class="pickp" data-act="got" data-id="${esc(p.id)}">${avHTML(p.id)}${esc(p.name)}</button>`).join('')}`);
}
function rReveal(v) {
  const t = v.turn;
  result(v, 'rev' + t.layer, `<div class="show">${thumb([{ id: t.layer, by: t.drawer }], 'big')}<div><small>${t.why === 'giveup' ? 'The artist gave up. It was' : Object.keys(t.gains).length ? 'It was' : 'Nobody got it. It was'}</small><h1>${esc(t.word.a)}</h1><p>${esc(t.word.b)}</p><p class="by">drawn by ${t.drawer === App.me ? "you" : esc(nameOf(t.drawer))}</p></div></div>${gainRows(v, t.gains, (p) => (p.id === t.drawer ? 'artist' : t.got.includes(p.id) ? 'guessed it' : ''))}`, t.no === t.of ? 'See the results' : 'Next drawing');
}
function result(v, key, html, next) {
  mount('res' + key, '<div class="play"><div id="bar" class="bar"></div><div class="scroll" id="mid"></div><footer id="foot"></footer></div>');
  fill('bar', `<div class="grow"><b class="logo">TEKA!</b></div>${v.left || v.total ? '<div class="timer" id="tm"><i></i><b></b></div>' : ''}<button class="ib" data-act="menu" aria-label="Menu">${ico('menu')}</button>`);
  fill('mid', html);
  fill('foot', next ? nextBtn(next) || (v.total ? '' : '<small>Waiting for the host…</small>') : '');
}

// ---------- Duo ----------
const strip = (v) => `<div class="race">${v.race.teams.map((t) => `<div style="--t:${TEAMS[t.id][1]}" class="${t.id === v.myTeam ? 'mine' : ''}"><small>${TEAMS[t.id][0]}</small><b>${t.score + t.now}</b></div>`).join('')}</div>`;
function rReady(v) {
  const r = v.race, mine = r.drawer === App.me;
  mount('ready' + r.round + r.sudden, '<div class="play"><div id="bar" class="bar"></div><div class="mid grow" id="mid"></div><div id="heads"></div></div>');
  fill('bar', `<div class="grow"><b>${r.sudden ? 'Decider' : `Round ${r.round}`}</b><small>${r.sudden ? 'all square, 30 seconds' : `of ${r.of}`}</small></div>`);
  fill('mid', `<div class="count" id="count"></div><h1>${mine ? 'You draw' : 'You guess'}</h1><p>${mine ? `${esc(names(r.teams.find((t) => t.id === v.myTeam).members.filter((x) => x !== App.me)))} will guess. Up to 3 passes.` : `${esc(nameOf(r.drawer))} is drawing for your team.`}</p>`);
  fill('heads', strip(v));
}
function rRace(v) {
  const r = v.race, mine = r.drawer === App.me;
  play({
    key: 'race' + r.layer, layers: [{ id: r.layer, by: r.drawer }], draw: mine ? r.layer : null,
    bar: `<b>${mine ? 'You draw' : 'You guess'}</b><small>word ${r.n}</small>`,
    word: mine ? wordHTML(r.word) : catHTML(r.cat) + blanksHTML(r.blanks), heads: strip(v), feed: feedHTML(r.feed),
    dock: mine ? 'tray' : 'kb', tools: `<button class="tb" data-act="pass" ${r.passes ? '' : 'disabled'}>Pass (${r.passes})</button>`,
  });
}
function rRaceOver(v) {
  const r = v.race;
  const top = Math.max(...r.teams.map((t) => t.score)), tie = r.teams.filter((t) => t.score === top).length > 1;
  const more = r.round < r.of || (tie && !r.sudden);
  result(v, 'race' + r.round + r.sudden, `<h1>Chalk down</h1>${r.teams.map((t) => `<section class="tlog" style="--t:${TEAMS[t.id][1]}"><h2>${TEAMS[t.id][0]} <small>${esc(names(t.members))}</small><b>${t.score}</b></h2><div class="strip">${t.log.map((l) => `<figure class="${l.ok ? 'ok' : ''}" data-act="view" data-l="${esc(l.layer + '|' + l.by)}" data-t="${esc(l.a)}">${thumb([{ id: l.layer, by: l.by }])}<figcaption>${esc(l.a)}<small>${l.ok ? 'guessed' : l.late ? 'out of time' : 'passed'}</small></figcaption></figure>`).join('')}</div></section>`).join('')}`,
  more ? (r.round < r.of ? 'Swap partners, next round' : 'Play the decider') : 'See the results');
}

// ---------- Sehati ----------
const pairBar = (v, t) => `<b>${t}</b><small>${v.pair.step} of ${v.pair.of}</small>`;
function rPair(v) {
  const c = v.pair, mine = c.drawer === App.me;
  play({
    key: 'pair' + c.layer, layers: [{ id: c.layer, by: c.drawer }], draw: mine && !c.done ? c.layer : null, bar: pairBar(v, mine ? 'You draw' : `${esc(nameOf(c.mate))} draws`),
    word: mine || c.done ? wordHTML(c.word, c.done ? 'You two got it' : 'Draw') : catHTML(c.cat) + blanksHTML(c.blanks), feed: feedHTML(c.feed),
    dock: c.done ? `<p class="wait">${c.waiting ? `Still guessing: ${c.waiting} ${c.waiting > 1 ? 'pairs' : 'pair'}` : ''}</p>` : mine ? 'tray' : 'kb',
  });
}
function rBoth(v) {
  const c = v.pair;
  play({ key: 'both' + c.mine, layers: [{ id: c.mine, by: App.me }], draw: c.mine, bar: pairBar(v, 'Same thought?'), word: wordHTML(c.word, `Both of you answer. Don't let ${esc(nameOf(c.mate))} see`), dock: 'tray' });
}
function rMatch(v) {
  const c = v.pair;
  mount('match' + c.step, `<div class="play"><div id="bar" class="bar"></div><div id="word" class="word"></div><div class="two"><div>${FRAME('a', 'slim')}<b>You</b></div><div>${FRAME('b', 'slim')}<b id="mate"></b></div></div><div id="dock" class="dock"></div></div>`);
  fill('bar', `<div class="grow">${pairBar(v, 'Same thought?')}</div><div class="timer" id="tm"><i></i><b></b></div>`);
  fill('word', wordHTML(c.word, 'The question')); fill('mate', esc(nameOf(c.mate)));
  R.boards.a.show([inkOf(c.mine, App.me)]); R.boards.b.show([inkOf(c.theirs, c.mate)]);
  if (inkOf(c.theirs, c.mate).empty) askInk(c.theirs, c.mate);
  fill('dock', c.same === null ? `<p class="wait">Be honest. Did you draw the same thing?</p><div class="row"><button class="btn red grow" data-act="same" data-v="0">Not the same</button><button class="btn primary grow" data-act="same" data-v="1">Same!</button></div>` : `<p class="wait">You said ${c.same ? 'same' : 'not the same'}. ${c.mateVoted ? 'Waiting for the other pairs…' : `Waiting for ${esc(nameOf(c.mate))}…`}</p>`);
}
const heart = (pct) => `<svg class="heart" viewBox="0 0 100 92"><defs><clipPath id="hc"><path d="M50 88C22 66 4 48 6 27 8 6 36-2 50 18 64-2 92 6 94 27c2 21-16 39-44 61z"/></clipPath></defs><g clip-path="url(#hc)"><rect width="100" height="92" fill="#f3d9da"/><rect class="lvl" width="100" height="92" y="${92 - pct * 0.92}" fill="#d3323a"/></g><path d="M50 88C22 66 4 48 6 27 8 6 36-2 50 18 64-2 92 6 94 27c2 21-16 39-44 61z" fill="none" stroke="#1d2b33" stroke-width="3"/><text x="50" y="52">${pct}%</text></svg>`;
function rPairOver(v) {
  const c = v.pair;
  result(v, 'pair' + c.step, `<div class="center"><small>${c.kind === 'both' ? 'The question' : 'It was'}</small><h1>${esc(c.word.a)}</h1><p>${esc(c.word.b)}</p></div>${[...c.board].sort((a, b) => (b.id === v.myTeam) - (a.id === v.myTeam) || b.chem - a.chem).map((b) => `<section class="paper pairrow">${b.layers.map((l) => thumb([l])).join('')}<div class="grow"><b>${esc(names(b.members))}</b><small>${c.kind === 'both' ? (b.pts === 100 ? 'Same thought' : b.pts ? 'You can\'t even agree on that' : 'Different worlds') : b.pts ? 'Got it' : 'Missed it'}: ${b.pts}</small></div>${heart(b.chem)}</section>`).join('')}`, c.step === c.of ? 'See the results' : 'Next');
}

// ---------- Penyamar ----------
const colorOf = (f, id) => CHALKS[f.order.indexOf(id) % 7];
function rRole(v) {
  const f = v.fk;
  mount('role' + f.round, '<div class="play"><div id="bar" class="bar"></div><div class="mid grow" id="mid"></div><footer id="foot"></footer></div>');
  fill('bar', `<div class="grow"><b>Picture ${f.round}</b><small>of ${f.of}</small></div><div class="timer" id="tm"><i></i><b></b></div>`);
  fill('mid', `<p>Hide your screen from the others.</p><button class="slip" data-peek><span class="cover"><b>Press and hold</b><small>to read your word</small></span><span class="inside ${f.isFake ? 'fake' : ''}">${f.isFake ? `<small>${esc(App.view.settings.lang === 'ms' ? CAT_MS[f.cat] : f.cat)}</small><b>You are the Penyamar</b><em>You don't know the word. Blend in.</em>` : `<small>${esc(App.view.settings.lang === 'ms' ? CAT_MS[f.cat] : f.cat)}</small><b>${esc(f.word.a)}</b><em>${esc(f.word.b)}</em>`}</span></button>`);
  fill('foot', f.ready ? '<small>Waiting for the others…</small>' : '<button class="btn primary block" data-act="ready">I know my part</button>');
}
const fkHeads = (v, f, o = {}) => `${f.order.map((id) => `<div class="hd ${o.turn === id ? 'turn' : ''}" style="--ch:${colorOf(f, id)}">${avHTML(id, 'ring')}<small>${esc(nameOf(id))}</small></div>`).join('')}`;
const fkWord = (f) => (f.isFake ? `<div class="secret"><small>You are the Penyamar</small><b>${esc(App.view.settings.lang === 'ms' ? CAT_MS[f.cat] : f.cat)}</b></div>` : wordHTML(f.word, 'The word'));
function rLine(v) {
  const f = v.fk, mine = f.turn === App.me, l = f.layers[f.layers.length - 1];
  play({
    key: 'fk' + f.round, layers: f.layers, draw: mine ? l.id : null, single: colorOf(f, App.me),
    bar: `<b>${mine ? 'Your line' : esc(nameOf(f.turn)) + '\'s line'}</b><small>lap ${f.step < f.order.length ? 1 : 2} of 2</small>`,
    word: `<div class="hidew" data-peek>${fkWord(f)}<span>Hold to see the word</span></div>`, heads: fkHeads(v, f, { turn: f.turn }),
    dock: `<p class="wait">${mine ? 'Draw <b>one line</b>. It ends when you lift your finger.' : 'Watch closely. Who looks unsure?'}</p>`,
  });
}
function rVote(v) {
  const f = v.fk;
  play({
    key: 'fk' + f.round, layers: f.layers, bar: '<b>Who is the Penyamar?</b><small>talk it out, then vote</small>', word: `<div class="hidew" data-peek>${fkWord(f)}<span>Hold to see the word</span></div>`,
    dock: `<div class="votes">${f.order.filter((id) => id !== App.me).map((id) => `<button class="${f.myVote === id ? 'on' : ''}" data-act="vote" data-id="${esc(id)}" style="--ch:${colorOf(f, id)}">${avHTML(id, 'ring')}<b>${esc(nameOf(id))}</b></button>`).join('')}</div><p class="wait">${f.voted.length} of ${v.players.length} voted${f.myVote ? '. Tap another name to change yours.' : ''}</p>`,
  });
}
function rLast(v) {
  const f = v.fk, me = f.fake === App.me;
  play({
    key: 'last' + f.round, layers: f.layers, bar: `<b>${me ? 'Caught!' : esc(nameOf(f.fake)) + ' is caught'}</b><small>one last chance</small>`,
    word: me ? '<div class="secret"><small>Guess the word and you still win</small><b>What was it?</b></div>' : fkWord(f), dock: me ? 'kb' : `<p class="wait">${esc(nameOf(f.fake))} gets one guess at the word. Say nothing.</p>`,
  });
}
function rFakeOver(v) {
  const f = v.fk, me = f.fake === App.me;
  result(v, 'fk' + f.round, `<div class="show">${thumb(f.layers, 'big')}<div><small>${me ? 'You were' : 'The Penyamar was'}</small><h1>${me ? 'the Penyamar' : esc(nameOf(f.fake))}</h1><p>The word was <b>${esc(f.word.a)}</b></p><p class="by">${f.win === 'artists' ? `Caught${f.guess ? `, and guessed "${esc(f.guess)}"` : ''}. The artists win.` : f.caught ? 'Caught, but guessed the word. The Penyamar wins.' : 'Nobody could prove it. The Penyamar wins.'}</p></div></div>${gainRows(v, f.gains, (p) => (f.votes[p.id] ? `voted ${esc(nameOf(f.votes[p.id]))}` : ''))}`, f.round === f.of ? 'See the results' : 'Next picture');
}

// ---------- the end ----------
const CHEM_TXT = [[90, 'One brain, two bodies'], [70, 'You finish each other\'s sentences'], [50, 'Solid. Needs more teh tarik together'], [30, 'Nice to meet you two'], [0, 'Have you actually met?']];
function rOver(v) {
  const r = v.result, chem = r.mode === 'sehati', duo = r.mode === 'duo';
  const rank = duo || chem ? [...new Set(v.players.map((p) => p.team))].map((t) => ({ ids: v.players.filter((p) => p.team === t).map((p) => p.id), team: t, score: v.players.find((p) => p.team === t).score })) : v.players.map((p) => ({ ids: [p.id], score: p.score }));
  rank.sort((a, b) => b.score - a.score);
  const top = Math.max(1, rank[0].score), win = rank.filter((x) => x.score === rank[0].score && x.score > 0);
  const title = !win.length ? 'Nobody scored' : win.length > 1 ? 'It\'s a tie' : `${esc(names(win[0].ids))} ${win[0].ids.length > 1 || win[0].ids[0] === App.me ? 'win' : 'wins'}`;
  mount('over', '<div class="play"><div id="bar" class="bar"></div><div class="scroll" id="mid"></div><footer id="foot"></footer></div>');
  fill('bar', topHTML('Report card'));
  fill('mid', `<div class="center winner"><div class="faces">${win.slice(0, 3).flatMap((w) => w.ids).slice(0, 6).map((id) => avHTML(id, 'xl')).join('')}</div><h1>${title}</h1>${chem && rank[0].score ? `<p>${CHEM_TXT.find(([n]) => rank[0].score >= n)[1]}</p>` : ''}</div>
    <section class="paper report">${rank.map((x) => `<div class="rk"><b>${rank.filter((y) => y.score > x.score).length + 1}</b>${x.ids.map((id) => avHTML(id)).join('')}<div class="grow"><strong>${esc(names(x.ids))}</strong>${chem ? `<small>${CHEM_TXT.find(([n]) => x.score >= n)[1]}</small>` : ''}<i style="--w:${(x.score / (chem ? 100 : top)) * 100}%;--t:${x.team != null ? TEAMS[x.team][1] : '#2f6b54'}"></i></div><em>${x.score}${chem ? '%' : ''}</em></div>`).join('')}</section>
    ${r.awards.length ? `<section class="paper awards">${r.awards.map((a) => `<div>${avHTML(a.id)}<div><b>${esc(a.title)}: ${esc(nameOf(a.id))}</b><small>${esc(a.note)}</small></div></div>`).join('')}</section>` : ''}
    ${App.album.length ? `<h2>The album</h2><p class="note">Tap a drawing to see it big or save it.</p><div class="album">${App.album.map((a) => `<figure data-act="view" data-l="${esc(a.key)}" data-t="${esc(a.title)}">${thumb(a.key)}<figcaption>${esc(a.title)}<small>${a.by ? esc(nameOf(a.by)) : 'everyone'}</small></figcaption></figure>`).join('')}</div>` : ''}`);
  fill('foot', App.mode === 'host' ? '<div class="row"><button class="btn grow" data-act="toLobby">Back to lobby</button><button class="btn primary grow" data-act="start">Play again</button></div>' : '<small>Waiting for the host…</small>');
}

// ======================================================================
// sheets
// ======================================================================
function sheet(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog">${html}</div>`; m.classList.add('on'); }
function closeSheet() { const m = $('#modal'); m.classList.remove('on'); m.innerHTML = ''; App.confirm = null; }
function ask(title, text, yes, fn) { sheet(`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn grow" data-act="close">Cancel</button><button class="btn red grow" data-act="yes">${yes}</button></div>`); App.confirm = fn; }
const RULES = {
  bebas: ['Take turns with the chalk. Pick one of three words: hard ones pay x1.5 or x2.', 'Everyone else guesses, in Malay or English. The faster you get it, the more you score (50 to 200, times the word).', 'The artist earns the average of what all the guessers scored, so draw for everybody.', 'Letters appear when time runs low. A near miss tells you "so close", and nobody else sees that guess.', 'Shouting: no typing. Yell it, the artist taps whoever was first, and you both score.'],
  duo: ['Every team gets the same words in the same order, at the same time.', 'One partner draws, the other types. Got it? The next word comes straight away.', 'Stuck? The artist can pass, three times a round.', 'Partners swap every round. Most words guessed wins. A tie goes to a 30-second decider.'],
  sehati: ['Played in pairs. Three kinds of question take turns: you draw, your partner draws, then both of you answer the same question by drawing.', 'Drawing and guessing: up to 100%, quick is better, each wrong guess costs a little.', 'Both answer: the boards are shown side by side. Both tap "Same" for 100%. If only one of you does, 35%.', 'Your chemistry is the average of it all.'],
  penyamar: ['Everyone gets the same secret word, except one: the Penyamar only knows the category.', 'Take turns adding one line to the same picture, two laps. Show that you know the word, but don\'t make it easy for the Penyamar.', 'Talk, then vote. A tie lets the Penyamar escape.', 'Caught? The Penyamar gets one guess at the word and steals the win if it\'s right.', 'Penyamar wins: 200. Artists win: 100 each. Voting for the right person: 50.'],
};
function rulesSheet(m) {
  sheet(`<h2>Rules</h2><div class="tabs">${Object.keys(MODES).map((k) => `<button class="${k === m ? 'on' : ''}" data-act="rules" data-m="${k}">${MODES[k].name}</button>`).join('')}</div>
    <div class="rhead">${modeArt(m)}<p>${MODE_TXT[m][1]}</p></div><ol>${RULES[m].map((x) => `<li>${x}</li>`).join('')}</ol>
    <h3>Always</h3><ul><li>No letters or numbers on the board.</li><li>The artist doesn't talk, point or act it out.</li><li>No peeking at someone else's phone.</li></ul><button class="btn primary block" data-act="close">Got it</button>`);
}
function menuSheet() {
  const v = App.view, host = App.mode === 'host', live = v && !['lobby', 'over'].includes(v.phase);
  sheet(`<h2>Menu</h2><div class="stack"><button class="btn block" data-act="rules">${ico('book')}Rules</button><button class="btn block" data-act="mute">${ico(sfx.muted ? 'mute' : 'sound')}${sfx.muted ? 'Turn sound on' : 'Turn sound off'}</button>
    ${host && live ? '<button class="btn block" data-act="skip">Skip this part</button><button class="btn block" data-act="endGame">End the game now</button>' : ''}
    <button class="btn red block" data-act="${host ? 'closeRoom' : 'leave'}">${host ? 'Close the room for everyone' : 'Leave the room'}</button><button class="btn ghost block" data-act="close">Back to the game</button></div>`);
}
function drawQR() {
  try { const q = window.qrcode(0, 'M'); q.addData(inviteLink()); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (_) { $('#qr')?.remove(); }
}
function inviteLink() { const b = App.bus ? App.bus.brokerIdx : 0; return `${location.origin}${location.pathname}?join=${App.code}${b > 0 ? '&b=' + b : ''}`; }
function viewSheet(l, title) {
  sheet(`<div class="bigpic">${thumb(l, 'big')}</div><h2>${esc(title)}</h2><div class="row"><button class="btn grow" data-act="close">Close</button><button class="btn primary grow" data-act="savePic" data-l="${esc(l)}" data-t="${esc(title)}">${ico('save')}Save</button></div>`);
  paintThumbs();
}
async function savePic(l, title) {
  await document.fonts.load('56px "Londrina Solid"').catch(() => {});
  toPicture(inkList(l), title).toBlob(async (blob) => {
    const file = new File([blob], `teka-${title.replace(/[^\w]+/g, '-').toLowerCase()}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] }) && navigator.maxTouchPoints > 0) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}

// ======================================================================
// input
// ======================================================================
function readProfile() { const n = ($('#nameIn')?.value || '').trim().slice(0, 16); if (n) App.profile.name = n; store.set('profile', App.profile); return n; }
const failConnect = (e) => { console.error(e); toast('Could not connect. Check your internet and try again.'); teardown(); };
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const a = t.dataset.act, v = App.view;
  if (!['hold', 'toTeam', 'vote'].includes(a)) sfx.play('tap');
  switch (a) {
    case 'nextColor': readProfile(); App.profile.emoji = 'c' + ((Number(App.profile.emoji[1]) + 1) % 8); store.set('profile', App.profile); render(); break;
    case 'pickCamera': readProfile(); $('#camPick').click(); break;
    case 'pickGallery': readProfile(); $('#filePick').click(); break;
    case 'clearPhoto': readProfile(); App.profile.photo = null; store.set('profile', App.profile); render(); break;
    case 'hostInstead': readProfile(); go('home'); break;
    case 'doCreate': case 'doJoin': {
      sfx.unlock(); keepAwake();
      if (!readProfile()) { toast('Write your name first.'); $('#nameIn')?.focus(); return; }
      if (a === 'doJoin') {
        const code = ($('#codeIn')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 5) { toast('Room codes have 5 characters.'); $('#codeIn')?.focus(); return; }
        try { await clientJoin(code, params.get('b') != null && params.get('join') === code ? Number(params.get('b')) : null); } catch (err) { failConnect(err); }
      } else { go('connecting', { msg: 'Cleaning the board…' }); try { await hostCreate(); } catch (err) { failConnect(err); } }
      break;
    }
    case 'resumeHost': go('connecting', { msg: 'Reopening your room…' }); try { await hostResume(store.get('host')); } catch (err) { failConnect(err); } break;
    case 'rejoin': { const l = store.get('last'); readProfile(); try { await clientJoin(l.code, l.broker ?? null); } catch (err) { failConnect(err); } break; }
    case 'cancel': teardown(); break;
    case 'rules': rulesSheet(t.dataset.m || v?.settings.mode || 'bebas'); break;
    case 'close': closeSheet(); break;
    case 'yes': { const f = App.confirm; closeSheet(); f?.(); break; }
    case 'mute': sfx.setMuted(!sfx.muted); if ($('#modal').classList.contains('on')) menuSheet(); render(); break;
    case 'testSound': testSound(); break;
    case 'menu': menuSheet(); break;
    case 'share': {
      const link = inviteLink();
      if (navigator.share) { try { await navigator.share({ title: 'TEKA!', text: `Join my TEKA! room, code ${App.code}`, url: link }); } catch (_) {} } else navigator.clipboard?.writeText(link).then(() => toast('Invite link copied.'), () => toast(link));
      break;
    }
    case 'copy': navigator.clipboard?.writeText(inviteLink()).then(() => toast('Invite link copied.'), () => toast(inviteLink())); break;
    case 'set': {
      const k = t.dataset.k; let val = t.dataset.v;
      if (['secs', 'rounds', 'teams'].includes(k)) val = Number(val);
      if (k === 'twist') val = val === 'true';
      App.held = null;
      act({ type: 'settings', patch: { [k]: val } });
      const { seats, customN, shape, ...keep } = App.view.settings; store.set('settings', keep);
      break;
    }
    case 'hold': if (['duo', 'sehati'].includes(v.settings.mode)) { if (App.held && App.held !== t.dataset.id) { act({ type: 'team', target: App.held, team: P(t.dataset.id).team }); App.held = null; } else App.held = App.held ? null : t.dataset.id; sfx.play('pop'); render(); } break;
    case 'toTeam': if (App.mode === 'host' ? App.held : true) { act({ type: 'team', target: App.held || undefined, team: Number(t.dataset.t) }); App.held = null; sfx.play('stamp'); render(); } break;
    case 'shuffleTeams': App.held = null; act({ type: 'shuffleTeams' }); break;
    case 'kick': act({ type: 'kick', target: t.dataset.id }); break;
    case 'addBot': addBot(); break;
    case 'ownWords': sheet(`<h2>Your own words</h2><p>Names, places, inside jokes. One per line. They get mixed in with the normal words, and only this phone sees the list.</p><textarea id="own" rows="7" maxlength="2400" placeholder="Cikgu Ros&#10;Kedai Pak Mat">${esc(App.custom)}</textarea><button class="btn primary block" data-act="saveWords">Save</button>`); break;
    case 'saveWords': App.custom = $('#own').value; store.set('custom', App.custom); act({ type: 'settings', patch: { custom: customList() } }); closeSheet(); break;
    case 'start': act({ type: 'start' }); break;
    case 'toLobby': act({ type: 'lobby' }); break;
    case 'next': act({ type: 'next' }); break;
    case 'skip': closeSheet(); act({ type: 'skip' }); break;
    case 'pick': act({ type: 'pick', i: Number(t.dataset.i) }); break;
    case 'got': act({ type: 'got', target: t.dataset.id }); break;
    case 'giveup': ask('Give up this drawing?', 'The word is shown, and whoever already guessed it keeps their points.', 'Give up', () => act({ type: 'giveup' })); break;
    case 'pass': flushInk(); act({ type: 'pass' }); break;
    case 'same': act({ type: 'same', yes: t.dataset.v === '1' }); break;
    case 'ready': act({ type: 'ready' }); break;
    case 'vote': act({ type: 'vote', target: t.dataset.id }); break;
    case 'view': viewSheet(t.dataset.l, t.dataset.t); break;
    case 'savePic': savePic(t.dataset.l, t.dataset.t); break;
    case 'endGame': ask('End the game?', 'Everyone goes to the results with the points they have now.', 'End it', () => act({ type: 'end' })); break;
    case 'closeRoom': ask('Close the room?', 'Everyone is sent home and the code stops working.', 'Close it', closeRoom); break;
    case 'leave': ask('Leave the room?', 'You can come back with the same code.', 'Leave', () => { if (App.view?.phase === 'lobby') { act({ type: 'leave' }); App.bus?.publish('av/' + App.me, null, { retain: true }); store.del('last'); } setTimeout(teardown, 300); }); break;
    default: break;
  }
});
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeSheet(); });

// the chalk tray, the letter keys and "hold to…" react on touch-down, not on click
let wipeT = null;
function wipeStop() { clearTimeout(wipeT); wipeT = null; $('.tb.hold')?.classList.remove('going'); }
document.addEventListener('pointerdown', (e) => {
  const tool = e.target.closest('[data-tool]'), key = e.target.closest('[data-key]'), peek = e.target.closest('[data-peek]');
  if (peek) { peek.classList.add('open'); sfx.play('reveal', { vol: 0.5 }); e.preventDefault(); return; }
  if (key) { e.preventDefault(); press(key.dataset.key); key.classList.add('hit'); setTimeout(() => key.classList.remove('hit'), 110); return; }
  if (!tool) return;
  e.preventDefault();
  const k = tool.dataset.tool, layer = App.view && drawingNow(App.view), b = R.boards.main;
  if (k === 'undo') { if (App.mayWipe && layer && !inkOf(layer, App.me).empty) { localInk(layer, App.me, [['u']]); b.input.undo?.(); sfx.play('pop'); } return; }
  if (k === 'wipe') {
    if (!App.mayWipe || !layer) return;
    tool.classList.add('going');
    wipeT = setTimeout(() => { wipeStop(); if (drawingNow(App.view) !== layer) return; localInk(layer, App.me, [['x']]); b.input.undo?.(); sfx.play('wipe'); vibrate(40); b.el.classList.remove('wiped'); void b.el.offsetWidth; b.el.classList.add('wiped'); }, 450);
    return;
  }
  if (k === 'd') App.tool.duster = true;
  if (k[0] === 'c') { App.tool.c = Number(k[1]); App.tool.duster = false; }
  if (k[0] === 'w') App.tool.w = Number(k[1]);
  sfx.play('chalk', { vol: 0.6 }); vibrate(8);
  render();
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { wipeStop(); $$('[data-peek].open').forEach((x) => x.classList.remove('open')); });
document.addEventListener('contextmenu', (e) => { if (e.target.closest('.play,[data-tool]')) e.preventDefault(); });
function press(k) {
  if (!$('#typed')) return;
  if (k === 'send') {
    const text = App.typed.trim();
    if (text) { act({ type: 'guess', text }); App.typed = ''; }
  } else if (k === 'back') App.typed = App.typed.slice(0, -1);
  else if (App.typed.length < 30) App.typed += k === 'space' ? ' ' : k.toLowerCase();
  if (k !== 'send') sfx.play('key');
  paintTyped();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
  if (e.target.matches?.('input,textarea')) { if (e.key === 'Enter' && e.target.id === 'codeIn') $('[data-act="doJoin"]')?.click(); return; }
  if (!$('#typed') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key === 'Enter' ? 'send' : e.key === 'Backspace' ? 'back' : e.key === ' ' ? 'space' : /^[a-z0-9]$/i.test(e.key) ? e.key : null;
  if (k) { e.preventDefault(); press(k); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'codeIn') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (e.target.id === 'nameIn') { App.profile.name = e.target.value.trim().slice(0, 16); store.set('profile', App.profile); render(); }
});
// seats
document.addEventListener('pointerdown', (e) => {
  const seat = e.target.closest('.arranger.host .seat');
  if (!seat || !App.view) return;
  e.preventDefault();
  App.arr = { pid: seat.dataset.pid, seats: JSON.parse(JSON.stringify(seatsOf(App.view))), box: $('#arranger').getBoundingClientRect() };
});
document.addEventListener('pointermove', (e) => {
  const d = App.arr;
  if (!d) return;
  const lim = (n) => Math.max(0.07, Math.min(0.93, n));
  d.seats[d.pid] = [lim((e.clientX - d.box.left) / d.box.width), lim((e.clientY - d.box.top) / d.box.height)];
  const el = $(`.seat[data-pid="${CSS.escape(d.pid)}"]`);
  if (el) { el.style.left = d.seats[d.pid][0] * 100 + '%'; el.style.top = d.seats[d.pid][1] * 100 + '%'; el.classList.add('drag'); }
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { const d = App.arr; if (d) { App.arr = null; sfx.play('stamp', { vol: 0.6 }); act({ type: 'arrange', seats: d.seats }); } });

// ---------- the timer is a stick of chalk that wears down ----------
let lastSec = null;
setInterval(() => {
  const v = App.view;
  if (!v || !App.endAt) return;
  const left = Math.max(0, App.endAt - Date.now()), sec = Math.ceil(left / 1000);
  const tm = $('#tm');
  if (tm) { tm.style.setProperty('--p', v.total ? left / v.total : 0); const t = tm.lastElementChild; if (t.textContent !== String(sec)) t.textContent = sec; tm.classList.toggle('low', sec <= 10); }
  const c = $('#count');
  if (c) { const n = sec > 3 ? '' : String(Math.max(1, sec)); if (c.textContent !== n) { c.textContent = n; c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit'); } }
  if (sec !== lastSec) { if (sec <= 10 && sec > 0 && ['draw', 'race', 'pdraw', 'pboth', 'line'].includes(v.phase)) sfx.play('tick', { vol: sec <= 3 ? 1.3 : 0.8 }); lastSec = sec; }
}, 100);

// ======================================================================
// INTRO — the title is written on a full-screen board; tap and the duster wipes it away
// ======================================================================
function showSplash() {
  const el = document.createElement('div');
  el.id = 'splash';
  el.innerHTML = '<div class="slate"></div><div class="sp-beta">BETA</div><div class="sp-by">made by <b>mnm</b></div><div class="sp-tap">tap to start</div>';
  document.body.append(el);
  const b = new Board(el.firstChild), ink = new Ink('s', 's');
  b.show([ink]);
  const h = 1000 * innerHeight / innerWidth;
  const stop = writeTitle(ink, h * 0.36, { onOp: () => b.update(ink), onDrag: () => sfx.scratch(30), speed: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1e5 : 24, done: () => el.classList.add('done') });
  let over = false;
  const out = () => {
    if (over) return;
    over = true; stop(); sfx.unlock(); sfx.play('wipe');
    el.classList.add('out');
    setTimeout(() => { el.remove(); b.destroy(); App.afterSplash?.(); App.afterSplash = null; }, 620);
  };
  el.addEventListener('pointerup', out); setTimeout(out, 4600);
}

// ======================================================================
// start
// ======================================================================
function route() {
  const join = (params.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (join.length !== 5) { go('home'); return; }
  if (params.has('auto') && params.get('name')) { // test bench players join by themselves
    App.profile = { name: params.get('name').slice(0, 16), emoji: /^c\d$/.test(params.get('emoji') || '') ? params.get('emoji') : 'c1' };
    clientJoin(join).catch(failConnect); return;
  }
  const last = store.get('last');
  if (last && last.code === join && !last.host && store.get('id_' + join) && App.profile.name) { clientJoin(join, params.get('b') != null ? Number(params.get('b')) : last.broker ?? null).catch(failConnect); return; }
  go('home', { code: join });
}
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  let done = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!done && !App.mode && App.hadSW) { done = true; location.reload(); } });
  App.hadSW = !!navigator.serviceWorker.controller;
}
if (DEV || params.get('slot')?.startsWith('bench')) window.__teka = { App, R, act, localInk, think };
if (!params.has('auto') && window.top === window) showSplash();
route();
