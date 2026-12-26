// node --test test/drums-chart.test.mjs : the drum charter without a browser. Songs with known scores, songs without drums, imported files, live.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { demos, DIFFS, stats } from './drums-chart.lib.mjs';
import { checkPlayable, drumsFromHits, LIMITS, rateDrums } from '../src/drums/chart/core.js'; import { stick } from '../src/drums/chart/hands.js'; import { barsOf, foldRolls, listen } from '../src/drums/chart/listen.js'; import { vote } from '../src/drums/chart/loops.js'; import { castParts } from '../src/drums/chart/arrange.js';
import { DrumFront, BANDS } from '../src/drums/chart/front.js'; import { DrumNet } from '../src/drums/chart/net.js'; import MODEL from '../src/drums/chart/weights.js'; import { DrumEars, hearDrums } from '../src/drums/chart/ears.js';
import { drumsFromAudio } from '../src/drums/chart/audio.js'; import { drumsFromFile, readDotDrums, readMidiDrums } from '../src/drums/chart/imported.js'; import { StreamingDrums } from '../src/drums/chart/streaming.js'; import { DRUM_PADS } from '../src/drums/lanes.js';
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o) && !ArrayBuffer.isView(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; }, lane = (n) => 31 - Math.clz32(n.lanes);
const ALL = demos(), charts = ALL.map(D => drumsFromHits(freeze(D.chart), D.hits, { source: 'score' }));
const near = (l, t, tol) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m].t < t) a = m + 1; else b = m; } return (l[a] && l[a].t - t <= tol) || (l[a - 1] && t - l[a - 1].t <= tol); };
/** Rules every drum track keeps, whatever it was made from. */
function lawful(tracks, duration, name) {
  for (const d of DIFFS) {
    const l = tracks[d]; assert.ok(Array.isArray(l), `${name} ${d} exists`); let p = null; const seen = new Set();
    for (const n of l) { assert.ok(n.t >= 0 && n.t < duration, `${name} ${d} inside the song`); assert.ok(!p || n.t >= p.t, `${name} ${d} sorted`); assert.equal(n.lanes & (n.lanes - 1), 0, 'one bit'); assert.ok(n.lanes > 0 && n.dur === 0 && n.kind === 0 && n.vel >= 0 && n.vel <= 1, 'shape'); assert.ok(DRUM_PADS[d].includes(lane(n)), `${name} ${d} pad ${lane(n)}`); const k = n.t + ':' + n.lanes; assert.ok(!seen.has(k), 'no doubles'); seen.add(k); p = n; }
    const { bad } = checkPlayable(l, d); assert.deepEqual(bad.slice(0, 3), [], `${name} ${d} can be played`);
  }
}

test('sticking: finds a way, gives up the least important note, knows one foot', () => {
  const L = LIMITS.expert, run = (dt, n, lanes = [1]) => stick(Array.from({ length: n }, (_, i) => ({ t: i * dt, notes: [{ lane: lanes[i % lanes.length], imp: 1 }] })), L).hands.flatMap(h => [...h]);
  assert.ok(run(.1, 32).every(h => h >= 0), 'sixteenths at 150 with two hands'); const f = run(.05, 40); assert.ok(f.some(h => h < 0) && f.filter(h => h >= 0).length > 18, 'too fast: some give way'); const r = run(.1, 32); for (let i = 2; i < 32; i++) assert.notEqual(r[i], r[i - 1], 'hands alternate');
  const three = stick([{ t: 1, notes: [{ lane: 1, imp: 1 }, { lane: 0, imp: 60 }, { lane: 3, imp: 9 }] }], L).hands[0]; assert.equal(three[0], -1, 'the hat gives way'); assert.ok(three[1] >= 0 && three[2] >= 0);
  assert.equal(checkPlayable([{ t: 1, lanes: 32 }, { t: 1.1, lanes: 32 }], 'expert').bad[0].why, 'kick'); assert.equal(checkPlayable([{ t: 1, lanes: 1 }, { t: 1, lanes: 2 }], 'easy').bad[0].why, 'chord');
});
test('rolls become an accent and a landing', () => { const h = Array.from({ length: 9 }, (_, i) => ({ t: 1 + i * .06, c: 3, p: 1, v: .5 })), { hits, rolls } = foldRolls([...h, { t: 2, c: 0, p: 1, v: 1 }]); assert.equal(rolls.length, 1); assert.deepEqual(hits.map(x => +x.t.toFixed(2)), [1, 1.48, 2]); assert.equal(foldRolls(Array.from({ length: 9 }, (_, i) => ({ t: 1 + i * .11, c: 3, p: 1, v: .5 }))).hits.length, 9); });

