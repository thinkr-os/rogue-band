import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { synth, score } from './live-synth.mjs';
import { FallbackCharter } from '../src/live/fallback-charter.js';
import { CharterHost } from '../src/live/charter-host.js';
import { MainCharter } from '../src/live/charters.js';
import { DelayLine } from '../src/live/delay-line.js';
import { AutoGain } from '../src/live/auto-gain.js';
import { LiveClock } from '../src/live/clock.js';
import { OutputClock } from '../src/audio/clock.js';
import { LiveChart, GONE } from '../src/live/live-chart.js';
import { Segmenter } from '../src/live/segmenter.js';
import { SongTracker } from '../src/live/songs.js';
import { findChirps } from '../src/live/loopback-probe.js';
import { HELP } from '../src/live/help.js';

const SR = 48000;
const run = (c, x, step = 1024) => { const o = { notes: [], beats: [], phrases: [], cues: [], energy: [], late: 0 }; for (let i = 0; i < x.length; i += step) { c.push(x.subarray(i, i + step)); const r = c.drain(), now = (i + step) / SR; for (const n of r.notes) { assert.ok(n.t <= now, 'causal'); o.late = Math.max(o.late, now - n.t); } o.notes.push(...r.notes); o.beats.push(...r.beats); o.phrases.push(...r.phrases); o.cues.push(...r.cues); o.energy.push(...r.energy.values); } return o; };

test('fallback charter: notes sit on real attacks, sorted, playable, in time for the highway', () => {
  for (const [style, bpm] of [['house', 124], ['trap', 142], ['drop', 128]]) for (const difficulty of ['beginner', 'medium', 'expert']) {
    const s = synth({ style, bpm, bars: 20 }), o = run(new FallbackCharter({ difficulty, sampleRate: SR }), s.mono), q = score(o.notes, s.onsets);
    assert.equal(q.stray, 0, `${style} ${difficulty} stray`); assert.ok(q.medianAbsMs < 6 && q.p95Ms < 25, `${style} ${difficulty} ${JSON.stringify(q)}`); assert.ok(o.late < 1.5, 'latency ' + o.late);
    const lanes = { beginner: 3, medium: 4, expert: 5 }[difficulty]; let p = null; for (const n of o.notes) { assert.ok(n.lanes > 0 && n.lanes < 1 << lanes); assert.ok(!p || n.t > p.t + .07, 'spacing'); if (p && p.dur) assert.ok(p.t + p.dur <= n.t + 1e-3, 'sustain overlap'); p = n; }
    for (let i = 1; i < o.phrases.length; i++) assert.ok(o.phrases[i].t >= o.phrases[i - 1].end); assert.ok(o.phrases.length >= 1); assert.ok(Math.abs(o.energy.length * .1 - s.duration) < 1);
  }
});
test('fallback charter: difficulty scales density, tempo and drop are found, chunk size does not matter', () => {
  const s = synth({ style: 'drop', bpm: 128, bars: 24 }), n = ['beginner', 'easy', 'medium', 'hard', 'expert'].map(difficulty => run(new FallbackCharter({ difficulty }), s.mono).notes.length);
  for (let i = 1; i < 5; i++) assert.ok(n[i] > n[i - 1], n.join()); const c = new FallbackCharter({}), a = run(c, s.mono), b = run(new FallbackCharter({}), s.mono, 777); assert.deepEqual(a.notes, b.notes); assert.ok(Math.abs(c.b.bpm - 128) < 1.5);
  const d = a.cues.find(q => q.type === 'drop'); assert.ok(d && Math.abs(d.t - (.5 + 12 * 4 * 60 / 128)) < .15, JSON.stringify(a.cues)); assert.ok(a.cues.some(q => q.type === 'break'));
});
test('fallback charter: silence and noise-free start make no notes', () => { const o = run(new FallbackCharter({}), new Float32Array(SR * 6)); assert.equal(o.notes.length, 0); });

test('charter host: a crashing main charter is replaced without losing or repeating notes', () => {
  const s = synth({ bars: 20 }), whole = run(new FallbackCharter({ difficulty: 'hard' }), s.mono).notes, h = new CharterHost({ difficulties: ['hard'], sampleRate: SR, fallback: true }), got = []; let n = 0;
  for (let i = 0; i < s.mono.length; i += 1024) { if (++n === 700) h.swap('test'); h.push(s.mono.subarray(i, i + 1024)); for (const b of h.drain()) got.push(...b.notes); }
  for (let i = 1; i < got.length; i++) assert.ok(got[i].t > got[i - 1].t); const q = score(got, s.onsets); assert.equal(q.stray, 0); assert.ok(Math.abs(got.length - whole.length) < whole.length * .15, `${got.length} vs ${whole.length}`); assert.ok(q.p95Ms < 25, JSON.stringify(q));
});

