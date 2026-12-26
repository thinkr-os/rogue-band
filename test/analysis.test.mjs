// Ground-truth tests for src/analysis on synthesised songs. Run: node --test test/analysis.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from './analysis.synth.mjs';
import { analyzeCore } from '../src/analysis/core-analysis.js';
import { StreamingCharter } from '../src/analysis/streaming.js';

const DF = ['beginner', 'easy', 'medium', 'hard', 'expert'], KINDS = ['intro', 'verse', 'chorus', 'build', 'drop', 'breakdown', 'solo', 'outro'], CUES = ['drop', 'break', 'hit', 'build'];
const popc = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
const cache = new Map();
const chartOf = (f) => { if (!cache.has(f)) { const s = f(), debug = {}, chart = analyzeCore({ channels: s.channels, sampleRate: s.sampleRate, songId: s.name }, { debug }); cache.set(f, { s, chart, debug }); } return cache.get(f); };
const MUSIC = [S.hiphop, S.trap, S.dance, S.liveRock, S.shuffle];
const say = (t, ...a) => t.diagnostic(a.join(' '));

/** Everything any consumer may rely on, for any input at all. */
function assertValid(c, duration) {
  assert.equal(c.version, 1); assert.ok(Math.abs(c.duration - duration) < .01);
  const seen = JSON.stringify(c, (k, v) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k} is ${v}`); return v; }); assert.ok(!seen.includes('null'), 'null in chart');
  const b = c.tempo.beats; assert.equal(c.tempo.beatsPerBar, 4); assert.ok(c.tempo.bpm >= 40 && c.tempo.bpm <= 240, `bpm ${c.tempo.bpm}`); for (let i = 1; i < b.length; i++) assert.ok(b[i] > b[i - 1], 'beats not increasing');
  assert.ok(c.sections.length > 0); assert.equal(c.sections[0].t, 0); assert.ok(Math.abs(c.sections.at(-1).end - c.duration) < .01);
  c.sections.forEach((q, i) => { assert.ok(KINDS.includes(q.kind), q.kind); assert.ok(q.name); assert.ok(q.end > q.t); assert.ok(q.energy >= 0 && q.energy <= 1); if (i) assert.equal(q.t, c.sections[i - 1].end); });
  c.cues.forEach((q, i) => { assert.ok(CUES.includes(q.type)); assert.ok(q.strength >= 0 && q.strength <= 1); if (i) assert.ok(q.t >= c.cues[i - 1].t); });
  assert.ok(c.energy.values.every(v => v >= 0 && v <= 1));
  c.phrases.forEach((p, i) => { assert.ok(p.end > p.t && p.end <= c.duration + .01); if (i) assert.ok(p.t >= c.phrases[i - 1].end); });
  for (const tr of ['guitar', 'bass']) for (const d of DF) {
    const N = c.tracks[tr][d]; assert.ok(Array.isArray(N)); assert.ok(c.rating[d] >= 0 && c.rating[d] <= 10);
    N.forEach((n, i) => {
      assert.ok(n.t >= 0 && n.t + n.dur <= c.duration + .05, `note outside the song: ${n.t}+${n.dur}`); assert.ok(n.lanes >= 0 && n.lanes < 32 && n.kind >= 0 && n.kind <= 3 && n.dur >= 0);
      const p = N[i - 1]; if (p) { assert.ok(n.t > p.t); assert.ok(p.t + p.dur <= n.t + 1e-3, `sustain runs into the next note at ${n.t}`); }
    });
  }
}
/** What hands can do, per difficulty. */
function assertPlayable(notes, d, name) {
  const top = { beginner: 0b111, easy: 0b111, medium: 0b1111, hard: 0b11111, expert: 0b11111 }[d]; let run = 1;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i], p = notes[i - 1]; assert.equal(n.lanes & ~top, 0, `${name} ${d}: lane out of range at ${n.t}`); assert.ok(popc(n.lanes) <= 3); if (d === 'beginner') assert.ok(popc(n.lanes) <= 1);
    if (d === 'beginner' || d === 'easy') assert.notEqual(n.kind, 1, 'HOPO on an easy chart'); if (!p) continue;
    const gap = n.t - p.t; assert.ok(gap > .04, `${name} ${d}: ${gap.toFixed(3)} s between notes at ${n.t}`);
    run = n.lanes === p.lanes ? run + 1 : 1; if (d !== 'beginner') assert.ok(run <= 8, `${name} ${d}: ${run} equal notes in a row at ${n.t}`);
    if (gap < .16 && n.lanes && p.lanes) { const a = Math.log2(n.lanes & -n.lanes), b = Math.log2(p.lanes & -p.lanes); assert.ok(Math.abs(a - b) <= 3, `${name} ${d}: jump at ${n.t}`); }
  }
  let j = 0, peak = 0; for (let i = 0; i < notes.length; i++) { while (notes[i].t - notes[j].t >= 1) j++; peak = Math.max(peak, i - j + 1); } assert.ok(peak <= 13, `${name} ${d}: ${peak} notes in one second`); return peak;
}

for (const f of MUSIC) test(`${f.name}: beats, downbeats and tempo`, (t) => {
  const { s, chart: c } = chartOf(f), F = S.fmeasure(s.beats, c.tempo.beats, .03), down = S.fmeasure(s.beats.filter((_, i) => i % 4 === 0), c.tempo.downbeats.map(i => c.tempo.beats[i]), .03);
  say(t, `bpm ${c.tempo.bpm} (truth ${s.bpm})  beat F30 ${F.f.toFixed(3)}  bias ${(F.bias * 1e3).toFixed(1)} ms  downbeat F30 ${down.f.toFixed(3)}  rigid ${c.tempo.rigid}`);
  assert.ok(F.f > .97); assert.ok(Math.abs(F.bias) < .005); assert.ok(down.f > .97); assert.ok(Math.abs(c.tempo.bpm / s.bpm - 1) < (s.live ? .03 : .002));
  assert.equal(c.tempo.downbeats[0], c.tempo.firstDownbeat);
});
for (const f of MUSIC) test(`${f.name}: onsets and notes sit on the sound`, (t) => {
  const { s, chart: c, debug } = chartOf(f), ref = S.mergeTimes(s.onsets.map(o => o.t), .03), F = S.fmeasure(ref, debug.events.map(e => e.t), .025);
  const near = (x) => { let a = 0, b = s.onsets.length - 1; while (a < b) { const m = (a + b) >> 1; if (s.onsets[m].t < x) a = m + 1; else b = m; } return Math.min(Math.abs(s.onsets[a].t - x), a ? Math.abs(s.onsets[a - 1].t - x) : 9); };
  const N = c.tracks.guitar.expert, off = N.map(n => near(n.t)), good = off.filter(x => x <= .025).length / N.length; say(t, `onset F25 ${F.f.toFixed(3)} (P ${F.p.toFixed(3)} R ${F.r.toFixed(3)})  bias ${(F.bias * 1e3).toFixed(1)} ms;  expert notes within 25 ms of a true onset ${(good * 100).toFixed(1)}%`);
  assert.ok(F.f > .9, `F ${F.f}`); assert.ok(Math.abs(F.bias) < .005); assert.ok(good > .95, `only ${good}`);
});
for (const f of MUSIC) test(`${f.name}: valid, playable, nested, no dead air`, (t) => {
  const { s, chart: c } = chartOf(f); assertValid(c, s.duration); const nps = [];
  for (const d of DF) { const N = c.tracks.guitar[d], pk = assertPlayable(N, d, f.name); nps.push(`${d} ${(N.length / s.duration).toFixed(2)}/s pk ${pk}`); } say(t, nps.join('  '), ' rating', DF.map(d => c.rating[d]).join('/'));
  for (let i = 0; i < 4; i++) {
    const lo = c.tracks.guitar[DF[i]], hi = c.tracks.guitar[DF[i + 1]]; assert.ok(i < 3 ? lo.length < hi.length : lo.length <= hi.length, `${DF[i]} is not sparser`); /* a song of plain eighths has nothing left to add on expert */ assert.ok(c.rating[DF[i]] <= c.rating[DF[i + 1]]);
    const kept = lo.filter(n => hi.some(h => Math.abs(h.t - n.t) < .006 || (h.kind === 3 && n.t >= h.t - .03 && n.t <= h.t + h.dur + .03))).length / lo.length; assert.ok(kept > .9, `${DF[i]}: ${kept} of its notes exist one level up`);
  }
  const N = c.tracks.guitar.medium, a = s.beats[0], z = s.beats.at(-1); let last = a; for (const n of N) { if (n.t < z) assert.ok(n.t - last < 6, `${f.name}: empty from ${last} to ${n.t}`); last = Math.max(last, n.t + n.dur); }
  if (s.duration > 60) assert.ok(c.phrases.length >= Math.floor(s.duration / 45), `${c.phrases.length} phrases`);
  assert.ok(c.tracks.bass.expert.length > 20); assert.notDeepEqual(c.tracks.bass.expert.map(n => n.t), c.tracks.guitar.expert.map(n => n.t));
});
test('a riff that comes back is written the same way', (t) => {
  for (const f of [S.hiphop, S.dance, S.shuffle]) {
    const { chart: c } = chartOf(f), b = c.tempo.beats, dn = c.tempo.downbeats, N = c.tracks.guitar.expert; const bars = dn.slice(0, -1).map((i, k) => { const t0 = b[i], t1 = b[dn[k + 1]]; return N.filter(n => n.t >= t0 - .03 && n.t < t1 - .03).map(n => `${Math.round((n.t - t0) / (t1 - t0) * 48)}:${n.lanes}`).join(' '); }).filter(Boolean);
    const count = new Map(); for (const x of bars) count.set(x, (count.get(x) ?? 0) + 1); const rep = bars.filter(x => count.get(x) > 1).length / bars.length; say(t, `${f.name}: ${bars.length} bars, ${count.size} different, ${(rep * 100).toFixed(0)}% are an exact repeat of another`); assert.ok(rep > .5, `${f.name} ${rep}`);
  }
});
test('sections and cues of a dance track', (t) => {
  const { s, chart: c } = chartOf(S.dance); say(t, c.sections.map(q => `${q.t.toFixed(1)} ${q.kind}`).join(' | ')); say(t, 'truth', s.sections.map(q => `${q.t.toFixed(1)} ${q.kind}`).join(' | ')); say(t, 'cues', c.cues.map(q => `${q.t.toFixed(1)} ${q.type}`).join(' | '));
  const drops = s.sections.filter(q => q.kind === 'drop'); assert.ok(drops.length); for (const d of drops) { assert.ok(c.sections.some(q => Math.abs(q.t - d.t) < .1), `no section at the drop ${d.t}`); assert.ok(c.cues.some(q => q.type === 'drop' && Math.abs(q.t - d.t) < .1), `no drop cue at ${d.t}`); }
});
test('the same input gives the same chart', () => { const s = S.shuffle(), a = analyzeCore({ channels: s.channels, sampleRate: s.sampleRate, songId: s.name }); assert.deepEqual(a, chartOf(S.shuffle).chart); });

test('speech: playable, no invented drops', (t) => {
  const { s, chart: c, debug } = chartOf(S.speech); assertValid(c, s.duration); const F = S.fmeasure(S.mergeTimes(s.onsets.map(o => o.t), .03), debug.events.map(e => e.t), .025); say(t, `onset F25 ${F.f.toFixed(3)} bias ${(F.bias * 1e3).toFixed(1)} ms; free ${c.tempo.free}; ${c.sections.map(q => q.name).join(', ')}; expert ${(c.tracks.guitar.expert.length / s.duration).toFixed(2)}/s`);
  assert.ok(c.tempo.free); assert.ok(!c.cues.some(q => q.type === 'drop' || q.type === 'build')); for (const d of DF) assertPlayable(c.tracks.guitar[d], d, 'speech'); assert.ok(c.tracks.guitar.medium.length > 20);
});
test('silence: a valid empty chart', () => { const { s, chart: c } = chartOf(S.silence); assertValid(c, s.duration); assert.equal(c.tracks.guitar.expert.length, 0); assert.deepEqual(c.cues, []); });

const cut = (s, a, z) => s.channels.map(c => c.slice(Math.round(a * S.SR), Math.round(z * S.SR)));
test('odd inputs', async (t) => {
  const s = S.hiphop(), run = (channels, sampleRate = S.SR) => { const c = analyzeCore({ channels, sampleRate, songId: 'odd' }); assertValid(c, channels[0].length / sampleRate); return c; };
  await t.test('20-second skit', () => { const c = run(cut(s, 30, 50)); assert.ok(Math.abs(c.tempo.bpm - 86) < 1, `${c.tempo.bpm}`); assert.ok(c.tracks.guitar.medium.length > 12); });
  await t.test('clips of 4 s, 1 s, 50 ms and one sample', () => { for (const d of [4, 1, .05, 1 / S.SR]) run(cut(s, 30, 30 + d)); });
  await t.test('mono', () => { assert.ok(Math.abs(run([cut(s, 0, 60)[0]]).tempo.bpm - 86) < .3); });
  await t.test('very quiet, clipped, and offset from zero', () => { const [x] = cut(s, 0, 60); for (const g of [v => v * .003, v => Math.max(-1, Math.min(1, v * 8)), v => v * .5 + .3]) { const c = run([x.map(g)]); assert.ok(Math.abs(c.tempo.bpm - 86) < .3, `${c.tempo.bpm}`); assert.ok(c.tracks.guitar.expert.length > 80); } });
  await t.test('one dead channel', () => { const [x] = cut(s, 0, 40); const c = run([x, new Float32Array(x.length)]); assert.ok(Math.abs(c.tempo.bpm - 86) < .3); });
  await t.test('broken samples', () => { const [x] = cut(s, 0, 40); for (let i = 1e5; i < 1e5 + 50; i++) x[i] = i % 2 ? NaN : Infinity; const c = run([x]); assert.ok(Math.abs(c.tempo.bpm - 86) < .5, `${c.tempo.bpm}`); assert.ok(c.tracks.guitar.expert.filter(n => n.t > 5).length > 60); });
  await t.test('8, 16, 48 and 96 kHz', () => { for (const sr of [8000, 16000, 48000, 96000]) { const [x] = cut(s, 0, 40), n = Math.floor(x.length * sr / S.SR), y = new Float32Array(n), r = S.SR / sr, w = Math.max(1, Math.round(r)); for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p); if (r > 1) { let a = 0; for (let q = 0; q < w; q++) a += x[k + q] ?? 0; y[i] = a / w; } else y[i] = x[k] + ((x[k + 1] ?? 0) - x[k]) * (p - k); } const c = run([y], sr); assert.ok(Math.abs(c.tempo.bpm - 86) < .4, `${sr}: ${c.tempo.bpm}`); assert.ok(c.tracks.guitar.expert.length > 50, `${sr}: ${c.tracks.guitar.expert.length}`); } });
});

// ---------- live ----------
const mono = (s) => { const [a, b = a] = s.channels, m = new Float32Array(a.length); for (let i = 0; i < m.length; i++) m[i] = (a[i] + b[i]) / 2; return m; };
/** Feeds pcm as a live source would and checks the promises on every drain. */
function live(pcm, sr, { difficulty = 'medium', chunk = 2048, latency, seconds = pcm.length / sr } = {}) {
  const q = new StreamingCharter({ difficulty, sampleRate: sr, latency }), got = { notes: [], beats: [], phrases: [], cues: [], energy: 0 }; let lastT = -1, lastB = -1, upTo = 0, maxLat = 0, slow = 0; const total = Math.floor(seconds * sr);
  for (let i = 0; i < total; i += chunk) {
    const a = i % pcm.length, t0 = performance.now(); q.push(pcm.subarray(a, Math.min(pcm.length, a + chunk))); slow = Math.max(slow, performance.now() - t0); const now = (i + chunk) / sr, o = q.drain();
    for (const n of o.notes) { assert.ok(n.t > lastT, `note at ${n.t} after ${lastT}`); assert.ok(n.t >= upTo - .03, `note at ${n.t} is older than upTo ${upTo}`); assert.ok(Number.isFinite(n.dur) && n.lanes >= 0 && n.lanes < 32); lastT = n.t; maxLat = Math.max(maxLat, now - n.t); }
    for (const b of o.beats) { const x = b.t ?? b; assert.ok(x > lastB, 'beats go back'); lastB = x; } assert.ok(o.upTo >= upTo); upTo = o.upTo; for (const k of ['notes', 'beats', 'phrases', 'cues']) got[k].push(...o[k]); got.energy += o.energy.values.length;
  }
  return { ...got, maxLat, slow, q };
}
test('live: on time, in order, never revised', (t) => {
  for (const f of [S.hiphop, S.dance, S.liveRock]) {
    const s = f(), r = live(mono(s), S.SR, { difficulty: 'expert' }), near = (x) => Math.min(...s.onsets.map(o => Math.abs(o.t - x))), good = r.notes.filter(n => near(n.t) < .025).length / r.notes.length, F = S.fmeasure(s.beats.filter(b => b > 8), r.beats.map(b => b.t ?? b).filter(b => b > 8), .07);
    say(t, `${f.name}: ${(r.notes.length / s.duration).toFixed(2)}/s  latency max ${r.maxLat.toFixed(2)} s  on a true onset ${(good * 100).toFixed(0)}%  beat F70 ${F.f.toFixed(3)}  slowest push ${r.slow.toFixed(0)} ms`); assert.ok(r.maxLat < 2.5); assert.ok(good > .9, `${good}`); assert.ok(F.f > .8, `${F.f}`); assert.ok(r.notes.length > s.duration);
    assertPlayable(r.notes, 'expert', f.name);
  }
});
test('live: the cut into chunks does not matter', () => { const s = S.hiphop(), m = mono(s).subarray(0, 40 * S.SR); const [a, b, c] = [128, 2048, 30011].map(chunk => live(m, S.SR, { chunk }).notes.map(n => `${n.t} ${n.lanes} ${n.dur} ${n.kind}`)); assert.ok(a.length > 20); assert.deepEqual(b, a); assert.deepEqual(c.slice(0, a.length), a.slice(0, c.length)); });
test('live: silence, then music, then a new song', (t) => {
  const m = mono(S.dance()), zero = new Float32Array(15 * S.SR), a = live(zero, S.SR); assert.equal(a.notes.length, 0); assert.equal(a.cues.length, 0);
  const q = a.q; let n = 0; for (let i = 0; i < 30 * S.SR; i += 2048) { q.push(m.subarray(i, i + 2048)); n += q.drain().notes.length; } assert.ok(n > 25, `${n}`); assert.ok(Math.abs(q.drain().bpm - 128) < 2, `${q.drain().bpm}`);
  q.newSong(); const h = mono(S.hiphop()); let last; for (let i = 0; i < 45 * S.SR; i += 2048) { q.push(h.subarray(i, i + 2048)); last = q.drain(); } say(t, `after the change ${last.bpm.toFixed(1)} bpm (truth 86)`); assert.ok(Math.abs(last.bpm - 86) < 2);
});
test('live: broken samples do not poison the stream', () => { const m = mono(S.dance()).slice(0, 40 * S.SR); for (let i = 5e5; i < 5e5 + 20; i++) m[i] = NaN; const r = live(m, S.SR); assert.ok(r.notes.filter(n => n.t > 14).length > 25, `${r.notes.filter(n => n.t > 14).length}`); });
test('live: ten minutes in bounded memory', { timeout: 120e3 }, (t) => {
  const s = S.hiphop(), m = mono(s), size = (o, seen = new Set()) => { if (!o || typeof o !== 'object' || seen.has(o)) return 0; seen.add(o); if (ArrayBuffer.isView(o)) return o.byteLength; let n = 0; if (o instanceof Map || o instanceof Set) { for (const v of o.values()) n += 16 + size(v, seen); return n; } for (const v of Object.values(o)) n += 8 + size(v, seen); return n; };
  const a = live(m, S.SR, { seconds: 180 }), b = live(m, S.SR, { seconds: 600 }), A = size(a.q) / 1e6, B = size(b.q) / 1e6; say(t, `state after 3 min ${A.toFixed(1)} MB, after 10 min ${B.toFixed(1)} MB, notes ${b.notes.length}`); assert.ok(B < A * 1.5 + 2, `${A} -> ${B} MB`); assert.ok(b.notes.filter(n => n.t > 540).length > 40, 'dried up'); assert.ok(b.maxLat < 2.5);
});
