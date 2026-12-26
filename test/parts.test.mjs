// Notes of the instruments → charts (src/analysis/parts). Run: node --test test/parts.test.mjs
// The charts are written here from true notes with the slips ears make; how well the ears hear is measured by test/parts/bench.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from './parts/lib.mjs';
import { ANALYSER, audible, chartFromHeard, chartFromStemsCore, gainOf, piece } from '../src/analysis/parts/core.js';
import { cutNeck } from '../src/analysis/parts/frets.js';
import { NF, NP, NoteFront, gather } from '../src/analysis/parts/front.js';
import { MODEL } from '../src/analysis/parts/model.js';
import { NoteNet } from '../src/analysis/parts/net.js';
import { halves, join, pack } from '../src/analysis/parts/share.js';
import { PartEars } from '../src/analysis/parts/transcribe.js';

const DF = ['beginner', 'easy', 'medium', 'hard', 'expert'], LANES = { beginner: 3, easy: 3, medium: 4, hard: 5, expert: 5 }, GAP = { beginner: .7, easy: .4, medium: .235, hard: .135, expert: .055 };
const popc = (m) => { let c = 0; for (; m; m &= m - 1) c++; return c; }, low = (m) => m ? 31 - Math.clz32(m & -m) : -1, SLIPS = { miss: .1, extra: .1, wrong: .05, jitter: .008 };
const hear = (s, slips = {}, only = ['guitar', 'keys', 'other', 'bass']) => Object.fromEntries(only.filter(k => s.truth[k]).map(k => [k, L.heardFrom(s.truth[k], { duration: s.duration, ...slips })]));
const songs = new Map(), song = (id) => { if (!songs.has(id)) songs.set(id, L.score(id)); return songs.get(id); };

/** Everything a consumer may rely on, and nothing a hand cannot do. */
function playable(c, base) {
  assert.equal(c.version, base.version); assert.equal(c.analyser, ANALYSER); assert.equal(c.duration, base.duration); for (const k of ['tempo', 'sections', 'cues', 'energy']) assert.equal(c[k], base[k]); assert.equal(c.tracks.drums, base.tracks.drums); assert.equal(c.tracks.vocals, base.tracks.vocals);
  JSON.stringify(c, (k, v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), k); return v; });
  for (const tr of ['guitar', 'bass']) {
    const F = c.parts[tr].from; assert.equal(F[0].t, 0); assert.ok(Math.abs(F.at(-1).end - c.duration) < .01); assert.ok(c.parts[tr].conf >= 0 && c.parts[tr].conf <= 1); F.forEach((f, i) => { assert.ok(f.end > f.t); assert.ok(['guitar', 'keys', 'other', 'bass', 'mix'].includes(f.source)); if (i) { assert.equal(f.t, F[i - 1].end); assert.notEqual(f.source, F[i - 1].source); } });
    for (const d of DF) c.tracks[tr][d].forEach((n, i, N) => {
      const at = `${tr} ${d} ${n.t}`; assert.ok(n.t >= 0 && n.t + n.dur <= c.duration + .05, at); assert.ok(n.lanes >= 0 && n.lanes < 1 << LANES[d], at + ' lanes ' + n.lanes); assert.ok(popc(n.lanes) <= (d === 'expert' ? 3 : 2), at); assert.ok(n.kind >= 0 && n.kind <= 3 && n.dur >= 0, at); assert.ok(typeof n.src === 'string' && Number.isInteger(n.midi), at);
      const p = N[i - 1]; if (!p) return; const g = n.t - p.t; assert.ok(p.t + p.dur <= n.t + 1e-3, at + ' sustain runs into the next note'); if (n.src !== 'mix' && p.src !== 'mix') assert.ok(g >= GAP[d], `${at} only ${g.toFixed(3)} s after the last note`);
      if (n.kind === 1 || n.kind === 2) { assert.ok(popc(n.lanes) === 1 && !(n.lanes & p.lanes), at + ' slurred onto the same fret'); assert.ok(d !== 'beginner' && d !== 'easy', at); }
      if (g < .13 && n.kind !== 3 && n.lanes && p.lanes && n.src !== 'mix' && p.src !== 'mix') assert.ok(popc(n.lanes) < 2 || popc(p.lanes) < 2 || n.lanes === p.lanes, at + ' two different chords too fast');
    });
  }
  c.phrases.forEach((p, i) => { assert.ok(p.end > p.t && p.end <= c.duration + .01); if (i) assert.ok(p.t >= c.phrases[i - 1].end); for (const n of c.tracks.guitar.expert) assert.ok(!(n.t < p.end - 1e-3 && n.t + n.dur > p.end + .03 && n.t >= p.t), 'a phrase ends inside a note'); });
}

