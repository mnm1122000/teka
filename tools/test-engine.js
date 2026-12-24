// Rule tests + random full games:  node tools/test-engine.js
import assert from 'node:assert/strict';
import { Game, judge, blanks, squash, MODES } from '../js/engine.js';
import { WORDS, SEHATI } from '../js/words.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const room = (count, patch = {}) => {
  const g = Game.create('ABCDE', { id: 'p0', name: 'P0', emoji: 'c0' });
  for (let i = 1; i < count; i++) g.addPlayer({ id: 'p' + i, name: 'P' + i, emoji: 'c1' });
  assert.ok(g.handle('p0', { type: 'settings', patch }, 0).ok);
  return g;
};
const act = (g, pid, type, x = {}, now = 0) => g.handle(pid, { type, ...x }, now);
const secretIn = (view, w) => { const s = JSON.stringify(view); return s.includes(`"${w.ms}"`) || s.includes(`"${w.en}"`); };

test('word bank is clean', () => {
  const seen = new Set();
  for (const w of WORDS) {
    assert.ok(w.ms && w.en && squash(w.ms) && w.cat, JSON.stringify(w));
    assert.ok(!seen.has(squash(w.ms)), 'duplicate ' + w.ms); seen.add(squash(w.ms));
    assert.equal(judge(w, w.ms), 'yes'); assert.equal(judge(w, w.en), 'yes');
  }
  for (const d of [1, 2, 3]) assert.ok(WORDS.filter((w) => w.d === d).length >= 90, 'level ' + d);
  assert.ok(SEHATI.length >= 30 && SEHATI.every((p) => p.ms && p.en));
});
test('guesses: both languages, hyphens, articles, near misses', () => {
  const w = { ms: 'kura-kura', en: 'turtle', alt: ['penyu'] };
  for (const t of ['kura kura', 'KURAKURA', 'a turtle', 'Penyu ', 'kura-kura']) assert.equal(judge(w, t), 'yes', t);
  assert.equal(judge(w, 'turtel'), 'no'); assert.equal(judge(w, 'turtl'), 'close'); assert.equal(judge(w, 'kura'), 'close');
  assert.equal(judge({ ms: 'bas', en: 'bus', alt: [] }, 'bos'), 'no');
  assert.equal(blanks('nasi lemak', [0]), 'n___ _____');
  assert.equal(blanks('kura-kura'), '____-____');
});
test('Bebas: pick, faster guess earns more, artist gets the average', () => {
  const g = room(3, { mode: 'bebas', secs: 100 });
  assert.ok(act(g, 'p0', 'start').ok);
  assert.equal(g.s.turn.drawer, 'p0');
  assert.ok(!act(g, 'p1', 'pick', { i: 0 }).ok);
  assert.equal(g.viewFor('p1').turn.choices, null);
  act(g, 'p0', 'pick', { i: 2 });
  const w = g.s.turn.word;
  assert.ok(!secretIn(g.viewFor('p1'), w)); assert.ok(secretIn(g.viewFor('p0'), w));
  act(g, 'p0', 'guess', { text: w.ms }, 1); assert.equal(g.s.turn.got.p0, undefined);
  act(g, 'p1', 'guess', { text: w.ms }, 0);
  assert.equal(g.s.turn.got.p1.pts, 400);
  assert.ok(secretIn(g.viewFor('p1'), w));
  act(g, 'p2', 'guess', { text: w.en }, 50000);
  assert.equal(g.s.phase, 'reveal');
  assert.deepEqual(g.s.turn.gains, { p1: 400, p2: 250, p0: 325 });
});
test('Bebas: a close guess is not shown to the others', () => {
  const g = room(3, { mode: 'bebas' });
  act(g, 'p0', 'start'); act(g, 'p0', 'pick', { i: 0 });
  g.s.turn.word = { ms: 'gunung', en: 'mountain', alt: [], cat: 'Place' };
  act(g, 'p1', 'guess', { text: 'gunun' });
  assert.equal(g.viewFor('p1').turn.feed[0].text, 'gunun'); assert.equal(g.viewFor('p2').turn.feed[0].text, '');
});
test('Bebas: hints appear with time and never give the whole word', () => {
  const g = room(3, { mode: 'bebas', secs: 100 });
  act(g, 'p0', 'start'); act(g, 'p0', 'pick', { i: 0 });
  g.s.turn.word = { ms: 'gunung', en: 'mountain', alt: [], cat: 'Place' };
  for (let t = 0; t < 99000; t += 500) g.tick(t);
  assert.equal(g.s.turn.shown.length, 2);
  assert.equal([...g.viewFor('p1').turn.blanks].filter((c) => c === '_').length, 4);
});
test('Bebas shout: artist taps the first shouter, both score the same', () => {
  const g = room(3, { mode: 'bebas', answer: 'shout', secs: 100 });
  act(g, 'p0', 'start'); act(g, 'p0', 'pick', { i: 0 });
  assert.ok(!act(g, 'p1', 'guess', { text: 'x' }).ok); assert.ok(!act(g, 'p1', 'got', { target: 'p1' }).ok);
  assert.ok(act(g, 'p0', 'got', { target: 'p2' }, 0).ok);
  assert.deepEqual(g.s.turn.gains, { p2: 200, p0: 200 });
});
test('Duo: same words for both teams, rivals never see the word, most words wins', () => {
  const g = room(4, { mode: 'duo', secs: 60 });
  assert.deepEqual(g.teams().map((t) => t.members), [['p0', 'p2'], ['p1', 'p3']]);
  act(g, 'p0', 'start'); assert.equal(g.s.phase, 'ready');
  assert.equal(g.viewFor('p0').race.word, null, 'no peeking during the countdown');
  g.tick(5000); assert.equal(g.s.phase, 'race');
  const first = g.raceWord(0);
  assert.ok(secretIn(g.viewFor('p0'), first) && secretIn(g.viewFor('p1'), first));
  assert.ok(!secretIn(g.viewFor('p2'), first) && !secretIn(g.viewFor('p3'), first));
  act(g, 'p2', 'guess', { text: first.ms }, 6000);
  assert.equal(g.s.race.t[0].i, 1); assert.equal(g.s.race.t[1].i, 0);
  for (let i = 0; i < 3; i++) assert.ok(act(g, 'p1', 'pass').ok);
  assert.ok(!act(g, 'p1', 'pass').ok); assert.ok(!act(g, 'p3', 'pass').ok);
  g.tick(65000); assert.equal(g.s.phase, 'raceover');
  assert.deepEqual(g.s.race.score, { 0: 1, 1: 0 });
  act(g, 'p0', 'next', {}, 66000); assert.equal(g.s.race.t[0].drawer, 'p2', 'partners swap');
  g.tick(71000); g.tick(131000); act(g, 'p0', 'next', {}, 132000);
  assert.equal(g.s.phase, 'over'); assert.deepEqual(g.s.result.winners, ['p0', 'p2']);
});
test('Duo: a tie gets one 30-second decider', () => {
  const g = room(4, { mode: 'duo', secs: 45 });
  act(g, 'p0', 'start');
  let t = 0;
  for (let r = 0; r < 2; r++) { t += 5000; g.tick(t); t += 45000; g.tick(t); act(g, 'p0', 'next', {}, t); }
  assert.ok(g.s.race.sudden && g.s.phase === 'ready');
  t += 5000; g.tick(t); assert.equal(g.s.total, 30000); t += 30000; g.tick(t); act(g, 'p0', 'next', {}, t);
  assert.equal(g.s.phase, 'over'); assert.deepEqual(g.s.result.winners, []);
});
test('Duo needs full teams', () => {
  const g = room(4, { mode: 'duo' });
  act(g, 'p1', 'team', { team: 0 });
  assert.ok(!act(g, 'p0', 'start').ok);
  assert.ok(!act(g, 'p0', 'team', { team: 7 }).ok);
});
test('Sehati: chemistry is the average, both must agree', () => {
  const g = room(4, { mode: 'sehati', secs: 100 });
  assert.deepEqual(g.teams().map((t) => t.members), [['p0', 'p1'], ['p2', 'p3']]);
  act(g, 'p0', 'start'); assert.equal(g.s.phase, 'pdraw');
  act(g, 'p1', 'guess', { text: g.s.pair.word.ms }, 0); assert.equal(g.s.pair.t[0].pts, 100);
  g.tick(100000); assert.equal(g.s.phase, 'pairover'); assert.equal(g.chem(1), 0);
  act(g, 'p0', 'next', {}, 100000); assert.equal(g.viewFor('p0').pair.drawer, 'p1');
  g.tick(200000); act(g, 'p0', 'next', {}, 200000);
  assert.equal(g.s.phase, 'pboth'); assert.equal(g.viewFor('p0').pair.theirs, null, 'partner board stays hidden');
  g.tick(230000); assert.equal(g.s.phase, 'pmatch'); assert.ok(g.viewFor('p0').pair.theirs);
  act(g, 'p0', 'same', { yes: true }, 1); act(g, 'p1', 'same', { yes: true }, 1); act(g, 'p2', 'same', { yes: true }, 1); act(g, 'p3', 'same', { yes: false }, 1);
  assert.equal(g.chem(0), 67); assert.equal(g.chem(1), 12);
});
test('Sehati refuses an odd number; swapping keeps pairs full', () => {
  assert.ok(!act(room(3, { mode: 'sehati' }), 'p0', 'start').ok);
  const g = room(4, { mode: 'sehati' });
  act(g, 'p0', 'team', { team: 1 }); assert.equal(g.blocker(), null);
});
const toVote = (g) => { act(g, 'p0', 'start'); g.s.players.forEach((p) => act(g, p.id, 'ready')); while (g.s.phase === 'line') { const l = g.s.fk.layers.at(-1); act(g, l.by, 'line', { layer: l.id }); } };
test('Penyamar: two lines each, impostor never sees the word, caught impostor can steal it', () => {
  const g = room(5, { mode: 'penyamar' });
  toVote(g);
  const f = g.s.fk; assert.equal(f.layers.length, 10); assert.equal(g.s.phase, 'vote');
  assert.ok(!secretIn(g.viewFor(f.fake), f.word));
  assert.ok(!('fake' in g.viewFor('p0').fk && g.viewFor('p0').fk.fake), 'identity stays hidden');
  const other = g.s.players.find((p) => p.id !== f.fake).id;
  g.s.players.forEach((p) => act(g, p.id, 'vote', { target: p.id === f.fake ? other : f.fake }));
  assert.equal(g.s.phase, 'last'); assert.ok(!secretIn(g.viewFor(f.fake), f.word));
  assert.ok(!act(g, other, 'guess', { text: f.word.ms }).ok);
  act(g, f.fake, 'guess', { text: f.word.en });
  assert.equal(f.win, 'fake'); assert.equal(g.p(f.fake).score, 200); assert.equal(g.p(other).score, 50);
});
test('Penyamar: a tied vote lets the impostor escape', () => {
  const g = room(4, { mode: 'penyamar' });
  toVote(g);
  const f = g.s.fk, o = g.s.players.map((p) => p.id).filter((id) => id !== f.fake);
  act(g, o[0], 'vote', { target: f.fake }); act(g, o[1], 'vote', { target: f.fake }); act(g, o[2], 'vote', { target: o[0] }); act(g, f.fake, 'vote', { target: o[0] });
  assert.equal(g.s.phase, 'fakeover'); assert.equal(f.win, 'fake');
});
test('unknown and inherited action names are refused', () => {
  const g = room(3);
  for (const type of ['constructor', 'finish', 'x', null, '__proto__']) assert.ok(!g.handle('p1', { type }, 0).ok);
  assert.ok(!act(g, 'p1', 'settings', { patch: { mode: 'duo' } }).ok);
});
test('own words are used and guessable', () => {
  const g = room(3, { custom: ['Cikgu Ros', 'cikgu ros', '  ', 'Rumah Tok'] });
  assert.deepEqual(g.s.settings.custom, ['Cikgu Ros', 'cikgu ros', 'Rumah Tok']);
  assert.equal(JSON.stringify(g.viewFor('p1')).includes('Cikgu Ros'), false);
});