test('demo songs: lawful, a ladder of five, the source is not touched', () => {
  ALL.forEach((D, i) => { const c = charts[i], s = stats(c); lawful(c.tracks.drums, c.duration, D.title); assert.ok(!D.chart.tracks.drums || c.tracks.drums !== D.chart.tracks.drums); assert.equal(c.tracks.guitar, D.chart.tracks.guitar); for (let k = 1; k < 5; k++) { const a = s[DIFFS[k - 1]], b = s[DIFFS[k]]; assert.ok(b.n > a.n, `${D.title}: ${DIFFS[k]} has more notes`); assert.ok(b.rate > a.rate, `${D.title}: ${DIFFS[k]} is harder`); } assert.ok(s.beginner.nps < 1.7 && s.expert.nps > 4.5, JSON.stringify(s)); });
});
test('demo songs: the backbeat is never dropped, not even for beginners', () => {
  ALL.forEach((D, i) => { const bars = barsOf(D.chart.tempo, D.chart.duration), loud = D.hits.filter(h => (h.c === 1 || h.c === 2) && h.v > .6); for (const d of DIFFS) { const sn = charts[i].tracks.drums[d].filter(n => n.lanes === 1); let want = 0, got = 0; for (const b of bars) { if (b.n !== 4) continue; const len = (b.t1 - b.t0) / 4; const back = [1, 3].map(k => b.t0 + k * len).filter(t => loud.some(h => Math.abs(h.t - t) < .03)); if (back.length < 2 || loud.filter(h => h.t > b.t0 - .03 && h.t < b.t1 - .03).length > 3) continue; for (const t of back) { want++; if (near(sn, t, .035)) got++; } } assert.ok(want < 8 || got / want > .97, `${D.title} ${d}: ${got} of ${want}`); } });
});
test('demo songs: bars that sound the same are charted the same', () => {
  ALL.forEach((D, i) => { const bars = barsOf(D.chart.tempo, D.chart.duration), key = (l, b, f) => l.filter(x => x.t > b.t0 - .03 && x.t < b.t1 - .03).map(f).join(' '); for (const d of ['easy', 'expert']) { const m = new Map(); bars.forEach((b) => { const src = key(D.hits.filter(h => h.v > .3), b, h => h.c + '@' + Math.round((h.t - b.t0) / (b.t1 - b.t0) * 48)); if (src.length > 30) (m.get(src) || m.set(src, []).get(src)).push(key(charts[i].tracks.drums[d], b, n => n.lanes + '@' + Math.round((n.t - b.t0) / (b.t1 - b.t0) * 48))); }); let same = 0, all = 0; for (const l of m.values()) if (l.length > 2) { const c = {}; for (const x of l) c[x] = (c[x] || 0) + 1; same += Math.max(...Object.values(c)); all += l.length; } assert.ok(all < 8 || same / all > .7, `${D.title} ${d}: ${same} of ${all}`); } });
});

