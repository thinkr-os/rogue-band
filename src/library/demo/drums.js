import { SR, coef, biquad, db, eq, gain, noiseGen, pan, reverb, sat } from './dsp.js';
/** Synthesised kits: every hit is rendered once (with round-robin variations), then sequenced. Buffers are mono Float32Array. */
const PI2 = Math.PI * 2, buf = (s) => new Float32Array(Math.round(s * SR)), T = (t60) => Math.exp(-6.908 / (t60 * SR));
const noise = (n, seed) => { const r = noiseGen(seed), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r(); return o; };
const env = (x, t60, attack = 0) => { const k = T(t60); let e = 1; for (let i = 0; i < x.length; i++) { x[i] *= attack && i < attack * SR ? i / (attack * SR) : e; if (!(attack && i < attack * SR)) e *= k; } return x; };
const add = (d, s, g = 1, at = 0) => { for (let i = 0; i < s.length && i + at < d.length; i++) d[i + at] += s[i] * g; return d; };
const drive = (x, g) => { for (let i = 0; i < x.length; i++) x[i] = sat(x[i] * g) / sat(Math.min(3, g)); return x; };
/** Decaying sine with an exponential pitch drop f1 -> f0. */
function tone(len, f0, f1, drop, t60, phase = 0) { const o = buf(len), k = T(t60), kd = Math.exp(-1 / (drop * SR)); let p = phase, e = 1, d = 1; for (let i = 0; i < o.length; i++) { o[i] = Math.sin(p) * e; p += PI2 * (f0 + (f1 - f0) * d) / SR; e *= k; d *= kd; } return o; }
/** Dense inharmonic partials, the brass part of a cymbal; high partials die sooner. Resonators are 2-multiply recursive sines. */
function brass(len, count, lo, hi, t60lo, t60hi, seed, tilt = 0) { const o = buf(len), r = noiseGen(seed), n = o.length; for (let c = 0; c < count; c++) { const u = (r() + 1) / 2, f = lo * Math.pow(hi / lo, u), w = PI2 * f / SR, k = T(t60lo * Math.pow(t60hi / t60lo, u) * (1 + .4 * r())), a = (.4 + .6 * Math.abs(r())) * db(tilt * u) / Math.sqrt(count), c1 = 2 * Math.cos(w) * k, c2 = -k * k, ph = r() * 3; let y1 = Math.sin(ph) * a, y2 = Math.sin(ph - w) * a / k; const m = Math.min(n, Math.round(SR * Math.log(1e4) / -Math.log(k) / SR)); for (let i = 0; i < m; i++) { o[i] += y1; const y = c1 * y1 + c2 * y2; y2 = y1; y1 = y; } } return o; }

