import test from 'node:test'; import assert from 'node:assert/strict';
import { parseDotChart } from '../src/library/chart/dotchart.js'; import { parseChartMidi, parseMidi } from '../src/library/chart/midi.js';
import { rawToChart, enrichChart } from '../src/library/chart/convert.js'; import { chartToText, iniText } from '../src/library/chart/export.js';
import { iniMeta, parseIni, decodeFile } from '../src/library/chart/ini.js'; import { fakeChart } from './lib/fakeChart.js'; import { rng } from '../src/core/rng.js';
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

const CHART = `[Song]
{
  Name = "He said "Hi""
  Artist = "Test"
  Resolution = 192
  Offset = 0.5
  MusicStream = "a b.ogg"
}
[SyncTrack]
{
  0 = TS 4
  0 = B 120000
  768 = TS 7 3
  768 = A 2000000
  768 = B 60000
  1440 = TS 4
  1440 = B 150325
}
[Events]
{
  0 = E "section Intro"
  768 = E "section Guitar Solo 1"
  1440 = E "prc_big_chorus"
  1500 = E "lyric foo"
  9000 = E "end"
}
[ExpertSingle]
{
  0 = N 0 0
  48 = N 1 0
  96 = N 1 0
  160 = N 2 0
  161 = E nonsense
  224 = N 3 0
  224 = N 5 0
  400 = N 4 0
  400 = N 5 0
  440 = N 0 96
  440 = N 2 96
  480 = N 0 0
  480 = N 6 0
  768 = N 7 0
  768 = S 2 400
  768 = E solo
  1000 = N 0 96
  1168 = N 1 0
  1300 = N 2 0
  1300 = E soloend
  1536 = N 4 192
}
[EasySingle]
{
  0 = N 0 0
  768 = N 1 0
}
[ExpertDrums]
{
  0 = N 0 0
}`;
test('.chart: tempo map, offset, HOPO rules, force flip, tap, open, sustains', () => {
  const raw = parseDotChart(CHART); assert.equal(raw.resolution, 192); assert.equal(raw.song.name, 'He said "Hi"'); assert.equal(raw.streams.music, 'a b.ogg'); assert.equal(raw.anchors[0].micros, 2000000); assert.ok(!raw.tracks.drums);
  const c = rawToChart(raw, { songId: 'x', duration: 30 }), e = c.tracks.guitar.expert;
  near(e[0].t, .5); near(e[1].t, .5 + .125);
  assert.deepEqual(e.slice(0, 7).map(n => n.kind), [0, 1, 0, 1, 0, 1, 0], 'first strum, hopo, same-note strum, hopo (64<65), natural hopo flipped to strum, forced hopo from far away, chord');
  assert.equal(e[6].lanes, 5); near(e[6].dur, 40 / 192 * .5 - .03, 2e-3); // cut before the tap at 480
  assert.equal(e[7].kind, 2); assert.equal(e[8].lanes, 0); near(e[8].t, 2.5);
  near(e.at(-1).t, .5 + 2 + (1440 - 768) / 192 + (96 / 192) * 60 / 150.325, 1e-3);
  assert.equal(c.phrases.length, 1); near(c.phrases[0].t, 2.5, 2e-3); assert.ok(c.phrases[0].end < .5 + 2 + 400 / 192);
  assert.deepEqual(c.sections.map(s => s.kind), ['intro', 'solo', 'chorus']); assert.equal(c.sections[0].t, 0); assert.equal(c.sections.at(-1).end, 30); assert.equal(c.sections[2].name, 'Big Chorus');
  // 7/8 bar at 60 bpm: beats at 2.5, 3.5, 4.5, 5.5 then the next bar starts half a beat later at 6
  const b = c.tempo.beats; for (const t of [0, .5, 1, 2.5, 3.5, 5.5, 6]) assert.ok(b.some(x => Math.abs(x - t) < 1e-3), 'beat ' + t); assert.equal(c.tempo.firstDownbeat, 1);
  assert.deepEqual(Object.keys(c.tracks.guitar), ['beginner', 'easy', 'medium', 'hard', 'expert']); assert.equal(c.tracks.guitar.easy.length, 2); assert.deepEqual(c.charted.sort(), ['easy', 'expert']);
});
test('song.ini: rich text, delay beats Offset, hopo_frequency', () => {
  const ini = parseIni('[Song]\r\nName = <color=#ff0>Hell</color> Yes\r\nartist=A = B\nyear = , 2004\ndelay = -250\nhopo_frequency = 10\npreview_start_time = 5500\n[other]\nname = no');
  const m = iniMeta(ini); assert.equal(m.title, 'Hell Yes'); assert.equal(m.artist, 'A = B'); assert.equal(m.year, 2004); assert.equal(m.previewAt, 5.5);
  const c = rawToChart(parseDotChart(CHART), { songId: 'x', ini, duration: 30 }), e = c.tracks.guitar.expert; near(e[0].t, 0); assert.equal(e[0].lanes, 2); // notes at -0.25 and -0.125 s are before the audio
  assert.equal(e[1].kind, 0, '64 ticks is over hopo_frequency 10'); assert.ok(c.tempo.beats[0] >= 0);
  assert.equal(decodeFile(new Uint8Array([0xff, 0xfe, 0x41, 0, 0x42, 0])), 'AB'); assert.equal(decodeFile(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])), 'A'); assert.equal(decodeFile(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'caf\u00e9');
});

