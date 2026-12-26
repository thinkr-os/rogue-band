// A real voice sings the real chart of the real song: true vocal stem → room → the microphone ear (src/vocals/ear, in Node) → VocalSession. Charts come from the real game (test/vocals-proof-charts.mjs).
//   node test/vocals-proof.mjs <song> [cases=own,up12,…|all] [difficulties=easy,medium,expert]      LINES=1 lists every line that is not at least good.  Frames are kept in test/out/band/proof/frames until the ear changes.
import fs from 'node:fs'; import os from 'node:os'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { add, bleed, decode, noise, rms, SR } from './ear-lib.mjs'; import { listen } from './ear-eval.mjs'; import { VocalSession } from '../src/game/index.js';
try { os.setPriority(15); } catch { }
export const P = 'test/out/band/proof', LATE = 25, tag = crypto.createHash('md5').update(['src/vocals/ear/dsp', 'src/audio/dsp'].flatMap(d => fs.readdirSync(d).map(f => fs.readFileSync(`${d}/${f}`))).join() + 'ago').digest('hex').slice(0, 6);
export const chartOf = (s) => JSON.parse(fs.readFileSync(`${P}/charts/${s}.json`, 'utf8')), offsets = fs.existsSync(`${P}/offsets.json`) ? JSON.parse(fs.readFileSync(`${P}/offsets.json`, 'utf8')) : {};
/** Where the voice comes from: the true stem for the multitrack songs, the separated voice for the others. Seconds of the song as the game hears it. */
export function voiceOf(s, { pitch = 0 } = {}) {
  const file = fs.existsSync(`${P}/voice/${s}.wav`) ? `${P}/voice/${s}.wav` : null; let x;
  if (file) { const f = pitch ? `${P}/voice/${s}.p${pitch}.wav` : file; if (!fs.existsSync(f)) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-af', `rubberband=pitch=${2 ** (pitch / 12)}:formant=preserved:pitchq=quality`, f]); x = decode(f, { ch: 1 })[0]; const o = Math.round((offsets[s]?.ms || 0) * 48); return shift(x, o); }
  const i = JSON.parse(fs.readFileSync(`${P}/charts/${s}.info.json`)), raw = `${P}/charts/${s}.voice.i16`, args = ['-v', 'error', '-f', 's16le', '-ar', String(i.rate.voice), '-ac', '1', '-i', raw]; const b = execFileSync('ffmpeg', [...args, ...(pitch ? ['-af', `rubberband=pitch=${2 ** (pitch / 12)}:formant=preserved:pitchq=quality`] : []), '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 }); return new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
}
/** Later by n samples (earlier when negative). */
export const shift = (x, n) => { const y = new Float32Array(x.length); if (n >= 0) y.set(x.subarray(0, x.length - n), n); else y.set(x.subarray(-n), 0); return y; };
const loudRms = (x) => { const e = []; for (let i = 0; i + 2400 < x.length; i += 2400) { const r = rms(x, i, i + 2400); if (r > .003) e.push(r * r); } e.sort((a, b) => b - a); const k = e.slice(0, Math.ceil(e.length * .7)); return Math.sqrt(k.reduce((a, b) => a + b, 0) / Math.max(1, k.length)) || 1; }, scaled = (x, g) => x.map(v => v * g);
/** Everything at the microphone. Voice at -20 dBFS while it sings, room noise -62. */
async function micOf(s, kind, mix) {
  const V = (o) => { const x = voiceOf(s, o); return scaled(x, .1 / loudRms(x)); }, room = (x) => add(x, noise(x.length, .0008, 5)), K = 60 / chartOf(s).tempo.bpm;
  const m = /^(up|down)(\d+)$/.exec(kind); if (m) return room(V({ pitch: m[1] === 'up' ? +m[2] : -m[2] }));
  const b = /^(bleed|karaoke|onlybleed|onlykaraoke)(\d+)$/.exec(kind); if (b) { const from = b[1].endsWith('karaoke') ? minus(mix, voiceOf(s)) : mix, y = await bleed(from, { level: .1 * 10 ** (-b[2] / 20), delay: .08, rt: .4, seed: 3 }); return room(b[1].startsWith('only') ? y : add(V(), y.subarray(0, mix[0].length))); }
  if (kind === 'own' || kind === 'alone') return room(V()); if (kind === 'detune') return room(V({ pitch: .2 })); if (kind === 'late') return room(shift(V(), Math.round(K / 2 * SR))); if (kind === 'late100') return room(shift(V(), .1 * SR)); if (kind === 'quiet') return room(scaled(V(), .178)); if (kind === 'silence') return room(new Float32Array(mix[0].length));
  if (kind === 'other') { const x = voiceOf(/widow/.test(s) ? 'singwithme' : 'widow'); return room(scaled(x, .1 / loudRms(x))); }
  if (kind === 'talk') { const w = [0, 1, 2, 4, 5, 6, 7].map(i => decode(`test/out/band/vc/tts${i}.wav`, { ch: 1 })[0]), n = mix[0].length, y = new Float32Array(n); for (let o = 0, i = 0; o < n; i++) { const x = w[i % w.length]; y.set(x.subarray(0, Math.min(x.length, n - o)), o); o += x.length; } return room(scaled(y, .1 / loudRms(y))); }
  if (kind === 'clicks' || kind === 'onlyclicks') { const n = mix[0].length, y = new Float32Array(n); let r = 1; const u = () => (r = r * 16807 % 2147483647) / 2147483647, burst = (t, f, d, g, hiss) => { const o = Math.round(t * SR); for (let i = 0; i < d * 6 * SR && o + i < n; i++) y[o + i] += g * Math.exp(-i / SR / d) * (hiss * (u() * 2 - 1) + (1 - hiss) * Math.sin(2 * Math.PI * f * i / SR)); }; for (let t = 1; t < n / SR - 1; t += K / 2) if (u() < .8) burst(t + u() * .02, 1700 + 1200 * u(), .004, .09 + .06 * u(), .6); for (let t = 1; t < n / SR - 1; t += K) burst(t + u() * .02, 65 + 15 * u(), .06, .12, .04); return room(kind === 'clicks' ? add(V(), y) : y); }
  throw new Error('no such case ' + kind);
}
/** Here the microphone signal is the very recording that is in the song. No living singer is: the echo canceller would (rightly) take it for the loudspeakers. So in these cases the speakers play the song without the voice; 'detune' (20 cents) and the other keys keep it. */
const TWIN = /^(own|late|late100|quiet|clicks|bleed\d+|(only)?karaoke\d+)$/;
const minus = (mix, v) => { const g = 1; return mix.map(c => c.map((x, i) => x - g * (v[i] || 0))); };
/** Voice frames as src/vocals/ear/index.js hands them over: [t, midi, clarity, level, onset, voiced, shout + seconds since the syllable began] */
export async function framesOf(s, kind) {
  const f = `${P}/frames/${s}.${kind}.${tag}.bin`; fs.mkdirSync(`${P}/frames`, { recursive: true }); if (fs.existsSync(f)) { const b = fs.readFileSync(f); return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
  const mix = decode(`${P}/songs/${s}.mp3`), mo = Math.round((offsets[s]?.mp3 || 0) * 48), ref = mix.map(c => shift(c, mo)), mic = await micOf(s, kind, ref), F = listen(mic, kind === 'alone' ? null : TWIN.test(kind) ? minus(ref, voiceOf(s)) : ref, kind.includes('bleed') || kind.includes('karaoke') ? { delay: NaN } : {}), o = new Float64Array(F.length * 7); F.forEach((q, i) => o.set([q.t, q.midi, q.clarity, q.level, q.onset, +q.voiced, +q.shout + (q.ago || 0)], i * 7)); fs.writeFileSync(f + '.tmp', Buffer.from(o.buffer)); fs.renameSync(f + '.tmp', f); return o;
}
export function judgeIt(chart, F, { difficulty, tilt = 0, ...o }) {
  const s = new VocalSession({ chart, difficulty, assist: { noFail: true }, ...o }), verdicts = []; s.on('verdict', e => verdicts.push(e)); const n = F.length / 7, end = chart.duration + 1; let k = 0;
  for (let i = -60; i / 60 < end; i++) { const w = i / 60; for (; k < n && F[k * 7] + tilt <= w - .045; k++) { const q = k * 7, t = F[q] + tilt, ms = t * 1000 + 1e5; s.frame({ t: ms, player: 0, midi: F[q + 1], clarity: F[q + 2], level: F[q + 3], onset: F[q + 4], onsetAt: F[q + 4] ? ms - LATE - (F[q + 6] % 1) * 1000 : 0, voiced: !!F[q + 5] }, t); if (F[q + 6] >= 1) s.shout(t); } s.update(w); } return { r: s.finish(), s, verdicts };
}
export const CASES = ['own', 'up12', 'down12', 'up1', 'up2', 'down2', 'late', 'late100', 'other', 'talk', 'silence', 'quiet', 'clicks', 'onlyclicks', 'bleed20', 'bleed12', 'onlybleed20', 'onlybleed12', 'karaoke12', 'onlykaraoke12'];
if (process.argv[1].replace(/\\/g, '/').endsWith('/vocals-proof.mjs')) {
  const [song, which = 'own', diffs = 'easy,medium,expert'] = process.argv.slice(2), chart = chartOf(song), list = which === 'all' ? CASES : which.split(',');
  for (const kind of list) { const F = await framesOf(song, kind); for (const d of diffs.split(',')) { const { r, verdicts } = judgeIt(chart, F, { difficulty: d }), c = {}; for (const v of verdicts) c[v.verdict] = (c[v.verdict] || 0) + 1; const v = r.vocals || {};
    console.log(`${song.padEnd(12)} ${kind.padEnd(13)} ${d.padEnd(7)} ${r.percent.toFixed(1).padStart(5)} %  ${r.stars} stars  lines ${r.hits}/${r.total}  ${['perfect', 'great', 'good', 'close', 'miss'].map(k => `${k} ${c[k] || 0}`).join(' ')}  | ${v.offCents?.toFixed(0)} cents, entries ${v.startMs?.toFixed(0)} ms${r.words ? `, words ${v.words?.hit}/${r.words}` : ''}`);
    if (process.env.LINES) for (const e of verdicts) if (!['perfect', 'great'].includes(e.verdict)) { const l = e.line; console.log(`      ${l.t.toFixed(1).padStart(6)}-${l.end.toFixed(1)} ${e.verdict.padEnd(6)} ${(e.pct * 100).toFixed(0).padStart(3)} %  ${l.spoken ? 'SPOKEN' : 'sung'} ${l.text.slice(0, 80)}`); } } }
}
