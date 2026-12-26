import { clamp, popcount5 } from '../../core/math.js';
import { FAIL, FLAG, OUT, NO_ALT } from './log.js';
import { FACETS, F_SLOTS, N_FACETS, SLOTS, T, top, unpackKey } from './features.js';
import { BINS, PER_OCT, fitCurve } from './curve.js';

/**
 * The detective. Every miss has a reason, and the shortest list of reasons that explains the misses is the most likely one.
 *
 * 1. An ordinary player model says how often each note should go wrong: speed, chords, jumps, and how good today is.
 * 2. Every facet and every combination is then a suspect. A suspect is as strong as the misses it explains beyond what is already explained,
 *    minus a price for being picky (there are thousands of five-note patterns, one of them always looks unlucky).
 * 3. The strongest suspect is taken, its speed curve fitted, its misses crossed off, and the search goes on with what is left.
 *
 * That order is what tells "you cannot reach orange" (one suspect explains twenty bad combinations) from "green, blue, orange falls apart
 * although every step of it is fine" (the steps are cleared by all the times they went well elsewhere).
 * Causes combine as independent chances (noisy or), so each keeps a plain meaning: how often this alone ruins the note.
 */
/** Notes looked at before the frame gets its time back. */
const PART = 2500;
const FINE = 16, FB = 5 * FINE, HALF_NOTES = 9000, HALF_DAYS = 9;      // speed cuts at 4.4 %, evidence halves after so many notes / days
/** Price of a suspect in nats: rarer kinds of explanation have to work harder. */
const PRICE = { facet: 5, shape: 5.2, 2: 5.6, 3: 6.4, 4: 7.6, 5: 8.8, ahead: .8, moved: 1, rhythm: 6.8, held: 6.5 };
/** What is odd but common enough not to be worth a word. */
export const MIN_EXCESS = .1;
/** Anybody misses one note in forty of anything. A suspect has to do worse than that. */
const FLOOR = .025;
const cellsOf = 20 * 3 * 3 * 2, NB = 9, PRIOR_M = [-3.1, .7, .4, .4, .4, .4, .4, 0, 0], PRIOR_P = [.4, 3, 1.5, 1.5, 1.5, 4, 4, 4, 4];
const sig = (x) => 1 / (1 + Math.exp(-x));

export const cleanKey = (key) => key < 0 ? FACETS[-1 - key].id : 'g' + key.toString(36);
export const keyOfId = (id) => id[0] === 'g' && !id.includes(':') ? parseInt(id.slice(1), 36) : null;

function priceOf(key, known) {
  let p; if (key < 0) { const g = FACETS[-1 - key].group; p = g === 'shape' ? PRICE.shape : PRICE.facet; if (g === 'move') p += .3; }
  else { const { type, k } = unpackKey(key); p = type === T.RHYTHM ? PRICE.rhythm : type === T.HELD ? PRICE.held : PRICE[k] + (type === T.AHEAD ? PRICE.ahead : type === T.SHAPE ? PRICE.moved : 0); }
  return known?.has(key) ? p - 2.5 : p;
}