test('charter host: two players at once, difficulty change on the fly', () => {
  const s = synth({ bars: 20 }), h = new CharterHost({ difficulties: ['easy', 'expert'], sampleRate: SR, fallback: true }), got = { easy: [], expert: [], medium: [] }, beats = []; let n = 0, energy = 0, retuned = 0;
  for (let i = 0; i < s.mono.length; i += 1024) { if (++n === 900) { h.retune(['medium', 'expert']); retuned = i / SR; } h.push(s.mono.subarray(i, i + 1024)); for (const b of h.drain()) { got[b.difficulty].push(...b.notes); if (b.lead) { beats.push(...b.beats); energy += b.energy.length; } else assert.equal(b.beats, undefined); } }
  assert.ok(got.expert.length > got.easy.length * 1.8 && got.medium.length > 20); assert.ok(got.easy.at(-1).t < retuned && got.medium[0].t > retuned - 2); for (const l of [...Object.values(got).map(l => l.map(n => n.t)), beats]) for (let i = 1; i < l.length; i++) assert.ok(l[i] > l[i - 1]); assert.ok(Math.abs(energy * .1 - s.duration) < .8, 'energy keeps its place ' + energy * .1 + ' of ' + s.duration);
});

const feed = (h, chart, mono, on) => { for (let i = 0; i < mono.length; i += 2048) { on?.(i / SR); h.push(mono.subarray(i, i + 2048)); for (const b of h.drain()) chart.add(b, h.total - 4); } };
test('main charter: on the attacks, final early enough, bar lines on the one in every song', { skip: !MainCharter }, () => {
  const h = new CharterHost({ difficulties: ['hard', 'easy'], sampleRate: SR }), c = new LiveChart(['hard', 'easy']); assert.equal(h.name, 'main');
  for (const [style, bpm] of [['house', 124], ['trap', 142], ['drop', 128]]) {
    const s = synth({ style, bpm, bars: 20 }), base = h.total, n0 = c.tracks.guitar.hard.length; h.newSong(); c.newSong(base); feed(h, c, s.mono); feed(h, c, new Float32Array(3 * SR));
    const q = score(c.tracks.guitar.hard.slice(n0).map(n => ({ ...n, t: n.t - base })), s.onsets); assert.ok(q.notes > 60 && q.stray <= 1 && q.medianAbsMs < 6, `${style} ${JSON.stringify(q)}`);
    const bt = c.tempo.beats, end = base + s.duration - 3; let i = bt.findLastIndex(t => t < end); while ((i - c.tempo.firstDownbeat) & 3) i--; const x = (bt[i] - base - .5) / (60 / bpm) % 4; assert.ok(Math.min(x, 4 - x) < .15, `${style}: "one" on beat ${x.toFixed(2)}`);
  }
  assert.equal(h.name, 'main');
});
test('charter host: main charter survives a difficulty change and hands over to the fallback without a hole', { skip: !MainCharter }, () => {
  const s = synth({ bars: 24 }), c = new LiveChart(['hard']); let why = 0, stall = 0; const h = new CharterHost({ difficulties: ['hard'], sampleRate: SR, onSwitch: () => why++ });
  let did = 0; feed(h, c, s.mono, (t) => { if (t > 18 && !did) { did = 1; const a = performance.now(); h.retune(['hard']); stall = performance.now() - a; } if (t > 30 && did === 1) { did = 2; h.c[0].push = () => { throw new Error('boom'); }; } });
  const l = c.tracks.guitar.hard; assert.equal(why, 1); assert.equal(h.name, 'fallback'); let hole = 0; for (let i = 1; i < l.length; i++) { assert.ok(l[i].t > l[i - 1].t); if (l[i].t > 4) hole = Math.max(hole, l[i].t - l[i - 1].t); } assert.ok(hole < 2, 'hole ' + hole); assert.ok(score(l, s.onsets).stray <= 1); assert.ok(l.at(-1).t > s.duration - 4); assert.ok(Math.abs(c.energy.values.length * .1 - s.duration) < 1); assert.ok(stall < 1500, 'stall ' + stall); console.log('retune stall ms', stall.toFixed(0), 'largest hole', hole.toFixed(2));
});