test('every demo song, heard well and heard badly, gives a chart that can be played', () => {
  for (const id of L.DEMOS) for (const slips of [{}, SLIPS, { miss: .4, extra: .5, wrong: .2, jitter: .02 }]) { const s = song(id); playable(chartFromHeard({ heard: hear(s, slips), base: s.chart }), s.chart); }
});

test('what is heard is what is charted: Expert keeps the part, every level sits on real notes', (t) => {
  for (const id of L.DEMOS) {
    const s = song(id), g = L.grade(chartFromHeard({ heard: hear(s, { jitter: .006 }), base: s.chart }), s.truth), b = L.grade(chartFromHeard({ heard: hear(s, SLIPS), base: s.chart }), s.truth);
    t.diagnostic(`${id} expert recall ${(g.expert.recall * 100).toFixed(1)}%, with slips ${(b.expert.recall * 100).toFixed(1)}%, precision with slips ${(b.expert.precision * 100).toFixed(1)}%`);
    assert.ok(g.expert.recall > .9, id); for (const d of DF) { assert.ok(g[d].precision > .985, `${id} ${d} ${g[d].precision}`); assert.ok(g[d].off < 6); assert.ok(b[d].precision > .88, `${id} ${d} ${b[d].precision}`); }
  }
});

test('density grows with the difficulty and Medium stays where the player likes it', () => {
  for (const id of L.DEMOS) { const s = song(id), c = chartFromHeard({ heard: hear(s), base: s.chart }), r = DF.map(d => c.tracks.guitar[d].length / s.duration); for (let i = 1; i < 5; i++) assert.ok(r[i] >= r[i - 1], `${id} ${r}`); assert.ok(r[2] > 1.3 && r[2] < 3, `${id} medium ${r[2]}`); assert.ok(r[0] < 1.05, `${id} beginner ${r[0]}`); }
});

/** A made-up song: bars of eighths, some bars twice. */
function riff(bars, { bpm = 120, start = 1 } = {}) {
  const beat = 60 / bpm, beats = Array.from({ length: bars.length * 4 + 1 }, (_, i) => start + i * beat), duration = beats.at(-1) + 1, notes = []; bars.forEach((b, i) => b.forEach((ps, k) => { if (ps) notes.push({ t: beats[i * 4] + k * beat / 2, dur: beat / 2 * .9, midi: [ps].flat() }); }));
  const none = Object.fromEntries(DF.map(d => [d, []])), base = { version: 1, songId: 'riff', duration, tempo: { bpm, beats, firstDownbeat: 0, beatsPerBar: 4 }, sections: [{ t: 0, end: duration, kind: 'verse', name: 'Verse', energy: .8 }], cues: [], energy: { hop: 1, values: Array(Math.ceil(duration)).fill(.8) }, phrases: [], rating: {}, tracks: { guitar: none, bass: none, drums: none, vocals: none } }; return { notes, base, beats, duration };
}
const barOf = (c, r, i, d = 'expert') => c.tracks.guitar[d].filter(n => n.t >= r.beats[i * 4] - .02 && n.t < r.beats[i * 4 + 4] - .02).map(n => `${Math.round((n.t - r.beats[i * 4]) * 100)}:${n.lanes}:${n.kind}`).join(' ');
const A = [40, 47, 50, 52, 55, 52, 50, 47], B = [45, 52, 55, 57, 60, 57, 55, 52], C = [[40, 47], 40, 40, [43, 50], 40, 40, [45, 52], [43, 50]];

test('the same riff is charted the same every time, on every difficulty, even when the ears slipped', () => {
  const r = riff([A, A, B, A, C, C, A, A, B, A, C, C]), heard = (s) => ({ guitar: L.heardFrom(r.notes, { miss: s, jitter: .006, seed: 7 }) }), c = chartFromHeard({ heard: heard(0), base: r.base });
  for (const d of DF) { for (const [a, b] of [[0, 1], [0, 3], [0, 6], [0, 7], [0, 9], [2, 8], [4, 5], [4, 10], [4, 11]]) assert.equal(barOf(c, r, a, d), barOf(c, r, b, d), `${d} bars ${a} and ${b}`); }
  const w = chartFromHeard({ heard: heard(.08), base: r.base }), lanes = (i) => new Map(barOf(w, r, i).split(' ').filter(Boolean).map(x => x.split(':').slice(0, 2))); for (const [a, b] of [[0, 1], [0, 3], [2, 8], [4, 5]]) { const x = lanes(a), y = lanes(b); let same = 0, n = 0; for (const [k, v] of x) if (y.has(k)) { n++; if (y.get(k) === v) same++; } assert.ok(same / n > .85, `bars ${a}/${b}: ${same}/${n}`); }
});

