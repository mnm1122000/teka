// TEKA! — rules engine. Pure state machine: no DOM, no network, no clock (the caller passes `now`).
// Runs on the host phone only. Everyone else receives viewFor(pid), which never contains a word
// that player isn't allowed to know. Drawings don't pass through here: the engine only hands out
// layer ids ("L7"), and the phone that owns a layer publishes its chalk lines straight to the room.
import { WORDS, SEHATI } from './words.js';

export const MAX_PLAYERS = 12;
export const SECS = [45, 60, 80, 100];
export const ROUNDS = [1, 2, 3];
export const MULT = { 1: 1, 2: 1.5, 3: 2 };
export const PASSES = 3;
export const TWISTS = ['blind', 'oneline', 'mirror'];
export const MODES = {
  bebas: { min: 3, name: 'Bebas' },
  duo: { min: 4, name: 'Duo Lawan Duo' },
  sehati: { min: 2, name: 'Sehati' },
  penyamar: { min: 4, name: 'Penyamar' },
};
const PICK_MS = 15000, REVEAL_MS = 9000, READY_MS = 5000, BOTH_MS = 30000, MATCH_MS = 25000;
const ROLE_MS = 15000, LINE_MS = 20000, VOTE_MS = 75000, LAST_MS = 30000, SUDDEN_MS = 30000;

// ---------- guesses ----------
export const squash = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// 'yes' | 'close' | 'no'
export function judge(word, text) {
  const g = squash(text);
  if (!g) return 'no';
  const answers = [word.ms, word.en, ...(word.alt || [])];
  const bare = squash(String(text).replace(/^\s*(a|an|the)\s+/i, ''));
  for (const a of answers) if (squash(a) === g || squash(a) === bare) return 'yes';
  for (const a of answers) {
    const s = squash(a);
    if ((s.length >= 8 && lev(s, g) <= 2) || (s.length >= 4 && lev(s, g) <= 1)) return 'close';
    const parts = a.split(/[\s-]+/);
    if (parts.length > 1 && g.length >= 4 && parts.some((p) => squash(p) === g)) return 'close';
  }
  return 'no';
}
const isLetter = (c) => /[\p{L}\p{N}]/u.test(c);
export function blanks(text, shown = []) {
  return [...text].map((c, i) => (isLetter(c) && !shown.includes(i) ? '_' : c)).join('');
}

const ok = { ok: true };
const no = (error) => ({ ok: false, error });

export class Game {
  static create(code, host) {
    const g = new Game({
      code, hostId: host.id, phase: 'lobby', players: [], endsAt: 0, total: 0, lc: 0, used: [], usedP: [],
      settings: { mode: 'bebas', lang: 'ms', secs: 80, rounds: 1, answer: 'type', twist: false, teams: 2, custom: [], seats: null, shape: 'round' },
    });
    g.addPlayer(host);
    return g;
  }
  constructor(s, rng = Math.random) { this.s = s; this.rng = rng; this.ev = []; }

  // ---------- helpers ----------
  p(id) { return this.s.players.find((p) => p.id === id); }
  emit(type, data = {}) { this.ev.push({ type, ...data }); }
  drainEvents() { const e = this.ev; this.ev = []; return e; }
  rnd(n) { return Math.floor(this.rng() * n); }
  shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = this.rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  layer() { return 'L' + (++this.s.lc); }
  set(phase, ms, now) { this.s.phase = phase; this.s.total = ms; this.s.endsAt = ms ? now + ms : 0; }
  main(w) { return this.s.settings.lang === 'en' ? w.en : w.ms; }
  other(w) { const o = this.s.settings.lang === 'en' ? w.ms : w.en; return o === this.main(w) ? '' : o; }

  // a word nobody has seen in this room yet (own words are mixed in)
  word(d = null) {
    const s = this.s;
    const own = s.settings.custom.map((t, i) => ({ id: 'c' + i + t, ms: t, en: t, alt: [], cat: 'Custom', d: 2 }));
    if (own.length && this.rng() < 0.35) {
      const fresh = own.filter((w) => !s.used.includes(w.id));
      if (fresh.length) { const w = fresh[this.rnd(fresh.length)]; s.used.push(w.id); return w; }
    }
    const pool = WORDS.filter((w) => d == null || w.d === d);
    let fresh = pool.filter((w) => !s.used.includes(w.id));
    if (!fresh.length) { const ids = new Set(pool.map((w) => w.id)); s.used = s.used.filter((id) => !ids.has(id)); fresh = pool; }
    const w = fresh[this.rnd(fresh.length)];
    s.used.push(w.id);
    return w;
  }
  prompt() {
    const s = this.s;
    let fresh = SEHATI.filter((w) => !s.usedP.includes(w.id));
    if (!fresh.length) { s.usedP = []; fresh = SEHATI; }
    const w = fresh[this.rnd(fresh.length)];
    s.usedP.push(w.id);
    return w;
  }

