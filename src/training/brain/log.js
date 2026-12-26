/**
 * Every judged note, in order, in a few bytes. Combos, skills and forecasts are all worked out from this one record, so there is one truth
 * and a better model can always be run over old evidence. Plain typed arrays: writing a note allocates nothing.
 */
export const OUT = { HIT: 0, WRONG: 1, EARLY: 2, LATE: 3, NOSTRUM: 4, UNCAUGHT: 5, STUCK: 6, SKIP: 7, FUMBLE: 8 };
export const HOW = ['hit', 'wrong', 'early', 'late', 'nostrum', 'uncaught', 'stuck', 'skip', 'fumble'];
/** How much of a failure each outcome is. A fumble was hit in the end, after a wrong strum. */
export const FAIL = [0, 1, 1, 1, 1, 1, 1, 1, .7];
export const FLAG = { CUT: 1, TAPPED: 2, SHAKY: 4, MUTE: 8, DRILL: 16, WHAMMY: 32 };   // SHAKY half evidence, MUTE none (played by a power), DRILL heard in training alone

/** Gap in beats to a step class. */
const STEPS = [[.125, 1], [1 / 6, 2], [.25, 3], [1 / 3, 4], [.375, 5], [.5, 6], [2 / 3, 7], [.75, 8], [1, 9], [1.5, 10], [2, 11]];
export const STEP_BEATS = [0, .125, 1 / 6, .25, 1 / 3, .375, .5, 2 / 3, .75, 1, 1.5, 2, 3];
export function stepClass(b) { if (!(b > 0)) return 0; if (b > 2.4) return 12; let best = 12, d = 9; for (const [x, c] of STEPS) { const q = Math.abs(Math.log(b / x)); if (q < d) { d = q; best = c; } } return best; }
/** Place inside the beat: 0 on it, 1 eighth, 2 sixteenth, 3 triplet, 4 finer. */
export function gridClass(beat) { const f = beat - Math.floor(beat), near = (x, w) => Math.abs(f - x) < w; if (near(0, .06) || near(1, .06)) return 0; if (near(.5, .055)) return 1; if (near(.25, .04) || near(.75, .04)) return 2; if (near(1 / 3, .045) || near(2 / 3, .045)) return 3; return 4; }

export const KEEP = 12000;
const CAP = KEEP * 2, U8 = ['lanes', 'kind', 'out', 'alt', 'hold', 'grid', 'step', 'dur', 'flags', 'run'], PACK = 10, NO_ALT = 255;
export { NO_ALT };

export class NoteLog {
  constructor() { for (const k of U8) this[k] = new Uint8Array(CAP); this.off = new Int8Array(CAP); this.gap = new Uint16Array(CAP); this.seg = new Uint16Array(CAP); this.n = 0; this.total = 0; this.dropped = 0; this.segs = []; this.onShift = null; }
  /** A new stretch of play. day = whole days since 1970, local time. */
  open({ songId = '', mode = 'quickplay', day = 0, rate = 1, difficulty = '' }) { const l = this.segs[this.segs.length - 1]; if (l && l.i === this.n) this.segs.pop(); this.segs.push({ songId, mode, day, rate, difficulty, i: this.n }); this.fresh = true; return this.segs.length - 1; }
  /** gapMs: real time since the note before, 0 = nothing before it. */
  push(lanes, kind, out, { alt = NO_ALT, off = 0, gapMs = 0, hold = 0, grid = 0, step = 0, durMs = 0, flags = 0 } = {}) {
    if (this.n >= CAP) this.shift(); if (!this.segs.length) this.open({});
    const i = this.n++; if (this.fresh) { gapMs = 0; this.fresh = false; } if (gapMs > 2500) gapMs = 0;
    this.lanes[i] = lanes; this.kind[i] = kind; this.out[i] = out; this.alt[i] = alt; this.off[i] = off < -127 ? -127 : off > 127 ? 127 : off; this.gap[i] = gapMs; this.hold[i] = hold; this.grid[i] = grid; this.step[i] = gapMs ? step : 0;
    this.dur[i] = Math.min(255, durMs / 20); this.flags[i] = flags; this.seg[i] = this.segs.length - 1; this.run[i] = gapMs && gapMs <= 290 && i ? Math.min(255, this.run[i - 1] + 1) : 0; this.total++;
    return i;
  }
  shift() {   // the oldest half goes
    const d = this.n - KEEP; if (d <= 0) return 0; for (const k of U8) this[k].copyWithin(0, d, this.n); this.off.copyWithin(0, d, this.n); this.gap.copyWithin(0, d, this.n); this.seg.copyWithin(0, d, this.n); this.n = KEEP; this.dropped += d;
    const s0 = this.seg[0]; if (s0) { for (let i = 0; i < this.n; i++) this.seg[i] -= s0; this.segs.splice(0, s0); } for (const s of this.segs) s.i = Math.max(0, s.i - d); this.gap[0] = 0; this.onShift?.(d); return d;
  }
  segOf(i) { return this.segs[this.seg[i]]; }

  toJSON() {
    const from = Math.max(0, this.n - KEEP), n = this.n - from, b = new Uint8Array(n * PACK);
    for (let k = 0; k < n; k++) { const i = from + k, o = k * PACK; b[o] = this.lanes[i] | this.kind[i] << 5; b[o + 1] = this.out[i] | this.grid[i] << 4; b[o + 2] = this.alt[i]; b[o + 3] = this.off[i] + 128; b[o + 4] = this.gap[i] & 255; b[o + 5] = this.gap[i] >> 8; b[o + 6] = this.hold[i]; b[o + 7] = this.dur[i]; b[o + 8] = this.flags[i]; b[o + 9] = this.step[i]; }
    const s0 = n ? this.seg[from] : 0, runs = []; for (let i = from; i < this.n; i++) { const s = this.seg[i] - s0; runs[s] = (runs[s] || 0) + 1; }
    return { v: 1, total: this.total, data: b64(b), segs: this.segs.slice(s0).filter((_, k) => runs[k]).map(({ i, ...s }, k) => s), lens: runs.filter(Boolean) };
  }
  static from(j) {
    const L = new NoteLog(); if (!j || j.v !== 1 || typeof j.data !== 'string') return L; let b; try { b = unb64(j.data); } catch { return L; }
    let o = 0; j.segs?.forEach((s, k) => { L.open(s); for (let c = Math.min(j.lens?.[k] || 0, (b.length - o) / PACK | 0); c > 0 && L.n < KEEP; c--, o += PACK) L.push(b[o] & 31, b[o] >> 5 & 3, Math.min(8, b[o + 1] & 15), { alt: b[o + 2], off: b[o + 3] - 128, gapMs: b[o + 4] | b[o + 5] << 8, hold: b[o + 6] & 31, grid: b[o + 1] >> 4, step: b[o + 9], durMs: b[o + 7] * 20, flags: b[o + 8] }); });
    L.total = Math.max(L.n, j.total | 0); return L;
  }
}
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8190) s += btoa(String.fromCharCode.apply(null, u8.subarray(i, i + 8190))); return s; };
const unb64 = (s) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i); return u; };