/** The general player model, shared with forecasts for songs nobody has played yet. */
export class Baseline {
  constructor(beta) { this.beta = beta && beta.length === NB && beta.every(Number.isFinite) ? beta.slice() : PRIOR_M.slice(); this.table = new Float64Array(cellsOf); this.tabulate(); }
  static cell(A, i) {
    const g = A.gap[i], pace = g ? 1000 / g : .7, v = Math.max(0, Math.min(19, Math.round(Math.log2(Math.max(1, pace)) * 4))), m = A.lanes[i], c = m ? Math.min(2, popcount5(m) - 1) : 0, p = i && g ? A.lanes[i - 1] : m, d = m && p ? Math.abs(top(m) - top(p)) : 1, k = A.kind[i] === 1 || A.kind[i] === 2 ? 1 : 0;
    return ((v * 3 + c) * 3 + (d < 2 ? 0 : d === 2 ? 1 : 2)) * 2 + k;
  }
  static x(cell, x) { const k = cell % 2, r = (cell - k) / 2, d = r % 3, r2 = (r - d) / 3, c = r2 % 3, v = (r2 - c) / 3 / 4; x[0] = 1; x[1] = clamp(v - 1.5, -1.5, 1); x[2] = Math.max(0, v - 2); x[3] = Math.max(0, v - 2.5); x[4] = Math.max(0, v - 3); x[5] = c; x[6] = d / 2; x[7] = k; x[8] = k * x[3]; return x; }
  tabulate() { const x = new Array(NB); for (let c = 0; c < cellsOf; c++) { Baseline.x(c, x); let s = 0; for (let j = 0; j < NB; j++) s += this.beta[j] * x[j]; this.table[c] = s; } }
  /** One damped Newton step on per-cell totals. */
  step(n, y, p, h) {
    const A = Array.from({ length: NB }, () => new Float64Array(NB + 1)), x = new Array(NB);
    for (let c = 0; c < cellsOf; c++) if (n[c] > 0) { Baseline.x(c, x); for (let a = 0; a < NB; a++) { if (!x[a]) continue; A[a][NB] += x[a] * (y[c] - p[c]); for (let b = 0; b < NB; b++) A[a][b] += x[a] * x[b] * h[c]; } }
    for (let a = 0; a < NB; a++) { A[a][a] += PRIOR_P[a]; A[a][NB] -= PRIOR_P[a] * (this.beta[a] - PRIOR_M[a]); }
    for (let a = 0; a < NB; a++) { const q = A[a][a] || 1e-9; for (let b = a; b <= NB; b++) A[a][b] /= q; for (let r = 0; r < NB; r++) if (r !== a && A[r][a]) { const w = A[r][a]; for (let b = a; b <= NB; b++) A[r][b] -= w * A[a][b]; } }
    let big = 0; for (let a = 0; a < NB; a++) { const d = clamp(A[a][NB], -.8, .8); this.beta[a] += d; big = Math.max(big, Math.abs(d)); } this.beta[1] = Math.max(.1, this.beta[1]); this.beta[2] = Math.max(0, this.beta[2]); this.beta[4] = Math.max(-.2, this.beta[4]);
    this.beta[5] = clamp(this.beta[5], -.2, .8); this.beta[6] = clamp(this.beta[6], -.2, .9); this.beta[7] = clamp(this.beta[7], -.6, .7); this.beta[8] = clamp(this.beta[8], -.5, .5);   // chords, jumps and hammer-ons may be a little harder for everybody. More than that is a weakness, and weaknesses have to be named
    this.tabulate(); return big;
  }
}

const kl = (F, E, n) => F <= E || E <= 0 ? 0 : F * Math.log(F / E) + (n - F > 1e-9 ? (n - F) * Math.log((n - F) / Math.max(1e-9, n - E)) : 0);

/**
 * One full look at the evidence. Runs in slices: iterate `run()` and stop whenever the frame needs the time back; `result` is there when it is done.
 * known: Set of keys that were problems before (they stay on the list with a little less proof).
 */
export class Investigation {
  constructor(features, { today = 0, known = null, beta = null, max = 14, price = 0 } = {}) { Object.assign(this, { F: features, log: features.log, today, known, max, price }); this.base = new Baseline(beta); this.causes = []; this.result = null; }

