// TEKA! — pretend players for ?dev=1 and the test bench. They scribble, guess (sometimes right), vote.
import { CHALKS } from './board.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const DOODLES = [
  (x, y, r) => Array.from({ length: 40 }, (_, i) => [x + r * Math.cos(i / 6.2), y + r * Math.sin(i / 6.2)]),
  (x, y, r) => Array.from({ length: 46 }, (_, i) => [x + (r * i / 46) * Math.cos(i / 4), y + (r * i / 46) * Math.sin(i / 4)]),
  (x, y, r) => Array.from({ length: 36 }, (_, i) => [x - r + (i * r) / 18, y + Math.sin(i / 2.4) * r * 0.35]),
  (x, y, r) => { const c = [[-1, 0.8], [0, -1], [1, 0.8], [-1, 0.8]]; return c.slice(1).flatMap((b, i) => Array.from({ length: 12 }, (_, k) => [x + r * (c[i][0] + (b[0] - c[i][0]) * k / 11), y + r * (c[i][1] + (b[1] - c[i][1]) * k / 11)])); },
];
function scribble(ink, layer, color) {
  const pts = pick(DOODLES)(250 + Math.random() * 500, 250 + Math.random() * 500, 90 + Math.random() * 150).map((p) => p.map(Math.round));
  ink(layer, [['b', color || pick(CHALKS.slice(0, 7)), pick([9, 20]), ...pts[0]]]);
  for (let i = 1, t = 0; i < pts.length; i += 6, t += 70) setTimeout(() => ink(layer, [['p', ...pts.slice(i, i + 6).flat()]]), t);
  return 700;
}

// one thinking step for player `id`. mem = that player's memory, act(action), ink(layer, ops)
export function think(g, id, now, mem, act, ink) {
  const s = g.s, me = g.p(id);
  if (!me || now < (mem.at || 0)) return;
  const again = (a, b = a * 2) => { mem.at = now + a + Math.random() * (b - a); };
  const guess = (w, p) => act({ type: 'guess', text: Math.random() < p ? pick([w.ms, w.en]) : pick(['kucing', 'rumah', 'nasi lemak', 'bola', 'hantu', 'roket', 'ikan', 'payung', 'jam']) });
  const draw = (layer) => { if (mem.layer !== layer) { mem.layer = layer; mem.k = 0; } if (mem.k++ < 7) scribble(ink, layer); };
  const once = (key) => { if (mem.once === key) return false; if (mem.see !== key) { mem.see = key; again(1200, 3500); return false; } mem.once = key; return true; };
  switch (s.phase) {
    case 'pick': if (s.turn.drawer === id && once('p' + s.turnNo)) act({ type: 'pick', i: pick([0, 1, 2]) }); break;
    case 'draw': {
      const t = s.turn;
      if (t.drawer === id) { draw(t.layer); again(1400, 2600); if (s.settings.answer === 'shout' && mem.k > 5) act({ type: 'got', target: pick(s.players.filter((p) => p.id !== id)).id }); }
      else if (!t.got[id] && s.settings.answer === 'type') { if (mem.w !== t.layer) { mem.w = t.layer; again(5000, 9000); return; } guess(t.word, 0.22); again(3500, 8000); }
      break;
    }
    case 'race': {
      const t = s.race.t[me.team];
      if (t.drawer === id) { draw(t.layer); again(1000, 1800); if (mem.k > 6 && t.passes) act({ type: 'pass' }); } else { guess(g.raceWord(t.i), 0.3); again(2200, 4500); }
      break;
    }
    case 'pdraw': {
      const t = s.pair.t[me.team];
      if (t.done) return;
      if (t.drawer === id) { draw(t.layer); again(1400, 2400); } else { guess(s.pair.word, 0.25); again(3000, 6000); }
      break;
    }
    case 'pboth': draw(s.pair.t[me.team].layers[id]); again(2000, 4000); break;
    case 'pmatch': if (once('m' + s.pair.step)) act({ type: 'same', yes: Math.random() < 0.6 }); break;
    case 'role': if (once('r' + s.fk.round)) act({ type: 'ready' }); break;
    case 'line': {
      const l = s.fk.layers[s.fk.layers.length - 1];
      if (l.by === id && once(l.id)) { scribble(ink, l.id, CHALKS[s.fk.order.indexOf(id) % 7]); setTimeout(() => act({ type: 'line', layer: l.id }), 800); }
      break;
    }
    case 'vote': if (!s.fk.votes[id] && once('v' + s.fk.round)) act({ type: 'vote', target: pick(s.players.filter((p) => p.id !== id)).id }); break;
    case 'last': if (s.fk.fake === id && once('l' + s.fk.round)) guess(s.fk.word, 0.5); break;
    default: break;
  }
}