test('up is up, wide jumps are wider than steps, chords stay chords', () => {
  const r = riff([A, B, A, B, [40, 64, 40, 64, 41, 43, 45, 47], C]), c = chartFromHeard({ heard: { guitar: L.heardFrom(r.notes) }, base: r.base }), N = c.tracks.guitar.expert, P = L.strikes(r.notes); let good = 0, n = 0, wrong = 0;
  for (let i = 1; i < N.length; i++) { const a = P.find(x => Math.abs(x.t - N[i - 1].t) < .03), b = P.find(x => Math.abs(x.t - N[i].t) < .03); if (!a || !b || !N[i].lanes || !N[i - 1].lanes || a.midi[0] === b.midi[0]) continue; n++; const up = Math.sign(b.midi[0] - a.midi[0]), move = Math.sign(low(N[i].lanes) - low(N[i - 1].lanes)); if (move === up) good++; else if (move === -up) wrong++; }
  assert.ok(good / n > .8, `${good} of ${n} steps go the right way`); assert.ok(wrong <= 1, `${wrong} go the wrong way`); const j = N.filter(x => x.t > r.beats[16] - .02 && x.t < r.beats[18] - .02); assert.ok(low(j[1].lanes) - Math.max(0, low(j[0].lanes)) >= 2, 'two octaves are a wide jump');
  for (const x of N) { const p = P.find(q => Math.abs(q.t - x.t) < .03); assert.equal(popc(x.lanes) > 1, p.midi.length > 1, `chord at ${x.t}`); }
});

test('a line over chords is charted whole, also where its notes fall together with a chord just beneath them', () => {
  const X = [45, 52, 57, 64], line = [72, 76, 74, 71, 69, 71, 72, 69], bar = line.map((p, k) => k % 2 ? p : [...X, p]), r = riff([A, A, bar, bar, bar, bar, A, A]), c = chartFromHeard({ heard: { guitar: L.heardFrom(r.notes, { seed: 5 }) }, base: r.base }), N = c.tracks.guitar.expert, all = r.notes.filter(n => n.t > r.beats[8] - .02 && n.t < r.beats[24] - .02);
  const got = all.filter(n => N.some(x => Math.abs(x.t - n.t) < .03)).length; assert.ok(got >= all.length - 1, `${got} of ${all.length} notes of the line`);
});

test('hammer-ons where the player slurs, a roll where he trembles, sustains where notes ring', () => {
  const r = riff([A, A, A, A]), heard = L.heardFrom(r.notes); heard.forEach((e, i) => { e.slur = i % 8 === 2 || i % 8 === 3 ? .9 : .02; }); const c = chartFromHeard({ heard: { guitar: heard }, base: r.base }); const N = c.tracks.guitar.expert; for (const n of N) { const i = heard.findIndex(e => Math.abs(e.t - n.t) < .03); assert.equal(n.kind, heard[i].slur > .5 ? 1 : 0, `note ${i}`); }
  const q = riff([A, [], A, A]), t0 = q.beats[4]; for (let k = 0; k < 16; k++) q.notes.push({ t: t0 + k * .07, dur: .06, midi: [52] }); q.notes.push({ t: t0 + 1.4, dur: .55, midi: [47] }); const x = chartFromHeard({ heard: { guitar: L.heardFrom(q.notes, { miss: .05, seed: 3 }) }, base: q.base }).tracks.guitar.expert.filter(n => n.t > t0 - .02 && n.t < q.beats[8] - .02); assert.equal(x[0].kind, 3); assert.ok(Math.abs(x[0].dur - 1.08) < .16, `roll of ${x[0].dur}`); assert.equal(x.length, 2); assert.ok(x[1].dur > .3 && x[1].dur < .56, `sustain of ${x[1].dur}`);
});

test('the guitar leads, keys and bass step in between, hands change only at section borders or after four bars', () => {
  const s = song(L.DEMOS[1]), c = chartFromHeard({ heard: hear(s), base: s.chart }), F = c.parts.guitar.from; assert.ok(F.some(f => f.source === 'guitar') && F.some(f => f.source === 'keys')); for (const f of F.slice(1)) assert.ok(s.chart.sections.some(q => Math.abs(q.t - f.t) < .3), `change at ${f.t}`);
  for (const n of c.tracks.guitar.expert) { const f = F.find(q => n.t >= q.t - .05 && n.t < q.end); assert.ok(n.src === f.source || !f || ['keys', 'bass', 'other', 'mix'].includes(n.src)); }
});

