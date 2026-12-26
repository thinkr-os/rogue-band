// Audio-thread DSP without Web Audio: clock accuracy, stretch pitch, gating clicks, limiter ceiling. node --test test/audio-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/audio/dsp/player.js';
import { Separator } from '../src/audio/dsp/separate.js';
import { BLOCK, SEP_MARGIN, SR } from '../src/audio/dsp/constants.js';
import { indexPackets } from '../src/audio/media/packets.js';
const Q = 128, sep = new Separator();
export function loaded(L, R = L, side = true) {
  const p = new Player(), n = Math.ceil(L.length / BLOCK);
  for (let i = 0; i < n; i++) {
    const a = new Float32Array(BLOCK), b = new Float32Array(BLOCK); a.set(L.subarray(i * BLOCK, (i + 1) * BLOCK)); b.set(R.subarray(i * BLOCK, (i + 1) * BLOCK)); p.setBlock(i, a, b);
    if (side) { const m = (x) => { const y = new Float32Array(BLOCK + 2 * SEP_MARGIN); for (let j = 0; j < y.length; j++) y[j] = x[i * BLOCK - SEP_MARGIN + j] || 0; return y; }; const s = sep.run(m(L), m(R), BLOCK); p.setSide(i, s.percL, s.percR, s.lead, s.hits); }
  }
  p.length = L.length; return p;
}
let id = 1;
export const seg = (f0, p0, r0, o = {}) => ({ id: id++, f0, p0, r0, r1: r0, glide: 0, loop: null, fade: null, jump: true, on: true, ...o });
export function render(p, from, to, at = {}) {
  const L = new Float32Array(to - from), R = new Float32Array(to - from), a = new Float32Array(Q), b = new Float32Array(Q), c = new Float32Array(Q), d = new Float32Array(Q); let worst = 0;
  for (let f = from; f < to; f += Q) { at[f]?.(); const t = performance.now(); p.process(f, a, b, c, d); worst = Math.max(worst, performance.now() - t); L.set(a, f - from); R.set(b, f - from); } p.worst = worst; return [L, R];
}
/** Drum-like click train: impulse-ish bursts at exact times over a quiet tone. */
function clicks(times, dur) { const x = new Float32Array(dur * SR); for (const t of times) { const o = Math.round(t * SR); let s = 1; for (let i = 0; i < 90; i++) { s = (s * 16807) % 2147483647; x[o + i] += (i === 0 ? .9 : (s / 1073741823.5 - 1) * .7 * Math.exp(-i / 22)); } } return x; }
/** Onset by matched filtering against the click itself, sub-sample not needed. */
function onsets(y, tmpl, thr = .3) { const m = tmpl.length, c = new Float32Array(y.length); let pk = 0; for (let i = 0; i + m < y.length; i++) { let s = 0; for (let j = 0; j < m; j++) s += y[i + j] * tmpl[j]; c[i] = s; pk = Math.max(pk, s); } const o = []; for (let i = 1; i < c.length - 1; i++) if (c[i] > thr * pk) { let b = i; for (let j = i; j < Math.min(c.length, i + 4800); j++) if (c[j] > c[b]) b = j; o.push(b); i = b + 6000; } return o; }

test('rate 1 is bit exact', () => {
  const n = SR * 6, L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { L[i] = Math.sin(i * .031) * .4 + Math.sin(i * .37) * .2; R[i] = Math.sin(i * .033) * .5; }
  const p = loaded(L, R); p.map.push(seg(1280, 0, 1)); const [a, b] = render(p, 0, SR * 5);
  let e = 0; for (let i = 1280 + 300; i < a.length; i++) e = Math.max(e, Math.abs(a[i] - L[i - 1280]), Math.abs(b[i] - R[i - 1280])); assert.equal(e, 0);
});