  // ---------- lobby ----------
  addPlayer({ id, name, emoji, bot = false }) {
    const s = this.s;
    const cur = this.p(id);
    name = String(name || '').trim().slice(0, 16) || 'Player';
    if (cur) { if (s.phase === 'lobby') { cur.name = name; cur.emoji = emoji; } return { ok: true, rejoin: true }; }
    if (s.phase !== 'lobby') return no('This game has already started.');
    if (s.players.length >= MAX_PLAYERS) return no('The room is full.');
    s.players.push({ id, name, emoji: /^c\d$/.test(emoji) ? emoji : 'c0', bot, score: 0, team: 0, st: null });
    this.p(id).team = this.smallestTeam(id);
    this.emit('join', { by: id });
    return { ok: true };
  }
  teamCount() { return this.s.settings.mode === 'sehati' ? Math.max(1, Math.floor(this.s.players.length / 2)) : this.s.settings.teams; }
  smallestTeam(skip) {
    const n = this.teamCount();
    const c = Array(n).fill(0);
    this.s.players.forEach((p) => { if (p.id !== skip && p.team < n) c[p.team]++; });
    return c.indexOf(Math.min(...c));
  }
  dealTeams(shuffle) {
    const n = this.teamCount();
    const list = shuffle ? this.shuffle(this.s.players) : this.s.players;
    list.forEach((p, i) => { p.team = this.s.settings.mode === 'sehati' ? Math.min(n - 1, Math.floor(i / 2)) : i % n; });
  }
  teams() {
    const out = [];
    this.s.players.forEach((p) => { (out[p.team] ||= { id: p.team, members: [] }).members.push(p.id); });
    return out.filter(Boolean);
  }
  // why the game can't start yet (null = it can)
  blocker() {
    const s = this.s, m = MODES[s.settings.mode], n = s.players.length;
    if (n < m.min) return `${m.name} needs at least ${m.min} players`;
    if (s.settings.mode === 'duo') {
      const t = this.teams();
      if (t.length < 2) return 'You need at least two teams';
      if (t.some((x) => x.members.length < 2)) return 'Every team needs 2 players or more';
    }
    if (s.settings.mode === 'sehati') {
      if (n % 2) return 'Sehati is played in pairs: you need an even number';
      if (this.teams().some((x) => x.members.length !== 2)) return 'Every pair needs exactly 2 players';
    }
    return null;
  }

