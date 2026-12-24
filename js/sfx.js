// TEKA! — sound engine. Everyday sounds are short files (made with earshot); the chalk scratch,
// the school bell and the "almost" figure are synthesised live so they can follow the hand.
const FILES = { wipe: 0.8, tap: 1, key: 0.35, join: 1, right: 0.9, wrong: 0.8, tick: 0.9, reveal: 0.9, stamp: 1.2, win: 1, suspense: 1, clap: 0.7, pop: 0.9 };
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

class Sfx {
  constructor() {
    this.ctx = null; this.master = null; this.noise = null; this.muted = false;
    try { this.muted = localStorage.getItem('teka_muted') === '1'; } catch (_) {}
  }

  // Call inside a tap. Everything before the first await runs inside the gesture (iOS/Android rule).
  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    if (!this.mediaEl) {
      // a looping silent <audio> moves iPhones into the media session, so the silent switch doesn't mute us
      const a = document.createElement('audio');
      a.src = 'assets/sfx/silence.mp3'; a.loop = true; a.preload = 'auto';
      a.setAttribute('playsinline', ''); a.setAttribute('webkit-playsinline', '');
      document.body.appendChild(a);
      this.mediaEl = a;
    }
    if (this.mediaEl.paused) { const pr = this.mediaEl.play(); if (pr && pr.catch) pr.catch(() => {}); }
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      const makeup = this.ctx.createGain(); makeup.gain.value = 1.4;
      this.master.connect(comp).connect(makeup).connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.load();
    }
    try { const b = this.ctx.createBuffer(1, 1, 22050); const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0); } catch (_) {}
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }
  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('teka_muted', m ? '1' : '0'); } catch (_) {}
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  // ---- building blocks ----
  // filtered noise burst
  nz(t, dur, { f = 3000, q = 1, type = 'bandpass', vol = 0.5, f2 = null } = {}) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q;
    if (f2) flt.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.006, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  // oscillator note with optional glide
  tone(t, dur, { f = 440, f2 = null, type = 'sine', vol = 0.3, att = 0.005 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  load() {
    this.buf = {};
    for (const n of Object.keys(FILES)) fetch(`assets/sfx/${n}.mp3`).then((r) => r.arrayBuffer()).then((b) => new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no))).then((b) => { this.buf[n] = b; }).catch(() => {});
  }
  play(name, opts = {}) {
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime + 0.005 + (opts.delay || 0);
    try {
      if (this.buf[name]) {
        const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
        s.buffer = this.buf[name]; s.playbackRate.value = opts.rate || 1; g.gain.value = FILES[name] * (opts.vol ?? 1);
        s.connect(g).connect(this.master); s.start(t);
      } else if (SOUNDS[name]) SOUNDS[name](this, t, opts);
    } catch (_) {}
  }
  // one grain of chalk dragging on the board; called while a line is moving
  scratch(speed, quiet) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.lastScratch || 0) < 0.034) return;
    this.lastScratch = now;
    const v = Math.min(1, 0.25 + speed / 60) * (quiet ? 0.05 : 0.13);
    this.nz(now, 0.05, { f: 2300 + Math.random() * 1500, q: 1.1, vol: v });
    this.nz(now, 0.03, { f: 6200 + Math.random() * 1200, q: 3, vol: v * 0.5 });
  }
}

const SOUNDS = {
  // the electric school bell: a small hammer hitting a steel gong about 21 times a second
  bell(s, t, { dur = 1.5 } = {}) {
    for (let i = 0; i < dur * 21; i++) {
      const a = t + i / 21;
      [[1240, 0.1], [2670, 0.09], [4110, 0.05], [5930, 0.03]].forEach(([f, vol]) => s.tone(a, 0.16, { f: f * (1 + Math.random() * 0.002), vol, att: 0.001 }));
      s.nz(a, 0.008, { f: 5200, q: 1, vol: 0.18 });
    }
    s.tone(t + dur, 0.9, { f: 1240, vol: 0.1, att: 0.001 }); s.tone(t + dur, 0.6, { f: 2670, vol: 0.06, att: 0.001 });
  },
  chalk(s, t) { s.nz(t, 0.03, { f: 1900, q: 0.8, vol: 0.5 }); s.tone(t, 0.04, { f: 900, f2: 500, vol: 0.16 }); },
  close(s, t) { s.tone(t, 0.2, { f: 494, type: 'triangle', vol: 0.3 }); s.tone(t + 0.13, 0.34, { f: 554, type: 'triangle', vol: 0.3 }); },
};
export const sfx = new Sfx();

// Android vibrates; iPhone fakes a Taptic tick by toggling a hidden <input switch> (iOS 18+).
function iosTick() {
  try {
    const label = document.createElement('label');
    label.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none';
    const input = document.createElement('input'); input.type = 'checkbox'; input.setAttribute('switch', '');
    label.appendChild(input); document.body.appendChild(label); label.click();
    setTimeout(() => label.remove(), 50);
  } catch (_) {}
}
export function vibrate(pattern) {
  const arr = Array.isArray(pattern) ? pattern : [pattern];
  let done = false;
  try { if (typeof navigator.vibrate === 'function') done = navigator.vibrate(arr); } catch (_) {}
  if (done || !IS_IOS) return;
  let t = 0;
  arr.forEach((ms, i) => {
    if (i % 2 === 0) for (let k = 0; k < Math.max(1, Math.round(ms / 110)); k++) setTimeout(iosTick, t + k * 110);
    t += ms;
  });
}