test('front end: the same picture as the training code', () => {
  const ref = JSON.parse(fs.readFileSync(new URL('./drums-chart.fixture.json', import.meta.url))), n = ref.rate * 2, x = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / ref.rate, u = t % .25; x[i] = .3 * Math.sin(2 * Math.PI * 220 * t) + .5 * Math.sin(2 * Math.PI * 55 * u) * Math.exp(-u * 12) + .2 * Math.sin(2 * Math.PI * 6100 * t) * Math.exp(-((t % .125) * 60)); }
  const out = []; const f = new DrumFront({ sampleRate: ref.rate, onFrame: (v) => out.push(Float32Array.from(v)) }); for (let i = 0; i < n; i += 777) f.push(x, null, i, Math.min(n, i + 777)); f.finish(); assert.ok(out.length >= 200); for (const [k, row] of Object.entries(ref.frames)) row.forEach((v, b) => assert.ok(Math.abs(out[k][b] - v) < .012, `frame ${k} band ${b}: ${out[k][b]} ${v}`));
});
test('network: the plain loops, the SIMD loops and PyTorch agree; pieces do not matter', () => {
  const ref = JSON.parse(fs.readFileSync(new URL('./drums-chart.fixture.json', import.meta.url))).net, T = 200, x = new Float32Array(T * BANDS); for (let i = 0; i < x.length; i++) x[i] = 1.2 + Math.sin(i * .37) * .8 + ((i % 1117) < 56 ? 1 : 0); const S = MODEL.cfg.out;
  const run = (plain, step) => { const o = new Float32Array(T * S), net = new DrumNet(MODEL, { plain, onFrames: (h, s, n, a) => { for (let r = 0; r < n; r++) for (let j = 0; j < S; j++) o[(a + r) * S + j] = h[r * s + j]; } }); for (let i = 0; i < T; i += step) net.push(x.subarray(i * BANDS, Math.min(T, i + step) * BANDS)); net.finish(); return o; };
  const a = run(false, 200); for (const [p, s] of [[true, 200], [false, 7], [true, 31]]) { const b = run(p, s); let e = 0; for (let i = 0; i < a.length; i++) e = Math.max(e, Math.abs(a[i] - b[i])); assert.ok(e < 1e-3, `plain ${p} step ${s}: ${e}`); }
  for (const [k, row] of Object.entries(ref)) row.forEach((v, j) => assert.ok(Math.abs(a[k * S + j] - v) < .02, `frame ${k} output ${j}: ${a[k * S + j]} torch ${v}`));
});

/** A beat out of plain synthesis, for checks that need audio but no taste. */
function beat({ bpm = 100, bars = 12, rate = 32000, drums = true }) {
  const s16 = 60 / bpm / 4, n = Math.ceil(bars * 16 * s16 * rate) + rate, x = new Float32Array(n), hits = []; let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 1073741823.5 - 1;
  const add = (t, f) => { for (let i = Math.round(t * rate), k = 0; k < rate * .5 && i < n; i++, k++) x[i] += f(k / rate); };
  for (let i = 0; i < bars * 16; i++) { const t = i * s16; if (drums) { if (i % 16 === 0 || i % 16 === 10) { hits.push([t, 0]); add(t, u => .8 * Math.sin(2 * Math.PI * (48 * u + 1.9 * (1 - Math.exp(-u * 38)))) * Math.exp(-u * 11)); } if (i % 8 === 4) { hits.push([t, 1]); add(t, u => (.5 * rnd() * Math.exp(-u * 21) + .35 * Math.sin(2 * Math.PI * 190 * u) * Math.exp(-u * 26))); } if (i % 2 === 0) { hits.push([t, 3]); let z = 0; add(t, u => { const w = rnd(), v = w - z; z = w; return .16 * v * Math.exp(-u * 70); }); } } if (i % 16 === 0) add(t, u => .1 * Math.sin(2 * Math.PI * 220 * u) * Math.min(1, u * 40) * (1 - u * 2)); }
  return { channels: [x], sampleRate: rate, hits, duration: n / rate, s16 };
}
const plainChart = (b, bpm, bars) => { const beats = Array.from({ length: bars * 4 + 1 }, (_, i) => i * 60 / bpm); return { version: 1, songId: 'x', duration: b.duration, tempo: { bpm, beats, beatsPerBar: 4, firstDownbeat: 0, rigid: 1, free: false }, sections: [{ t: 0, end: b.duration, name: 'Verse', kind: 'verse', energy: .7 }], cues: [], energy: { hop: .1, values: Array(Math.ceil(b.duration * 10)).fill(.7) }, phrases: [{ t: 4.7, end: 9.5 }], tracks: { guitar: Object.fromEntries(DIFFS.map((d, k) => [d, beats.flatMap((t, i) => (i % [4, 2, 1, 1, 1][k] ? [] : [{ t, dur: 0, lanes: 1 << (i % 3), kind: 0 }]))])) } }; };