  // ---------- actions ----------
  handle(pid, a, now) {
    const s = this.s, me = this.p(pid);
    if (!me) return no('You are not in this room.');
    const host = pid === s.hostId;
    const lobby = s.phase === 'lobby';
    switch (a.type) {
      case 'settings': {
        if (!host || !lobby) return no('Only the host can change this, in the lobby.');
        const q = a.patch || {}, t = s.settings, was = t.mode + t.teams;
        if (MODES[q.mode]) t.mode = q.mode;
        if (['ms', 'en'].includes(q.lang)) t.lang = q.lang;
        if (SECS.includes(q.secs)) t.secs = q.secs;
        if (ROUNDS.includes(q.rounds)) t.rounds = q.rounds;
        if (['type', 'shout'].includes(q.answer)) t.answer = q.answer;
        if (typeof q.twist === 'boolean') t.twist = q.twist;
        if ([2, 3, 4].includes(q.teams)) t.teams = q.teams;
        if (['round', 'long'].includes(q.shape)) t.shape = q.shape;
        if (Array.isArray(q.custom)) t.custom = [...new Set(q.custom.map((x) => String(x).trim().slice(0, 28)).filter((x) => squash(x)))].slice(0, 80);
        if (was !== t.mode + t.teams) this.dealTeams(false);
        return ok;
      }
      case 'arrange': {
        if (!host || !lobby || !a.seats) return no('Only the host can move seats.');
        const seats = {};
        for (const p of s.players) { const q = a.seats[p.id]; if (Array.isArray(q) && q.every(Number.isFinite)) seats[p.id] = [q[0], q[1]]; }
        s.settings.seats = seats;
        return ok;
      }
      case 'team': {
        if (!lobby) return no('Teams are locked during a game.');
        const who = host && a.target ? this.p(a.target) : me;
        if (!who || !Number.isInteger(a.team) || a.team < 0 || a.team >= this.teamCount()) return no('That team does not exist.');
        if (s.settings.mode === 'sehati') { // pairs always hold 2: swap places with someone
          const there = s.players.filter((p) => p.team === a.team && p.id !== who.id);
          if (there.length >= 2) there[there.length - 1].team = who.team;
        }
        who.team = a.team;
        return ok;
      }
      case 'shuffleTeams': if (!host || !lobby) return no('Only the host can shuffle.'); this.dealTeams(true); this.emit('shuffled'); return ok;
      case 'kick': if (!host || !lobby || a.target === pid) return no('You can only remove players in the lobby.'); s.players = s.players.filter((p) => p.id !== a.target); this.emit('kicked', { who: a.target }); return ok;
      case 'leave': if (host || !lobby) return ok; s.players = s.players.filter((p) => p.id !== pid); return ok;
      case 'start': {
        if (!host) return no('Only the host can start.');
        if (!lobby && s.phase !== 'over') return no('A game is already running.');
        const b = this.blocker();
        if (b) return no(b);
        this.start(now);
        return ok;
      }
      case 'lobby': if (!host) return no('Only the host can do that.'); this.set('lobby', 0, now); return ok;
      case 'end': if (!host || lobby) return no('Only the host can do that.'); this.finish(now); return ok;
      case 'next': if (!host) return no('Only the host can do that.'); return this.next(now);
      case 'skip': if (!host || lobby || s.phase === 'over') return no('Nothing to skip.'); this.timeout(now); return ok;
      case 'guess': return this.guess(me, a.text, now);
      default: break;
    }
    const f = this['on_' + a.type];
    return typeof a.type === 'string' && Object.hasOwn(Game.prototype, 'on_' + a.type) ? f.call(this, me, a, now) : no('Unknown action.');
  }

  start(now) {
    const s = this.s;
    s.players.forEach((p) => { p.score = 0; p.st = { right: 0, wrong: 0, art: 0, fast: null, fooled: 0 }; });
    s.result = null; s.turn = null; s.race = null; s.pair = null; s.fk = null;
    s.order = this.seatOrder();
    this.emit('start', { mode: s.settings.mode });
    ({ bebas: () => { s.turnNo = -1; this.bebasNext(now); },
      duo: () => this.duoStart(now),
      sehati: () => this.sehatiStart(now),
      penyamar: () => this.fakeStart(now) })[s.settings.mode]();
  }
  // clockwise round the real table if the host placed everyone, otherwise join order
  seatOrder() {
    const s = this.s, seats = s.settings.seats;
    const ids = s.players.map((p) => p.id);
    if (!seats || !ids.every((id) => seats[id])) return ids;
    const ang = (id) => Math.atan2(seats[id][1] - 0.5, seats[id][0] - 0.5);
    return ids.sort((a, b) => ang(a) - ang(b));
  }
  next(now) {
    if (['reveal', 'raceover', 'pairover', 'fakeover'].includes(this.s.phase)) { this.timeout(now, true); return ok; }
    return no('Wait for this part to finish.');
  }
  tick(now) {
    const s = this.s;
    if (!s.endsAt) return false;
    if (now >= s.endsAt) { this.timeout(now); return true; }
    if (s.phase === 'draw') return this.hint(now);
    return false;
  }
  timeout(now) {
    const s = this.s;
    switch (s.phase) {
      case 'pick': this.beginDraw(this.rnd(3), now); break;
      case 'draw': this.endTurn(now, 'time'); break;
      case 'reveal': this.bebasNext(now); break;
      case 'ready': this.set('race', s.race.sudden ? SUDDEN_MS : s.settings.secs * 1000, now); this.emit('go'); break;
      case 'race': this.raceOver(now); break;
      case 'raceover': this.raceNext(now); break;
      case 'pdraw': this.pairOver(now); break;
      case 'pboth': this.set('pmatch', MATCH_MS, now); this.emit('match'); break;
      case 'pmatch': this.pairOver(now); break;
      case 'pairover': this.pairNext(now); break;
      case 'role': this.lineNext(now); break;
      case 'line': this.lineNext(now); break;
      case 'vote': this.countVotes(now); break;
      case 'last': this.fakeOver(now, false); break;
      case 'fakeover': this.fakeRound(now); break;
      default: break;
    }
  }
  feed(list, pid, text, kind) { list.push({ id: (this.s.fid = (this.s.fid || 0) + 1), pid, text, kind }); if (list.length > 8) list.shift(); }