test('clock: clicks land where the timeline says, at any rate, through glides, seeks and loops', () => {
  const times = []; for (let t = .5; t < 20; t += .5) times.push(+t.toFixed(3)); const x = clicks(times, 21), tmpl = x.slice(SR * .5, SR * .5 + 90);
  const check = (name, segs, dur) => {
    const p = loaded(x); for (const s of segs) p.map.push(s); const map = [...p.map.segs]; const [y] = render(p, 0, Math.ceil(dur * SR / Q) * Q); p.map.segs = map;
    const errs = []; for (const o of onsets(y, tmpl)) { const s = p.map.pos(o) / SR, near = times.reduce((a, b) => Math.abs(b - s) < Math.abs(a - s) ? b : a); errs.push((s - near) * 1000); }
    const worst = Math.max(...errs.map(Math.abs)); console.log(`  ${name}: ${errs.length} clicks, worst ${worst.toFixed(3)} ms, mean ${(errs.reduce((a, b) => a + b, 0) / errs.length).toFixed(3)} ms, worst quantum ${p.worst.toFixed(2)} ms`); return { worst, n: errs.length };
  };
  const F = (s) => Math.round(s * SR / Q) * Q;
  assert.ok(check('rate 1', [seg(F(.1), 0, 1)], 6).worst < .03);
  for (const r of [.4, .5, .6, .75, .9, 1.25, 1.5]) { const c = check('rate ' + r, [seg(F(.1), 0, r)], 8); assert.ok(c.worst < 4, 'rate ' + r); assert.ok(c.n >= Math.floor(7.5 * r / .5) - 1); }
  assert.ok(check('glide 1 to .5 and back', [seg(F(.1), 0, 1), seg(F(2), F(1.9), 1, { r1: .5, glide: F(.4), jump: false }), (() => { const p0 = F(1.9) + .75 * F(.4) + .5 * F(2); return seg(F(4.4), p0, .5, { r1: 1, glide: F(.4), jump: false }); })()], 9).worst < 4);
  assert.ok(check('pause and resume', [seg(F(.1), 0, 1), seg(F(2.3), F(2.2), 0, { on: false, jump: false }), seg(F(3.1), F(2.2), 1, { jump: false })], 6).worst < .03);
  assert.ok(check('seek', [seg(F(.1), 0, 1), seg(F(2.3), 9.8 * SR, 1)], 6).worst < .03);
  assert.ok(check('loop 2..4 rate 1', [seg(F(.1), 1.8 * SR, 1, { loop: [1.9 * SR, 3.9 * SR] })], 9).worst < .03);
  assert.ok(check('loop at rate .6', [seg(F(.1), 1.8 * SR, .6, { loop: [1.9 * SR, 3.9 * SR] })], 12).worst < 4);
});

test('stretch keeps pitch and level', () => {
  for (const f of [55, 110, 440, 1000, 3000]) for (const r of [.4, .6, .8, 1.25, 1.5]) {
    const x = new Float32Array(SR * 9); for (let i = 0; i < x.length; i++) x[i] = .4 * Math.sin(2 * Math.PI * f * i / SR);
    const p = loaded(x); p.map.push(seg(1280, SR * .5, r)); const [y] = render(p, 0, Q * 1500), a = SR, n = SR * 2;
    // frequency from the phase advance of a complex projection over the middle two seconds
    const ph = (o) => { let c = 0, s = 0; for (let i = 0; i < 9600; i++) { const w = .5 - .5 * Math.cos(2 * Math.PI * i / 9600); c += y[o + i] * w * Math.cos(2 * Math.PI * f * i / SR); s += y[o + i] * w * Math.sin(2 * Math.PI * f * i / SR); } return Math.atan2(c, s); };
    let acc = 0, prev = ph(a); const hop = 1200; for (let o = a + hop; o < a + n; o += hop) { const q = ph(o); let d = q - prev - 2 * Math.PI * f * hop / SR; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); acc += d; prev = q; }
    const cents = 1200 * Math.log2(1 + acc / (2 * Math.PI * (n - hop) / SR) / f); let e = 0; for (let i = a; i < a + n; i++) e += y[i] * y[i]; const lvl = 20 * Math.log10(Math.sqrt(e / n) / (.4 / Math.SQRT2));
    if (Math.abs(cents) > .5 || Math.abs(lvl) > .5) console.log(`  ${f} Hz x${r}: ${cents.toFixed(2)} cents, ${lvl.toFixed(2)} dB`);
    assert.ok(Math.abs(cents) < 3, `${f}@${r}: ${cents}`); assert.ok(Math.abs(lvl) < 1.5, `${f}@${r}: ${lvl} dB`);
  }
});

