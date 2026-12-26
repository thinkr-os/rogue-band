// Test bench for the note charts: the demo songs rendered part by part with their exact notes, an imitation of a separator, and the measurements.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { SR, mixInto, noiseGen } from '../../src/library/demo/dsp.js';
import { partsOf, renderPart } from '../../src/library/demo/band.js';
import { SONGS } from '../../src/library/demo/songs/index.js';
import { rng } from '../../src/core/rng.js';
import { gainOf, piece } from '../../src/analysis/parts/core.js';
import { MODEL } from '../../src/analysis/parts/model.js';
import { PartEars } from '../../src/analysis/parts/transcribe.js';
export { SR };
export const OUT = path.resolve(import.meta.dirname, '../out/band/parts'), PARTS = ['guitar', 'bass', 'drums', 'vocals', 'keys', 'other'], DEMOS = SONGS.map(s => s.meta.id);
/** Which stem a good separator would put each instrument of the demo band in. */
const HOME = (x, layer) => x.kind === 'drums' ? 'drums' : x.kind === 'bass' ? 'bass' : ['rhythm', 'lead', 'clean'].includes(x.kind) ? 'guitar' : layer.kind === 'voice' ? 'vocals' : layer.kind === '808' || layer.part === 'bass' ? 'bass' : ['keytar', 'arp', 'organ', 'bell', 'lead'].includes(layer.part) ? 'keys' : 'other';
/** Notes of a part as they sound: tremolo written out stroke by stroke. */
function heard(S, part, home) {
  const out = []; for (const e of S.parts[part] || []) { const t = S.time(e.beat), dur = e.len * 60 / S.bpm, z = e.f.has('z') && home === 'guitar', n = z ? Math.max(1, Math.round(e.len * S.trem)) : 1; for (let k = 0; k < n; k++) out.push({ t: t + k * dur / n, dur: dur / n, midi: [...e.notes].sort((a, b) => a - b), part, roll: z, slur: e.f.has('h') || e.f.has('t') || e.f.has('s'), mute: e.f.has('m') || e.f.has('x'), dead: e.f.has('x'), bend: e.bend }); } return out;
}
/** Other ears than the ones in the game: PARTS_MODEL=<module written by export.py> PARTS_TAG=<name for their own result folders>. */
export const TAG = process.env.PARTS_TAG ? '-' + process.env.PARTS_TAG : '', EARS = process.env.PARTS_MODEL ? (await import(pathToFileURL(path.resolve(process.env.PARTS_MODEL)))).MODEL : MODEL;
export const save = (f, a) => { const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.max(-32767, Math.min(32767, Math.round(a[i] * 32767))); fs.writeFileSync(f, Buffer.from(o.buffer)); };
const load = (f) => { const b = fs.readFileSync(f), i = new Int16Array(b.buffer, b.byteOffset, b.length >> 1), o = new Float32Array(i.length); for (let k = 0; k < i.length; k++) o[k] = i[k] / 32767; return o; };
/** {id, S, chart, sampleRate, duration, parts: {guitar: [L, R], ...}, truth: {guitar: notes, ...}}. Rendered once, then read from test/out. */
export function demo(id) {
  const song = SONGS.find(s => s.meta.id === id), S = song.build(), dir = path.join(OUT, 'demo', id), truth = {}, seen = new Set(), n = Math.ceil(S.duration * SR), parts = {};
  for (const j of partsOf(song.mix)) { const st = song.mix.stems[j.stem], x = st.tracks[j.track], layer = x.kind === 'synths' ? x.layers[j.layer] : null, h = HOME(x, layer), part = layer ? layer.part : x.part, key = h + part; if (part && !seen.has(key) && S.parts[part]) { seen.add(key); (truth[h] ??= []).push(...heard(S, part, h)); } }
  for (const k in truth) truth[k].sort((a, b) => a.t - b.t);
  if (!fs.existsSync(dir + '/done')) { fs.mkdirSync(dir, { recursive: true }); const bus = {}; for (const j of partsOf(song.mix)) { const st = song.mix.stems[j.stem], x = st.tracks[j.track], p = renderPart(S, song.mix.stems, j); if (!p) continue; const h = HOME(x, x.kind === 'synths' ? x.layers[j.layer] : null), b = bus[h] ??= [new Float32Array(n), new Float32Array(n)], g = .5 * (st.gain ?? 1); mixInto(b[0], p.l, p.at, g); mixInto(b[1], p.r, p.at, g); } for (const h in bus) bus[h].forEach((c, i) => save(`${dir}/${h}${i}.i16`, c)); fs.writeFileSync(dir + '/done', Object.keys(bus).join()); }
  for (const h of fs.readFileSync(dir + '/done', 'utf8').split(',')) parts[h] = [0, 1].map(i => load(`${dir}/${h}${i}.i16`)); return { id, S, chart: S.toChart(id), sampleRate: SR, duration: n / SR, parts, truth };
}
export const mixOf = (parts) => { const all = Object.values(parts), n = all[0][0].length; return [0, 1].map(c => { const o = new Float32Array(n); for (const p of all) { const x = p[c] ?? p[0]; for (let i = 0; i < n; i++) o[i] += x[i]; } return o; }); };