  // ======================================================================
  // BEBAS — one draws, everyone else guesses
  // ======================================================================
  bebasNext(now) {
    const s = this.s;
    s.turnNo++;
    if (s.turnNo >= s.order.length * s.settings.rounds) return this.finish(now);
    const drawer = s.order[s.turnNo % s.order.length];
    s.turn = { drawer, choices: [this.word(1), this.word(2), this.word(3)], word: null, got: {}, feed: [], shown: [], layer: null, twist: null, gains: null };
    this.set('pick', PICK_MS, now);
    this.emit('pick', { by: drawer });
  }
  on_pick(me, a, now) {
    const s = this.s;
    if (s.phase !== 'pick' || s.turn.drawer !== me.id) return no('It is not your turn to pick.');
    if (![0, 1, 2].includes(a.i)) return no('Pick one of the three words.');
    this.beginDraw(a.i, now);
    return ok;
  }
  beginDraw(i, now) {
    const s = this.s, t = s.turn;
    t.word = t.choices[i];
    t.mult = MULT[i + 1];
    t.layer = this.layer();
    t.twist = s.settings.twist ? TWISTS[this.rnd(TWISTS.length)] : null;
    this.set('draw', s.settings.secs * 1000, now);
    this.emit('draw', { by: t.drawer });
  }
  hint(now) {
    const s = this.s, t = s.turn, text = this.main(t.word);
    const idx = [...text].map((c, i) => (isLetter(c) ? i : -1)).filter((i) => i >= 0);
    const max = idx.length <= 3 ? 0 : idx.length <= 5 ? 1 : idx.length <= 9 ? 2 : 3;
    const spent = 1 - (s.endsAt - now) / s.total;
    const want = Math.min(max, spent > 0.8 ? 3 : spent > 0.62 ? 2 : spent > 0.42 ? 1 : 0);
    if (t.shown.length >= want) return false;
    const rest = idx.filter((i) => !t.shown.includes(i));
    t.shown.push(rest[this.rnd(rest.length)]);
    this.emit('hint');
    return true;
  }
  points(now) { const s = this.s; return Math.round((50 + 150 * Math.max(0, (s.endsAt - now) / s.total)) * s.turn.mult); }
  scoreRight(me, now) {
    const s = this.s, t = s.turn;
    const ms = s.total - (s.endsAt - now);
    t.got[me.id] = { pts: this.points(now), ms };
    me.st.right++;
    if (me.st.fast == null || ms < me.st.fast) me.st.fast = ms;
    this.emit('right', { by: me.id });
  }
  // Shout mode: whoever is drawing taps the player who yelled it first
  on_got(me, a, now) {
    const s = this.s, t = s.turn;
    if (s.phase !== 'draw' || s.settings.answer !== 'shout' || t.drawer !== me.id) return no('Only the person drawing can do that.');
    const who = this.p(a.target);
    if (!who || who.id === me.id) return no('Pick who shouted it first.');
    this.scoreRight(who, now);
    this.endTurn(now, 'all');
    return ok;
  }
  on_giveup(me, a, now) {
    const s = this.s;
    if (s.phase !== 'draw' || s.turn.drawer !== me.id) return no('It is not your drawing.');
    this.endTurn(now, 'giveup');
    return ok;
  }
  endTurn(now, why) {
    const s = this.s, t = s.turn;
    const guessers = s.order.length - 1;
    const gains = {};
    let sum = 0;
    for (const [id, g] of Object.entries(t.got)) { gains[id] = g.pts; sum += g.pts; }
    // the artist earns the average of what every guesser earned (typing), or the same as the shouter
    const art = s.settings.answer === 'shout' ? sum : Math.round(sum / guessers);
    if (art) gains[t.drawer] = art;
    this.p(t.drawer).st.art += art;
    for (const [id, n] of Object.entries(gains)) this.p(id).score += n;
    t.gains = gains;
    t.why = why;
    this.set('reveal', REVEAL_MS, now);
    this.emit('reveal', { any: sum > 0 });
  }