test('ears: hear a simple beat, at any rate and in any pieces', () => {
  for (const rate of [16000, 32000, 44100, 48000]) { const b = beat({ rate }), { hits } = hearDrums(b); for (const [name, set, c] of [['kick', [0], 0], ['snare', [1, 2], 1], ['hat', [3, 4], 3]]) { const want = b.hits.filter(h => h[1] === c).map(h => h[0]), got = hits.filter(h => set.includes(h.c)), ok = want.filter(t => got.some(h => Math.abs(h.t - t) < .025)).length; assert.ok(ok / want.length > .9, `${rate} Hz ${name}: ${ok} of ${want.length}`); assert.ok(got.length < want.length * 1.3, `${rate} Hz ${name}: ${got.length} for ${want.length}`); } }
  const b = beat({ rate: 32000 }), all = hearDrums(b).hits, e = new DrumEars({ sampleRate: 32000, gain: 1 }), f = new DrumEars({ sampleRate: 32000, gain: 1 }); for (let i = 0; i < b.channels[0].length; i += 1000) e.push(b.channels[0], null, i, Math.min(b.channels[0].length, i + 1000)); e.finish(); f.push(b.channels[0]); f.finish(); assert.deepEqual(e.drain(), f.drain()); assert.ok(all.length > 50);
});
test('audio to chart: groove, backbeat and star phrases', () => {
  const b = beat({}), c = drumsFromAudio(freeze(plainChart(b, 100, 12)), b); lawful(c.tracks.drums, c.duration, 'beat'); const e = c.tracks.drums.expert, at = (k, l) => e.some(n => n.lanes === 1 << l && Math.abs(n.t - k * b.s16) < .03); for (let bar = 2; bar < 10; bar++) { assert.ok(at(bar * 16, 5) && at(bar * 16 + 10, 5), 'kicks of bar ' + bar); assert.ok(at(bar * 16 + 4, 0) && at(bar * 16 + 12, 0), 'backbeat of bar ' + bar); }
  for (const d of DIFFS) assert.ok(c.tracks.drums[d].filter(n => n.t >= 4.7 && n.t < 9.5).length >= 2, d + ' star phrase can be won'); assert.equal(c.drums.source, 'audio'); assert.ok(DIFFS.every(d => c.drums.rating[d] >= 0 && c.drums.rating[d] <= 10));
});
test('no drums at all: the part follows the rhythm, silence stays silent', () => {
  const b = beat({ drums: false }), chart = plainChart(b, 100, 12), c = drumsFromAudio(chart, b); lawful(c.tracks.drums, c.duration, 'drumless'); for (const d of DIFFS) assert.ok(c.tracks.drums[d].length >= 8, `${d}: ${c.tracks.drums[d].length}`); for (const n of c.tracks.drums.expert) assert.ok(near(chart.tracks.guitar.hard, n.t, .02) || near(chart.tempo.beats.map(t => ({ t })), n.t, .02), 'on the rhythm');
  const none = drumsFromAudio({ ...chart, phrases: [], tracks: { guitar: Object.fromEntries(DIFFS.map(d => [d, []])) }, energy: { hop: .1, values: Array(400).fill(0) } }, { channels: [new Float32Array(32000 * 20)], sampleRate: 32000 }); for (const d of DIFFS) assert.equal(none.tracks.drums[d].length, 0);
  const free = drumsFromAudio({ ...chart, tempo: { ...chart.tempo, free: true } }, beat({})); lawful(free.tracks.drums, free.duration, 'free time');
  const short = { ...chart, duration: .5, tempo: { bpm: 120, beats: [0], beatsPerBar: 4, firstDownbeat: 0, free: true }, phrases: [] }, half = { channels: [new Float32Array(16000)], sampleRate: 32000 }; lawful(drumsFromAudio(short, half).tracks.drums, .5, 'half a second with a guitar note'); assert.equal(drumsFromAudio({ ...short, tracks: {} }, half).tracks.drums.expert.length, 0, 'half a second of nothing');
});