test('gating, whammy and rate switches never click', () => {
  const x = new Float32Array(SR * 8); for (let i = 0; i < x.length; i++) x[i] = .25 * Math.sin(2 * Math.PI * 440 * i / SR) + .15 * Math.sin(2 * Math.PI * 880 * i / SR + 1);
  // energy above 6 kHz is where a discontinuity would show; the source has none
  const hf = (y, a, b) => { let m = 0, h1 = 0, h2 = 0, h3 = 0; for (let i = a; i < b; i++) { const d = y[i] - 3 * h1 + 3 * h2 - h3; h3 = h2; h2 = h1; h1 = y[i]; if (i > a + 4) m = Math.max(m, Math.abs(d)); } return m; };
  const step = .4 * 8; // third difference of a full discontinuity would be of this order
  const run = (at, segs) => { const p = loaded(x); for (const s of segs || [seg(1280, 0, 1)]) p.map.push(s); return render(p, 0, Q * 1800, typeof at === 'function' ? at(p) : {})[0]; };
  const base = hf(run(), 4800, 200000);
  const mute = run(p => ({ [Q * 400]() { p.gateTo = 0; }, [Q * 700]() { p.gateTo = 1; }, [Q * 703]() { p.gateTo = 0; }, [Q * 706]() { p.gateTo = 1; } }));
  const bend = run(p => ({ [Q * 400]() { p.bend.target = 1; }, [Q * 900]() { p.bend.target = 0; } }));
  const rate = run(null, [seg(1280, 0, 1), seg(Q * 500, Q * 490, 1, { r1: .5, glide: Q * 100, jump: false })]);
  const e = (y, a, b) => Math.sqrt(y.subarray(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
  console.log(`  third-difference peak: source ${base.toFixed(4)}, mute ${hf(mute, 4800, 200000).toFixed(4)}, whammy ${hf(bend, 4800, 200000).toFixed(4)}, glide ${hf(rate, 4800, 200000).toFixed(4)}; muted level ${(20 * Math.log10(e(mute, Q * 450, Q * 690) / e(mute, Q * 200, Q * 390))).toFixed(1)} dB`);
  if (process.env.WHERE) for (const y of [mute, bend, rate]) { let m = 0, w = 0; for (let i = 4800; i < 200000; i++) { const d = Math.abs(y[i] - 3 * y[i - 1] + 3 * y[i - 2] - y[i - 3]); if (d > m) { m = d; w = i; } } console.log('   peak at quantum', w / Q); }
  for (const y of [mute, bend, rate]) assert.ok(hf(y, 4800, 200000) < base * 1.6 + .004);
  assert.ok(e(mute, Q * 450, Q * 690) < .1 * e(mute, Q * 200, Q * 390));
});

test('limiter: true-peak ceiling holds, untouched below it', async () => {
  const { Limiter, LIMITER_DELAY } = await import('../src/audio/dsp/limiter.js');
  const run = (x) => { const l = new Limiter(.89), y = new Float32Array(x.length), a = new Float32Array(Q), b = new Float32Array(Q); for (let f = 0; f + Q <= x.length; f += Q) { const s = x.subarray(f, f + Q); l.process(s, s, a, b, Q); y.set(a, f); } return y; };
  const n = SR * 3 - (SR * 3) % Q, quiet = new Float32Array(n), hot = new Float32Array(n); let s = 1;
  for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; const w = s / 1073741823.5 - 1; quiet[i] = .5 * Math.sin(i * .05) + .2 * w; hot[i] = 1.4 * Math.sin(2 * Math.PI * 11025 * i / SR + .7) * (i % 9000 < 3000 ? 1 : .2) + .5 * w + (i % 12000 === 0 ? 2.5 : 0); }
  const q = run(quiet); for (let i = LIMITER_DELAY; i < n; i++) assert.equal(q[i], quiet[i - LIMITER_DELAY]);
  const h = run(hot); let pk = 0, tp = 0;
  for (let i = 64; i < n - 64; i++) { pk = Math.max(pk, Math.abs(h[i])); if (Math.abs(h[i]) > .5) for (let u = 1; u < 8; u++) { let v = 0; for (let k = -31; k <= 32; k++) { const d = k - u / 8, a = Math.PI * d; v += h[i + k] * Math.sin(a) / a * (.5 + .5 * Math.cos(Math.PI * d / 33)); } tp = Math.max(tp, Math.abs(v)); } }
  console.log(`  input peak ${Math.max(...hot.subarray(0, 60000)).toFixed(2)}, output sample peak ${pk.toFixed(4)}, 8x true peak ${tp.toFixed(4)} (ceiling .89)`);
  assert.ok(pk <= .8901); assert.ok(tp < 1);
});

test('timeline: holding, waiting to start and mid-glide positions are always finite', async () => {
  const { Timeline } = await import('../src/audio/dsp/timeline.js'); const t = new Timeline(); t.segs[0].p0 = 960; assert.equal(t.pos(5000), 960);
  t.push(seg(1280, 960, 1)); assert.equal(t.pos(0), 960); assert.equal(t.pos(1290), 970); t.push(seg(2560, t.pos(2560), 1, { r1: .5, glide: 1000, jump: false }));
  assert.ok(Math.abs(t.pos(3560) - (960 + 1280 + 750)) < 1e-6); assert.equal(t.rate(3060), .75); let last = 0; for (let f = 0; f < 6000; f += 7) { const p = t.pos(f); assert.ok(p >= last); last = p; }
});
test('flac index is not fooled by audio bytes that imitate a frame header', () => {
  const crc = (b) => { let c = 0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 128 ? (c << 1 ^ 7) & 255 : c << 1; } return c; };
  const head = (n) => { const h = [0xff, 0xf8, 0xca, 0x18, ...(n < 128 ? [n] : [0xc0 | n >> 6, 0x80 | n & 63])]; return [...h, crc(h)]; }, frames = 300;
  const info = [0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34, 0x10, 0, 0x10, 0, 0, 0, 0, 0, 0, 0, 0x0b, 0xb8, 0x02, 0xf0, 0, 0, 0, 0, ...new Array(16).fill(0)], bytes = [...info], starts = [];
  for (let n = 0; n < frames; n++) { starts.push(bytes.length); bytes.push(...head(n), ...Array.from({ length: 40 }, (_, i) => (n * 31 + i * 7) & 127)); if (n % 50 === 20) bytes.push(...head(3), 1, 2, 3); }
  const ix = indexPackets(new Uint8Array(bytes)); assert.equal(ix.count, frames); assert.deepEqual([...ix.offset], starts);
});
test('slowed music keeps the loudness of the original in every band', () => {
  // noise is the worst case: rotated frames stop adding up in phase
  let q = 7; const p = new Player(), n = 6, x = new Float32Array(n * BLOCK), z = new Float32Array(BLOCK); for (let i = 0; i < x.length; i++) { q = (q * 16807) % 2147483647; x[i] = (q / 1073741823.5 - 1) * .3; }
  for (let i = 0; i < n; i++) { const b = x.slice(i * BLOCK, (i + 1) * BLOCK); p.setBlock(i, b, b); p.setSide(i, new Int16Array(BLOCK), new Int16Array(BLOCK), new Int16Array(BLOCK), []); }
  for (const r of [.5, .8, 1.3]) { p.map.clear(); p.stretching = false; p.map.push({ id: 1, f0: 0, p0: 4096, r0: r, r1: r, glide: 0, loop: null, fade: null, jump: true, on: true }); const N = Math.floor((n * BLOCK - 20000) / r / 128), L = new Float32Array(128), R = new Float32Array(128); let e = 0, k = 0; for (let f = 0; f < N; f++) { p.process(f * 128, L, R, null, null); if (f > 700) for (const v of L) { e += v * v; k++; } } const d = 10 * Math.log10(e / k / (.09 / 3)); assert.ok(Math.abs(d) < .6, `rate ${r}: ${d.toFixed(2)} dB`); }
});