// ------------------------------------------------------------------ an imitation of a separator
class FFT { constructor(n) { this.n = n; this.c = new Float64Array(n / 2); this.s = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { this.c[i] = Math.cos(2 * Math.PI * i / n); this.s[i] = -Math.sin(2 * Math.PI * i / n); } this.r = new Uint32Array(n); const b = Math.log2(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < b; k++) v |= (i >> k & 1) << (b - 1 - k); this.r[i] = v; } }
  run(re, im, inv) { const { n, c, s, r } = this, g = inv ? -1 : 1; for (let i = 0; i < n; i++) { const j = r[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let z = 2; z <= n; z <<= 1) { const h = z >> 1, st = n / z; for (let k = 0, w = 0; k < h; k++, w += st) { const wr = c[w], wi = s[w] * g; for (let i = k; i < n; i += z) { const j = i + h, a = re[j] * wr - im[j] * wi, b = re[j] * wi + im[j] * wr; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; } } } if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; } } }
/**
 * Takes a mix apart the way networks do: a soft mask per part on a 4096-point spectrogram, computed from blurred, noisy versions of the true parts,
 * so that parts leak into each other where they overlap, plus a little of everything everywhere. The parts still add up to the mix.
 * sdr is roughly 8 to 11 dB for a guitar at blur 3, noise .9: what good separators reach on real music.
 */