const DOT = (lines, extra = '') => `[Song]\n{\n  Offset = 0\n  Resolution = 192\n}\n[SyncTrack]\n{\n  0 = TS 4\n  0 = B 120000\n}\n${extra}[ExpertDrums]\n{\n${lines.join('\n')}\n}\n`;
test('imported .chart: pro cymbals, four and five lanes, double kicks', () => {
  const l = []; for (let bar = 0; bar < 16; bar++) { const b = bar * 768; for (let i = 0; i < 8; i++) l.push(`  ${b + i * 96} = N 2 0`, `  ${b + i * 96} = N 66 0`); l.push(`  ${b} = N 0 0`, `  ${b + 384} = N 0 0`, `  ${b + 432} = N 32 0`, `  ${b + 192} = N 1 0`, `  ${b + 192} = N 34 0`, `  ${b + 576} = N 1 0`); if (bar % 4 === 0) l.push(`  ${b} = N 4 0`, `  ${b} = N 68 0`); }
  l.sort((a, b) => parseInt(a) - parseInt(b)); const text = DOT(l), p = readDotDrums(text); assert.ok(p.pro && !p.five); assert.equal(p.notes.filter(n => n.pad === 0).length, 48); assert.ok(p.notes.find(n => n.pad === 1).vel > .9, 'accent flag');
  const chart = plainChart({ duration: 34 }, 120, 16), c = drumsFromFile(chart, text); lawful(c.tracks.drums, c.duration, '.chart'); assert.equal(c.drums.source, 'file'); const e = c.tracks.drums.expert; assert.ok(near(e.filter(n => n.lanes === 8), 0, .01) && near(e.filter(n => n.lanes === 8), 8, .01), 'crash on the one'); assert.ok(near(e.filter(n => n.lanes === 1), .5, .01) && near(e.filter(n => n.lanes === 2), .25, .01));
  const five = readDotDrums(DOT(['  0 = N 5 0', '  96 = N 4 0'])); assert.ok(five.five); assert.equal(drumsFromFile(chart, DOT(['  0 = N 0 0'])), null, 'too little to be a part'); assert.equal(drumsFromFile(chart, '[Song]\n{\n}\n[ExpertSingle]\n{\n 0 = N 1 0\n}\n'), null); const late = drumsFromFile(chart, text, { delay: '250' }); assert.ok(near(late.tracks.drums.expert.filter(n => n.lanes === 1), .75, .01), 'song.ini delay');
});
test('imported .mid: tom markers', () => {
  const vlq = (n) => { const o = [n & 127]; while (n >>= 7) o.unshift((n & 127) | 128); return o; }, trk = (ev) => { const b = []; let last = 0; ev.sort((a, z) => a[0] - z[0]); for (const [t, ...d] of ev) { b.push(...vlq(t - last), ...d); last = t; } b.push(0, 0xff, 0x2f, 0); return [77, 84, 114, 107, b.length >>> 24, (b.length >>> 16) & 255, (b.length >>> 8) & 255, b.length & 255, ...b]; }, note = (t, n, v = 100, len = 30) => [[t, 0x90, n, v], [t + len, 0x80, n, 0]], name = (s) => [0, 0xff, 3, s.length, ...Buffer.from(s)];
  const d = [name('PART DRUMS')]; for (let b = 0; b < 8; b++) { const o = b * 1920; d.push(...note(o, 96), ...note(o + 960, 96), ...note(o + 480, 97), ...note(o + 1440, 97)); for (let i = 0; i < 8; i++) d.push(...note(o + i * 240, 98)); } d.push(...note(7 * 1920 + 1440, 99), ...note(7 * 1920 + 1440, 111, 100, 60)); const g = [name('PART GUITAR'), ...note(0, 96)];
  const buf = Uint8Array.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, 3, 1, 0xe0, ...trk([[0, 0xff, 0x51, 3, 7, 0xa1, 0x20]]), ...trk(g), ...trk(d)]), p = readMidiDrums(buf); assert.equal(p.resolution, 480); assert.ok(p.pro); assert.equal(p.notes.filter(n => n.pad === 2 && n.cymbal).length, 64); assert.ok(p.notes.find(n => n.pad === 3 && !n.cymbal));
  const c = drumsFromFile(plainChart({ duration: 18 }, 120, 8), buf); lawful(c.tracks.drums, c.duration, '.mid'); assert.ok(c.tracks.drums.expert.filter(n => n.lanes === 1).length >= 14);
});