test('delay line: exact at rate 1, same pitch and no clicks through slow motion', () => {
  const dl = new DelayLine(19), B = 128, src = (i) => .4 * Math.sin(2 * Math.PI * 220 * i / SR) + .2 * Math.sin(2 * Math.PI * 331 * i / SR), a = new Float32Array(B), l = new Float32Array(B), r = new Float32Array(B), c = new Float32Array(B), out = []; let k = 0, last = -1;
  for (let w = 0; w < SR * 9; w += B) { for (let i = 0; i < B; i++) a[i] = src(w + i); dl.write(a, a); if (w < 2 * SR) continue; if (k === 400) dl.setRate(.7, .3, SR); if (k === 1500) dl.setRate(1, .3, SR); assert.ok(dl.read(l, r, c)); assert.ok(dl.r > last); last = dl.r; out.push(...l); k++; }
  let step = 0; for (let i = 1; i < out.length; i++) step = Math.max(step, Math.abs(out[i] - out[i - 1])); assert.ok(step < .0215, 'click ' + step); assert.equal(dl.stretching, false); assert.ok(Math.abs(out.at(-1) - src(dl.r - 1)) < 1e-6);
  let z = 0; for (let i = SR * 1.5; i < SR * 3.5; i++) if (out[i] < 0 && out[i + 1] >= 0) z++; assert.ok(Math.abs(z / 2 - 220) < 2, 'pitch ' + z / 2); assert.ok((dl.w - dl.r) / SR > 2.8);
});
test('auto gain: leaves normal masters alone, lifts a turned-down app', () => {
  const a = new AutoGain(SR); for (let i = 0; i < 3000; i++) { a.measure(10 ** (-1.4 - .4 * (i % 50 < 25))); a.next(); } assert.equal(a.next(), 1);
  const b = new AutoGain(SR); for (let i = 0; i < 4000; i++) { b.measure(10 ** -5); b.next(); } assert.ok(Math.abs(20 * Math.log10(b.next()) - 33) < 3, String(20 * Math.log10(b.next())));
});

test('clock: jitter averaged, monotonic, follows pause and slow motion, right for past timestamps', () => {
  const real = performance.now.bind(performance); let now = 1000; performance.now = () => now;
  try {
    let j = 0; const ctx = { sampleRate: SR, state: 'running', get currentTime() { return now / 1000 + 5.03; }, getOutputTimestamp: () => ({ contextTime: now / 1000 + 5 + ((j++ * 7) % 5 - 2) * .0006, performanceTime: now }) }, c = new LiveClock(new OutputClock(ctx), { delay: 4, sampleRate: SR });
    assert.equal(c.now(), -4); c.anchor({ frame: (now / 1000 + 5.1) * SR, pos: -4, rate: 1 }); let p = c.now(), worst = 0; const t0 = now + 100;
    for (let i = 0; i < 600; i++) { now += 5.75; const t = c.now(); assert.ok(t >= p); p = t; if (i > 60) worst = Math.max(worst, Math.abs(t - (-4 + (now - t0) / 1000))); } assert.ok(worst < .0012, 'error ' + worst);
    const at = now, want = c.at(at); c.anchor({ frame: (now / 1000 + 5.05) * SR, pos: want + .05, rate: 0 }); now += 500; assert.ok(Math.abs(c.now() - (want + .05)) < .002); assert.ok(Math.abs(c.at(at) - want) < .002, 'past input');
    c.anchor({ frame: (now / 1000 + 5) * SR, pos: want + .05, rate: .5 }); now += 1000; assert.ok(Math.abs(c.now() - (want + .55)) < .002);
  } finally { performance.now = real; }
});

test('live chart: conforms, frees old notes without moving indices, sections contiguous', () => {
  const c = new LiveChart(['medium']), list = c.tracks.guitar.medium; let t = 0;
  for (let k = 0; k < 600; k++) { const notes = []; for (let i = 0; i < 6; i++) notes.push({ t: t + i * .5, dur: 0, lanes: 1 << i % 4, kind: 0 }); c.add({ difficulty: 'medium', lead: true, notes, beats: [0, 1, 2, 3, 4, 5].map(i => t + i * .5), energy: Array(30).fill(k % 40 < 20 ? .9 : .4), phrases: k % 6 ? [] : [{ t: t - .01, end: t + 2 }], cues: k % 50 === 25 ? [{ t: t + 1, type: 'drop', strength: 1 }] : [], upTo: t + 3, bpm: 120 }, t - 3); t += 3; c.trim(t - 4); }
  assert.equal(list.length, 3600); assert.equal(c.tracks.guitar.medium, list); assert.ok(list.filter(n => n !== GONE).length < 90); for (let i = 1; i < list.length; i++) assert.ok(list[i].t >= list[i - 1].t); assert.equal(c.duration, 1800); assert.equal(c.energy.values.length, 18000);
  for (let i = 1; i < c.sections.length; i++) assert.ok(Math.abs(c.sections[i].t - c.sections[i - 1].end) < 1e-6 && c.sections[i].t > c.sections[i - 1].t); assert.ok(c.sections.length > 20 && c.sections.some(s => s.kind === 'drop') && c.sections.some(s => s.kind === 'chorus'));
  assert.equal(c.add({ difficulty: 'medium', notes: [{ t: 5, dur: 0, lanes: 1, kind: 0 }] }, 100).late, 1);
});