  // ======================================================================
  // guessing (Bebas, Duo, Sehati, and the impostor's last chance)
  // ======================================================================
  guess(me, text, now) {
    const s = this.s;
    text = String(text || '').trim().slice(0, 40);
    if (!squash(text)) return ok;
    if (s.phase === 'draw') {
      const t = s.turn;
      if (s.settings.answer === 'shout') return no('Shout it out loud!');
      if (me.id === t.drawer || t.got[me.id]) return ok;
      const r = judge(t.word, text);
      if (r === 'yes') {
        this.scoreRight(me, now);
        this.feed(t.feed, me.id, '', 'right');
        if (Object.keys(t.got).length >= s.order.length - 1) this.endTurn(now, 'all');
      } else { me.st.wrong++; this.feed(t.feed, me.id, text, r === 'close' ? 'close' : 'no'); if (r === 'close') this.emit('close', { by: me.id }); }
      return ok;
    }
    if (s.phase === 'race') {
      const t = s.race.t[me.team];
      if (me.id === t.drawer) return ok;
      const w = this.raceWord(t.i), r = judge(w, text);
      if (r === 'yes') {
        me.st.right++; this.p(t.drawer).st.art++;
        t.log.push({ w, ok: true, layer: t.layer });
        this.emit('point', { team: me.team, by: me.id });
        this.raceAdvance(t);
      } else { me.st.wrong++; this.feed(t.feed, me.id, text, r); if (r === 'close') this.emit('close', { by: me.id }); }
      return ok;
    }
    if (s.phase === 'pdraw') {
      const t = s.pair.t[me.team];
      if (me.id === t.drawer || t.done) return ok;
      const r = judge(s.pair.word, text);
      if (r === 'yes') {
        // quick = high chemistry, every wrong guess costs a little
        t.pts = Math.max(30, Math.round(45 + 55 * Math.max(0, (s.endsAt - now) / s.total)) - 4 * t.wrong);
        t.done = true; me.st.right++;
        this.emit('point', { team: me.team, by: me.id });
        if (Object.values(s.pair.t).every((x) => x.done)) this.pairOver(now);
      } else { t.wrong++; me.st.wrong++; this.feed(t.feed, me.id, text, r); if (r === 'close') this.emit('close', { by: me.id }); }
      return ok;
    }
    if (s.phase === 'last') {
      if (me.id !== s.fk.fake) return no('Only the impostor guesses now.');
      s.fk.guess = text;
      this.fakeOver(now, judge(s.fk.word, text) === 'yes');
      return ok;
    }
    return ok;
  }

  // ======================================================================
  // DUO LAWAN DUO — every team races through the same words at the same time
  // ======================================================================
  duoStart(now) {
    const s = this.s, teams = this.teams();
    const size = Math.max(...teams.map((t) => t.members.length));
    s.race = { round: 0, total: size * s.settings.rounds, sudden: false, score: {}, t: {}, members: {} };
    teams.forEach((t) => { s.race.score[t.id] = 0; s.race.members[t.id] = t.members; });
    this.raceReady(now);
  }
  raceReady(now) {
    const r = this.s.race;
    r.list = [];
    for (const id of Object.keys(r.score)) {
      const m = r.members[id];
      r.t[id] = { i: 0, drawer: m[r.round % m.length], layer: this.layer(), feed: [], log: [], passes: PASSES };
    }
    this.set('ready', READY_MS, now);
    this.emit('ready');
  }
  raceWord(i) { const r = this.s.race; while (r.list.length <= i) r.list.push(this.word([1, 1, 2, 1, 2][r.list.length % 5])); return r.list[i]; }
  raceAdvance(t) { t.i++; t.layer = this.layer(); t.feed = []; this.raceWord(t.i); }
  on_pass(me) {
    const s = this.s;
    if (s.phase !== 'race') return no('You can only pass during the race.');
    const t = s.race.t[me.team];
    if (t.drawer !== me.id) return no('Only the person drawing can pass.');
    if (t.passes <= 0) return no('No passes left this round.');
    t.passes--;
    t.log.push({ w: this.raceWord(t.i), ok: false, layer: t.layer });
    this.raceAdvance(t);
    this.emit('pass', { team: me.team });
    return ok;
  }
  raceOver(now) {
    const s = this.s, r = s.race;
    for (const [id, t] of Object.entries(r.t)) {
      r.score[id] += t.log.filter((x) => x.ok).length;
      t.log.push({ w: this.raceWord(t.i), ok: false, layer: t.layer, late: true });
    }
    s.players.forEach((p) => { p.score = r.score[p.team]; });
    r.round++;
    this.set('raceover', 0, now); // waits for the host: people want to laugh at the drawings first
    this.emit('bell');
  }
  raceNext(now) {
    const r = this.s.race;
    if (r.round < r.total) return this.raceReady(now);
    const top = Math.max(...Object.values(r.score));
    if (!r.sudden && Object.values(r.score).filter((x) => x === top).length > 1) { r.sudden = true; return this.raceReady(now); }
    this.finish(now);
  }