// ---------- random full games: every mode, every size, players who fall asleep ----------
let games = 0;
for (const mode of Object.keys(MODES)) for (let size = MODES[mode].min; size <= 12; size++) for (let k = 0; k < 15; k++) {
  if (mode === 'sehati' && size % 2) continue;
  const g = room(size, { mode, rounds: 1 + (k % 3), secs: 45, answer: k % 2 ? 'type' : 'shout', twist: k % 3 === 0, teams: 2 + (size >= 8 ? k % 3 : 0) });
  let now = 0, steps = 0;
  assert.ok(act(g, 'p0', 'start', {}, now).ok, mode + size);
  while (g.s.phase !== 'over') {
    assert.ok(++steps < 6000, 'stuck in ' + g.s.phase);
    now += 400 + Math.random() * 6000;
    if (steps % 40 === 0) { const t = JSON.parse(JSON.stringify(g.s)); g.s = t; } // host page reload
    const p = g.s.players[Math.floor(Math.random() * size)], s = g.s;
    const w = s.phase === 'draw' ? s.turn.word : s.phase === 'race' ? g.raceWord(s.race.t[p.team].i) : s.phase === 'pdraw' ? s.pair.word : s.phase === 'last' ? s.fk.word : null;
    const q = g.s.players[Math.floor(Math.random() * size)].id;
    const l = s.fk && s.fk.layers && s.fk.layers.at(-1);
    const moves = [['guess', { text: w && Math.random() < 0.5 ? w.ms : 'zzz' }], ['pick', { i: 1 }], ['got', { target: q }], ['pass', {}], ['same', { yes: Math.random() < 0.6 }], ['ready', {}], ['vote', { target: q }], ['line', { layer: l && l.id }]];
    const [type, x] = moves[Math.floor(Math.random() * moves.length)];
    act(g, p.id, type, x, now);
    g.tick(now);
    if (!g.s.endsAt && g.s.phase !== 'over') act(g, 'p0', 'next', {}, now);
    for (const y of g.s.players) assert.ok(g.viewFor(y.id));
  }
  assert.ok(g.s.players.every((p) => Number.isFinite(p.score) && p.score >= 0));
  games++;
}
console.log(`\n${n} tests + ${games} random full games passed`);
