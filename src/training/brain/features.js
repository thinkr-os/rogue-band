import { KIND } from '../../core/types.js';
import { popcount5 } from '../../core/math.js';
import { FLAG, KEEP } from './log.js';

/**
 * Everything a missed note could be blamed on. Two families compete for every miss:
 *  - facets: broad things (a lane, a move between two lanes, pull-offs, triplets, long streams...)
 *  - grams: 2 to 5 notes in a row, as played (exact), as a shape that can sit anywhere on the neck, or as a bare rhythm
 */
export const L = 'GRYBO', SLOTS = 28, F_SLOTS = 16;
export const top = (m) => 31 - Math.clz32(m), single = (m) => m !== 0 && (m & (m - 1)) === 0, letters = (m) => m ? [...L].filter((_, i) => m >> i & 1).join('') : 'open';
export const maskOf = (s) => s === 'open' ? 0 : [...s].reduce((m, c) => m | 1 << L.indexOf(c), 0);

const LIST = [], INDEX = new Map(); const def = (id, group) => { INDEX.set(id, LIST.length); LIST.push({ id, group }); return LIST.length - 1; };
const LANE = [...L].map(c => def('lane:' + c, 'lane')), OPEN = def('open', 'lane'), MOVE = [], SWAP = [];
for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) MOVE.push(a === b ? -1 : def('move:' + L[a] + L[b], 'move'));
for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) SWAP.push(a < b ? def('swap:' + L[a] + L[b], 'move') : -1); for (let a = 0; a < 5; a++) for (let b = 0; b < a; b++) SWAP[a * 5 + b] = SWAP[b * 5 + a];
const CH = new Int16Array(32).fill(-1); for (let m = 1; m < 32; m++) if (!single(m)) CH[m] = def('chord:' + letters(m), 'shape');
const f = Object.fromEntries([['repeat', 'hand'], ['jump:2', 'hand'], ['jump:3', 'hand'], ['shift', 'hand'], ['chord', 'chord'], ['chord:wide', 'chord'], ['chord:three', 'chord'], ['chord:change', 'chord'], ['chord:in', 'chord'], ['chord:out', 'chord'],
  ['strum', 'technique'], ['hopo:up', 'technique'], ['hopo:down', 'technique'], ['trill', 'technique'], ['tap', 'technique'], ['roll', 'technique'],
  ['rhythm:8', 'rhythm'], ['rhythm:16', 'rhythm'], ['rhythm:triplet', 'rhythm'], ['rhythm:swing', 'rhythm'], ['rhythm:offbeat', 'rhythm'], ['rhythm:sync', 'rhythm'], ['rhythm:rest', 'rhythm'],
  ['stream:12', 'stamina'], ['stream:24', 'stamina'], ['stream:40', 'stamina'], ['hold:under', 'sustain']].map(([id, g]) => [id, def(id, g)]));
export const FACETS = LIST, facetIndex = (id) => INDEX.get(id) ?? -1, N_FACETS = LIST.length;