const KITS = {
  rock: { kick: { f: 52, top: 190, drop: .016, t: .34, click: .55, drive: 1.7, scoop: -6 }, snare: { f: 188, t: .16, wires: .24, body: .8, crack: .8, tune: 1 }, toms: [148, 108, 78], hat: 1, room: .2, roomTime: .75 },
  metal: { kick: { f: 56, top: 230, drop: .011, t: .22, click: 1.05, drive: 2.1, scoop: -9 }, snare: { f: 205, t: .13, wires: .2, body: .75, crack: 1, tune: 1.06 }, toms: [160, 118, 84], hat: 1.1, room: .15, roomTime: .6 },
  trap: { kick: { f: 47, top: 260, drop: .02, t: .42, click: .5, drive: 2.4, scoop: -5 }, snare: { f: 212, t: .1, wires: .17, body: .55, crack: 1.1, tune: 1.12 }, toms: [150, 105, 74], hat: 1.2, room: .1, roomTime: .5 },
  retro: { kick: { f: 50, top: 150, drop: .02, t: .3, click: .4, drive: 1.6, scoop: -5 }, snare: { f: 178, t: .19, wires: .3, body: .9, crack: .7, tune: .96 }, toms: [170, 124, 88], hat: .9, room: .42, roomTime: 1.5, gate: .16 },
  arena: { kick: { f: 49, top: 180, drop: .018, t: .42, click: .6, drive: 1.8, scoop: -6 }, snare: { f: 180, t: .2, wires: .3, body: .9, crack: .85, tune: .97 }, toms: [140, 100, 70], hat: 1, room: .34, roomTime: 1.7 }
};
function makeKick(k, seed) { const o = buf(.6); add(o, tone(.6, k.f, k.top, k.drop, k.t, .6)); add(o, tone(.05, k.f * 3.1, k.top * 5, .003, .03), .5 * k.click); const c = env(noise(Math.round(.02 * SR), seed), .012); biquad(c, coef('bp', 4200, .7)); drive(o, k.drive); add(o, c, 3.6 * k.click); add(o, env(noise(Math.round(.0025 * SR), seed + 1), .0018), .5 * k.click); return eq(o, ['peak', 330, .9, k.scoop], ['peak', 62, 1, 2.5], ['peak', 4200, 1, 3 * k.click]); }
function makeSnare(k, seed, vel = 1) {
  const o = buf(.5), f = k.f; add(o, tone(.4, f, f * 1.5, .006, k.t * 1.3), .85 * k.body); add(o, tone(.3, f * 1.72, f * 2.1, .004, k.t * .8), .45 * k.body); add(o, tone(.25, f * 2.41, f * 2.6, .004, k.t * .5), .22 * k.body);
  const w = noise(o.length, seed); eq(w, ['hp', 1100 * k.tune, .7], ['peak', 2600, .8, 3], ['lp', 9500, .6]); const k1 = T(k.wires), k2 = T(k.wires * 2.6); let a = .75, b = .25; for (let i = 0; i < w.length; i++) { const on = Math.min(1, i / (SR * .0012)); w[i] *= on * (a + b); a *= k1; b *= k2; } add(o, w, .95 * (.55 + .45 * vel));
  const c = env(noise(Math.round(.012 * SR), seed + 5), .007); biquad(c, coef('bp', 3300 * k.tune, .5)); add(o, c, 2.3 * k.crack * vel); return eq(drive(o, 1.5), ['peak', 200, 1, -3], ['peak', 900, .7, 4], ['hs', 7000, 2]);
}
const makeTom = (f, seed) => { const o = buf(.9); add(o, tone(.9, f, f * 1.7, .022, .55)); add(o, tone(.5, f * 1.58, f * 2, .012, .26), .4); const c = env(noise(Math.round(.03 * SR), seed), .02); biquad(c, coef('bp', 2600, .6)); drive(o, 1.5); add(o, c, 3); return eq(o, ['peak', 360, 1, -4], ['peak', 3000, .8, 3]); };
function makeHat(t60, seed, k) { const o = brass(Math.max(.12, t60 * 1.2), 70, 3400 * k, 14500, t60 * 1.1, t60 * .8, seed, 2), n = env(noise(o.length, seed + 3), t60 * .8); biquad(n, coef('hp', 7200, .8)); add(o, n, .42); const c = env(noise(Math.round(.003 * SR), seed + 9), .002); add(o, c, .5); return eq(o, ['hp', 5200 * Math.min(1.1, k), .8], ['peak', 8800, 1, 3]); }
function makeCrash(seed, size = 1) { const o = brass(2.6 * size, 150, 380 / size, 15000, 2.4 * size, .9 * size, seed, -3), n = noise(o.length, seed + 1); eq(n, ['hp', 3200, .6]); let a = 1; const k = T(1.1 * size); for (let i = 0; i < n.length; i++) { n[i] *= a * Math.min(1, i / (SR * .004)); a *= k; } add(o, n, .22); const c = env(noise(Math.round(.02 * SR), seed + 2), .012); biquad(c, coef('hp', 2500)); add(o, c, .5); return eq(o, ['hp', 620, .6], ['peak', 1000, .7, -8], ['peak', 7000, .7, 3]); }
function makeRide(seed, bell = false) { const o = brass(1.8, 90, 480, 13000, 1.9, .8, seed, -7); if (bell) for (const [f, g] of [[823, .5], [1240, .35], [2090, .3], [3010, .18]]) add(o, tone(1.4, f, f, .1, 1.1), g * .7); const c = env(noise(Math.round(.012 * SR), seed + 2), .008); biquad(c, coef('bp', 5200, .8)); add(o, c, 1.4); return eq(o, ['hp', 700, .6], ['peak', 1000, .7, -8], ['peak', 5000, .8, 4]); }
function makeClap(seed) { const o = buf(.45), r = noiseGen(seed); for (const at of [0, .011, .021, .031]) { const n = env(noise(Math.round(.3 * SR), seed + at * 1000), at > .03 ? .22 : .016); add(o, n, at > .03 ? .9 : .7, Math.round((at + r() * .0012 + .0012) * SR)); } return eq(o, ['hp', 700, .8], ['peak', 1500, 1.1, 7], ['lp', 8500, .7]); }
/** A crowd's boot on a wooden riser. */
function makeStomp(seed) { const o = buf(.7), r = noiseGen(seed); for (let i = 0; i < 7; i++) add(o, tone(.4, 58 + 12 * r(), 130, .02, .3 + .08 * r()), .32, Math.round((r() * .5 + .5) * .014 * SR)); const n = env(noise(Math.round(.3 * SR), seed), .13); eq(n, ['bp', 420, .6]); add(o, n, 1.3); return drive(o, 1.6); }
function makeShaker(seed) { const n = noise(Math.round(.09 * SR), seed); for (let i = 0; i < n.length; i++) { const u = i / n.length; n[i] *= Math.sin(Math.PI * Math.min(1, u * 1.6)) ** 2 * (1 - u); } return eq(n, ['bp', 7800, .9]); }
function makeRim(seed) { const o = buf(.08); add(o, tone(.08, 1710, 1900, .002, .04), .8); add(o, tone(.08, 820, 900, .002, .03), .5); const c = env(noise(Math.round(.004 * SR), seed), .003); add(o, c, .6); return eq(o, ['hp', 500]); }
function riser(len, seed) { const o = noise(Math.round(len * SR), seed), n = o.length; let lp = 0, bp = 0; for (let i = 0; i < n; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(.22, (400 + 9000 * u * u) / SR)), hp = o[i] - lp - .35 * bp; bp += f * hp; lp += f * bp; o[i] = bp * u * u * .7; } return o; }
function impact(seed) { const o = buf(3); add(o, tone(2.6, 34, 120, .06, 2), 1); const n = env(noise(Math.round(2.4 * SR), seed), 1.2); eq(n, ['lp', 1400, .7]); add(o, n, .7); return drive(o, 1.8); }

