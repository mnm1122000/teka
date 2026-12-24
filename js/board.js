// TEKA! — the chalkboard. Ink = the lines on one layer, stored as small ops so every phone can
// rebuild the same drawing. Coordinates are 0..1000 of the board's width.
//   ['b', colour, width, x, y] start a line   ['p', x, y, x, y …] continue it
//   ['u'] undo   ['x'] wipe the board (undo brings it back)
export const CHALKS = ['#f7f4ea', '#ffd84f', '#ff9a4d', '#ff6f78', '#8be08a', '#74c7ff', '#c9a6ff', '#0f241d'];
export const SIZES = [9, 20, 46];
const DUSTER = 'e';

export class Ink {
  constructor(id, by) { this.id = id; this.by = by; this.n = 0; this.strokes = []; this.v = 0; }
  // returns true when the picture must be redrawn from the start
  apply(op) {
    this.n++;
    const k = op[0], last = this.strokes[this.strokes.length - 1];
    if (k === 'b') this.strokes.push({ c: op[1], w: op[2], p: [op[3], op[4]] });
    else if (k === 'p') { if (last && last.p) for (let i = 1; i < op.length; i++) last.p.push(op[i]); }
    else if (k === 'x') { this.strokes.push({ wipe: true }); this.v++; return true; }
    else if (k === 'u') { this.strokes.pop(); this.v++; return true; }
    return false;
  }
  visible() { let i = this.strokes.length; while (i > 0 && !this.strokes[i - 1].wipe) i--; return this.strokes.slice(i); }
  get empty() { return !this.strokes.length; }
  snapshot() { return this.strokes.flatMap((s) => (s.wipe ? [['x']] : [['b', s.c, s.w, s.p[0], s.p[1]], ...(s.p.length > 2 ? [['p', ...s.p.slice(2)]] : [])])); }
  restore(ops, n) { this.strokes = []; ops.forEach((o) => this.apply(o)); this.n = n; this.v++; }
}

// ---------- chalk texture ----------
let grain = null;
const tints = {};
function chalkPattern(ctx, color) {
  if (!grain) {
    grain = document.createElement('canvas'); grain.width = grain.height = 160;
    const g = grain.getContext('2d'), d = g.createImageData(160, 160);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < d.data.length; i += 4) { const r = rnd(); d.data[i + 3] = r < 0.13 ? 25 : r < 0.32 ? 135 : 205 + rnd() * 50; }
    g.putImageData(d, 0, 0);
  }
  if (!tints[color]) {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 160, 160);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(grain, 0, 0);
    tints[color] = c;
  }
  return ctx.createPattern(tints[color], 'repeat');
}
// draw points [from, to) of a stroke; smooth curves through the midpoints
function drawStroke(ctx, s, k, from = 0) {
  const p = s.p, n = p.length / 2;
  if (from >= n) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.2, s.w * k);
  if (s.c === DUSTER) { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = 'rgba(0,0,0,.94)'; } else ctx.strokeStyle = chalkPattern(ctx, s.c);
  const X = (i) => p[i * 2] * k, Y = (i) => p[i * 2 + 1] * k;
  ctx.beginPath();
  if (from === 0) { ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(0) + 0.1, Y(0)); from = 1; if (n > 1) { ctx.moveTo(X(0), Y(0)); } }
  else if (from === 1) ctx.moveTo(X(0), Y(0));
  else ctx.moveTo((X(from - 2) + X(from - 1)) / 2, (Y(from - 2) + Y(from - 1)) / 2);
  for (let i = from; i < n; i++) {
    const mx = (X(i - 1) + X(i)) / 2, my = (Y(i - 1) + Y(i)) / 2;
    if (i === 1) ctx.lineTo(mx, my); else ctx.quadraticCurveTo(X(i - 1), Y(i - 1), mx, my);
  }
  ctx.stroke();
  ctx.restore();
}
export function paintInks(canvas, inks) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const ink of inks) if (ink) for (const s of ink.visible()) drawStroke(ctx, s, canvas.width / 1000);
}
// the drawing on real board green, as a PNG to keep
export function toPicture(inks, caption) {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 1110;
  const t = document.createElement('canvas'); t.width = t.height = 1000;
  paintInks(t, inks);
  const g = c.getContext('2d');
  g.fillStyle = '#23503f'; g.fillRect(0, 0, 1000, 1110);
  g.drawImage(t, 0, 0);
  g.fillStyle = '#b47a44'; g.fillRect(0, 1000, 1000, 110);
  g.fillStyle = '#fff'; g.font = '56px "Londrina Solid", sans-serif'; g.textBaseline = 'middle';
  g.fillText(caption, 36, 1058, 740); g.textAlign = 'right'; g.fillText('TEKA!', 964, 1058);
  return c;
}