/** The broad things note i exercises. Writes facet indices to out from o, returns how many. (Also used on charts nobody has played yet.) */
export function facetsOf(A, i, out, o) {
  const m = A.lanes[i], k = A.kind[i], gap = A.gap[i], s0 = o, end = o + F_SLOTS, put = (x) => { if (x >= 0 && o < end) out[o++] = x; }, one = single(m);
  if (m === 0) put(OPEN); else for (let l = 0; l < 5; l++) if (m >> l & 1) put(LANE[l]);
  const legato = (k === KIND.HOPO || k === KIND.TAP) && (A.flags[i] & FLAG.TAPPED || A.fresh);
  if (!one && m) { put(CH[m]); put(f.chord); const c = popcount5(m); if (c > 2) put(f['chord:three']); if ((m >> Math.log2(m & -m)) >= 1 << c) put(f['chord:wide']); }
  if (k === KIND.ROLL) put(f.roll); else if (!legato) put(f.strum); else if (k === KIND.TAP) put(f.tap);
  if (gap === 0) { put(f['rhythm:rest']); return o - s0; }
  const p = A.lanes[i - 1], st = A.step[i], g = A.grid[i], g1 = A.grid[i - 1];
  if (one && single(p)) { const a = top(p), b = top(m); put(MOVE[a * 5 + b]); put(SWAP[a * 5 + b]); const d = Math.abs(a - b); if (d === 2) put(f['jump:2']); else if (d > 2) put(f['jump:3']); }
  if (m === p) put(f.repeat); else if (m && p) { if (!one && !single(p)) put(f['chord:change']); else if (!one) put(f['chord:in']); else if (!single(p)) put(f['chord:out']); }
  if (legato && k === KIND.HOPO) { put(top(m) > top(p) || m && !p ? f['hopo:up'] : f['hopo:down']); if (i > 1 && A.gap[i - 1] && A.lanes[i - 2] === m && A.kind[i - 1] !== KIND.STRUM) put(f.trill); }
  if (i > 2 && m && gap < 700) { let u = m | p, j = i - 1; for (let c = 0; c < 2 && A.gap[j] && A.gap[j] < 700; c++) u |= A.lanes[--j]; if ((u & 17) === 17 && (m & 17 || p & 17)) put(f.shift); }
  if (g === 3 || (g1 === 3 && (st === 4 || st === 7))) put(st === 7 || (st === 4 && i > 1 && A.step[i - 1] === 7) ? f['rhythm:swing'] : f['rhythm:triplet']); else if (st === 6) put(f['rhythm:8']); else if (st === 3) put(f['rhythm:16']);
  if (g === 1 && st >= 6 && g1 !== 0) put(f['rhythm:offbeat']); else if (g === 2 && st >= 5) put(f['rhythm:sync']);
  if (st >= 11 || gap > 1100) put(f['rhythm:rest']);
  const r = A.run[i]; if (r >= 11) { put(f['stream:12']); if (r >= 23) { put(f['stream:24']); if (r >= 39) put(f['stream:40']); } }
  if (A.hold[i]) put(f['hold:under']);
  return o - s0;
}

// ---------- grams, packed into a number: type (4) | size (3) | five slots of 7 bits (lanes 5, kind 2)
export const T = { LAST: 1, AHEAD: 2, SHAPE: 3, RHYTHM: 4, HELD: 5 };
const P38 = 2 ** 38, P35 = 2 ** 35; const pack = (type, k, code) => type * P38 + k * P35 + code;
/** @returns {{type, k, codes:number[]}} codes oldest first */
export function unpackKey(key) { const type = Math.floor(key / P38), r = key - type * P38, k = Math.floor(r / P35); let c = r - k * P35; const codes = []; for (let i = 0; i < k; i++) { codes.push(c % 128); c = Math.floor(c / 128); } return { type, k, codes }; }
export function gramKey(type, codes) { let c = 0; for (let i = codes.length - 1; i >= 0; i--) c = c * 128 + codes[i]; return pack(type, codes.length, c); }
const REACH = [0, 0, 1300, 900, 800, 700], CODE = new Float64Array(6);

/** Grams that end on note i, written as keys. ahead = the same patterns seen from their last but one note. */
export function gramsOf(A, i, last, ahead, shape, rhythm) {
  last.fill(0); ahead.fill(0); shape.fill(0); rhythm.fill(0); const m = A.lanes[i], held = A.hold[i];
  let k = 1, low = m ? m & -m : 0, open = m === 0; CODE[0] = m | A.kind[i] << 5; let same = true;
  for (let j = i; k < 5; j--) {
    if (!A.gap[j] || j === 0 || A.gap[j] > REACH[k + 1]) break; const p = A.lanes[j - 1]; CODE[k] = p | A.kind[j - 1] << 5; if (p !== m) same = false; if (!p) open = true; else if (!low || (p & -p) < low) low = p & -p; k++;
    let c = CODE[k - 1] & 31; for (let q = k - 2; q >= 0; q--) c = c + CODE[q] * 128 ** (k - 1 - q);   // the first note's kind does not matter: nobody knows how you got there
    last[k - 2] = pack(T.LAST, k, c); if (k > 2) ahead[k - 3] = pack(T.AHEAD, k, c);
    if (k <= 4 && !open && !same && low > 0) { let s = 0; for (let q = k - 1; q >= 0; q--) s += (((CODE[q] & 31) / low) | (q === k - 1 ? 0 : CODE[q] & 96)) * 128 ** (k - 1 - q); shape[k - 2] = pack(T.SHAPE, k, s); }
  }
  if (held && k > 1) last[3] = pack(T.HELD, 3, (CODE[1] & 31) + CODE[0] * 128 + held * 16384);
  // rhythm: the steps between the notes, all lanes alike; even runs are left to the facets
  let r = 0, n = 0, even = true; for (let j = i; n < 3 && j > 0 && A.gap[j] && A.gap[j] < 900; j--) { r = r * 128 + A.step[j]; if (A.step[j] !== A.step[i]) even = false; n++; if (n > 1 && !even) rhythm[n - 2] = pack(T.RHYTHM, n + 1, r * 128 + A.grid[i]); }
}

