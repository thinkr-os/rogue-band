import { CFFT } from './fft.js';
import { SR } from './constants.js';
import { DRUMS } from './compact.js';
const hits = [];
const N = 4096, HOP = 1024, B = N / 2 + 1, PN = 512, PHOP = 256, RING = 32768, MASK = RING - 1, H = PN / 2, TAPS = 16;
// Rotated frames of noisy material no longer add up in phase, which costs up to 3 dB, more towards the top. These bands track and restore it.
const EDGES = [0, 120, 260, 520, 950, 1700, 3000, 5200, 9000, 24000].map(f => Math.round(f * N / SR)), NB = EDGES.length - 1, USUAL = [1, 1.05, 1.12, 1.2, 1.22, 1.3, 1.35, 1.38, 1.38], LAG = 3;
const SHARE = [0, .2, .45, .55, .55, .55, .55, .55, .55], DRUM_LIFT = .13;
/**
 * Pitch-preserving stretch of a full mix, driven by an absolute output-time -> song-position map.
 * Tonal part: phase vocoder with identity phase locking; every channel is rotated by the same per-region phase, so the stereo image
 * holds and the operation is linear across channels (gating the lead after stretching equals gating it before).
 * Drum part: short-window overlap-add, which keeps attacks where the clock says they are.
 * Both parts are levelled against their source, so slow music is as loud and as bright as the original.
 * Songs with separate parts: every part in `armed` gets the same rotations as the mix, in rings of its own, so subtracting it after the stretch
 * equals subtracting it before. Their drum part is the hits of the drum stem alone, so it belongs to one part and to no other.
 * Where the map runs at exactly rate 1 frames are copied, and overlap-add then returns the source bit for bit (to float rounding).
 */