  *run() {
    const { log, F } = this, n = this.n = log.n, w = this.w = new Float32Array(n), y = this.y = new Float32Array(n), vb = this.vb = new Uint8Array(n), cell = this.cell = new Uint16Array(n), S = this.S = new Float32Array(n).fill(1), p0 = this.p0 = new Float32Array(n), res = this.res = new Float32Array(n), tm = this.tm = new Uint8Array(n);
    const segW = log.segs.map(s => .5 ** (Math.max(0, this.today - s.day) / HALF_DAYS)); let shaky = 0, fails = 0;
    for (let i = 0; i < n; i++) {
      const o = log.out[i], fl = log.flags[i], g = log.gap[i], before = g && i ? FAIL[log.out[i - 1]] : 0; y[i] = FAIL[o]; cell[i] = Baseline.cell(log, i); vb[i] = g ? Math.max(0, Math.min(FB - 1, Math.round(Math.log2(1000 / g) * FINE))) : 0;
      let q = fl & FLAG.MUTE ? 0 : segW[log.seg[i]] * .5 ** ((n - i) / HALF_NOTES); if (fl & FLAG.SHAKY) q *= .4;
      if (before && y[i]) q *= shaky++ ? .12 : .3; else if (before) q *= .7; else shaky = 0;     // the note after a miss often goes too: that is the fall, not another problem
      w[i] = q; if (q && y[i]) fails++; if (o === OUT.HIT && q && log.kind[i] !== 3) tm[i] = 1; if (i % PART === PART - 1) yield;
    }
    this.fails = fails; this.day = new Float64Array(log.segs.length); this.sums = { N: new Float64Array(cellsOf), Y: new Float64Array(cellsOf), P: new Float64Array(cellsOf), H: new Float64Array(cellsOf) }; yield;
    yield* this.groups(); yield; this.timing(); yield; for (let k = 0; k < 30; k++) { if (this.fitBase() < .01) break; yield; } yield;
    for (let round = 0; round < this.max; round++) {
      const s = yield* this.suspect(), c = this.narrow(s); yield; if (!c) break;
      this.fit(c); this.causes.push(c); yield; if (c.ts) yield* this.recentre(c); this.fitBase(); yield; this.fitBase(); yield;
      if (round % 3 === 2) { for (const x of this.causes) { this.release(x); yield; this.fit(x); yield; } this.fitBase(); yield; }
    }
    // a second look: whoever was accused first may be cleared by what was found later
    for (let pass = 0; pass < 2; pass++) for (const c of [...this.causes].reverse()) { this.release(c); const s = this.score(c.id); yield; if (!s || s.score < .8) { this.causes.splice(this.causes.indexOf(c), 1); this.fitBase(); } else { Object.assign(c, s); this.fit(c); } yield; } yield;
    this.fitBase(); const told = []; for (const c of this.causes) { told.push(this.describe(c)); yield; } this.result = { causes: told, beta: this.base.beta.slice(), rate: this.rate(), notes: n, bias: this.bias, spread: this.spread }; yield;
  }
  all() { for (const _ of this.run()); return this.result; }