/** Keeps the candidate causes of every note in the log, as small integers. */
export class Features {
  constructor(log) {
    this.log = log; this.ids = new Int32Array(log.lanes.length * SLOTS).fill(-1); this.last = new Float64Array(4); this.ahead = new Float64Array(3); this.shape = new Float64Array(3); this.rhythm = new Float64Array(2); this.reset();
    log.onShift = (d) => { this.ids.copyWithin(0, d * SLOTS, (log.n + d) * SLOTS); this.ids.fill(-1, log.n * SLOTS); };
  }
  reset() { this.map = new Map(); this.keys = []; for (let i = 0; i < N_FACETS; i++) this.keys.push(-1 - i); }
  id(key) { let id = this.map.get(key); if (id === undefined) { id = this.keys.length; this.map.set(key, id); this.keys.push(key); } return id; }
  add(i) {
    const { log, ids } = this, o = i * SLOTS; ids.fill(-1, o, o + SLOTS); facetsOf(log, i, ids, o);
    gramsOf(log, i, this.last, this.ahead, this.shape, this.rhythm); let q = o + F_SLOTS;
    for (let k = 0; k < 4; k++, q++) if (this.last[k]) ids[q] = this.id(this.last[k]);
    if (i) for (let k = 0; k < 3; k++) if (this.ahead[k]) ids[q - SLOTS + k] = this.id(this.ahead[k]); q += 3;
    for (let k = 0; k < 3; k++, q++) if (this.shape[k]) ids[q] = this.id(this.shape[k]);
    for (let k = 0; k < 2; k++, q++) if (this.rhythm[k]) ids[q] = this.id(this.rhythm[k]);
  }
  rebuild() { this.reset(); for (let i = 0; i < this.log.n; i++) this.add(i); }
  /** After a long evening the table is full of patterns that have left the log. */
  tidy() { if (this.keys.length > KEEP * 10) this.rebuild(); }
}

/** A chart as if it had been played: the same arrays the log has, so every question about a player can be asked about a song. */
export function chartArrays(notes, tempo, rate = 1, { gridClass, stepClass }) {
  const src = []; for (const n of notes) { const p = src[src.length - 1]; if (p && n.t - p.t < .002) { p.lanes |= n.lanes; continue; } src.push({ t: n.t, dur: n.dur, lanes: n.lanes, kind: n.kind }); }
  const N = src.length, A = { fresh: true, n: N, notes: src, lanes: new Uint8Array(N), kind: new Uint8Array(N), gap: new Uint16Array(N), grid: new Uint8Array(N), step: new Uint8Array(N), hold: new Uint8Array(N), dur: new Uint8Array(N), run: new Uint8Array(N), flags: new Uint8Array(N) };
  let pb = 0; const held = [];
  for (let i = 0; i < N; i++) {
    const n = src[i], b = tempo.beatAt(n.t), g = i ? (n.t - src[i - 1].t) * 1000 / rate : 0; A.lanes[i] = n.lanes; A.kind[i] = n.kind; A.gap[i] = g > 2500 ? 0 : g; A.grid[i] = gridClass(b); A.step[i] = A.gap[i] ? stepClass(b - pb) : 0; A.dur[i] = Math.min(255, n.dur * 50 / rate); pb = b;
    A.run[i] = A.gap[i] && A.gap[i] <= 290 ? Math.min(255, A.run[i - 1] + 1) : 0; let h = 0; for (let q = held.length - 1; q >= 0; q--) if (held[q].t + held[q].dur > n.t + .03) h |= held[q].lanes; else held.splice(q, 1); A.hold[i] = h & ~n.lanes; if (n.dur > .1 && n.kind !== 3) held.push(n);
  }
  return A;
}
