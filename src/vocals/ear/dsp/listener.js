import { Canceller } from './canceller.js';
import { DelayFinder } from './delay.js';
import { Decimator } from './decimate.js';
import { NB, CENTRES, toBands, toBins } from './bands.js';
import { Floor } from './floor.js';
import { FS, HOP, HOP48, dB, hzToMidi } from './constants.js';
import { Spectra, Tracker, BIN, BINS, candidates, makeCandidates } from './pitch.js';
import { ONSET_BANDS, ONSET_HZ, Onsets } from './onset.js';
import { Shout } from './shout.js';
const DARK = Math.round(1150 / BIN), LEAD = 160, REF = 1 << 14, MASK = REF - 1, A = CENTRES.findIndex(f => f >= 1000), VOICE = CENTRES.findIndex(f => f > 4500), NEAR = ONSET_HZ.map(f => { let b = 0; while (b < NB - 1 && Math.abs(CENTRES[b + 1] - f) < Math.abs(CENTRES[b] - f)) b++; return b; });
/** Fourth order. A stamping foot, a bumped table and rumble live below every formant; a deep voice is recognised by its overtones. */
class HighPass {
  constructor(f) { const w = 2 * Math.PI * f / FS, c = Math.cos(w); this.k = [.5412, 1.3066].map(q => { const a = Math.sin(w) / (2 * q), n = 1 + a; return [(1 + c) / 2 / n, -2 * c / n, (1 - a) / n, 0, 0]; }); }
  run(x) { for (const k of this.k) { const [b, a1, a2] = k; let u = k[3], v = k[4]; for (let i = 0; i < x.length; i++) { const w = x[i] - a1 * u - a2 * v; x[i] = b * (w - 2 * u + v); v = u; u = w; } k[3] = u; k[4] = v; } }
}
/**
 * One microphone, from raw samples to voice frames. Order: take the music out, estimate what of it is still there, judge only what is louder than that.
 * Free of browser objects, so the tests run the same code.
 */