test('segmenter: long silence is a new song, a dramatic stop is not', () => {
  const a = synth({ bars: 16, bpm: 124, seed: 3 }).mono, b = synth({ bars: 16, bpm: 95, seed: 11, style: 'trap' }).mono, feed = (parts) => { const s = new Segmenter(SR), ev = []; let t = 0; for (const p of parts) for (let i = 0; i < p.length; i += 1024) { const x = p.subarray(i, i + 1024); ev.push(...s.push(x)); if (Math.floor(t * 2) !== Math.floor((t += x.length / SR) * 2)) s.beats([t - 1]); } return ev; };
  const cut = (x, f, t) => x.subarray(f * SR, t * SR), hush = (s) => new Float32Array(s * SR);
  const e1 = feed([a, hush(3), b]); assert.deepEqual(e1.map(e => e.type), ['gap', 'song'], JSON.stringify(e1)); assert.ok(Math.abs(e1[1].t - (a.length / SR + 3 + .5)) < .1);
  const e2 = feed([cut(a, .5, 24), hush(1), cut(a, 8.24, 31)]); assert.equal(e2.length, 0, JSON.stringify(e2));
});
test('song tracker: mini results come from the difference between snapshots', () => {
  const out = [], tr = new SongTracker((k, e) => out.push(e)), st = { score: 0, hits: 0, misses: 0, perfects: 0, streak: 0 }; tr.attach({ state: st }); tr.event({ type: 'gap', t: 60 }); tr.event({ type: 'song', t: 63, end: 60, reason: 'silence' });
  for (let t = -4; t < 120; t += .1) { if (t > 1 && t < 60 && Math.random() < .3) { st.hits++; st.score += 50; st.streak++; } if (t >= 63 && t < 119 && Math.random() < .1) { st.misses++; st.streak = 0; } tr.tick(t, (x) => Math.max(0, Math.floor(x))); }
  assert.deepEqual(out.map(e => e.phase + e.index), ['start1', 'end1', 'start2']); const r = out[1]; assert.equal(r.percent, 100); assert.equal(r.misses, 0); assert.equal(r.hits * 50, r.score); assert.equal(r.bestStreak, r.hits); assert.ok(r.fullCombo && Math.abs(r.duration - 60) < .2);
  const l = tr.stop(120, (x) => Math.floor(x)); assert.equal(l.length, 2); assert.equal(l[1].hits, 0); assert.equal(l[1].stars, 1);
});

test('loopback probe: finds its own chirps under loud music, ignores music alone', () => {
  const n = Math.round(.09 * SR), chirp = new Float32Array(n), gap = Math.round(.41 * SR); for (let i = 0; i < n; i++) { const t = i / SR; chirp[i] = Math.sin(2 * Math.PI * (700 * t + 3200 * t * t / .18)) * Math.sin(Math.PI * i / n) ** .5 * .07; }
  let falses = 0; for (let k = 0; k < 6; k++) { const m = synth({ bars: 4, seed: k + 1, style: k % 2 ? 'trap' : 'house', bpm: 90 + k * 13 }).mono, rec = m.slice(SR * (1 + k * .3), SR * (1 + k * .3) + Math.round(1.1 * SR)), clean = findChirps({ rec, chirp, gap, sampleRate: SR }); if (clean.heard) falses++; const d = Math.round(.043 * SR); for (let i = 0; i < n; i++) { rec[i + d] += chirp[i] * .8; rec[i + d + gap] += chirp[i] * .8; } const r = findChirps({ rec, chirp, gap, sampleRate: SR }); assert.ok(r.heard, JSON.stringify(r)); assert.ok(Math.abs(r.delay - .043) < .001); }
  assert.equal(falses, 0); assert.equal(findChirps({ rec: new Float32Array(Math.round(1.1 * SR)), chirp, gap, sampleRate: SR }).heard, false);
});
test('help: every code used in the sources has a text', () => { const src = fs.readdirSync('src/live').map(f => fs.readFileSync('src/live/' + f, 'utf8')).join('\n'); for (const m of src.matchAll(/(?:#say|LiveError|explain)\('([a-z-]+)'/g)) assert.ok(HELP[m[1]], m[1]); for (const h of Object.values(HELP)) assert.ok(h.title && h.message && !/—/.test(h.title + h.message + h.steps.join())); });
