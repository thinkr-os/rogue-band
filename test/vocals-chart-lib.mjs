// Shared by the vocals-chart tests: wav files, a singing synthesiser with known notes, scores.
import fs from 'node:fs';
export function readWav(file) {
  const b = fs.readFileSync(file); let o = 12, fmt = null; while (o + 8 <= b.length) { const id = b.toString('latin1', o, o + 4), len = b.readUInt32LE(o + 4), at = o + 8; if (id === 'fmt ') fmt = { tag: b.readUInt16LE(at), ch: b.readUInt16LE(at + 2), rate: b.readUInt32LE(at + 4), bits: b.readUInt16LE(at + 14) }; else if (id === 'data') { const n = Math.min(len, b.length - at), w = fmt.bits / 8, N = Math.floor(n / w / fmt.ch), out = Array.from({ length: fmt.ch }, () => new Float32Array(N)); for (let i = 0, p = at; i < N; i++) for (let c = 0; c < fmt.ch; c++, p += w) out[c][i] = fmt.bits === 32 ? (fmt.tag === 3 || fmt.tag === 65534 ? b.readFloatLE(p) : b.readInt32LE(p) / 2147483648) : fmt.bits === 24 ? b.readIntLE(p, 3) / 8388608 : b.readInt16LE(p) / 32768; return { channels: out, sampleRate: fmt.rate }; } o = at + len + (len & 1); }
  throw new Error('no data in ' + file);
}
import { SONGS } from '../src/library/demo/songs/index.js';
import { partsOf, renderPart } from '../src/library/demo/band.js';
import { SR } from '../src/library/demo/dsp.js';
/** The sung lines of the demo songs, rendered alone, with the notes they were rendered from. */
export function demoVoices(only) {
  const out = []; for (const s of SONGS) {
    if (only && s.meta.id !== only) continue; const S = s.build(), voices = []; let L = null, R = null;
    for (const j of partsOf(s.mix)) { const x = s.mix.stems[j.stem].tracks[j.track], p = x.kind === 'synths' && x.layers[j.layer]; if (!p || p.kind !== 'voice') continue; const r = renderPart(S, s.mix.stems, j); if (!r) continue; const n = Math.ceil(S.duration * SR); L ??= new Float32Array(n); R ??= new Float32Array(n); for (let i = 0; i < r.l.length && r.at + i < n; i++) { L[r.at + i] += r.l[i]; R[r.at + i] += r.r[i]; } voices.push({ name: p.part, level: p.level, notes: S.parts[p.part].map(e => ({ t: S.time(e.beat), dur: e.len * 60 / S.bpm * .96, midi: e.notes[0] })).sort((a, b) => a.t - b.t) }); }
    if (voices.length) out.push({ id: s.meta.id, channels: [L, R], sampleRate: SR, duration: S.duration, voices });
  } return out;
}
/** Pitch path against truth(t) → midi|0. Returns shares of the truly voiced frames. */
export function pitchScore(T, truth, hop = .01) {
  let v = 0, ok = 0, chroma = 0, heard = 0, un = 0, fa = 0; for (let i = 0; i < T.n; i++) { const m = truth(i * hop); if (m > 0) { v++; if (T.midi[i]) heard++; const d = T.midi[i] ? T.midi[i] - m : 99; if (Math.abs(d) <= .5) ok++; if (d !== 99 && Math.abs(d - 12 * Math.round(d / 12)) <= .5) chroma++; } else if (m === 0) { un++; if (T.midi[i]) fa++; } }
  return { voiced: v, within50: ok / v, chroma: chroma / v, recall: heard / v, falseAlarm: fa / Math.max(1, un) };
}
const VOWEL = new Set([10, 11, 12, 13, 14, 15, 16, 21, 22, 23, 27, 28, 35, 36, 43, 44]);
/** Offline text-to-speech made by vocals-chart-tts.ps1: words with start times, syllables as [start of the consonant, start of the vowel]. */
export function readTts(base) {
  const j = JSON.parse(fs.readFileSync(base + '.json', 'utf8').replace(/^\uFEFF/, '')), w = readWav(base + '.wav'), k = 16000 / w.sampleRate /* SAPI counts time at the 16 kHz of its voices */, ev = j.events.map(e => ({ ...e, t: e.t * k, ...(e.d && { d: e.d * k }) })).sort((a, b) => a.t - b.t || (a.w ? -1 : 1)), words = ev.filter(e => e.w).map(e => ({ t: e.t, text: e.w })), ph = ev.filter(e => e.p !== undefined).map(e => ({ id: String(e.p).charCodeAt(0), t: e.t, d: e.d })), syl = [];
  ph.forEach((p, i) => { p.v = VOWEL.has(p.id); p.end = ph[i + 1]?.t ?? p.t + p.d; if (!p.v) return; const wd = words.findLast(x => x.t <= p.t + 1e-6); let a = i; while (a > 0 && !ph[a - 1].v && ph[a - 1].id > 9 && ph[a - 1].t >= (wd?.t ?? 0) - 1e-6 && (i - a < 1 || ph[a - 1].t === wd?.t || i - a < 2 && [31, 38, 46, 47].includes(ph[a].id))) a--; syl.push({ t: ph[a].t, v: p.t, end: p.end, word: words.indexOf(wd) }); });
  words.forEach((x, i) => { const last = ph.findLast(p => p.id > 9 && p.t < (words[i + 1]?.t ?? 1e9) - 1e-6); x.end = last ? last.end : x.t + .2; }); return { ...j, ...w, words, syl, ph };
}
/** Greedy one-to-one matching of times. ok(a, b) decides. */
export function match(found, truth, near) { let i = 0, hit = 0; const err = [], used = []; for (const t of truth) { while (i < found.length && near(found[i], t) < 0) i++; if (i < found.length && near(found[i], t) === 0) { err.push(found[i].t - t.t); used.push([found[i], t]); hit++; i++; } } return { hit, precision: hit / Math.max(1, found.length), recall: hit / Math.max(1, truth.length), f: 2 * hit / Math.max(1, found.length + truth.length), err, used }; }
export const quant = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
/** vocadito (CC BY 4.0, Zenodo 5578807): solo singing with pitch and note truth. */
export function vocadito(dir) {
  const out = [], csv = (f) => fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).map(l => l.split(',').map(Number)).filter(r => !isNaN(r[0])); for (let k = 1; k <= 40; k++) {
    const wav = [`${dir}/Audio/vocadito_${k}.wav`].find(f => fs.existsSync(f)); if (!wav) continue; const f0 = csv(`${dir}/Annotations/F0/vocadito_${k}_f0.csv`), hop = f0[1][0] - f0[0][0], notes = ['A1', 'A2'].map(a => csv(`${dir}/Annotations/Notes/vocadito_${k}_notes${a}.csv`).map(([t, hz, dur]) => ({ t, dur, midi: 69 + 12 * Math.log2(hz / 440) })));
    out.push({ k, load: () => readWav(wav), f0, truth: (t) => { const i = Math.round((t - f0[0][0]) / hop), h = f0[i]?.[1] || 0; return h > 0 ? 69 + 12 * Math.log2(h / 440) : 0; }, notes });
  } return out;
}
/** listen() of a whole file, kept on disk: hearing a song takes seconds, the rest is tried many times. Delete the folder when pitch.js or onsets.js change. */
export async function heardOnce(file, dir = 'test/out/vocals/listened') {
  const v8 = await import('node:v8'), { Ear } = await import('../src/vocals/chart/core.js'), f = `${dir}/${file.split(/[\\/]/).at(-1)}.bin`; if (fs.existsSync(f)) { const { centre, ...H } = v8.deserialize(fs.readFileSync(f)); H.T.centre = centre && ((i) => centre[Math.max(0, Math.min(centre.length - 1, Math.floor(i / 50)))]); return H; }
  const w = readWav(file), t0 = performance.now(), E = new Ear({ sampleRate: w.sampleRate, seconds: w.channels[0].length / w.sampleRate, stereo: w.channels.length > 1 }), B = 1 << 17; for (let a = 0; a < w.channels[0].length; a += B) E.push(w.channels[0].subarray(a, a + B), w.channels[1]?.subarray(a, a + B)); const H = E.finish(); H.took = Math.round(performance.now() - t0);
  const { C, centre, ...T } = H.T; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, v8.serialize({ ...H, T, centre: centre && Float32Array.from({ length: Math.ceil(H.n / 50) + 1 }, (_, i) => centre(i * 50)) })); return H;
}