  // ======================================================================
  // SEHATI — pairs, chemistry %. Steps repeat: A draws, B draws, both draw the same question
  // ======================================================================
  sehatiStart(now) {
    const s = this.s;
    s.pair = { step: -1, total: 3 * s.settings.rounds, hist: {}, members: {}, t: {} };
    this.teams().forEach((t) => { s.pair.hist[t.id] = []; s.pair.members[t.id] = t.members; });
    this.pairNext(now);
  }
  pairNext(now) {
    const s = this.s, c = s.pair;
    c.step++;
    if (c.step >= c.total) return this.finish(now);
    c.kind = c.step % 3 === 2 ? 'both' : 'draw';
    c.word = c.kind === 'both' ? this.prompt() : this.word(c.step % 3 === 0 ? 1 : 2);
    for (const [id, m] of Object.entries(c.members)) {
      c.t[id] = { drawer: c.kind === 'draw' ? m[c.step % 3] : null, layer: this.layer(), layers: { [m[0]]: this.layer(), [m[1]]: this.layer() }, feed: [], wrong: 0, done: false, pts: 0, same: {} };
    }
    if (c.kind === 'both') this.set('pboth', BOTH_MS, now); else this.set('pdraw', s.settings.secs * 1000, now);
    this.emit('draw', {});
  }
  on_same(me, a, now) {
    const s = this.s;
    if (s.phase !== 'pmatch') return no('Too late.');
    s.pair.t[me.team].same[me.id] = !!a.yes;
    if (Object.values(s.pair.t).every((t) => Object.keys(t.same).length === 2)) this.pairOver(now);
    return ok;
  }
  pairOver(now) {
    const s = this.s, c = s.pair;
    for (const [id, t] of Object.entries(c.t)) {
      if (c.kind === 'both') { const v = Object.values(t.same).filter(Boolean).length; t.pts = v === 2 ? 100 : v === 1 ? 35 : 0; }
      c.hist[id].push(t.pts);
    }
    s.players.forEach((p) => { p.score = this.chem(p.team); });
    this.set('pairover', REVEAL_MS + 2000, now);
    this.emit('reveal', { any: Object.values(c.t).some((t) => t.pts > 0) });
  }
  chem(team) { const h = this.s.pair.hist[team]; return h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : 0; }