export class Listener {
  constructor({ cancel = true, delay = NaN, over = 1, unsure = .8, parts = 20, low = 130, knock = .72, dark = .25, thin = .35, memory = 12, deep = .65, deepHz = 125, start = .7, steady = 3, onset } = {}) {
    this.o = { over, unsure, knock, dark, thin, memory, deep, start, steady }; this.knocked = 0; this.deepK = Math.round(deepHz / BIN); this.hpe = low ? new HighPass(low) : null; this.hpy = low ? new HighPass(low) : null; this.hop = new Float32Array(5);
    this.dec = new Decimator(); this.d = new Float32Array(HOP); this.e = new Float32Array(HOP); this.y = new Float32Array(HOP); this.x = [new Float32Array(HOP), new Float32Array(HOP)]; this.ring = [new Float32Array(REF), new Float32Array(REF)]; this.w = 0;
    this.can = cancel ? new Canceller({ parts }) : null; this.find = new DelayFinder(); this.back = 0; this.sp = new Spectra(); this.cand = makeCandidates(); this.track = new Tracker(); this.ons = new Onsets(onset); this.sh = new Shout();
    const f = () => new Float32Array(NB); this.Eb = f(); this.Yb = f(); this.Rb = f(); this.Ub = f(); this.U = new Float32Array(BINS); this.G = f().fill(1); this.ratio = f(); this.Xb = f(); this.cx = f(); this.g = new Float32Array(BINS); this.P = new Float32Array(BINS); this.ry = new Float32Array(512); this.leak = new Floor(NB, { hold: 500, smooth: .08, start: .05 }); this.room = new Floor(NB, { hold: 500, smooth: .12, start: 1e-7 });
    this.was = 0; this.run = 0; this.zeros = 0; this.top = -22; this.bleedDb = -99; this.restDb = -99; this.voiceDb = -99; this.sung = 0; this.loud = 0; this.usual = -99; this.frame = { midi: 0, clarity: 0, level: 0, onset: 0, ago: 0, voiced: false, shout: false, db: -99 }; this.on = new Float32Array(ONSET_BANDS); this.ol = new Float32Array(ONSET_BANDS); this.held = 0; if (delay === delay) this.align(delay);
  }
  /** Seconds a frame lies behind the newest sample it was made from. */
  get lag() { return this.sp.lag + .0006; }
  /** The echo is known to come back after `d` samples (16 kHz): point the filter at it. */
  align(d) { const b = Math.max(0, Math.round(d) - LEAD); if (Math.abs(b - this.back) < 48 && this.aimed) return; const s = b - this.back; this.back = Math.min(REF - 4 * HOP, b); if (this.aimed || (this.can?.heard ?? 0) > 60) this.can?.shift(-s); this.aimed = true; }
  /** The sound now comes out of something else: what was learned about the way from there to here is wrong. */
  moved(d) { this.find.reset(); this.aimed = false; if (d === d && d !== undefined) this.align(d); this.can?.doubt(.5); }
  /** mic: HOP48 samples at 48 kHz. m, s: middle and side of the loudspeaker signal, HOP samples at 16 kHz, same instant on the audio thread. */
  step(mic, m, s) {
    const { d, e, y, x, ring, can, find, sp, Eb, Yb, Rb, G, Xb, g, P, frame } = this; let any = 0; for (let i = 0; i < HOP48; i++) { const v = Math.abs(mic[i]); if (v > any) any = v; } this.zeros = any < 1e-7 ? this.zeros + 1 : 0; this.dec.run(mic, HOP48, d);
    let ref = 0; for (let i = 0; i < HOP; i++) { ring[0][this.w + i & MASK] = m[i]; ring[1][this.w + i & MASK] = s[i]; ref += m[i] * m[i]; } this.refDb = this.refDb === undefined ? -99 : Math.max(dB(ref / HOP), this.refDb - .4);
    if (can) { if (find.push(m, d) && find.found) { const off = find.delay - this.back; if (off < 24 || off > 480) this.align(find.delay); } for (let i = 0; i < HOP; i++) { const j = this.w + i - this.back & MASK; x[0][i] = ring[0][j]; x[1][i] = ring[1][j]; } can.run(d, x, e, y); } else { e.set(d); y.fill(0); } this.w += HOP; this.hpe?.run(e); this.hpy?.run(y);
    sp.push(e, y); sp.run(); toBands(sp.A, Eb); toBands(sp.B, Yb);
    // A note the filter has not met yet slips through; the filter knows that it does not know this one.
    if (can) { for (let k = 0; k < BINS; k++) this.U[k] = can.U[k >> 2] / 4; toBands(this.U, this.Ub); }
    // What is left of the music in each band: never less of the removed part than the least that was ever seen to stay behind.
    const playing = this.refDb > -70, lr = this.leak, rm = this.room; let echo = 0, rest = 0, tot = 0;
    if (playing && can) { for (let b = 0; b < NB; b++) this.ratio[b] = Math.min(50, Eb[b] / (Yb[b] + rm.v[b] * .3 + 1e-10)); if (!frame.voiced || (this.w / HOP & 3) === 0) lr.step(this.ratio); }
    for (let b = 0; b < NB; b++) { const r = playing ? Math.max(this.o.over * Math.min(4, lr.v[b]) * Yb[b], Math.min(this.o.unsure * this.Ub[b], Yb[b])) : 0; Rb[b] = Math.max(r, Rb[b] * .78); echo += Yb[b]; rest += lr.v[b] * Yb[b]; }
    if (!frame.voiced || (this.w / HOP & 7) === 0) rm.step(Eb);
    let voice = 0, under = 0, bright = 0, dark = 0; for (let b = 0; b < NB; b++) { const n = 2.2 * rm.v[b] + Rb[b], q = Math.max(0, 1 - n / (Eb[b] + 1e-12)); G[b] = Math.max(q, .03); if (b < VOICE) { voice += Eb[b] * q; under += n; } if (b >= A && b < VOICE) bright += Eb[b] * q; else if (b < A) dark += Eb[b] * q; tot += Eb[b]; }
    toBins(G, g); for (let k = 0; k < BINS; k++) P[k] = sp.A[k] * g[k] * g[k]; P[0] = P[1] = P[2] = P[3] = 0;
    const over = this.over = dB(voice) - dB(under), n = candidates(sp.correlate(P), this.cand), near = playing ? Math.max(0, Math.min(1, (14 - over) / 12)) : 0, quiet = Math.max(0, Math.min(1, ((playing ? 7 : 3) - over) / 9));
    // Fret buttons and a strum bar: all of the sound in one hop of the window, or hardly any of it down where a voice has its first overtones. Whoever is already singing sings on through it; nobody starts with one, and for a fifth of a second after it a voice has to be a clear one.
    let hop = 0, all = 0, big = 0; for (let i = 0; i < HOP; i++) hop += e[i] * e[i]; this.hop[this.w / HOP % 5] = hop; for (const v of this.hop) { all += v; if (v > big) big = v; } let deep = 0, low = 0, sum = 1e-12; for (let k = 4; k < BINS; k++) { sum += P[k]; if (k < DARK) low += P[k]; if (k < this.deepK) deep += P[k]; } const short = big > all * this.o.knock, thin = low < sum * this.o.dark; if (over > 0 && voice > 3e-9 && (low < sum * this.o.thin || short && hop < big * .1)) this.knocked = this.o.memory; else if (this.knocked) this.knocked--;
    const wary = this.knocked > 0, knock = deep > sum * this.o.deep || !frame.voiced && (short || thin || wary && n > 0 && this.cand[0].s < this.o.start)
    // A pitch the speakers play too, and barely louder than what usually stays behind of them, is most likely theirs. A singer in tune with the record is louder than that.
    if (near > 0 && n) { sp.correlate(sp.B, this.ry); for (let j = 0; j < n; j++) { const l = Math.min(500, Math.round(FS / this.cand[j].f)), like = Math.max(this.ry[l - 1], this.ry[l], this.ry[l + 1]); this.cand[j].q -= .5 * near * Math.max(0, like - .35); } }
    // What rings on in the room after a note, and breath, is far below the singing of the last seconds; whoever goes on softly is heard again within a few of them.
    const vdb = dB(voice), after = Math.max(0, Math.min(1, (this.usual - 16 - vdb) / 9)), f = this.track.step(this.cand, n, voice < 3e-9 ? 1 : knock ? 1 : Math.max(quiet, after)); if (f && this.track.s > .5) this.usual = this.usual < -90 ? vdb : this.usual + (vdb - this.usual) * .02; else this.usual -= .04;
    for (let j = 0; j < ONSET_BANDS; j++) { const b = NEAR[j]; this.on[j] = 2.5 * rm.v[b]; this.ol[j] = playing ? Math.min(1.5, 1.5 * Rb[b] / (Yb[b] + 1e-9)) : 0; }
    if (f && this.was && Math.abs(Math.log2(f / this.was)) < .06) this.run++; else this.run = 0; this.was = f; frame.voiced = f > 0 && (frame.voiced || this.run >= (!wary || this.track.s > .9 ? 0 : this.track.s > .8 ? 1 : this.o.steady)); frame.onset = this.ons.step(e, y, this.on, this.ol, frame.voiced); frame.ago = frame.onset ? (this.ons.ago - 1) * HOP / FS : 0; if (frame.voiced) frame.midi = hzToMidi(f); frame.clarity = Math.max(0, Math.min(1, this.track.s)) * Math.min(1, Math.max(0, (over + 6) / 12)); frame.db = vdb; frame.shout = this.sh.step(vdb, dB(bright) - dB(dark), over, frame.voiced, frame.clarity);
    if (frame.voiced && frame.clarity > .5) { this.top = Math.max(vdb, this.top - .003); this.sung++; this.loud += (10 ** (vdb / 10) - this.loud) * Math.max(1 / this.sung, .0025); if (this.sung > 60) this.voiceDb = dB(this.loud); } frame.level = over > 0 ? Math.max(0, Math.min(1, 1 + (vdb - this.top) / 40)) : 0;
    const slow = .01; this.bleedDb = playing ? this.bleedDb + (dB(echo + rest) - this.bleedDb) * slow : this.bleedDb; this.restDb = playing ? this.restDb + (dB(rest) - this.restDb) * slow : this.restDb; return frame;
  }
}