test('rap with an 808 and nothing else is still a full part', () => {
  const s = song(L.DEMOS[1]), c = chartFromHeard({ heard: hear(s, {}, ['bass']), base: s.chart }), bass = c.tracks.guitar.medium.filter(n => n.src === 'bass').length, r = c.tracks.guitar.medium.length / s.duration; playable(c, s.chart); assert.ok(r > 1.5, `medium ${r}/s`); assert.ok(bass / c.tracks.guitar.medium.length > .5); const own = chartFromHeard({ heard: hear(s), base: s.chart }); assert.equal(own.parts.guitar.from.some(f => f.source === 'bass'), false);
});

test('nothing heard, no stems, silence: the chart of the mix, marked as such', () => {
  const s = song(L.DEMOS[0]); for (const heard of [{}, { guitar: [] }]) { const c = chartFromHeard({ heard, base: s.chart }); assert.equal(c.tracks, s.chart.tracks); assert.deepEqual(c.parts.guitar.from, [{ t: 0, end: s.chart.duration, source: 'mix' }]); assert.equal(c.analyser, ANALYSER); }
  const none = { songId: 'x', sampleRate: 44100, duration: 1, parts: Object.fromEntries(L.PARTS.map(k => [k, null])) }; assert.deepEqual(audible(none), []); assert.equal(chartFromStemsCore({ stems: none, base: s.chart }).tracks, s.chart.tracks);
});

test('a bar cut into frets: monotone, five lanes used, stable between bars that share notes', () => {
  const b = (g, ps, i) => ({ g, t0: i * 2, notes: ps.map((p, k) => ({ p, ch: false, dt: k * .25 })) }), m = cutNeck([b(0, A, 0), b(1, B, 1), b(0, A, 2), b(2, [50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69], 3)], 5); for (const g of [0, 1, 2]) { let l = -1; for (let p = 30; p < 90; p++) { const x = m.get(g).lane(p); assert.ok(x >= l && x < 5); l = x; } } assert.equal(new Set([50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69].map(p => m.get(2).lane(p))).size, 5); assert.equal(m.get(0).lane(52), m.get(0).lane(52));
});

// ---------------------------------------------------------------- the ears themselves
const tone = (sr, sec) => Float32Array.from({ length: Math.round(sr * sec) }, (_, i) => { const t = i / sr; let v = 0; for (const [at, f] of [[.2, 110], [.7, 146.83], [1.2, 196], [1.7, 329.63]]) if (t > at) for (let h = 1; h < 7; h++) v += Math.sin(2 * Math.PI * f * h * (t - at)) * Math.exp(-(t - at) * (2 + h)) / h; return v * .2 + .05 * Math.sin(2 * Math.PI * 55 * t); });
const features = (x, sr) => { const F = []; const f = new NoteFront({ sampleRate: sr, gain: 1, onFrame: (v) => F.push(v.slice()) }); for (let i = 0; i < x.length; i += 5000) f.push(x.subarray(i, i + 5000)); f.finish(x.length / sr); return F; };

test('SIMD and plain JavaScript hear the same, whatever the size of the pieces', () => {
  const x = tone(24000, 2.4), F = features(x, 24000), run = (plain) => { const o = []; const n = new NoteNet(MODEL, (on, snd, h) => o.push(...on, ...snd, ...h), { plain }); assert.equal(n.simd, !plain); for (const f of F) n.push(f, f); n.flush(); return o; }, a = run(false), b = run(true); assert.equal(a.length, F.length * (2 * NP + 3)); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); assert.ok(m < 1e-4, `off by ${m}`);
  const one = []; const f = new NoteFront({ sampleRate: 24000, gain: 1, onFrame: (v) => one.push(v.slice()) }); f.push(x); f.finish(x.length / 24000); assert.equal(one.length, F.length); for (let i = 0; i < one.length; i++) for (let k = 0; k < one[i].length; k += 7) assert.ok(Math.abs(one[i][k] - F[i][k]) < 1e-5);
});

