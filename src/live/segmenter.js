import { RFFT, hann } from '../core/fft.js';
/**
 * Finds where one song stops and the next one starts in an endless capture. Works about a second of audio at a time in the worker.
 *   silence ≥ LONG                      → new song
 *   SHORT ≤ silence < LONG              → new song only if key, sound or tempo changed as well (a dramatic stop is not a new song)
 *   no silence (crossfade, DJ mix)      → new song when key, sound AND tempo all moved and stayed moved
 * Events: {type:'gap', t} when a silence is certain, {type:'song', t, end, reason, late}: the new one starts at t, the old one ended at `end`.
 */
const LONG = 2.2, SHORT = .3, N = 4096, BANDS = 14, WIN = 10, AFTER = 7;
export class Segmenter {
  constructor(sampleRate) {
    this.sr = sampleRate; this.fft = new RFFT(N); this.win = hann(N); this.buf = new Float32Array(N); this.x = new Float32Array(N); this.mag = new Float32Array(N / 2 + 1); this.fill = 0; this.t = 0; this.ref = -90; this.ms = 0;
    this.silentFrom = -1; this.told = false; this.started = false; this.songAt = 0; this.secs = []; this.cur = this.#blank(0); this.pend = []; this.tempos = []; this.out = []; this.lastBlend = 0;
    this.edge = Array.from({ length: BANDS + 1 }, (_, b) => Math.max(1, Math.round(60 * (12000 / 60) ** (b / BANDS) / (sampleRate / N)))); for (let b = 1; b <= BANDS; b++) this.edge[b] = Math.max(this.edge[b], this.edge[b - 1] + 1);
    this.pc = new Int8Array(N / 2 + 1).fill(-1); for (let k = 1; k <= N / 2; k++) { const f = k * sampleRate / N; if (f > 110 && f < 2200) this.pc[k] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  }
  #blank(t) { return { t, n: 0, env: new Float32Array(BANDS), chroma: new Float32Array(12) }; }
  beats(list) { for (const t of list) { const p = this.lastBeat; if (p !== undefined && t > p) this.tempos.push({ t, p: t - p }); this.lastBeat = t; } while (this.tempos.length && this.tempos[0].t < this.t - 60) this.tempos.shift(); }
  push(pcm, n = pcm.length) {
    for (let o = 0; o < n; o += 512) {
      const e = Math.min(n, o + 512); let s = 0; for (let i = o; i < e; i++) s += pcm[i] * pcm[i]; const db = 10 * Math.log10(s / (e - o) + 1e-12); this.#level(db, this.t + o / this.sr);
    }
    for (let i = 0; i < n; i++) { this.buf[this.fill++] = pcm[i]; if (this.fill === N) { this.#spectrum(this.t + i / this.sr); this.fill = 0; } }
    this.t += n / this.sr; const r = this.out; this.out = []; return r;
  }
  #level(db, t) {
    this.ref = Math.max(db, this.ref - .00035, -70); const quiet = db < Math.max(-78, this.ref - 40);
    if (quiet) {
      if (this.silentFrom < 0) { this.silentFrom = t; this.told = false; }
      if (!this.told && this.started && t - this.silentFrom >= LONG) { this.told = true; this.out.push({ type: 'gap', t: this.silentFrom }); }
    } else if (this.silentFrom >= 0) {
      const from = this.silentFrom, len = t - from; this.silentFrom = -1;
      if (!this.started) { this.started = true; this.songAt = t; }
      else if (len >= LONG) this.#song(t, from, 'silence'); else if (len >= SHORT) this.pend.push({ t, from });
    } else if (!this.started) { this.started = true; this.songAt = t; }
  }
  #song(t, end, reason, late = false) { this.out.push({ type: 'song', t, end, reason, late }); this.songAt = t; this.pend = []; this.lastBlend = t; if (reason === 'silence') this.ref = Math.max(-60, this.ref - 12); }
  #spectrum(t) {
    const { x, buf, win, mag, edge, pc } = this; for (let i = 0; i < N; i++) x[i] = buf[i] * win[i]; this.fft.magnitude(x, mag); const c = this.cur; let any = false;
    if (this.silentFrom < 0) { any = true; for (let b = 0; b < BANDS; b++) { let e = 0; for (let k = edge[b]; k < edge[b + 1]; k++) e += mag[k] * mag[k]; c.env[b] += Math.log10(e / (edge[b + 1] - edge[b]) + 1e-9) * 10; } let s = 1e-9; for (let k = 1; k <= N / 2; k++) if (pc[k] >= 0) s += mag[k]; for (let k = 1; k <= N / 2; k++) if (pc[k] >= 0) c.chroma[pc[k]] += mag[k] / s; c.n++; }
    if (t - c.t >= 1) { if (c.n) { for (let b = 0; b < BANDS; b++) c.env[b] /= c.n; for (let k = 0; k < 12; k++) c.chroma[k] /= c.n; this.secs.push(c); if (this.secs.length > 40) this.secs.shift(); } this.cur = this.#blank(t); if (any) this.#judge(t); }
  }
  /** 0 = same music on both sides of `at`, about 1 = clearly different sound and key. */
  change(at, now) {
    const a = this.secs.filter(s => s.t >= at - WIN - 1 && s.t < at - 1), b = this.secs.filter(s => s.t >= at && s.t <= now); if (a.length < 5 || b.length < 4) return null;
    const avg = (l, k, n) => { const v = new Float32Array(n); for (const s of l) for (let i = 0; i < n; i++) v[i] += s[k][i] / l.length; return v; }, spread = (l, m, k, n) => { let e = 0; for (const s of l) for (let i = 0; i < n; i++) e += (s[k][i] - m[i]) ** 2; return Math.sqrt(e / l.length / n); };
    const ea = avg(a, 'env', BANDS), eb = avg(b, 'env', BANDS), ma = ea.reduce((s, x) => s + x) / BANDS, mb = eb.reduce((s, x) => s + x) / BANDS; let d = 0; for (let i = 0; i < BANDS; i++) d += (ea[i] - ma - eb[i] + mb) ** 2; const env = Math.sqrt(d / BANDS) / (3.2 + .5 * (spread(a, ea, 'env', BANDS) + spread(b, eb, 'env', BANDS)));
    const ca = avg(a, 'chroma', 12), cb = avg(b, 'chroma', 12); let xy = 0, xx = 0, yy = 0; for (let i = 0; i < 12; i++) { const p = ca[i] - 1 / 12, q = cb[i] - 1 / 12; xy += p * q; xx += p * p; yy += q * q; } const key = (1 - xy / Math.sqrt(xx * yy + 1e-12)) * .5;
    const med = (lo, hi) => { const l = this.tempos.filter(q => q.t > lo && q.t <= hi).map(q => q.p).sort((p, q) => p - q); return l.length > 5 ? l[l.length >> 1] : 0; }, pa = med(at - WIN, at), pb = med(at + 2, now + 1); let tempo = 0;
    if (pa && pb) { let r = Math.abs(Math.log2(pa / pb)); r = Math.min(r, Math.abs(r - 1), Math.abs(r - .585)); tempo = Math.min(1, r / .055); }
    return { env, key, tempo, score: Math.min(1.2, env) * .45 + Math.min(1, key * 2.2) * .4 + tempo * .35 };
  }
  #judge(t) {
    const p = this.pend[0];
    if (p && t - p.t >= AFTER) { this.pend.shift(); const c = this.change(p.t, t); if (c && p.t - this.songAt > 15 && c.score > .55 + Math.max(0, 1 - (p.t - p.from)) * .15) return this.#song(p.t, p.from, 'gap', true); }
    if (!this.pend.length && t - this.songAt > 45 && t - this.lastBlend > 20) { const at = t - 11, c = this.change(at, t); if (c && c.score > .86 && c.tempo > .75 && c.key > .22) this.#song(at, at, 'blend', true); }
  }
}