  /** Notes per suspect, fastest first (CSR). */
  *groups() {
    const { F, n, w, vb, y, tm } = this, ids = F.ids, K = F.keys.length, cnt = this.cnt = new Int32Array(K + 1), bad = this.bad = new Float32Array(K), heard = new Uint16Array(K), open = (i, o) => i === n - 1 && o >= i * SLOTS + F_SLOTS + 4 && o < i * SLOTS + F_SLOTS + 7;   // the newest note may still be learning what followed it
    for (let i = 0; i < n; i++) { if (i % PART === PART - 1) yield; if (w[i]) for (let o = i * SLOTS, e = o + SLOTS; o < e; o++) { const c = ids[o]; if (c >= K || open(i, o)) continue; if (c < 0) { if (o < i * SLOTS + F_SLOTS) o = i * SLOTS + F_SLOTS - 1; continue; } cnt[c + 1]++; if (y[i]) bad[c]++; if (tm[i] && heard[c] < 9999) heard[c]++; } } yield;
    this.pool = []; for (let c = 0; c < K; c++) if (bad[c] >= 3 || (heard[c] >= 14 && (c < N_FACETS || heard[c] >= 20))) this.pool.push(c); for (let c = 0; c < K; c++) cnt[c + 1] += cnt[c];
    const by = new Int32Array(FB + 1), order = new Int32Array(n); for (let i = 0; i < n; i++) by[FB - 1 - vb[i] + 1]++; for (let b = 0; b < FB; b++) by[b + 1] += by[b]; for (let i = 0; i < n; i++) order[by[FB - 1 - vb[i]]++] = i; yield;
    const fill = Int32Array.from(cnt), list = this.list = new Int32Array(cnt[K]); for (let q = 0; q < n; q++) { if (q % PART === PART - 1) yield; const i = order[q]; if (!w[i]) continue; for (let o = i * SLOTS, e = o + SLOTS; o < e; o++) { const c = ids[o]; if (c >= K || open(i, o)) continue; if (c < 0) { if (o < i * SLOTS + F_SLOTS) o = i * SLOTS + F_SLOTS - 1; continue; } list[fill[c]++] = i; } }
  }
  /** What is left of each hit's timing once the player's usual lean in that sitting and at that speed is taken out. */
  timing() {
    const { log, n, tm, res, w } = this, S = log.segs.length, buf = [], med = new Float32Array(S), num = new Uint32Array(S); let all = 0, c = 0; for (let i = 0; i < n; i++) if (tm[i]) { all += log.off[i]; c++; } const mean = this.bias = c ? all / c : 0;
    for (let i = 0, s = 0; s < S; s++) { buf.length = 0; for (; i < n && log.seg[i] === s; i++) if (tm[i]) buf.push(log.off[i]); buf.sort((a, b) => a - b); num[s] = buf.length; med[s] = buf.length ? (buf[buf.length >> 1] * buf.length + mean * 12) / (buf.length + 12) : mean; }
    let v = 0, q = 0; for (let i = 0; i < n; i++) if (tm[i]) { res[i] = log.off[i] - med[log.seg[i]]; v += w[i] * res[i] * res[i]; q += w[i]; } this.spread = q > 20 ? Math.sqrt(v / q) : 22; this.sd2 = Math.max(120, q > 20 ? v / q : 480);
  }
  /** A song full of dragged triplets has a dragging average, which hides half the drag and makes everything else look rushed. With the culprit known, the two are told apart. */
  *recentre(c) {
    const { log, n, tm, res } = this, S = log.segs.length, buf = []; for (let pass = 0; pass < 5; pass++) {
      for (let i = 0, s = 0; s < S; s++) { buf.length = 0; const a = i; for (; i < n && log.seg[i] === s; i++) if (tm[i]) buf.push(res[i]); if (buf.length < 8) continue; buf.sort((x, y) => x - y); const d = buf[buf.length >> 1] * buf.length / (buf.length + 12); for (let j = a; j < i; j++) if (tm[j]) res[j] -= d; } yield;
      const was = c.ts; this.release(c); const x = this.score(c.id); if (x && Math.abs(x.shift) > 7) { c.shift = x.shift; c.late = x.late; c.fail = x.fail; } this.fit(c); yield; if (Math.abs(c.ts - was) < .5) break;
    }
  }
  /** Refits the ordinary player on the misses no cause has claimed: first the general model, then how good each sitting was. */
  fitBase() {
    const { log, n, w, y, S, p0, cell, base, sums: { N, Y, P, H } } = this, seg = log.seg, day = this.day, K = day.length, sY = new Float64Array(K), sH = new Float64Array(K), sW = new Float64Array(K); N.fill(0); Y.fill(0); P.fill(0); H.fill(0);
    for (let i = 0; i < n; i++) { const q = w[i]; if (!q) continue; const p = sig(base.table[cell[i]] + day[seg[i]]), c = cell[i]; N[c] += q; Y[c] += y[i] ? q * y[i] * p / (1 - (1 - p) * S[i]) : 0; P[c] += q * p; H[c] += q * p * (1 - p); }
    const d = base.step(N, Y, P, H);
    for (let i = 0; i < n; i++) { const q = w[i]; if (!q) continue; const s = seg[i], p = sig(base.table[cell[i]] + day[s]); sY[s] += q * ((y[i] ? y[i] * p / (1 - (1 - p) * S[i]) : 0) - p); sH[s] += q * p * (1 - p); sW[s] += q; }
    let m = 0, z = 0; for (let s = 0; s < K; s++) { day[s] = clamp(day[s] + clamp((sY[s] - 5 * day[s]) / (sH[s] + 5), -.6, .6), -1.2, 1.6); m += day[s] * sH[s]; z += sH[s]; } m = z ? m / z * .5 : 0; if (z > 5) { for (let s = 0; s < K; s++) day[s] -= m; base.beta[0] += m; base.tabulate(); }
    for (let i = 0; i < n; i++) p0[i] = sig(base.table[cell[i]] + day[seg[i]]); return d;
  }
  rate() { let a = 0, b = 0; for (let i = 0; i < this.n; i++) { a += this.w[i] * this.y[i]; b += this.w[i]; } return b ? a / b : 0; }