export function imitateSeparator(parts, { seed = 1, blur = 3, noise = .9, leak = .02 } = {}) {
  const N = 4096, H = 1024, keys = Object.keys(parts), n = parts[keys[0]][0].length, F = Math.ceil(n / H) + 4, win = Float64Array.from({ length: N }, (_, i) => Math.sin(Math.PI * (i + .5) / N) ** 2 * Math.sqrt(2 / 3)), fft = new FFT(N), K = N / 2 + 1, out = {}, r = noiseGen(seed * 977 + 5), mix = mixOf(parts); for (const k of keys) out[k] = [new Float32Array(n), new Float32Array(n)];
  const re = new Float64Array(N), im = new Float64Array(N), frame = (l, q, f) => { const o = (f - 2) * H; for (let i = 0; i < N; i++) { const j = o + i, w = win[i]; re[i] = j >= 0 && j < n ? l[j] * w : 0; im[i] = j >= 0 && j < n ? q[j] * w : 0; } fft.run(re, im); }, mag = keys.map(() => new Float32Array(K)), prev = keys.map(() => new Float32Array(K)), wob = keys.map(() => Float32Array.from({ length: 40 }, () => r())), M = keys.map(() => new Float32Array(K)), tr = new Float64Array(N), ti = new Float64Array(N), norm = new Float32Array(n);
  for (let f = 0; f < F; f++) {
    keys.forEach((k, p) => { frame(parts[k][0], parts[k][1] ?? parts[k][0], f); const m = mag[p], q = new Float32Array(K); for (let i = 0; i < K; i++) { const j = (N - i) & (N - 1); q[i] = Math.sqrt(re[i] ** 2 + im[i] ** 2 + re[j] ** 2 + im[j] ** 2); } for (let i = 0; i < K; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - blur); j <= Math.min(K - 1, i + blur); j++) { s += q[j]; c++; } const v = s / c * .7 + prev[p][i] * .3; prev[p][i] = v; m[i] = v; } if (f % 6 === 0) for (let i = 0; i < 40; i++) wob[p][i] = .5 * wob[p][i] + .8 * r(); });
    for (let i = 0; i < K; i++) { let s = 1e-9; for (let p = 0; p < keys.length; p++) { const b = Math.min(38.99, Math.log2(1 + i / 4) * 4.3), a = Math.floor(b), w = wob[p][a] + (wob[p][a + 1] - wob[p][a]) * (b - a), v = (mag[p][i] + 1e-7) ** 1.6 * Math.exp(noise * (1.3 * w + .7 * r())); M[p][i] = v; s += v; } for (let p = 0; p < keys.length; p++) M[p][i] = (1 - leak * keys.length) * M[p][i] / s + leak; }
    frame(mix[0], mix[1], f); tr.set(re); ti.set(im); keys.forEach((k, p) => { for (let i = 0; i < N; i++) { const g = M[p][i < K ? i : N - i]; re[i] = tr[i] * g; im[i] = ti[i] * g; } fft.run(re, im, true); const o = (f - 2) * H; for (let i = 0; i < N; i++) { const j = o + i; if (j >= 0 && j < n) { out[k][0][j] += re[i] * win[i]; out[k][1][j] += im[i] * win[i]; if (!p) norm[j] += win[i] ** 2; } } });
  }
  for (const k of keys) for (const c of out[k]) for (let i = 0; i < n; i++) c[i] /= norm[i] || 1; return out;
}
export function sdr(ref, est) { let s = 0, e = 0; ref.forEach((x, c) => { for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; e += (x[i] - est[c][i]) ** 2; } }); return 10 * Math.log10(s / (e + 1e-12)); }
/** Stems object of the contract from raw channel pairs. */
export function stemsOf(parts, { songId = 'test', sampleRate = SR } = {}) { const rms = (c) => { let s = 0; for (const x of c) for (let i = 0; i < x.length; i += 7) s += x[i] * x[i]; return Math.sqrt(s * 7 / (c.length * c[0].length)); }, lv = Object.fromEntries(Object.entries(parts).map(([k, c]) => [k, rms(c)])), top = Math.max(...Object.values(lv)); return { songId, sampleRate, duration: Object.values(parts)[0][0].length / sampleRate, parts: Object.fromEntries(PARTS.map(k => [k, parts[k] && lv[k] > top * .004 ? { channels: parts[k], level: lv[k], present: Math.min(1, lv[k] / top * 3) } : null])) }; }