// ---- MIDI fixture ----
const vlq = (n) => { const o = [n & 127]; while (n >>= 7) o.unshift((n & 127) | 128); return o; }, str = (s) => [...s].map(c => c.charCodeAt(0)), meta = (t, d) => [0xff, t, ...vlq(d.length), ...d];
function trk(name, ev, { running = false } = {}) { const b = [0, ...meta(3, str(name))]; let t = 0, st = 0; ev.sort((a, b) => a[0] - b[0]); for (const [tick, ...d] of ev) { const flat = d.flat(); b.push(...vlq(tick - t)); t = tick; if (running && flat[0] === st && flat[0] < 0xf0) b.push(...flat.slice(1)); else b.push(...flat); if (flat[0] < 0xf0) st = flat[0]; } b.push(0, 0xff, 0x2f, 0); return [...str('MTrk'), b.length >>> 24, b.length >>> 16 & 255, b.length >>> 8 & 255, b.length & 255, ...b]; }
const N = (note, at, len, vel = 100) => [[at, [0x90, note, vel]], [at + len, [0x90, note, 0]]], sx = (at, diff, mod, on) => [at, [0xf0, 8, 0x50, 0x53, 0, 0, diff, mod, on, 0xf7]], T = (us) => [0xff, 0x51, 3, us >> 16, us >> 8 & 255, us & 255];
const mid = (tracks, res = 480) => new Uint8Array([...str('MThd'), 0, 0, 0, 6, 0, 1, 0, tracks.length, res >> 8, res & 255, ...tracks.flat()]);
const MID = mid([
  trk('tempo', [[0, T(500000)], [0, [0xff, 0x58, 4, 3, 2, 24, 8]], [1440, T(1000000)]]),
  trk('PART GUITAR', [...N(96, 0, 60), ...N(97, 120, 60), ...N(98, 282, 60), ...N(99, 444, 200), ...N(96, 960, 60), ...N(97, 962, 60), ...N(97, 1080, 60), ...N(98, 1200, 60), ...N(102, 1200, 10),
    ...N(100, 1920, 60), ...N(101, 1920, 10), ...N(96, 2400, 60), ...N(97, 2520, 60), ...N(96, 2880, 480), sx(2400, 0xff, 4, 1), sx(2520, 0xff, 4, 0), sx(2880, 3, 1, 1), sx(3360, 3, 1, 0),
    ...N(116, 0, 480), ...N(103, 960, 480), ...N(84, 0, 60), ...N(60, 0, 60), ...N(60, 960, 60)], { running: true }),
  trk('PART BASS', [...N(96, 0, 960)]),
  trk('EVENTS', [[0, meta(1, str('[section Intro]'))], [960, meta(1, str('[prc_gtr_solo]'))], [3840, meta(1, str('[end]'))]])
]);
test('notes.mid: running status, tempo, SysEx taps and opens, force markers, star power, snapping, solo', () => {
  const m = parseMidi(MID); assert.equal(m.tracks.length, 4); assert.equal(m.tracks[1].name, 'PART GUITAR');
  const c = rawToChart(parseChartMidi(MID), { songId: 'm', duration: 12 }), e = c.tracks.guitar.expert;
  assert.deepEqual(e.map(n => n.lanes), [1, 2, 4, 8, 3, 2, 4, 16, 1, 2, 0]);
  assert.deepEqual(e.map(n => n.kind), [0, 1, 0, 0, 0, 0, 0, 1, 2, 2, 0], 'hopo at 120, none at 161; note inside previous chord strums; forced strum; forced hopo; taps including the end tick');
  near(e[1].t, .125); near(e[7].t, 1.5 + 1); near(e[3].dur, 200 / 960, 2e-3); assert.equal(e[0].dur, 0, 'short lengths are cut'); near(e.at(-1).dur, 1);
  assert.equal(c.phrases.length, 1); near(c.phrases[0].end, .5, 3e-3); assert.equal(c.tempo.beatsPerBar, 3); assert.equal(c.sections[1].kind, 'solo'); assert.equal(c.source, 'midi'); assert.ok(c.tracks.bass.expert.length === 1);
});
test('notes.mid: GH1-style star power on 103, enhanced opens, broken files do not throw forever', () => {
  const a = parseChartMidi(mid([trk('T', []), trk('PART GUITAR', [...N(96, 0, 60), ...N(103, 0, 480)])])); assert.equal(a.tracks.guitar.expert.star.length, 1); assert.equal(a.tracks.guitar.expert.solo.length, 0);
  const b = parseChartMidi(mid([trk('T', []), trk('PART GUITAR', [[0, meta(1, str('[ENHANCED_OPENS]'))], ...N(95, 0, 60), ...N(96, 480, 60)])])); assert.deepEqual(b.tracks.guitar.expert.notes.map(n => n.open), [true, false]);
  assert.throws(() => parseMidi(new Uint8Array(40))); parseMidi(MID.slice(0, 200));
});
test('missing difficulties are derived, thin out monotonically and stay playable', () => {
  const src = fakeChart({ duration: 120 }), only = { ...src, tracks: { guitar: { expert: src.tracks.guitar.expert } } }, c = rawToChart(parseDotChart(chartToText(only)), { songId: 'q', duration: 120 }), g = c.tracks.guitar, n = ['beginner', 'easy', 'medium', 'hard', 'expert'].map(d => g[d].length);
  for (let i = 1; i < 5; i++) assert.ok(n[i] > n[i - 1], n.join()); for (const k of ['beginner', 'easy']) assert.ok(g[k].every(x => x.lanes < 8 && x.lanes > 0)); assert.ok(g.medium.every(x => x.lanes < 16));
  const r = Object.values(c.rating); for (let i = 1; i < 5; i++) assert.ok(r[i] > r[i - 1], r.join()); for (const d in g) for (let i = 1; i < g[d].length; i++) assert.ok(g[d][i].t >= g[d][i - 1].t + g[d][i - 1].dur - 1e-4);
});
test('round trip .chart export -> import keeps notes within 1 ms, kinds, phrases, sections, cues', () => {
  const r = rng(5), cases = [fakeChart({ duration: 90 }), fakeChart({ bpm: 173.31, duration: 200, seed: 3 })];
  { const c = fakeChart({ duration: 240, seed: 11 }); let t = .2371; const beats = []; while (t < 242) { beats.push(+t.toFixed(4)); t += 60 / (128 + 6 * Math.sin(t / 20) + r.range(-.8, .8)); } cases.push({ ...c, tempo: { bpm: 128, beats, beatsPerBar: 4, firstDownbeat: 2 } }); } // a live, drifting tempo with a pickup
  for (const c of cases) {
    c.tracks.guitar.expert.forEach((n, i) => { if (n.kind === 0 && i % 17 === 5) n.kind = 2; }); const back = rawToChart(parseDotChart(chartToText(c, { title: 'T"x', artist: 'A', year: 2020 })), { songId: 'fake', duration: c.duration }); let worst = 0;
    for (const d in c.tracks.guitar) { const a = c.tracks.guitar[d], b = back.tracks.guitar[d]; assert.equal(b.length, a.length); a.forEach((n, i) => { worst = Math.max(worst, Math.abs(n.t - b[i].t)); assert.equal(b[i].lanes, n.lanes); assert.equal(b[i].kind, n.kind, `${d} ${i}`); if (n.dur && !(a[i + 1] && a[i + 1].t - n.t - n.dur < .05)) near(b[i].dur, n.dur, 2e-3); }); }
    assert.ok(worst < 1e-3, 'worst ' + worst); assert.equal(back.phrases.length, c.phrases.length); back.phrases.forEach((p, i) => { near(p.t, c.phrases[i].t, 3e-3); near(p.end, c.phrases[i].end, 5e-3); });
    assert.deepEqual(back.sections.map(s => s.name), c.sections.map(s => s.name)); assert.equal(back.cues.length, c.cues.length); const bw = c.tempo.beats.map(t => Math.min(...back.tempo.beats.map(x => Math.abs(x - t)))); assert.ok(Math.max(...bw.slice(0, -2)) < 1.2e-3, 'beats ' + Math.max(...bw)); 
    const fd = back.tempo.beats[back.tempo.firstDownbeat], bars = c.tempo.beats.filter((_, i) => (i - c.tempo.firstDownbeat) % 4 === 0); assert.ok(bars.some(x => Math.abs(x - fd) < 2e-3) || fd < c.tempo.beats[c.tempo.firstDownbeat], 'downbeat phase'); console.log('   worst note error', (worst * 1000).toFixed(3), 'ms over', c.duration, 's');
  }
  const ini = parseIni(iniText({ title: 'T' }, cases[2])); assert.equal(+ini.delay, 237);
});
test('enrichChart uses real loudness', () => { const c = fakeChart({ duration: 64 }), sr = 8000, ch = new Float32Array(64 * sr).map((_, i) => Math.sin(i) * (i > 32 * sr ? .8 : .1)), e = enrichChart(c, { channels: [ch], sampleRate: sr }); assert.ok(e.energy.values[500] > .9 && e.energy.values[100] < .3); });