// ---------- a board on screen ----------
export class Board {
  constructor(el, hooks = {}) {
    this.el = el; this.hooks = hooks; this.layers = []; this.done = new Map(); this.input = null; this.bits = [];
    this.cv = document.createElement('canvas'); this.dust = document.createElement('canvas'); this.dust.className = 'dust';
    el.append(this.cv, this.dust);
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(el);
    this.size();
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, (e) => this.up(e));
  }
  size() {
    const r = this.el.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(this.el.clientWidth * d), h = Math.round(this.el.clientHeight * d);
    if (!w || !h || (this.cv.width === w && this.cv.height === h)) return;
    for (const c of [this.cv, this.dust]) { c.width = w; c.height = h; }
    this.k = w / 1000; this.d = d; this.cw = r.width;
    this.redraw();
  }
  show(inks, hide = false) {
    const key = inks.map((i) => i.id + i.by).join() + hide;
    if (key === this.key) return;
    this.key = key; this.layers = inks; this.hide = hide; this.redraw();
  }
  redraw() {
    this.done.clear();
    if (this.hide) { this.cv.getContext('2d').clearRect(0, 0, this.cv.width, this.cv.height); return; }
    paintInks(this.cv, this.layers);
    for (const i of this.layers) this.mark(i);
  }
  mark(i) { const l = i.strokes[i.strokes.length - 1]; this.done.set(i, { v: i.v, s: i.strokes.length, p: l && l.p ? l.p.length / 2 : 0 }); }
  // draw only what is new since last time
  update(ink) {
    if (this.hide || !this.layers.includes(ink)) return;
    const d = this.done.get(ink);
    if (!d || d.v !== ink.v) { this.redraw(); return; }
    const ctx = this.cv.getContext('2d');
    for (let i = Math.max(0, d.s - 1); i < ink.strokes.length; i++) {
      const s = ink.strokes[i];
      if (s.p) drawStroke(ctx, s, this.k, i === d.s - 1 ? d.p : 0);
    }
    this.mark(ink);
  }

  // ---------- hand ----------
  pt(e) {
    const r = this.el.getBoundingClientRect(), s = 1000 / r.width;
    let x = (e.clientX - r.left) * s; const y = (e.clientY - r.top) * s;
    if (this.input.mirror) x = 1000 - x;
    return [Math.round(Math.max(0, Math.min(1000, x))), Math.round(Math.max(0, Math.min(1000 * r.height / r.width, y)))];
  }
  down(e) {
    const q = this.input;
    if (!q || this.pid != null || e.button > 0) return;
    e.preventDefault();
    if (q.locked && q.locked()) return;
    this.pid = e.pointerId; this.len = 0;
    try { this.el.setPointerCapture(e.pointerId); } catch (_) {}
    const [x, y] = this.pt(e), t = q.tool();
    this.last = [x, y]; this.tool = t;
    q.op(['b', t.c, t.w, x, y]);
    this.hooks.start?.(t);
    this.puff(x, y, t, 5);
  }
  move(e) {
    if (this.pid !== e.pointerId || !this.input) return;
    const evs = e.getCoalescedEvents?.() || [];
    const out = [];
    for (const c of evs.length ? evs : [e]) {
      const [x, y] = this.pt(c), d = Math.hypot(x - this.last[0], y - this.last[1]);
      if (d < 3) continue;
      out.push(x, y); this.len += d; this.last = [x, y];
      this.hooks.drag?.(d, this.tool);
      if (Math.random() < 0.3) this.puff(x, y, this.tool, 1);
    }
    if (out.length) this.input.op(['p', ...out]);
  }
  up(e) {
    if (this.pid !== e.pointerId) return;
    this.pid = null;
    if (!this.input) return;
    if (this.len) this.input.op(['p', ...this.last, ...this.last]);
    this.input.up?.(this.len);
  }
  // chalk dust falls off the line you're drawing
  puff(x, y, t, n) {
    if (t.c === '#0f241d') return;
    if (this.input?.mirror) { /* dust falls where the line lands */ }
    for (let i = 0; i < n && this.bits.length < 70; i++) this.bits.push({ x: x + (Math.random() - 0.5) * t.w, y, vx: (Math.random() - 0.5) * 1.6, vy: Math.random() * 1.5, a: 0.8, c: t.c === DUSTER ? '#dfe8e0' : t.c });
    if (!this.raf) this.raf = requestAnimationFrame(() => this.fall());
  }
  fall() {
    const g = this.dust.getContext('2d'), k = this.k;
    g.clearRect(0, 0, this.dust.width, this.dust.height);
    this.bits = this.bits.filter((b) => (b.a -= 0.022) > 0);
    for (const b of this.bits) { b.vy += 0.22; b.x += b.vx; b.y += b.vy; g.globalAlpha = b.a; g.fillStyle = b.c; g.fillRect(b.x * k, b.y * k, 1.3 * this.d, 1.3 * this.d); }
    g.globalAlpha = 1;
    this.raf = this.bits.length && this.el.isConnected ? requestAnimationFrame(() => this.fall()) : null;
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); }
}