// ------------------------------------------------------------------ measuring
/** Attacks closer than `gap` count as one: [{t, midi:[..], ...}] */
export function strikes(notes, gap = .03) { const o = []; for (const n of [...notes].sort((a, b) => a.t - b.t)) { const p = o.at(-1); if (p && n.t - p.t < gap) { p.midi = [...new Set([...p.midi, ...n.midi])].sort((a, b) => a - b); p.slur = p.slur && n.slur; p.roll = p.roll && n.roll; } else o.push({ ...n, midi: [...n.midi] }); } return o; }
/** One to one in time order. Returns pairs of indices. */
export function pair(a, b, tol) { const o = []; let i = 0, j = 0; while (i < a.length && j < b.length) { const d = a[i] - b[j]; if (Math.abs(d) <= tol) { if (j + 1 < b.length && Math.abs(a[i] - b[j + 1]) < Math.abs(d)) { j++; continue; } if (i + 1 < a.length && Math.abs(a[i + 1] - b[j]) < Math.abs(d)) { i++; continue; } o.push([i++, j++]); } else if (d < 0) i++; else j++; } return o; }
export const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
/** True notes as if the ears had heard them, with their usual slips: strokes missed, strokes invented, pitches off by an octave, times a little wrong. */
export function heardFrom(notes, { miss = 0, extra = 0, wrong = 0, jitter = 0, seed = 1, duration = 200 } = {}) {
  const r = rng(seed), o = []; for (const n of strikes(notes)) { if (r() < miss) continue; const ps = n.dead ? [] : n.midi.map(p => r() < wrong ? p + 12 : p); o.push({ t: n.t + (r() + r() - 1) * jitter, end: n.t + n.dur * .95, ps: [...new Set(ps)].sort((a, b) => a - b), conf: .6 + .4 * r(), str: .75 + .4 * r() - (n.mute ? .2 : 0), slur: n.slur ? .85 : .05, mute: n.mute ? .9 : .05 }); }
  for (let i = 0; i < notes.length * extra; i++) { const t = r() * duration; o.push({ t, end: t + .1, ps: [r.int(40, 76)], conf: .36 + .25 * r(), str: .3 + .3 * r(), slur: .1, mute: .1 }); } o.sort((a, b) => a.t - b.t); return o.filter((e, i) => !i || e.t - o[i - 1].t > .036);
}
const G = 'GRYBO'; export const show = (n) => n.lanes === 0 ? 'P' : [...G].filter((_, i) => n.lanes >> i & 1).join('') + (n.kind === 1 ? '^' : n.kind === 2 ? '`' : n.kind === 3 ? '%' : '') + (n.dur ? '~' : '');
/** A stretch of chart as text on a 16-step grid per bar, for eyes. */
export function tab(notes, beats, a, z, bpb = 4) { const o = []; for (let i = a; i < z; i++) { const cells = Array(16).fill('.'); for (const n of notes) { const t0 = beats[i * bpb], t1 = beats[(i + 1) * bpb]; if (n.t >= t0 - .02 && n.t < t1 - .02) { const k = Math.round((n.t - t0) / (t1 - t0) * 16); cells[k] = (cells[k] === '.' ? '' : cells[k] + '|') + show(n); } } o.push(String(i).padStart(3) + ' ' + cells.map(c => c.padEnd(3)).join(' ')); } return o.join('\n'); }
/** Demo song without sound: score, true notes and the hand-made chart. */
export function score(id) { const song = SONGS.find(s => s.meta.id === id), S = song.build(), truth = {}, seen = new Set(); for (const j of partsOf(song.mix)) { const x = song.mix.stems[j.stem].tracks[j.track], layer = x.kind === 'synths' ? x.layers[j.layer] : null, h = HOME(x, layer), part = layer ? layer.part : x.part; if (part && !seen.has(h + part) && S.parts[part]) { seen.add(h + part); (truth[h] ??= []).push(...heard(S, part, h)); } } for (const k in truth) truth[k].sort((a, b) => a.t - b.t); return { id, S, chart: S.toChart(id), duration: S.duration, truth }; }

/**
 * A chart against what was really played. truth: {guitar: notes, bass: ..., ...}; track 'guitar' or 'bass'.
 * recall: share of the instrument's own strokes that are in the chart within 40 ms (strokes of a tremolo count once per roll). precision: share of
 * chart notes that sit on a stroke of the instrument they claim to be (n.src, or anything pitched where they claim the mix or nothing).
 * onAny: share on a stroke of any pitched instrument, whatever they claim: the number to hold against a chart of the mix, which claims nothing.
 * off: median distance in ms, bias: median signed distance.
 */