  /** Strength of one suspect at its best speed cut. */
  score(id) {
    const { cnt, list, w, y, p0, S, vb, res, tm, sd2 } = this, a = cnt[id], b = cnt[id + 1]; const least = id < N_FACETS ? 3 : 4; let F = 0, E = 0, n = 0, raw = 0, tn = 0, ts = 0, best = 0, cut = 0, out = null;
    for (let q = a; q < b; q++) {
      const i = list[q], k = w[i], p = 1 - (1 - p0[i]) * S[i]; n += k; E += k * (p < FLOOR ? FLOOR : p); if (y[i]) { F += k * y[i]; raw++; } else if (tm[i]) { tn += k; ts += k * res[i]; }
      const last = q === b - 1; if (!last && vb[list[q + 1]] === vb[i]) continue;
      let l = 0; if (raw >= least && F > 1.35 * E) l = kl(F, E, n); const m = tn > 6 ? ts / (tn + 3) : 0; let lt = 0; if (Math.abs(m) > 7) lt = Math.max(0, tn * m * m / (2 * sd2) / 2.6 - 1); if (!l && !lt) continue;
      if (!last && vb[i] > 0) { l -= .7; } const s = l + (m > 0 || !l ? lt : lt * .5); if (s > best) { best = s; cut = vb[i]; out = { fail: l, late: lt, shift: m, F, E, w: n, raw }; }
    }
    if (!out) return null; const key = this.F.keys[id], score = best - priceOf(key, this.known) - this.price; return { id, key, cut, score, ...out };
  }
  *suspect() {
    let best = null, work = 0; const live = []; for (const id of this.pool) { if ((work += this.cnt[id + 1] - this.cnt[id]) > 12000) { work = 0; yield; } const s = this.score(id); if (!s) continue; if (s.score > -4) live.push(id); if (s.score > 0 && (!best || s.score > best.score) && !this.causes.some(c => c.id === id)) best = s; }
    this.pool = live;    // suspicion only ever shrinks, so the hopeless ones need not be asked again
    return best && best.score > 1 ? best : null;
  }
  /** A broad accusation that rests on one single pattern is an accusation of that pattern: "chord changes" becomes "red+yellow to yellow+blue". */
  narrow(c) {
    if (!c || c.fail < c.late || (c.key >= 0 && unpackKey(c.key).type !== T.RHYTHM)) return c; const g = c.key < 0 ? FACETS[-1 - c.key].group : 'gram'; if (g === 'lane' || g === 'stamina' || g === 'rhythm' && c.fail < 4) return c;
    const { F, cnt, list, y, w, p0, S, vb } = this, a = cnt[c.id], b = cnt[c.id + 1], tally = new Map(); let n = 0;
    for (let q = a; q < b; q++) { const i = list[q]; if (vb[i] < c.cut) break; n++; for (let o = i * SLOTS + F_SLOTS, e = o + 2; o < e; o++) { const id = F.ids[o]; if (id >= 0 && y[i]) tally.set(id, (tally.get(id) || 0) + 1); } if (F.ids[i * SLOTS + F_SLOTS + 3] >= 0 && y[i] && unpackKey(F.keys[F.ids[i * SLOTS + F_SLOTS + 3]]).type === T.HELD) return c; }
    const [pick] = [...tally].sort((x, z) => z[1] - x[1] || F.keys[x[0]] - F.keys[z[0]]); if (!pick || pick[1] < .6 * c.raw) return c; const s = this.score(pick[0]); if (!s || s.fail < .72 * c.fail || this.causes.some(x => x.id === s.id)) return c;
    let f = 0, E = 0, m = 0; for (let q = a; q < b; q++) { const i = list[q]; if (vb[i] < c.cut) break; let mine = false; for (let o = i * SLOTS + F_SLOTS, e = o + 2; o < e; o++) if (F.ids[o] === pick[0]) mine = true; if (mine) continue; f += w[i] * y[i]; E += w[i] * (1 - (1 - p0[i]) * S[i]); m += w[i]; }
    return kl(f, E, m) < 1.2 ? { ...s, score: Math.max(s.score, c.score - 1) } : c;
  }
  release(c) { const { S, res, list } = this; for (let j = 0; j < c.qs.length; j++) { const i = list[c.a + j]; S[i] = Math.min(1, S[i] / (1 - c.qs[j])); res[i] += c.ts; } }
  /** Speed curve and history of a cause, then cross its misses off. */
  fit(c) {
    const { cnt, list, w, y, p0, S, vb, res, log } = this, a = c.a = cnt[c.id], len = cnt[c.id + 1] - a, n = new Float64Array(BINS), f = new Float64Array(BINS), r = new Float64Array(BINS), step = FINE / PER_OCT;
    for (let j = 0; j < len; j++) { const i = list[a + j], b = Math.min(BINS - 1, Math.round(vb[i] / step)); n[b] += w[i]; f[b] += w[i] * y[i]; r[b] += w[i] * (1 - (1 - p0[i]) * S[i]); } for (let b = 0; b < BINS; b++) if (n[b]) r[b] /= n[b];
    const cv = c.curve = fitCurve(n, f, r); c.bins = { n, f, r };
    // what was true last month need not be true today: the strength follows the last dozen tries on both sides
    const at = Array.from({ length: len }, (_, j) => j).sort((x, z) => list[a + x] - list[a + z]), claim = new Float32Array(len), exp = new Float32Array(len); at.forEach((j, t) => { const i = list[a + j], q = cv.q[Math.min(BINS - 1, Math.round(vb[i] / step))], o = 1 - (1 - p0[i]) * S[i]; exp[t] = q; claim[t] = y[i] ? y[i] * q / Math.max(1e-3, 1 - (1 - o) * (1 - q)) : 0; });
    c.qs = new Float32Array(len); const R = 7; let cs = 0, es = 0; for (let t = 0; t < Math.min(R, len); t++) { cs += claim[t]; es += exp[t]; }
    for (let t = 0; t < len; t++) { if (t + R < len) { cs += claim[t + R]; es += exp[t + R]; } if (t - R - 1 >= 0) { cs -= claim[t - R - 1]; es -= exp[t - R - 1]; } const g = clamp((Math.max(0, cs) + 1.5) / (Math.max(0, es) + 1.5), 0, 1.7), j = at[t]; c.qs[j] = Math.min(.985, exp[t] * g); }
    c.ts = Math.abs(c.shift || 0) > 7 && c.late > 1 ? c.shift : 0; c.order = at;
    for (let j = 0; j < len; j++) { const i = list[a + j]; S[i] *= 1 - c.qs[j]; res[i] -= c.ts; }
  }