// ---------- the title, written by hand ----------
const line = (...p) => { const o = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) { const [a, b, c, d] = [p[i - 2], p[i - 1], p[i], p[i + 1]], n = Math.max(2, Math.round(Math.hypot(c - a, d - b) / 14)); for (let j = 1; j <= n; j++) o.push(a + ((c - a) * j) / n + Math.sin(j * 1.7 + a) * 1.6, b + ((d - b) * j) / n + Math.cos(j * 1.3 + b) * 1.6); } o.push(p[p.length - 2], p[p.length - 1]); return o; };
const TITLE = [
  line(62, 0, 236, -4), line(150, 0, 146, 250),
  line(290, 2, 286, 250), line(290, 2, 420, -4), line(288, 122, 396, 118), line(286, 250, 424, 246),
  line(480, 0, 476, 250), line(620, -6, 480, 134), line(528, 92, 632, 252),
  line(752, -4, 668, 252), line(752, -4, 836, 250), line(704, 168, 802, 166),
  line(908, -4, 900, 172), line(898, 238, 899, 240),
];
export function writeTitle(ink, y, { onOp, onDrag, speed = 26, done } = {}) {
  const jobs = TITLE.map((p) => ({ c: CHALKS[0], w: 36, p: p.map((v, i) => (i % 2 ? v + y : v)) }));
  const wave = [62, 320 + y]; for (let i = 1; i <= 40; i++) wave.push(62 + i * 19, 320 + y + Math.sin(i / 3.1) * 9 - i * 0.5);
  jobs.push({ c: CHALKS[1], w: 17, p: wave });
  let j = 0, i = 0, stop = false;
  (function step() {
    if (stop) return;
    for (let b = speed; b > 0;) {
      const s = jobs[j];
      if (!s) { done?.(); return; }
      if (i === 0) { ink.apply(['b', s.c, s.w, s.p[0], s.p[1]]); i = 2; b -= 6; } else {
        const e = Math.min(s.p.length, i + 4); ink.apply(['p', ...s.p.slice(i, e)]); i = e; b -= 9; onDrag?.();
      }
      if (i >= s.p.length) { j++; i = 0; b -= 14; }
    }
    onOp?.();
    requestAnimationFrame(step);
  })();
  return () => { stop = true; };
}