export function grade(chart, truth, track = 'guitar', { tol = .04 } = {}) {
  const out = {}, all = strikes(Object.entries(truth).filter(([k]) => k !== 'vocals' && k !== 'drums').flatMap(([, l]) => l)), of = Object.fromEntries(Object.entries(truth).map(([k, l]) => [k, strikes(l)])), T = (l) => l.map(n => n.t), own = of[track] ?? [];
  // tremolo is one event per run
  const single = []; let run = null; for (const n of own) { if (n.roll) { if (run && n.t - run.last < .13) { run.last = n.t; continue; } run = { ...n, last: n.t }; single.push(run); } else { run = null; single.push(n); } }
  const from = chart.parts?.[track]?.from ?? [{ t: 0, end: chart.duration, source: 'mix' }], leads = single.filter(n => from.some(f => f.source === track && n.t >= f.t && n.t < f.end)), real = strikes(single, .068);
  for (const d of ['beginner', 'easy', 'medium', 'hard', 'expert']) {
    const N = chart.tracks[track][d], t = T(N), roll = N.filter(n => n.kind === 3), inRoll = (x) => roll.some(r => x >= r.t - .04 && x <= r.t + r.dur + .05), hit = (l) => { const p = pair(T(l), t, tol), s = new Set(p.map(x => x[0])); return l.length ? l.filter((n, i) => s.has(i) || inRoll(n.t)).length / l.length : 1; };
    let good = 0, n = 0; const dt = [], by = {}; for (const x of N) { const src = x.src && x.src !== 'mix' ? of[x.src] : all, a = src ? T(src) : [], i = near(a, x.t), e = i < 0 ? 1 : x.t - a[i]; n++; const k = by[x.src ?? 'mix'] ??= [0, 0]; k[1]++; if (Math.abs(e) <= tol) { good++; k[0]++; dt.push(e * 1000); } }
    const g = T(own); let onOwn = 0; for (const x of N) { const i = near(g, x.t); if (i >= 0 && Math.abs(x.t - g[i]) <= tol) onOwn++; } const any = T(all); let onAny = 0; for (const x of N) { const i = near(any, x.t); if (i >= 0 && Math.abs(x.t - any[i]) <= tol) onAny++; }
    out[d] = { n, recall: hit(real), recallWhereLeading: leads.length ? hit(strikes(leads, .068)) : null, precision: n ? good / n : 1, onInstrument: n ? onOwn / n : 1, onAny: n ? onAny / n : 1, off: median(dt.map(Math.abs)), bias: median(dt), by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, `${v[0]}/${v[1]}`])) };
  } return out;
}
const near = (a, t) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < t) lo = m + 1; else hi = m; } return !a.length ? -1 : lo === a.length ? lo - 1 : lo && t - a[lo - 1] < a[lo] - t ? lo - 1 : lo; };
export const row = (g) => Object.entries(g).map(([d, x]) => `${d.padEnd(8)} n ${String(x.n).padStart(4)}  recall ${(x.recall * 100).toFixed(1).padStart(5)}%${x.recallWhereLeading === null ? '' : ` (where it leads ${(x.recallWhereLeading * 100).toFixed(1)}%)`}  precision ${(x.precision * 100).toFixed(1).padStart(5)}%  on the instrument ${(x.onInstrument * 100).toFixed(1).padStart(5)}%  off ${x.off.toFixed(1)} ms bias ${x.bias.toFixed(1)}  ${Object.entries(x.by).map(([k, v]) => k + ' ' + v).join(', ')}`).join('\n');
/** Only the ears: what is heard in one of the parts, without any charting. */
export function hear(parts, name, model = EARS, raw = false) { const stems = stemsOf(parts), n = parts[name][0].length, ears = new PartEars({ sampleRate: SR, gain: gainOf(stems), seconds: n / SR, names: [name], model }); for (let i = 0; i < n; i += SR * 3) { const p = piece(stems, [name], i, Math.min(n, i + SR * 3)); ears.push(p.mix, p.stems); } const heard = ears.finish()[name]; return raw ? { ear: ears.ears[0], seconds: n / SR, heard } : heard; }
/** Notes of a parsed MIDI file in seconds: [{t, dur, midi: [p]}] */
export function midiNotes(m) {
  const all = m.tracks.flatMap(t => t.events).filter(e => ['tempo', 'on', 'off'].includes(e.type)).map((e, i) => ({ e, i })).sort((a, b) => a.e.tick - b.e.tick || (a.e.type === 'on') - (b.e.type === 'on') || a.i - b.i).map(x => x.e), open = new Map(), out = []; let t = 0, last = 0, bpm = 120;
  for (const e of all) { t += (e.tick - last) / m.resolution * 60 / bpm; last = e.tick; if (e.type === 'tempo') { bpm = e.bpm; continue; } const k = e.ch * 128 + e.note, o = open.get(k); if (o) { o.dur = t - o.t; open.delete(k); } if (e.type === 'on') { const n = { t, dur: .1, midi: [e.note] }; open.set(k, n); out.push(n); } } return out.sort((a, b) => a.t - b.t);
}