/** name -> {variants, gain, pan, room send}. Built lazily: a song only pays for what it plays. */
export function makeKit(name, seed = 7) {
  const K = KITS[name], cache = new Map(), rr = (fn, n) => Array.from({ length: n }, (_, i) => fn(seed + i * 101)), defs = {
    kick: [() => rr(s => makeKick(K.kick, s), 2), 1.6, 0, .12], snare: [() => rr(s => makeSnare(K.snare, s), 4), .82, .04, 1], ghost: [() => rr(s => makeSnare({ ...K.snare, body: .5, crack: .35 }, s, .4), 3), .3, .04, .6], rim: [() => rr(makeRim, 1), .5, .08, .7], clap: [() => rr(makeClap, 3), .62, -.05, .9], stomp: [() => rr(makeStomp, 3), 1, 0, .9],
    hat: [() => rr(s => makeHat(.055, s, K.hat), 5), .34, .34, .12], ohat: [() => rr(s => makeHat(.42, s, K.hat), 2), .3, .34, .2], pedal: [() => rr(s => makeHat(.03, s, K.hat * .9), 2), .2, .34, .1], ride: [() => rr(s => makeRide(s), 3), .24, -.38, .2], bell: [() => rr(s => makeRide(s, true), 2), .3, -.38, .2], crash: [() => rr(s => makeCrash(s), 2), .3, -.55, .35], crash2: [() => rr(s => makeCrash(s + 50, .85), 2), .28, .6, .35], china: [() => rr(s => drive(makeCrash(s + 90, .55), 1.6), 1), .26, .72, .3],
    tom1: [() => rr(s => makeTom(K.toms[0], s), 2), 1.25, .3, .7], tom2: [() => rr(s => makeTom(K.toms[1], s), 2), 1.35, -.05, .7], tom3: [() => rr(s => makeTom(K.toms[2], s), 2), 1.5, -.35, .7], shaker: [() => rr(makeShaker, 3), .22, -.3, .15], impact: [() => rr(impact, 1), .75, 0, .4], riser: [(len) => [riser(len || 2, seed)], .3, 0, .4]
  };
  return { K, get(n, len) { const k = n + (len || ''); let v = cache.get(k); if (!v) { if (!defs[n]) throw new Error('no drum ' + n); const [make, g, p, room] = defs[n]; const s = make(len); for (const x of s) { let m = 0; for (const y of x) m = Math.max(m, Math.abs(y)); gain(x, 1 / (m || 1)); } cache.set(k, v = { s, g, pan: pan(p), room }); } return v; } };
}
/** hits: [{t, d: drum name, v: velocity, len?}] -> stereo. */
export function renderDrums(l, r, hits, kitName, { seed = 7, room = 1 } = {}) {
  const kit = makeKit(kitName, seed), n = l.length, sl = new Float32Array(n), sr = new Float32Array(n), rnd = noiseGen(seed * 31 + 1), count = {}; let openHat = null;
  for (const h of hits) {
    const e = kit.get(h.d, h.len), i = count[h.d] = (count[h.d] ?? -1) + 1, x = e.s[i % e.s.length], at = Math.round(h.t * SR), vel = h.v * (1 + rnd() * .05), g = e.g * vel; let stop = x.length;
    if (h.d === 'hat' || h.d === 'pedal' || h.d === 'ohat') { if (openHat && openHat.end > at) for (let k = at, f = 1; k < openHat.end && k < n; k++) { f = Math.max(0, 1 - (k - at) / 700); const v = openHat.x[k - openHat.at] * openHat.g * (1 - f); l[k] -= v * openHat.e.pan[0]; r[k] -= v * openHat.e.pan[1]; } openHat = h.d === 'ohat' ? { x, g, e, at, end: at + x.length } : null; } // closing the hat chokes it
    const gl = g * e.pan[0], gr = g * e.pan[1], rs = e.room; if (at + stop > n) stop = n - at; for (let k = Math.max(0, -at); k < stop; k++) { const v = x[k]; l[at + k] += v * gl; r[at + k] += v * gr; sl[at + k] += v * gl * rs; sr[at + k] += v * gr * rs; }
  }
  reverb(l, r, sl, sr, { time: kit.K.roomTime, mix: kit.K.room * 5 * room, pre: .012, damp: .28, size: .7, lowCut: 180, highCut: 7500, gate: kit.K.gate || 0 });
}