test('front end and network give what PyTorch gave when the ears were trained', () => {
  const g = JSON.parse(fs.readFileSync(new URL('./parts/golden.json', import.meta.url))), x = tone(g.sr, g.sec), F = features(x, g.sr), row = new Float32Array(NF * NP); let m = 0; for (const [t, k, p, v] of g.x) { gather(F[t], F[t], row, 0, NP); m = Math.max(m, Math.abs(row[k * NP + p] - v)); } assert.ok(m < .004, `features off by ${m}`);
  const out = []; const n = new NoteNet(MODEL, (on, snd, h) => out.push([on.slice(), snd.slice(), h.slice()])); for (const f of F) n.push(f, f); n.flush(); let q = 0; for (const [t, w, p, v] of g.y) q = Math.max(q, Math.abs(out[t][w][p] - v)); assert.ok(q < .02, `network off by ${q}`);
});

test('real sound in, right notes out: four plucked notes next to a drum loop', () => {
  const sr = 44100, sec = 9, n = sr * sec, r = riff([A.map((p, i) => i % 2 ? 0 : p + 5), A.map((p, i) => i % 2 ? 0 : p + 5), A.map((p, i) => i % 2 ? 0 : p + 5), A.map((p, i) => i % 2 ? 0 : p + 5)]), g = new Float32Array(n), d = new Float32Array(n); let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 1073741824 - 1;
  for (const x of r.notes) { const f = 440 * 2 ** ((x.midi[0] - 69) / 12), a = Math.round(x.t * sr); for (let i = 0; i < x.dur * 1.8 * sr && a + i < n; i++) { const t = i / sr; let v = 0; for (let h = 1; h < 12; h++) v += Math.sin(2 * Math.PI * f * h * t) * Math.exp(-t * (2 + h * 1.2)) / h * Math.sin(h * 1.1); g[a + i] += v * .22 * Math.min(1, i / 60); } } r.beats.forEach((t, k) => { const a = Math.round(t * sr); for (let i = 0; i < 6000 && a + i < n; i++) d[a + i] += k % 2 ? rnd() * .3 * Math.exp(-i / 1500) : Math.sin(2 * Math.PI * (50 * i / sr + 3 * (1 - Math.exp(-i / 900)))) * .6 * Math.exp(-i / 2500); });
  const base = { ...r.base, duration: sec }, stems = { songId: 'riff', sampleRate: sr, duration: sec, parts: { guitar: { channels: [g], level: .1, present: 1 }, drums: { channels: [d], level: .1, present: 1 }, bass: null, vocals: null, keys: null, other: null } }, seen = {}, c = chartFromStemsCore({ stems, base }, { debug: seen }), G = L.grade(c, { guitar: r.notes });
  assert.equal(c.parts.guitar.from[0].source, 'guitar'); assert.ok(G.expert.recall > .9, `recall ${G.expert.recall}`); assert.ok(G.expert.precision > .9, `precision ${G.expert.precision}`); assert.ok(G.expert.off < 8, `${G.expert.off} ms off`); let right = 0; for (const x of r.notes) if (seen.heard.guitar.some(e => Math.abs(e.t - x.t) < .04 && e.ps.includes(x.midi[0]))) right++; assert.ok(right / r.notes.length > .85, `${right}/${r.notes.length} pitches`);
});

test('two workers with half the instruments each write the same chart as one with all of them', () => {
  const sr = 24000, x = tone(sr, 2.4), sec = 12, n = sr * sec, lay = (k) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const j = (i + k * 9000) % n; o[i] = Math.floor(j / x.length) % 3 === k % 3 ? 0 : x[j % x.length] * (.5 + k * .1); } return { channels: [o], level: .1, present: 1 }; }, r = riff([A, A, A, A, A]);
  const stems = { songId: 'riff', sampleRate: sr, duration: sec, parts: { guitar: lay(0), bass: lay(1), keys: lay(2), other: lay(3), drums: null, vocals: null } }, base = { ...r.base, duration: sec }, names = audible(stems), gain = gainOf(stems), one = chartFromStemsCore({ stems, base }); assert.equal(names.length, 4); assert.equal(new Set(halves(names).flat()).size, 4); assert.deepEqual(halves(['guitar']), [['guitar']]);
  const packs = halves(names).map(l => { const e = new PartEars({ sampleRate: sr, gain, seconds: sec, names: l, model: MODEL }), S = sr * 1.5; for (let i = 0; i < n; i += S) { const p = piece(stems, l, i, Math.min(n, i + S)); e.push(p.mix, p.stems); } const p = pack(e, e.finish()); return structuredClone(p.pack, { transfer: p.transfer }); });
  const { heard, ears } = join(packs.reverse(), names), two = chartFromHeard({ heard, base, ears }); assert.ok(one.tracks.guitar.expert.length > 8, `${one.tracks.guitar.expert.length} notes`); assert.deepEqual(two.tracks, one.tracks); assert.deepEqual(two.parts, one.parts); assert.deepEqual(two.phrases, one.phrases);
});