  // ======================================================================
  // PENYAMAR — one shared board, one line each, one player doesn't know the word
  // ======================================================================
  fakeStart(now) { this.s.fk = { round: 0, total: this.s.settings.rounds * 2, fake: null }; this.fakeRound(now); }
  fakeRound(now) {
    const s = this.s, f = s.fk;
    if (f.round >= f.total) return this.finish(now);
    f.round++;
    const pool = s.order.filter((id) => id !== f.fake);
    f.fake = pool[this.rnd(pool.length)];
    f.word = this.word(this.rng() < 0.6 ? 1 : 2);
    const st = this.rnd(s.order.length);
    f.order = [...s.order.slice(st), ...s.order.slice(0, st)];
    Object.assign(f, { step: -1, layers: [], ready: {}, votes: {}, caught: null, guess: null, win: null, tally: null });
    this.set('role', ROLE_MS, now);
    this.emit('role');
  }
  on_ready(me, a, now) {
    const s = this.s;
    if (s.phase !== 'role') return ok;
    s.fk.ready[me.id] = true;
    if (s.players.every((p) => p.bot || s.fk.ready[p.id])) this.lineNext(now);
    return ok;
  }
  lineNext(now) {
    const s = this.s, f = s.fk;
    f.step++;
    if (f.step >= f.order.length * 2) { this.set('vote', VOTE_MS, now); this.emit('vote'); return; }
    f.layers.push({ id: this.layer(), by: f.order[f.step % f.order.length] });
    this.set('line', LINE_MS, now);
    this.emit('line', { by: f.order[f.step % f.order.length] });
  }
  on_line(me, a, now) {
    const s = this.s;
    if (s.phase !== 'line') return ok;
    const l = s.fk.layers[s.fk.layers.length - 1];
    if (l.by !== me.id || a.layer !== l.id) return ok;
    this.lineNext(now);
    return ok;
  }
  on_vote(me, a, now) {
    const s = this.s;
    if (s.phase !== 'vote') return no('Voting is over.');
    if (a.target === me.id || !this.p(a.target)) return no('Vote for someone else.');
    s.fk.votes[me.id] = a.target;
    this.emit('voted', { by: me.id });
    if (s.players.every((p) => s.fk.votes[p.id])) this.countVotes(now);
    return ok;
  }
  countVotes(now) {
    const s = this.s, f = s.fk;
    const tally = {};
    Object.values(f.votes).forEach((id) => { tally[id] = (tally[id] || 0) + 1; });
    f.tally = tally;
    const top = Math.max(0, ...Object.values(tally));
    const lead = Object.keys(tally).filter((id) => tally[id] === top);
    f.caught = lead.length === 1 && lead[0] === f.fake; // a tie lets the impostor slip away
    if (f.caught) { this.set('last', LAST_MS, now); this.emit('caught', { who: f.fake }); } else this.fakeOver(now, true);
  }
  fakeOver(now, fakeWins) {
    const s = this.s, f = s.fk;
    f.win = fakeWins ? 'fake' : 'artists';
    f.gains = {};
    s.players.forEach((p) => {
      const isFake = p.id === f.fake;
      let n = 0;
      if (isFake) n = fakeWins ? 200 : 0;
      else n = (fakeWins ? 0 : 100) + (f.votes[p.id] === f.fake ? 50 : 0);
      if (isFake && fakeWins) p.st.fooled++;
      if (f.votes[p.id] === f.fake) p.st.right++;
      p.score += n; f.gains[p.id] = n;
    });
    this.set('fakeover', 0, now);
    this.emit('fakeover', { win: f.win });
  }

  // ======================================================================
  // end of the game
  // ======================================================================
  finish(now) {
    const s = this.s, mode = s.settings.mode;
    const awards = [];
    const best = (f) => { const l = s.players.filter((p) => p.st && f(p)).sort((a, b) => f(b) - f(a)); return l.length && (l.length === 1 || f(l[0]) > f(l[1])) ? l[0] : null; };
    const add = (title, p, note) => { if (p) awards.push({ title, id: p.id, note: note(p) }); };
    if (mode === 'bebas') {
      add('Best artist', best((p) => p.st.art), (p) => `${p.st.art} points from drawing`);
      const f = s.players.filter((p) => p.st && p.st.fast != null).sort((a, b) => a.st.fast - b.st.fast)[0];
      add('Fastest guess', f, (p) => `${(p.st.fast / 1000).toFixed(1)} seconds`);
    }
    if (mode === 'duo') add('Sharpest eyes', best((p) => p.st.right), (p) => `${p.st.right} words guessed`);
    if (mode === 'penyamar') {
      add('Best liar', best((p) => p.st.fooled), (p) => `fooled everyone ${p.st.fooled}x`);
      add('Best detective', best((p) => p.st.right), (p) => `spotted the impostor ${p.st.right}x`);
    }
    if (mode !== 'penyamar') add('Wildest guesser', best((p) => p.st.wrong), (p) => `${p.st.wrong} wrong guesses`);
    const top = Math.max(...s.players.map((p) => p.score));
    s.result = { mode, awards, winners: top > 0 ? s.players.filter((p) => p.score === top).map((p) => p.id) : [] };
    this.set('over', 0, now);
    this.emit('over');
  }

