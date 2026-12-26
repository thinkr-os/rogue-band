import { BLOCK, BLOCK_BITS, SIDE_SCALE, SR } from './constants.js';
import { Timeline } from './timeline.js';
import { Stretch } from './stretch.js';
import { Bender, OctaveUp } from './bender.js';
import { DRUMS, OTHER, PARTS, PERC, unpackAdd } from './compact.js';
import { Parts } from './parts.js';
const FADE_IN = 192, FADE_OUT = 480, XF = 240, K = 1 / SIDE_SCALE, Q = 128;
const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
/** Everything the audio thread does to the song. Free of Web Audio so the same code runs in Node tests. */
export class Player {
  constructor() {
    this.map = new Timeline(); this.blocks = new Map(); this.stretching = false; this.stretch = new Stretch(this.read.bind(this), this.near.bind(this), this.tonal.bind(this)); this.parts = new Parts(); this.split = false; this.want = 0; this.wait = 0; this.stems = 0; this.pick = this.pick.bind(this); this.now = { p: 0, n: Q, far: 0, x: -1, u: 0 }; this.key = this.keyTo = this.keyGain = 1; const map = this.map, view = this.view = { key: 1, pos: (u) => map.pos(u / view.key), rate: (u) => map.rate(u / view.key) / view.key };
    this.bend = new Bender(); this.oct = new OctaveUp(); this.fx = false; this.gate = 1; this.gateTo = 1; this.gateU = 1; this.avail = 1; this.starved = 0; this.length = Infinity;
    for (const k of ['l', 'r', 'c', 'l2', 'r2', 'c2', 'wet', 'mix', 'gg', 'xg']) this[k] = new Float32Array(Q);
    this.svf = new Float64Array(4); this.dip = Math.tan(Math.PI * 1150 / SR); this.peakLoad = 0;
  }
  clear() { this.blocks.clear(); this.map.clear(); this.stretching = false; this.bend.reset(); this.length = Infinity; this.split = false; this.want = this.wait = this.stems = 0; this.parts.reset(); }
  setBlock(i, L, R) { const b = this.blocks.get(i); if (b) { b.L = L; b.R = R; } else this.blocks.set(i, { L, R, PL: null, PR: null, C: null, hits: null, parts: null, drumHits: null }); }
  setSide(i, PL, PR, C, hits) { const b = this.blocks.get(i); if (b) { b.PL = PL; b.PR = PR; b.C = C; b.hits = hits; } }
  /** One block of one part, packed (see compact.js), or null where it is silent. The parts take over once `wait` blocks have come. */
  setPart(i, s, part) { this.stems++; const b = this.blocks.get(i); if (b && part) (b.parts ??= new Array(PERC + 1).fill(null))[s] = part; }
  setHits(i, hits) { const b = this.blocks.get(i); if (b) b.drumHits = hits; }
  forget() { this.stems = this.want = this.wait = 0; for (const b of this.blocks.values()) b.parts = b.drumHits = null; }
  /** present = bits of the stems of this song. count = how many setPart calls belong to them. */
  expect(present, count) { this.want = present; this.wait = count; }
  /** From the separated-by-guess lead to real parts, at a moment nobody can hear. */
  #adopt() {
    if (this.split || !this.want || this.stems < this.wait || this.stretching || this.gateU < 1 || this.bend.wet > 0) return;
    this.split = true; this.parts.setPresent(this.want); this.parts.gate(0, this.gateTo); this.svf.fill(0); for (const b of this.blocks.values()) b.PL = b.PR = b.C = b.hits = null;
  }
  /** Drum hits within `reach` samples of song position p, ascending, into `out`. */
  near(p, reach, out) { out.length = 0; for (let i = (p - reach) >> BLOCK_BITS, e = (p + reach) >> BLOCK_BITS; i <= e; i++) { const b = this.blocks.get(i), h = this.split ? b?.drumHits : b?.hits; if (h) for (let j = 0; j < h.length; j++) { const s = i * BLOCK + h[j]; if (s >= p - reach && s <= p + reach) out.push(s); } } }
  #add(s, p, n, L, R, g = 1) {
    for (let o = 0; o < n;) {
      const q = p + o, i = q & (BLOCK - 1), m = Math.min(n - o, BLOCK - i), x = q < 0 ? undefined : this.blocks.get(q >> BLOCK_BITS)?.parts?.[s];
      if (x) { if (x.M) { unpackAdd(x.M, i, m, L, o, g); unpackAdd(x.M, i, m, R, o, g); } if (x.S) { unpackAdd(x.S, i, m, L, o, g); unpackAdd(x.S, i, m, R, o, -g); } } o += m;
    }
  }
  /** Copy n samples of part s from song position p. "Other" is whatever the named parts leave of the mix, so all parts together always are the mix. */
  readPart(s, p, n, L, R) { if (s === OTHER) { this.read(p, n, L, R, null, null, null); for (let k = 0; k < PARTS.length; k++) if (k !== OTHER && this.want >> k & 1) this.#add(k, p, n, L, R, -1); } else { L.fill(0, 0, n); R.fill(0, 0, n); this.#add(s, p, n, L, R); } }
  /** What the phase vocoder gets of a part: the drums go without their hits, those take the other road. */
  tonal(s, p, n, L, R) { this.readPart(s, p, n, L, R); if (s === DRUMS) this.#add(PERC, p, n, L, R, -1); }
  /** Part s of the frames being rendered now, for the mixer. */
  pick(s, L, R) {
    const w = this.now, n = w.n; if (w.x === -4) return this.stretch.slidePart(s, w.u, this.key, n, L, R); if (this.stretching && w.x === -2) return this.stretch.takePart(s, n, L, R); this.readPart(s, w.p, n, L, R);
    if (w.x === 1) { const { l2, r2, xg } = this; this.readPart(s, w.far, n, l2, r2); for (let i = 0; i < n; i++) { L[i] += (l2[i] - L[i]) * xg[i]; R[i] += (r2[i] - R[i]) * xg[i]; } } return true;
  }
  /** Copy n samples from song position p. Any destination may be null. Missing data reads as silence. */
  read(p, n, L, R, PL, PR, C) {
    let o = 0;
    while (o < n) {
      const q = p + o, bi = q >> BLOCK_BITS, s = q & (BLOCK - 1), m = Math.min(n - o, BLOCK - s), b = q < 0 ? undefined : this.blocks.get(bi), e = o + m;
      if (L) { const x = b?.L; if (x) for (let i = o, j = s; i < e; i++, j++) L[i] = x[j]; else L.fill(0, o, e); }
      if (R) { const x = b?.R; if (x) for (let i = o, j = s; i < e; i++, j++) R[i] = x[j]; else R.fill(0, o, e); }
      if (PL && this.split) { PL.fill(0, o, e); PR.fill(0, o, e); const x = b?.parts?.[PERC]; if (x) { if (x.M) { unpackAdd(x.M, s, m, PL, o, 1); unpackAdd(x.M, s, m, PR, o, 1); } if (x.S) { unpackAdd(x.S, s, m, PL, o, 1); unpackAdd(x.S, s, m, PR, o, -1); } } o = e; continue; }
      if (PL) { const x = b?.PL; if (x) for (let i = o, j = s; i < e; i++, j++) PL[i] = x[j] * K; else PL.fill(0, o, e); }
      if (PR) { const x = b?.PR; if (x) for (let i = o, j = s; i < e; i++, j++) PR[i] = x[j] * K; else PR.fill(0, o, e); }
      if (C) { const x = b?.C; if (x) for (let i = o, j = s; i < e; i++, j++) C[i] = x[j] * K; else C.fill(0, o, e); }
      o = e;
    }
  }
  #have(p, n) { const e = Math.min(p + n, this.length) - 1; if (e < 0) return true; for (let i = Math.max(0, p) >> BLOCK_BITS; i <= e >> BLOCK_BITS; i++) if (!this.blocks.has(i)) return false; return true; }
  #transport(f) {
    const a = this.map.segs; let i = a.length - 1; while (i > 0 && a[i].f0 > f) i--;
    const s = a[i], nx = a[i + 1], pv = a[i - 1]; if (!s.on) return 0; let g = 1;
    if (s.jump || (pv && !pv.on)) g = smooth((f - s.f0) / FADE_IN);
    if (nx && (nx.jump || !nx.on)) g *= smooth((nx.f0 - f) / FADE_OUT);
    if (s.fade) g *= smooth((Timeline.raw(s, f) - s.fade[0]) / (s.fade[1] - s.fade[0]));
    return g;
  }
  /** Does the map leave rate 1 while audible within the next `n` frames? */
  #bends(f, n) {
    const a = this.map.segs;
    for (let i = 0; i < a.length; i++) { const s = a[i], end = i + 1 < a.length ? a[i + 1].f0 : Infinity; if (s.on && s.f0 < f + n && end > f && (this.key !== 1 || s.r1 !== 1 || (s.r0 !== 1 && s.f0 + s.glide > f))) return true; }
    return false;
  }
  /** Rate 1: plain copy. Around a loop wrap the end of the loop and its start (plus the run-up before it) crossfade. */
  #direct(f, n) {
    const s = this.map.at(f), raw = Math.round(Timeline.raw(s, f)), p = Math.round(this.map.pos(f)), { l, r, c, l2, r2, c2, xg, now } = this, lp = s.loop; now.p = p; now.x = 0;
    let d = -Infinity; if (lp && s.p0 < lp[1]) { const A = Math.round(lp[0]), Z = Math.round(lp[1]); d = raw - Z; if (d >= 0) { d %= Z - A; if (d > (Z - A) / 2) d -= Z - A; } if (d < XF && d + n > -XF) {
      this.read(Z + d, n, l, r, null, null, c); this.read(A + d, n, l2, r2, null, null, c2);
      now.p = Z + d; now.far = A + d; now.x = 1;
      for (let i = 0; i < n; i++) { const g = xg[i] = smooth(.5 + (d + i) / (2 * XF)); l[i] += (l2[i] - l[i]) * g; r[i] += (r2[i] - r[i]) * g; c[i] += (c2[i] - c[i]) * g; }
      return p;
    } }
    this.read(p, n, l, r, null, null, c); return p;
  }
  /** Semitones up or down without touching the tempo. A key change during the song costs a gap of a twentieth of a second. */
  setKey(semitones) { this.keyTo = 2 ** (semitones / 12); }
  /** Render n (=128) frames starting at output frame f. lead/shim receive the lead line and its octave for effects. */
  process(f, outL, outR, lead, shim, n = Q) {
    const map = this.map, t0 = this.#transport(f), t1 = this.#transport(f + n), { l, r, c } = this;
    map.prune(f - 65536); if (this.want && !this.split) this.#adopt();
    if (this.keyTo !== this.key && (this.keyGain === 0 || (t0 === 0 && t1 === 0))) { this.key = this.view.key = this.keyTo; this.stretching = false; }
    const soon = this.#bends(f, 6144), key = this.key;
    if (soon && !this.stretching) { this.stretching = true; const quiet = t0 === 0 && this.#transport(f + 1024) === 0; this.takeFrom = quiet || (map.rate(f) === 1 && map.rate(f + 1024) === 1) || key !== 1 ? f + 1024 : f; this.stretch.reset(key === 1 ? this.takeFrom : Math.floor(this.takeFrom * key) - 32, this.split, this.split ? this.parts.armed : 0); }
    const idle = t0 === 0 && t1 === 0;
    if (idle && !soon) this.stretching = false;
    if (this.stretching) {
      const s = this.stretch; if (this.split) s.arm(this.parts.armed); const m = key === 1 ? map : this.view, e = key === 1 ? f + n : Math.ceil((f + n) * key) + 20; s.drums(m, e + 256); let k = 0; while (s.ready < e && f + n > this.takeFrom) s.step(m), k++; while (k < (this.split ? 3 : 2) && s.ready < e + 1024) s.step(m), k++;
      if (!soon && s.copied > 5 && s.stage === 0) this.stretching = false;
    }
    let p = 0; const slow = this.stretching && f >= this.takeFrom;
    if (slow && key !== 1) { this.now.u = f * key; this.now.x = -4; this.stretch.slide(f * key, key, n, l, r); if (!this.split) this.stretch.slideLead(f * key, key, n, c); p = Math.round(map.pos(f)); }
    else if (slow) { this.stretch.take(f, n, l, r, c); p = Math.round(map.pos(f)); this.now.x = -2; }
    else if (idle) { l.fill(0); r.fill(0); c.fill(0); }
    else p = this.#direct(f, n);
    const ok = idle || this.#have(p, n + 512) ? 1 : 0; if (!ok) this.starved++;
    if (this.split) { if (idle && !slow) this.now.x = -3; this.#partChain(p, outL, outR, lead, shim, t0, t1, ok, n); if (slow && key === 1) this.stretch.taken(n); }
    else this.#leadChain(outL, outR, lead, shim, t0, t1, ok, n);
    if (slow && key !== 1) this.stretch.passed((f + n) * key);
    // key change: out, switch, and in again once the new key is ready
    const open = this.keyTo === key && (key === 1 || slow || idle); if (!open || this.keyGain < 1) { let g = this.keyGain; for (let i = 0; i < n; i++) { g = open ? Math.min(1, g + 1 / 256) : Math.max(0, g - 1 / 256); const v = g * g * (3 - 2 * g); outL[i] *= v; outR[i] *= v; if (lead) lead[i] *= v; } this.keyGain = g; }
  }
  #partChain(p, outL, outR, lead, shim, t0, t1, ok, n) {
    const { l, r, parts, svf } = this, line = lead ?? this.wet; let av = this.avail; if (this.now.x === -3) line.fill(0, 0, n); else parts.run(p, n, l, r, line, this.pick);
    // a chart that follows the whole band instead of one instrument: duck its middle a little as well, so a miss is heard even where the band is thin
    if (parts.dipping || svf[0] || svf[2]) {
      const g = this.dip, kq = 1.9, a1 = 1 / (1 + g * (g + kq)), dip = parts.dipping ? parts.dip : null; let s1 = svf[0], s2 = svf[1], s3 = svf[2], s4 = svf[3];
      for (let i = 0; i < n; i++) { const bp = a1 * (s1 + g * (l[i] - s2)); s2 += 2 * g * bp; s1 = 2 * bp - s1; const bq = a1 * (s3 + g * (r[i] - s4)); s4 += 2 * g * bq; s3 = 2 * bq - s3; const d = dip ? 1 - dip[i] : 0; if (d > 0) { const e = 1 - .2 * d; l[i] = (l[i] - bp * kq * .5 * d) * e; r[i] = (r[i] - bq * kq * .5 * d) * e; } }
      if (Math.abs(s1) + Math.abs(s3) < 1e-9) s1 = s2 = s3 = s4 = 0; svf[0] = s1; svf[1] = s2; svf[2] = s3; svf[3] = s4;
    }
    const dt = (t1 - t0) / n; for (let i = 0; i < n; i++) { av = ok ? Math.min(1, av + 1 / 256) : Math.max(0, av - 1 / 256); const t = (t0 + dt * i) * av; outL[i] = l[i] * t; outR[i] = r[i] * t; if (lead) lead[i] *= t; } this.avail = av;
    if (shim) { if (this.fx) this.oct.run(lead, shim, n); else shim.fill(0); }
  }
  #leadChain(outL, outR, lead, shim, t0, t1, ok, n) {
    const { l, r, c, wet, mix, bend, svf, gg } = this, to = this.gateTo; let u = this.gateU, av = this.avail;
    for (let i = 0; i < n; i++) { u = to > u ? Math.min(to, u + 1 / 160) : Math.max(to, u - 1 / 260); gg[i] = u >= 1 ? 1 : u * u * (3 - 2 * u); } this.gateU = u;
    bend.run(c, wet, mix, n);
    const g = this.dip, kq = 1.9, a1 = 1 / (1 + g * (g + kq)), dt = (t1 - t0) / n; let s1 = svf[0], s2 = svf[1], s3 = svf[2], s4 = svf[3];
    for (let i = 0; i < n; i++) {
      const gt = gg[i], w = mix[i], cut = 1 - gt * (1 - w), add = gt * w * wet[i]; let x = l[i] - c[i] * cut + add, y = r[i] - c[i] * cut + add;
      // the rest of the mix ducks its mid band a little too, so a miss is heard even where the lead is thin
      let bp = a1 * (s1 + g * (x - s2)); s2 += 2 * g * bp; s1 = 2 * bp - s1; let bq = a1 * (s3 + g * (y - s4)); s4 += 2 * g * bq; s3 = 2 * bq - s3;
      const d = 1 - gt; if (d > 0) { const e = 1 - .2 * d; x = (x - bp * kq * .5 * d) * e; y = (y - bq * kq * .5 * d) * e; }
      av = ok ? Math.min(1, av + 1 / 256) : Math.max(0, av - 1 / 256); const t = (t0 + dt * i) * av;
      outL[i] = x * t; outR[i] = y * t; if (lead) lead[i] = (c[i] * (1 - w) + wet[i] * w) * gt * t;
    }
    if (Math.abs(s1) + Math.abs(s3) < 1e-15) s1 = s2 = s3 = s4 = 0; svf[0] = s1; svf[1] = s2; svf[2] = s3; svf[3] = s4; this.avail = av;
    if (shim) { if (this.fx) this.oct.run(lead, shim, n); else shim.fill(0); }
  }
}
export { FADE_IN, FADE_OUT };