export class Stretch {
  /** stem(s, p, n, L, R): reads one part of the song, for songs that come in parts. */
  constructor(read, near, stem) {
    this.read = read; this.near = near; this.stem = stem; this.parts = false; this.armed = []; this.rings = []; this.next = 0; this.fft = new CFFT(N);
    const f = () => new Float32Array(N), b = () => new Float32Array(B), r = () => new Float32Array(RING);
    this.a = f(); this.b = f(); this.c = f(); this.d = f(); this.z = f(); this.pa = f(); this.pb = f(); this.w = f(); this.pw = new Float32Array(PN);
    for (let i = 0; i < N; i++) this.w[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); for (let i = 0; i < PN; i++) this.pw[i] = .5 - .5 * Math.cos(2 * Math.PI * i / PN);
    this.xlr = b(); this.xli = b(); this.xrr = b(); this.xri = b(); this.qlr = b(); this.qli = b(); this.qrr = b(); this.qri = b();
    this.ylr = b(); this.yli = b(); this.yrr = b(); this.yri = b(); this.mag = b(); this.tr = b(); this.ti = b(); this.peaks = new Int32Array(B);
    this.L = r(); this.R = r(); this.C = r(); this.lowK = Math.round(400 * N / SR); 
    this.tl = r(); this.tr2 = r(); this.ta = new Float32Array(H); this.tb = new Float32Array(H); this.gain = Float32Array.from(USUAL); this.bin = new Float32Array(B).fill(1); this.seen = Array.from({ length: LAG + 1 }, () => new Float32Array(NB)); this.eIn = new Float32Array(NB); this.eOut = new Float32Array(NB);
    this.centre = Array.from({ length: NB }, (_, i) => (EDGES[i] + EDGES[i + 1]) / 2); this.stage = 0; this.reset(0);
  }
  /** Start producing so that output from frame `f` on is complete. */
  reset(f, parts = false, arm = 0) { this.gone = -1; this.parts = parts; this.armed.length = 0; if (parts) { this.dl ??= new Float32Array(RING); this.dr ??= new Float32Array(RING); this.dl.fill(0); this.dr.fill(0); } this.m = Math.floor(f / HOP) - 1; this.pj = Math.floor(f / PHOP); this.L.fill(0); this.R.fill(0); this.C.fill(0); this.stage = 0; this.prevIdentity = true; this.prevP = NaN; this.from = f; this.copied = 0; this.run = 0; this.tail = false; this.tl.fill(0); this.tr2.fill(0); if (arm) this.arm(arm, f); }
  /** Bits of the parts to keep ready. A part that joins later is whole again after one window. */
  arm(mask, from = NaN) {
    const m = this.m + (this.stage ? 1 : 0);
    for (let s = 0; mask >> s; s++) if (mask >> s & 1 && !this.armed.includes(s)) { const q = this.rings[s] ??= { L: new Float32Array(RING), R: new Float32Array(RING) }; q.L.fill(0); q.R.fill(0); q.m = m; q.from = from === from ? from : (m - 1) * HOP + N / 2; this.armed.push(s); }
  }
  /** Overlap-add must not leave crumbs in the ring before the first frame that will be taken. */
  #skip(o = this.o) { return Math.max(0, this.from - o); }
  /** The tonal part is final below this output frame. */
  get ready() { return this.m * HOP - N / 2; }
  /** Does one slice of work, about a seventh of a synthesis hop. */
  step(map) {
    if (this.stage === 0) this.#begin(map); else if (this.stage === 1) this.#past(); else if (this.stage === 2) this.#phases(); else if (this.stage === 3) this.#synthLR(); else if (this.stage === 4) this.parts ? this.#synthPart() : this.#synthC(); else if (this.stage === 5) this.#level(); else this.#shared();
  }
  /**
   * Percussive frames up to output frame `f`. A frame that touches a hit, or follows it closely, runs at rate 1 anchored to that hit, so its
   * attack and body are copied once and exactly on time. Frames before a hit are cut at its attack, so slow rates cannot stutter it.
   */
  drums(map, f) {
    const { a, b, pw, ta, tb } = this, L = this.parts ? this.dl : this.L, R = this.parts ? this.dr : this.R;
    while (this.pj * PHOP - H < f) {
      const c = this.pj * PHOP, o = c - H, r = map.rate(c), at = map.pos(c); let p = Math.round(at), cut = Infinity;
      if (r > .05) {
        this.near(p, 6144, hits); let s = NaN; const reach = at + H * r;
        for (let i = 0; i < hits.length; i++) if (hits[i] <= reach) s = hits[i]; else { cut = hits[i]; break; }
        const since = (at - s) / r; if (since < 3600) { p = Math.round(s + since); }
      }
      p -= H; this.read(p, PN, null, null, a, b, null); for (let i = Math.max(0, cut - p); i < PN; i++) a[i] = b[i] = 0;
      // Overlap with the frame before: a plain crossfade where the two agree, constant power where they do not.
      const lift = 1 + DRUM_LIFT * Math.min(1, Math.abs(map.rate(o + H / 2) - 1) * 8); let rho = 1; if (this.tail && p !== this.tailP) { let x = 1e-9, y = 1e-9, z = 0; for (let i = 0; i < H; i++) { x += ta[i] * ta[i] + tb[i] * tb[i]; y += a[i] * a[i] + b[i] * b[i]; z += ta[i] * a[i] + tb[i] * b[i]; } rho = Math.min(x, y) * 8 < Math.max(x, y) ? 1 : Math.max(0, Math.min(1, z / Math.sqrt(x * y))); }
      for (let i = this.#skip(o); i < H; i++) { const w = pw[i], v = 1 - w, g = lift * (rho === 1 ? 1 : 1 / Math.sqrt(1 - 2 * w * v * (1 - rho))), j = (o + i) & MASK; L[j] += (a[i] * w + ta[i] * v) * g; R[j] += (b[i] * w + tb[i] * v) * g; }
      for (let i = 0; i < H; i++) { ta[i] = a[H + i]; tb[i] = b[H + i]; } this.tail = true; this.tailP = p + H; this.pj++;
    }
  }
  #begin(map) {
    const c = this.m * HOP, p = Math.round(map.pos(c)), { a, b, d, z, pa, pb, w } = this; this.p = p;
    this.o = c - N / 2; const step = p - this.prevP, flat = map.rate(c) === 1 && map.rate(c - N / 2) === 1 && map.rate(c + N / 2) === 1;
    this.read(p - N / 2, N, a, b, pa, pb, this.parts ? null : d);
    for (let i = 0; i < N; i++) { a[i] -= pa[i]; b[i] -= pb[i]; }
    this.prevP = p;
    if (flat) {
      const { L, R, C, o } = this; for (let i = this.#skip(); i < N; i++) { const g = w[i] * w[i] / 1.5, j = (o + i) & MASK; L[j] += a[i] * g; R[j] += b[i] * g; C[j] += d[i] * g; }
      for (let k = 0; k < this.armed.length; k++) { const s = this.armed[k], q = this.rings[s]; if (q.m > this.m) continue; this.stem(s, p - N / 2, N, a, b); for (let i = this.#skip(); i < N; i++) { const g = w[i] * w[i] / 1.5, j = (o + i) & MASK; q.L[j] += a[i] * g; q.R[j] += b[i] * g; } }
      this.prevIdentity = true; this.copied++; this.run = 0; this.m++; return;
    }
    // a jump (seek, loop) starts from the source phases
    this.fresh = this.prevIdentity || !(step > -HOP && step < 3 * HOP); if (this.run === 0) { this.tl.fill(0); this.tr2.fill(0); }
    for (let i = 0; i < N; i++) { a[i] *= w[i]; b[i] *= w[i]; d[i] *= w[i]; z[i] = 0; }
    this.fft.forward(a, b); this.#unpack(a, b, this.xlr, this.xli, this.xrr, this.xri); this.stage = 6;
  }
  /**
   * Level target per band. Drum and tonal part share phase in the source; moved independently they no longer reinforce each other,
   * so the tonal part is asked to carry some of that share too; the drums' own lift does the rest and keeps attacks in front.
   */
  #shared() {
    const { a, b, pa, pb, w, xlr, xli, xrr, xri } = this, to = this.seen[this.m & LAG]; for (let i = 0; i < N; i++) { a[i] = pa[i] * w[i]; b[i] = pb[i] * w[i]; } this.fft.forward(a, b);
    for (let i = 0; i < NB; i++) {
      let t = 0, x = 0; for (let k = EDGES[i]; k < EDGES[i + 1]; k++) { const j = (N - k) & (N - 1), lr = xlr[k], li = xli[k], rr = xrr[k], ri = xri[k]; t += lr * lr + li * li + rr * rr + ri * ri; x += a[k] * (lr - ri) + b[k] * (li + rr) + a[j] * (lr + ri) + b[j] * (rr - li); }
      to[i] = t + SHARE[i] * Math.max(0, Math.min(2 * t, x));
    }
    this.stage = 1;
  }
  #unpack(re, im, lr, li, rr, ri) { for (let k = 0; k < B; k++) { const j = (N - k) & (N - 1); lr[k] = (re[k] + re[j]) * .5; li[k] = (im[k] - im[j]) * .5; rr[k] = (im[k] + im[j]) * .5; ri[k] = (re[j] - re[k]) * .5; } }
  #past() {
    const { a, b, pa, pb, w } = this;
    if (!this.fresh) { this.read(this.p - HOP - N / 2, N, a, b, pa, pb, null); for (let i = 0; i < N; i++) { a[i] = (a[i] - pa[i]) * w[i]; b[i] = (b[i] - pb[i]) * w[i]; } this.fft.forward(a, b); this.#unpack(a, b, this.qlr, this.qli, this.qrr, this.qri); }
    this.stage = 2;
  }
  #phases() {
    const { xlr, xli, xrr, xri, qlr, qli, qrr, qri, ylr, yli, yrr, yri, mag, tr, ti, peaks } = this;
    if (this.fresh) { tr.fill(1); ti.fill(0); }
    else {
      for (let k = 0; k < B; k++) mag[k] = xlr[k] * xlr[k] + xli[k] * xli[k] + xrr[k] * xrr[k] + xri[k] * xri[k];
      let n = 0; for (let k = 2; k < B - 2; k++) { const v = mag[k]; if (v > mag[k - 1] && v >= mag[k + 1] && v > mag[k - 2] && v >= mag[k + 2]) peaks[n++] = k; } if (!n) peaks[n++] = 2;
      let lo = 0;
      for (let i = 0; i < n; i++) {
        const k = peaks[i]; let hi = B;
        if (i + 1 < n) { let v = Infinity; hi = k + 1; for (let j = k + 1; j <= peaks[i + 1]; j++) if (mag[j] < v) { v = mag[j]; hi = j; } }
        const left = xlr[k] * xlr[k] + xli[k] * xli[k] >= xrr[k] * xrr[k] + xri[k] * xri[k], qr = left ? qlr[k] : qrr[k], qi = left ? qli[k] : qri[k], yr = left ? ylr[k] : yrr[k], yi = left ? yli[k] : yri[k];
        let c = yr * qr + yi * qi, s = yi * qr - yr * qi; const h = Math.hypot(c, s), was = qlr[k] * qlr[k] + qli[k] * qli[k] + qrr[k] * qrr[k] + qri[k] * qri[k];
        // a partial that just started (kick body, plucked bass) keeps its own attack phase
        if (h < 1e-20 || mag[k] > 6 * was) { c = 1; s = 0; } else { c /= h; s /= h; }
        for (let j = lo; j < hi; j++) { tr[j] = c; ti[j] = s; } lo = hi;
      }
    }
    tr[0] = tr[B - 1] = 1; ti[0] = ti[B - 1] = 0; if (this.run) { this.#spread(Math.min(1, this.run / 4)); const g = this.bin; for (let k = 0; k < B; k++) { tr[k] *= g[k]; ti[k] *= g[k]; } }
    for (let k = 0; k < B; k++) { const c = tr[k], s = ti[k]; ylr[k] = xlr[k] * c - xli[k] * s; yli[k] = xlr[k] * s + xli[k] * c; yrr[k] = xrr[k] * c - xri[k] * s; yri[k] = xrr[k] * s + xri[k] * c; }
    this.stage = 3;
  }
  #synthLR() {
    const { a, b, w, L, R, tl, tr2, o, ylr, yli, yrr, yri } = this;
    for (let k = 0; k < B; k++) { a[k] = ylr[k] - yri[k]; b[k] = yli[k] + yrr[k]; if (k > 0 && k < N / 2) { a[N - k] = ylr[k] + yri[k]; b[N - k] = yrr[k] - yli[k]; } }
    this.fft.inverse(a, b); const from = this.#skip();
    for (let i = 0; i < N; i++) { const g = w[i] / (1.5 * N), j = (o + i) & MASK, x = a[i] * g, y = b[i] * g; if (i >= from) { L[j] += x; R[j] += y; } if (i < N - HOP) { tl[j] += x; tr2[j] += y; } else { tl[j] = x; tr2[j] = y; } }
    this.stage = 4; this.next = 0;
  }
  /** One armed part, both channels in one transform. */
  #synthPart() {
    const s = this.armed[this.next++], q = this.rings[s]; if (this.next >= this.armed.length) this.stage = 5; if (s === undefined || q.m > this.m) return;
    const { a, b, w, o, tr, ti } = this; this.stem(s, this.p - N / 2, N, a, b); for (let i = 0; i < N; i++) { a[i] *= w[i]; b[i] *= w[i]; } this.fft.forward(a, b);
    for (let k = 0; k < B; k++) { const c = tr[k], t = ti[k], x = a[k], y = b[k]; a[k] = x * c - y * t; b[k] = x * t + y * c; if (k > 0 && k < N / 2) { const j = N - k, u = a[j], v = b[j]; a[j] = u * c + v * t; b[j] = v * c - u * t; } }
    this.fft.inverse(a, b); for (let i = this.#skip(); i < N; i++) { const g = w[i] / (1.5 * N), j = (o + i) & MASK; q.L[j] += a[i] * g; q.R[j] += b[i] * g; }
  }
  #synthC() {
    const { d, z, w, C, o, tr, ti } = this; z.fill(0); this.fft.forward(d, z);
    for (let k = 0; k < B; k++) { const c = tr[k], s = ti[k], r = d[k] * c - z[k] * s, i = d[k] * s + z[k] * c; d[k] = r; z[k] = i; if (k > 0 && k < N / 2) { d[N - k] = r; z[N - k] = -i; } }
    this.fft.inverse(d, z); for (let i = this.#skip(); i < N; i++) C[(o + i) & MASK] += d[i] * w[i] / (1.5 * N);
    this.stage = 5;
  }
  /** The last N finished tonal samples share their centre with frame m-3, so the two spectra should carry the same energy. */
  #level() {
    this.run++; this.prevIdentity = false; this.copied = 0; this.stage = 0; const m = this.m++; if (this.run < 8) return;
    const { a, b, w, tl, tr2, gain, eIn, eOut } = this, o = this.o + HOP - N, was = this.seen[(m - LAG) & LAG];
    for (let i = 0; i < N; i++) { const j = (o + i) & MASK; a[i] = tl[j] * w[i]; b[i] = tr2[j] * w[i]; } this.fft.forward(a, b);
    for (let i = 0; i < NB; i++) {
      let e = 0; for (let k = EDGES[i]; k < EDGES[i + 1]; k++) { const j = (N - k) & (N - 1); e += a[k] * a[k] + b[k] * b[k] + a[j] * a[j] + b[j] * b[j]; }
      eIn[i] += (was[i] - eIn[i]) * .2; eOut[i] += (e * .5 - eOut[i]) * .2; if (eIn[i] > 1e-4) gain[i] = Math.max(.95, Math.min(1.9, gain[i] * Math.min(1.12, Math.max(.9, eIn[i] / (eOut[i] + 1e-9))) ** .12));
    }
  }
  /** Band gains to bins, interpolated between band centres so the correction has no steps. amount eases it in after a plain copy. */
  #spread(amount) {
    const { gain, bin, centre } = this; let i = 0;
    for (let k = 0; k < B; k++) { while (i < NB - 1 && centre[i + 1] <= k) i++; const c = centre[i], g = k <= centre[0] ? gain[0] : i === NB - 1 ? gain[i] : gain[i] + (gain[i + 1] - gain[i]) * (k - c) / (centre[i + 1] - c); bin[k] = 1 + (g - 1) * amount; }
  }
  /** Move n finished frames starting at output frame f into the destination and clear them for reuse. */
  take(f, n, outL, outR, outC) {
    if (this.parts) { const { L, R, dl, dr } = this; this.at = f; for (let i = 0; i < n; i++) { const j = (f + i) & MASK; outL[i] = L[j] + dl[j]; outR[i] = R[j] + dr[j]; L[j] = R[j] = 0; } return; }
    const { L, R, C } = this; for (let i = 0; i < n; i++) { const j = (f + i) & MASK; outL[i] = L[j]; outR[i] = R[j]; outC[i] = C[j]; L[j] = R[j] = C[j] = 0; }
  }
  /**
   * Another key: the song was stretched by the key's ratio, and reading it that much faster restores the tempo and moves the pitch.
   * u: position in the stretched signal (fraction allowed), r: ratio. Nothing is cleared here, passed() does that.
   */
  slide(u, r, n, outL, outR) { this.#read(u, r, n, this.L, this.R, outL, outR, false); if (this.parts) this.#read(u, r, n, this.dl, this.dr, outL, outR, true); }
  slideLead(u, r, n, out) { this.#read(u, r, n, this.C, this.C, out, out, false); }
  slidePart(s, u, r, n, outL, outR) { const q = this.rings[s]; if (!this.armed.includes(s) || u - TAPS < q.from) return false; this.#read(u, r, n, q.L, q.R, outL, outR, false); if (s === DRUMS) this.#read(u, r, n, this.dl, this.dr, outL, outR, true); return true; }
  #read(u, r, n, L, R, outL, outR, add) {
    const h = kernel(r); for (let i = 0; i < n; i++) { const p = u + i * r, a = Math.floor(p), x = (p - a) * PHASES, k = Math.floor(x), f = x - k, o = k * 2 * TAPS; let y = 0, z = 0; for (let j = 0; j < 2 * TAPS; j++) { const w = h[o + j] + (h[o + j + 2 * TAPS] - h[o + j]) * f, q = a - TAPS + 1 + j & MASK; y += L[q] * w; z += R[q] * w; } if (add) { outL[i] += y; outR[i] += z; } else { outL[i] = y; outR[i] = z; } }
  }
  /** Everything before u has been heard: free the rings for reuse. */
  passed(u) {
    const e = Math.floor(u) - TAPS; if (!(this.gone >= 0)) this.gone = e; if (e <= this.gone) return; const all = [this.L, this.R, this.C]; if (this.parts) { all.push(this.dl, this.dr); for (const s of this.armed) all.push(this.rings[s].L, this.rings[s].R); }
    for (const x of all) for (let i = this.gone; i < e; i++) x[i & MASK] = 0; this.gone = e;
  }
  /** Part s of the frames that take() just moved. False while it is not whole yet. */
  takePart(s, n, outL, outR) {
    const q = this.rings[s], f = this.at; if (!this.armed.includes(s) || f < q.from) return false; const { L, R } = q; for (let i = 0; i < n; i++) { const j = (f + i) & MASK; outL[i] = L[j]; outR[i] = R[j]; }
    if (s === DRUMS) { const { dl, dr } = this; for (let i = 0; i < n; i++) { const j = (f + i) & MASK; outL[i] += dl[j]; outR[i] += dr[j]; } } return true;
  }
  /** Call after the parts of these frames were read: makes room in the rings. */
  taken(n) { const f = this.at; for (let k = 0; k < this.armed.length; k++) { const { L, R } = this.rings[this.armed[k]]; for (let i = 0; i < n; i++) { const j = (f + i) & MASK; L[j] = R[j] = 0; } } const { dl, dr } = this; for (let i = 0; i < n; i++) { const j = (f + i) & MASK; dl[j] = dr[j] = 0; } }
}
const PHASES = 128, kernels = new Map();
/** Interpolation kernels, 128 between two samples; upwards they also cut what would fold back over 24 kHz. */
function kernel(r) {
  let h = kernels.get(r); if (h) return h; const c = Math.min(1, 1 / r) * .96; h = new Float32Array((PHASES + 1) * 2 * TAPS);
  for (let p = 0; p <= PHASES; p++) { let s = 0; for (let j = 0; j < 2 * TAPS; j++) { const x = j - TAPS + 1 - p / PHASES, a = Math.PI * x * c, w = Math.abs(x) >= TAPS ? 0 : .5 + .5 * Math.cos(Math.PI * x / TAPS); s += h[p * 2 * TAPS + j] = (x === 0 ? 1 : Math.sin(a) / a) * w; } for (let j = 0; j < 2 * TAPS; j++) h[p * 2 * TAPS + j] /= s; }
  if (kernels.size > 30) kernels.clear(); kernels.set(r, h); return h;
}
export const STRETCH_REACH = N / 2 + 2 * HOP;