  /** A movable shape is shown where it is played most. */
  foot(c, u) { if (u?.type !== T.SHAPE) return 0; const at = new Uint32Array(5), { list, log } = this; for (let j = 0; j < c.qs.length; j++) { const i = list[c.a + j]; let m = 31; for (let q = 0; q < u.k; q++) m = Math.min(m, log.lanes[i - q] & -log.lanes[i - q]); at[31 - Math.clz32(m)]++; } return at.indexOf(Math.max(...at)); }

  describe(c) {
    const { list, log, w, y, p0, S, vb, today } = this, len = c.qs.length, how = new Float64Array(9), alt = new Map(), songs = new Map(), gaps = [[], [], [], []], steps = [[], [], [], []], u = c.key >= 0 ? unpackKey(c.key) : null, tailN = u ? (u.type === T.AHEAD ? u.k - 2 : (u.type === T.HELD ? 1 : u.k - 1)) : 1; let F = 0, E = 0, W = 0, rF = 0, rE = 0, rW = 0, rn = 0, n = 0, late = 0, ln = 0, slow = 99, fast = 0, raw = 0, songPace = [], lastAt = -1; const keep = 1 - 1 / clamp(len / 8, 10, 80);   // now means the last ten tries of a rare pattern, and the last eighty of something in every bar
    for (let t = len - 1; t >= 0; t--) {
      const j = c.order[t], i = list[c.a + j], others = 1 - (1 - p0[i]) * S[i] / (1 - c.qs[j]), k = w[i], pace = log.gap[i] ? 1000 / log.gap[i] : 0, sg = log.segs[log.seg[i]]; n++; if (pace) { slow = Math.min(slow, pace); fast = Math.max(fast, pace); } if (gaps[0].length < 60) for (let q = 0; q < 4; q++) { const at = i - tailN + 1 + q; if (at > 0 && at < this.n && log.gap[at] && pace) { gaps[q].push(log.gap[at] * pace / 1000); steps[q].push(log.step[at]); } }
      if (sg.mode !== 'training') { let e = songs.get(sg.songId); if (!e) songs.set(sg.songId, e = { songId: sg.songId, count: 0, missed: 0 }); e.count++; if (y[i]) e.missed++; if (pace) songPace.push(pace / (sg.rate || 1)); }
      if (vb[i] < c.cut) continue; if (lastAt < 0) lastAt = i; const age = keep ** rn++;
      F += k * y[i]; E += k * others; W += k; rF += age * k * y[i]; rE += age * k * others; rW += age * k; if (y[i]) { raw++; const z = c.qs[j]; how[log.out[i]] += k * z; if (log.alt[i] !== NO_ALT && (log.out[i] === OUT.WRONG || log.out[i] === OUT.UNCAUGHT || log.out[i] === OUT.STUCK || log.out[i] === OUT.FUMBLE)) alt.set(log.alt[i], (alt.get(log.alt[i]) || 0) + z); } else if (this.tm[i]) { late += this.res[i] + c.ts; ln++; }
    }
    songPace.sort((x, z) => x - z); const hw = [...how.keys()].slice(1).sort((x, z) => how[z] - how[x]), tot = how.reduce((s, x) => s + x, 0) || 1, inst = [...alt].sort((x, z) => z[1] - x[1])[0], prior = 1.2;
    const actual = (rF + prior * E / Math.max(.01, W)) / (rW + prior), expected = rW ? rE / rW : 0;
    return { key: c.key, id: cleanKey(c.key), score: c.score, sure: sig(c.score - 1), n, tries: W, fails: raw, actual, expected, excess: actual - expected, was: W ? F / W : 0, breaks: c.curve.breaks, breaksSd: c.curve.sd, low: c.curve.low, curve: c.curve, cut: 2 ** (c.cut / FINE), slow, fast, needed: songPace.length ? songPace[Math.floor((songPace.length - 1) * .85)] : 0,
      how: hw.filter(h => how[h] / tot > .15).map(h => ({ out: h, share: how[h] / tot })), instead: inst && inst[1] > .3 * tot ? inst[0] : null, insteadShare: inst ? inst[1] / tot : 0, shift: ln > 4 ? late / ln : 0, timing: c.late > c.fail, songs: [...songs.values()].sort((x, z) => z.missed - x.missed || z.count - x.count), inSongs: songPace.length, lastAt, gaps: gaps.map(mid), steps: steps.map(mode), foot: this.foot(c, u) };
  }
}
const mid = (a) => a.length ? a.sort((x, z) => x - z)[a.length >> 1] : 1;
const mode = (a) => { const n = new Map(); let b = 6, m = 0; for (const x of a) { const c = (n.get(x) || 0) + 1; n.set(x, c); if (c > m) { m = c; b = x; } } return b; };