  // ======================================================================
  // what one phone is allowed to see
  // ======================================================================
  viewFor(pid) {
    const s = this.s, me = this.p(pid);
    if (!me) return null;
    const pack = (w) => (w ? { a: this.main(w), b: this.other(w), cat: w.cat } : null);
    const { custom, ...settings } = s.settings;
    const v = {
      code: s.code, hostId: s.hostId, phase: s.phase, total: s.total, settings: { ...settings, customN: custom.length },
      players: s.players.map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, bot: p.bot, score: p.score, team: p.team })),
      myTeam: me.team, result: s.phase === 'over' ? s.result : null,
    };
    if (s.phase === 'lobby') { v.blocker = this.blocker(); v.teamCount = this.teamCount(); return v; }
    if (s.phase === 'over') {
      if (s.pair) v.pair = { hist: s.pair.hist };
      return v;
    }
    const mode = s.settings.mode;
    if (mode === 'bebas') {
      const t = s.turn, mine = t.drawer === pid, open = s.phase === 'reveal';
      const know = mine || open || !!t.got[pid];
      v.turn = { drawer: t.drawer, no: s.turnNo + 1, of: s.order.length * s.settings.rounds, layer: t.layer, twist: t.twist, mult: t.mult, got: Object.keys(t.got), gains: t.gains, why: t.why,
        feed: t.feed.map((f) => (f.kind === 'close' && f.pid !== pid && !know ? { ...f, text: '' } : f)),
        choices: mine && s.phase === 'pick' ? t.choices.map(pack) : null,
        word: t.word && know ? pack(t.word) : null, blanks: t.word ? blanks(this.main(t.word), t.shown) : null, cat: t.word ? t.word.cat : null };
    }
    if (mode === 'duo') {
      const r = s.race, over = s.phase === 'raceover';
      const t = r.t[me.team];
      const w = this.raceWord(t.i);
      v.race = { round: r.round + (over ? 0 : 1), of: r.total, sudden: r.sudden,
        teams: Object.entries(r.t).map(([id, x]) => ({ id: Number(id), members: r.members[id], drawer: x.drawer, score: r.score[id], now: x.log.filter((l) => l.ok).length, log: over ? x.log.map((l) => ({ ...pack(l.w), ok: l.ok, late: !!l.late, layer: l.layer, by: x.drawer })) : null })),
        drawer: t.drawer, layer: t.layer, passes: t.passes, n: t.i + 1, feed: t.feed,
        word: s.phase === 'race' && t.drawer === pid ? pack(w) : null, blanks: s.phase === 'race' ? blanks(this.main(w)) : null, cat: s.phase === 'race' ? w.cat : null };
    }
    if (mode === 'sehati') {
      const c = s.pair, t = c.t[me.team], over = s.phase === 'pairover', both = c.kind === 'both';
      const mate = c.members[me.team].find((id) => id !== pid);
      v.pair = { step: c.step + 1, of: c.total, kind: c.kind, mate, drawer: t.drawer, layer: t.layer, mine: t.layers[pid], theirs: s.phase === 'pmatch' || over ? t.layers[mate] : null,
        feed: t.feed, done: t.done, same: pid in t.same ? t.same[pid] : null, mateVoted: mate in t.same,
        word: both || over || t.done || t.drawer === pid ? pack(c.word) : null, blanks: both ? null : blanks(this.main(c.word)), cat: c.word.cat || null,
        pts: over ? t.pts : null, waiting: Object.values(c.t).filter((x) => !x.done).length,
        board: over ? Object.entries(c.members).map(([id, m]) => ({ id: Number(id), members: m, pts: c.t[id].pts, chem: this.chem(id), layers: both ? m.map((x) => ({ id: c.t[id].layers[x], by: x })) : [{ id: c.t[id].layer, by: c.t[id].drawer }] })) : null };
    }
    if (mode === 'penyamar') {
      const f = s.fk, isFake = f.fake === pid, over = s.phase === 'fakeover';
      v.fk = { round: f.round, of: f.total, cat: f.word.cat, isFake, word: over || !isFake ? pack(f.word) : null, order: f.order, step: f.step, layers: f.layers,
        turn: s.phase === 'line' ? f.layers[f.layers.length - 1].by : null, ready: !!f.ready[pid], myVote: f.votes[pid] || null, voted: Object.keys(f.votes),
        fake: over || s.phase === 'last' ? f.fake : null, tally: over || s.phase === 'last' ? f.tally : null, votes: over ? f.votes : null, caught: f.caught, guess: over ? f.guess : null, win: over ? f.win : null, gains: over ? f.gains : null };
    }
    return v;
  }
}
