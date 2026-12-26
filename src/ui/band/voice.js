import { h } from '../core/dom.js';
import { noteFull, noteName } from './words.js';
/**
 * A voice as a line: pitch over the last seconds, thick when loud, with the note's name at its head. One canvas, no layout, well under half a millisecond.
 *   push(frame) for every voice frame, draw(now) once per frame. `target` (midi) draws a note to sing; `notes` [{t, dur, midi, kind}] scroll past when `clock` is given.
 */
const INK = '#0b0a0c', BONE = '#efe6d2', LINE = 'rgba(239,230,210,.13)', C_LINE = 'rgba(239,230,210,.34)', RING = 900;
const css = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
export class VoiceView {
  constructor({ color = '#ff3019', small = false, seconds = small ? 3 : 5, span = small ? 9 : 11 } = {}) {
    this.color = color; this.small = small; this.seconds = seconds; this.span = span; this.canvas = h('canvas'); this.g = this.canvas.getContext('2d'); this.el = h('div.bd-voice', { class: small ? 'small' : '' }, this.canvas); this.t = new Float64Array(RING); this.m = new Float32Array(RING); this.l = new Float32Array(RING); this.i = 0; this.n = 0; this.mid = 57; this.aim = 57; this.level = 0; this.last = 0; this.target = null; this.w = 0;
  }
  resize() { const d = Math.min(1.5, devicePixelRatio || 1), w = Math.round(this.canvas.offsetWidth * d), hh = Math.round(this.canvas.offsetHeight * d); if (w && (w !== this.w || hh !== this.h)) { this.canvas.width = this.w = w; this.canvas.height = this.h = hh; } }
  push(f, now = performance.now()) { const v = f.voiced && f.midi > 0 && (f.clarity ?? 1) > .35; this.t[this.i] = now; this.m[this.i] = v ? f.midi : 0; this.l[this.i] = Math.min(1, f.level || 0); this.i = (this.i + 1) % RING; if (this.n < RING) this.n++; this.level = Math.max(f.level || 0, this.level * .97); if (v && this.target === null && Math.abs(f.midi - this.aim) > this.span * .45) this.aim = f.midi; }
  clear() { this.n = 0; this.i = 0; }
  draw(now = performance.now()) {
    if (!this.w || !this.canvas.isConnected) { this.resize(); if (!this.w) return; } const { g, w, h: H, span } = this, dt = Math.min(.1, (now - this.last) / 1000); this.last = now; if (this.target !== null) this.aim = this.target; this.mid += (this.aim - this.mid) * (1 - Math.exp(-dt / .18)); const y = (m) => H / 2 - (m - this.mid) / span * H / 2, head = w * (this.small ? .8 : .84), px = head / this.seconds / 1000, u = H / (this.small ? 7 : 16);
    g.clearRect(0, 0, w, H); g.lineWidth = Math.max(1, H / 220); for (let m = Math.ceil(this.mid - span); m <= this.mid + span; m++) { const c = m % 12 === 0; if (!c && this.small && m % 2) continue; g.strokeStyle = c ? C_LINE : LINE; g.beginPath(); g.moveTo(0, y(m)); g.lineTo(w, y(m)); g.stroke(); if (c) { g.fillStyle = 'rgba(239,230,210,.6)'; g.font = `800 ${u * .8}px "Big Shoulders", sans-serif`; g.textAlign = 'left'; g.fillText(noteFull(m), u * .2, y(m) - u * .18); } }
    if (this.target !== null) { const t = y(this.target), k = u * 1.05; g.fillStyle = 'rgba(239,230,210,.2)'; g.fillRect(0, t - k, w, k * 2); g.fillStyle = BONE; g.fillRect(head - u * .12, t - k * 1.25, u * .24, k * 2.5); }
    // Drawn as separate strokes per run of voiced frames; the width follows the loudness in a few steps, so the whole line is a handful of paths.
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = this.color; let px0 = 0, py0 = 0, on = false, step = -1; const from = this.i - this.n; for (let k = 0; k < this.n; k++) { const j = (from + k + RING * 2) % RING, age = now - this.t[j]; if (age > this.seconds * 1000) continue; const m = this.m[j], X = head - age * px, Y = y(m), s = Math.min(4, Math.floor(this.l[j] * 6)); if (!m) { if (on) g.stroke(); on = false; continue; } if (!on || s !== step || Math.abs(Y - py0) > H * .4) { if (on) g.stroke(); g.beginPath(); g.lineWidth = u * (.24 + s * .13); g.moveTo(on && Math.abs(Y - py0) <= H * .4 ? px0 : X, on && Math.abs(Y - py0) <= H * .4 ? py0 : Y); on = true; step = s; } g.lineTo(X, Y); px0 = X; py0 = Y; } if (on) g.stroke();
    const j = (this.i - 1 + RING) % RING, live = this.n && now - this.t[j] < 200 && this.m[j]; if (live) { const Y = y(this.m[j]); g.fillStyle = this.color; g.beginPath(); g.arc(head, Y, u * .55, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = u * .16; g.stroke(); g.fillStyle = BONE; g.font = `900 ${u * (this.small ? 1.7 : 1.9)}px "Big Shoulders Stencil", "Big Shoulders", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(noteName(this.m[j]), head + u * .95, Math.max(u, Math.min(H - u, Y))); g.textBaseline = 'alphabetic'; }
  }
}
export { css as tint };
const near = (m, to) => m + 12 * Math.round((to - m) / 12);
/**
 * A few lines of a tune, standing still: the notes as bars, the words under them, a moving line while the tune plays, and what the singer did on top.
 *   set(notes, from, to)   at = song time of the moving line, or null   hear(frame, songTime)   score() → 0..1 of the sung time that was on the note, any octave
 */
export class TuneView {
  constructor({ color = '#74efff' } = {}) { this.color = color; this.canvas = h('canvas'); this.g = this.canvas.getContext('2d'); this.el = h('div.bd-voice.bd-tune', null, this.canvas); this.at = null; this.w = 0; this.key = 0; this.set([], 0, 1); }
  set(notes, from, to) { this.notes = notes; this.from = from; this.to = Math.max(from + .5, to); this.trail = []; this.hits = this.all = 0; const M = notes.filter(n => n.kind !== 'spoken' && n.midi > 0).map(n => n.midi), lo = M.length ? Math.min(...M) : 55, hi = M.length ? Math.max(...M) : 62, c = (lo + hi) / 2, half = Math.max(5, (hi - lo) / 2 + 2.5); this.lo = c - half; this.hi = c + half; this.dirty = true; }
  reset() { this.trail = []; this.hits = this.all = 0; this.dirty = true; }
  hear(f, t) { if (t < this.from || t > this.to) return; const n = this.notes.find(x => t >= x.t - .03 && t < x.t + x.dur + .03), v = f.voiced && f.midi > 0; if (n && n.kind !== 'spoken') { this.all++; if (v && Math.abs(near(f.midi - this.key, n.midi) - n.midi) < 1.05) this.hits++; } this.trail.push([t, v ? near(f.midi - this.key, n?.midi || (this.lo + this.hi) / 2) : 0]); this.dirty = true; }
  score() { return this.all > 10 ? this.hits / this.all : null; }
  resize() { this.w = 0; }
  draw() {
    if (!this.w) { const d = Math.min(1.5, devicePixelRatio || 1), w = Math.round(this.canvas.offsetWidth * d), H = Math.round(this.canvas.offsetHeight * d); if (!w) return; this.canvas.width = this.w = w; this.canvas.height = this.h = H; this.dirty = true; } if (!this.dirty && this.at === this.was) return; this.dirty = false; this.was = this.at;
    const { g, w, h: H } = this, u = H / 14, low = H - u * 2.6, X = (t) => u * .8 + (t - this.from) / (this.to - this.from) * (w - u * 1.6), Y = (m) => low - u * .7 - (m - this.lo) / (this.hi - this.lo) * (low - u * 1.6); g.clearRect(0, 0, w, H); g.textBaseline = 'alphabetic'; g.lineWidth = Math.max(1, H / 220);
    for (let m = Math.ceil(this.lo); m <= this.hi; m++) { const c = (m + this.key) % 12 === 0; g.strokeStyle = c ? C_LINE : LINE; g.beginPath(); g.moveTo(0, Y(m)); g.lineTo(w, Y(m)); g.stroke(); if (c) { g.fillStyle = 'rgba(239,230,210,.6)'; g.font = `800 ${u * .8}px "Big Shoulders", sans-serif`; g.textAlign = 'left'; g.fillText(noteFull(m + this.key), u * .2, Y(m) - u * .18); } }
    let end = 0; for (const n of this.notes) {
      const a = X(n.t), b = Math.max(a + u * .5, X(n.t + n.dur) - u * .12), past = this.at !== null && this.at > n.t, on = past && this.at < n.t + n.dur; g.fillStyle = on ? '#ff3019' : past ? 'rgba(239,230,210,.55)' : BONE; if (n.kind === 'spoken') { g.fillRect(a, H * .4, b - a, u * .5); } else { const y = Y(n.midi), r = u * .34; g.beginPath(); g.roundRect(a, y - r, b - a, r * 2, r); g.fill(); }
      const t = (n.text || '').trim(); if (t) { g.font = `800 ${u * 1.35}px "Big Shoulders", sans-serif`; g.textAlign = 'left'; const x = Math.max(a, end + (n.join ? 0 : u * .35)); g.fillText(t, x, H - u * .75); end = x + g.measureText(t).width; }
    }
    g.lineCap = g.lineJoin = 'round'; g.strokeStyle = this.color; g.lineWidth = u * .3; let open = false, py = 0; for (const [t, m] of this.trail) { if (!m) { if (open) g.stroke(); open = false; continue; } const y = Math.max(u * .4, Math.min(low, Y(m))); if (!open || Math.abs(y - py) > H * .3) { if (open) g.stroke(); g.beginPath(); g.moveTo(X(t), y); open = true; } else g.lineTo(X(t), y); py = y; } if (open) g.stroke();
    if (this.at !== null) { const x = X(this.at); g.fillStyle = '#ff3019'; g.fillRect(x - u * .07, 0, u * .14, low); }
  }
}