test('a ride heard once on beat one is a crash; a ride pattern and an exact score stay as they are', () => {
  const beats = Array.from({ length: 65 }, (_, i) => i * .5), chart = { duration: 32, tempo: { bpm: 120, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections: [], cues: [], energy: { hop: .1, values: new Float32Array(330).fill(.5) }, tracks: {} };
  const song = (ride) => { const l = []; for (let i = 0; i < 64; i++) { l.push({ t: i * .5, c: i % 2, p: 1, v: .9 }); for (const h of [0, .25]) { const t = i * .5 + h, c = ride(i, h); l.push({ t, c, p: .9, v: .8 }); } } return l; }, crashes = (hits, ask) => drumsFromHits(chart, hits, { ask }).tracks.drums.expert.filter(n => lane(n) === 3).length;
  const lone = song((i, h) => i % 16 === 0 && !h ? 8 : 3), pattern = song(() => 8), ask = () => 0; assert.ok(crashes(lone, ask) >= 3, 'lone rides'); assert.equal(crashes(lone, null), 0, 'an exact score'); assert.equal(crashes(pattern, ask), 0, 'a ride pattern'); assert.ok(crashes(song((i, h) => h ? 3 : 8), ask) <= 1, 'a slow ride pattern: at most the stroke that opens it');
});
test('live: a bar that has only begun and is like no other does not stop the show', () => {
  const beats = Array.from({ length: 25 }, (_, i) => i * .5), tempo = { bpm: 120, beats, beatsPerBar: 4, firstDownbeat: 0 }, hits = []; for (let b = 0; b < 5; b++) for (let i = 0; i < 4; i++) hits.push({ t: b * 2 + i * .5, c: i % 2, p: 1, v: .9 }); for (let i = 0; i < 7; i++) hits.push({ t: 10 + i * .125, c: [9, 5, 9, 6, 1, 1, 9][i], p: 1, v: .8 });
  const h = listen(hits, tempo, 12), song = { ...vote(h.moments, h.bars, h.time, () => 0, { upTo: 10.9 }), bars: h.bars, triplet: h.triplet }; assert.equal(song.of[5], -1, 'the new bar belongs to no group'); assert.ok(song.moments.every(m => m.freq && m.n >= 1)); castParts(song, { live: 10.9 });
});
test('live: the same rules, on time, nothing given out twice', () => {
  const rate = 32000, b = beat({ rate, bars: 24 }), x = b.channels[0]; for (const d of ['easy', 'expert']) {
    const c = new StreamingDrums({ difficulty: d, sampleRate: rate }), notes = []; let beats = 0, worst = 0, up = 0; for (let i = 0; i < x.length; i += 1024) { c.push(x.subarray(i, i + 1024)); const o = c.drain(), now = (i + 1024) / rate; for (const n of o.notes) { worst = Math.max(worst, now - n.t); assert.ok(n.t <= now, 'not before it sounds'); } assert.ok(o.upTo >= up); up = o.upTo; beats += o.beats.length; notes.push(...o.notes); } c.finish(); notes.push(...c.drain().notes);
    lawful(Object.fromEntries(DIFFS.map(k => [k, k === d ? notes : []])), b.duration + 2, 'live ' + d); assert.ok(worst < 1.75, `latest note ${worst.toFixed(2)} s after its sound`); assert.ok(beats > 60); if (d === 'expert') { const late = b.hits.filter(h => h[0] > 12 && h[0] < b.duration - 3), hit = (c0, l) => { const w = late.filter(h => h[1] === c0); return w.filter(h => notes.some(n => n.lanes === l && Math.abs(n.t - h[0]) < .03)).length / w.length; }; assert.ok(hit(1, 1) > .9, 'backbeat ' + hit(1, 1)); assert.ok(hit(0, 32) > .85, 'kick ' + hit(0, 32)); }
  }
});
test('rating is honest: more, faster, more limbs', () => { const mk = (dt, lanes) => Array.from({ length: 200 }, (_, i) => ({ t: i * dt, dur: 0, lanes: lanes[i % lanes.length], kind: 0, vel: .6 })); const a = rateDrums(mk(1, [1]), 'beginner'), b = rateDrums(mk(.4, [1, 32]), 'easy'), c = rateDrums(mk(.2, [2, 1, 2, 32]), 'hard'), d = rateDrums(mk(.13, [2, 1, 4, 16]), 'expert'); assert.ok(a < b && b < c && c < d && a >= 0 && d <= 10, [a, b, c, d].join(' ')); assert.equal(rateDrums([], 'easy'), 0); });