test('the sound moves to another output: the clock jumps once, one odd reading changes nothing', async () => {
  const { OutputClock } = await import('../src/audio/clock.js'); const real = performance.now; let now = 1000, shift = 0; const ctx = { state: 'running', get currentTime() { return now / 1000 + .05 - shift; }, getOutputTimestamp: () => ({ contextTime: now / 1000 - shift, performanceTime: now }) }; performance.now = () => now;
  try {
    const c = new OutputClock(ctx); c.holdSnap = true; const run = (n) => { for (let i = 0; i < n; i++) { now += 16; c.poll(now); } return (c.at(now) - (now / 1000 - shift)) * 1000; }; run(100);
    shift = .1; run(1); shift = 0; assert.ok(Math.abs(run(3)) < 1, 'one odd reading'); shift = .12; const early = run(5), after = run(8); console.log(`  120 ms of sound lost: ${early.toFixed(0)} ms off after 80 ms, ${after.toFixed(2)} ms after 210 ms`); assert.ok(Math.abs(after) < 2); shift = .125; assert.ok(Math.abs(run(3)) < 6); 
  } finally { performance.now = real; }
});
test('an output that stopped is woken, then opened anew, then left alone', async () => {
  const { Outlet } = await import('../src/audio/outlet.js'); const calls = [], said = [], ctx = { state: 'running', currentTime: 0, sinkId: 'gone', resume: async () => { calls.push('resume'); }, setSinkId: async (x) => { calls.push(x.type || x || 'default'); if (x === '') ctx.alive = true; } }, o = new Outlet(ctx, x => said.push(x.ok), { enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'default' }] }); let now = 0;
  const run = async (ms) => { for (let e = now + ms; now < e;) { now += 40; if (ctx.alive) ctx.currentTime += .04; o.tick(now); await null; await null; await null; await null; await null; } }; ctx.alive = true; await run(1000); assert.deepEqual(calls, []); ctx.alive = false; await run(4000); assert.deepEqual(calls.slice(0, 4), ['resume', 'none', 'default', 'resume']); assert.deepEqual(said, [false, true]); const n = calls.length; await run(3000); assert.equal(calls.length, n);
  ctx.alive = false; await run(80); now += 5000; ctx.alive = true; await run(200); assert.equal(calls.length, n, 'a page that slept is no broken output');
});
