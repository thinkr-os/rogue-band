/**
 * Charts from separated stems against what was really played, next to the chart of the mix. Real sound, real ears.
 *   node test/parts/bench.mjs demo [part of a song id | all] [real|clean|good|poor ...]     the game's demo songs
 *   node test/parts/bench.mjs guitarset [part of a name | all] [real|good|poor ...]     GuitarSet's sixth player (CC BY 4.0, never trained on; his note times are written 11 ms late, taken off here) with a drummer and a bass player in his tempo
 *   node test/parts/bench.mjs gtechs     two pieces on an electric guitar through an amplifier (Guitar-TECHS, CC BY 4.0, never trained on), alone: only the ears (its MIDI is 21 ms late, taken off here)
 *   node test/parts/bench.mjs mixes      writes the mixes for test/parts/separate.py, which takes them apart with the nets the game ships: level "real"
 *   node test/parts/bench.mjs tune [demo | gs | part of a name] [real|poor]     strokes and pitches of guitar and bass for other thresholds of decode()
 * good and poor are an imitation of a separator (lib.mjs). A song per process, four at a time.
 * Writes test/out/band/parts/bench/*.json; "summary <what> <level>" averages what is there.
 */
import fs from 'node:fs'; import { fork } from 'node:child_process'; import os from 'node:os'; import path from 'node:path';
import * as L from './lib.mjs';
import { mtof } from '../../src/library/demo/dsp.js';
import { renderDrums } from '../../src/library/demo/drums.js';
import { pluck } from '../../src/library/demo/guitar.js';
import { analyzeCore } from '../../src/analysis/core-analysis.js';
import { chartFromStemsCore } from '../../src/analysis/parts/core.js';
import { decode } from '../../src/analysis/parts/transcribe.js';
import { parseMidi } from '../../src/library/chart/midi.js';
import { frameEnergy, presence } from '../../src/stems/presence.js';
try { os.setPriority(19); } catch { }
let [what = 'demo', which = 'all', ...levels] = process.argv.slice(2); const DF = ['beginner', 'easy', 'medium', 'hard', 'expert'], ms = () => performance.now();
export const LEVELS = { real: 'nets', clean: null, good: { blur: 2, noise: .5, leak: .01 }, poor: { blur: 3, noise: .9, leak: .02 } };
const out = [], REAL = path.join(L.OUT, 'real');

/** What the ears alone get right: strokes within 40 ms, and pitches of the strokes they found. */
export function ears(heard, truth) { const T = L.strikes(truth), t = T.map(n => n.t), h = heard.map(n => n.t), p = L.pair(t, h, .04); let tp = 0, fp = 0, fn = 0, ok = 0, pitched = 0; for (const [i, j] of p) { const a = T[i].midi.filter(x => x >= 24 && x < 96), b = heard[j].ps; if (T[i].dead) continue; pitched++; const c = b.filter(x => a.includes(x)).length; tp += c; fp += b.length - c; fn += a.length - c; if (b.length && a.length && b[0] === a[0]) ok++; } const d = p.map(([i, j]) => (h[j] - t[i]) * 1000); return { n: t.length, heard: h.length, recall: p.length / t.length, precision: p.length / Math.max(1, h.length), off: L.median(d.map(Math.abs)), bias: L.median(d), pitchP: tp / Math.max(1, tp + fp), pitchR: tp / Math.max(1, tp + fn), lowest: ok / Math.max(1, pitched) }; }
const pc = (x) => (x * 100).toFixed(1).padStart(5);
export const earLine = (e) => `strokes R ${pc(e.recall)} P ${pc(e.precision)} | pitches R ${pc(e.pitchR)} P ${pc(e.pitchP)} | lowest note right ${pc(e.lowest)} | off ${e.off.toFixed(1)} ms, bias ${e.bias.toFixed(1)}   (${e.n} true, ${e.heard} heard)`;

function run(name, parts, truth, songId, real) {
  const mix = L.mixOf(parts), t0 = ms(), base = analyzeCore({ channels: mix, sampleRate: L.SR, songId }), t1 = ms(), dbg = {}, chart = chartFromStemsCore({ stems: real ? asStored(parts, mix, songId) : L.stemsOf(parts, { songId }), base }, { debug: dbg, model: L.EARS }), t2 = ms(), rec = { name, seconds: +(mix[0].length / L.SR).toFixed(1), msBase: Math.round(t1 - t0), ms: Math.round(t2 - t1), bpm: base.tempo.bpm, from: chart.parts.guitar.from, ears: {}, parts: L.grade(chart, truth), mix: L.grade(base, truth), bass: truth.bass ? L.grade(chart, truth, 'bass') : null, bassMix: truth.bass ? L.grade(base, truth, 'bass') : null };
  // what was heard, for work on the charting alone (test/parts/replay.mjs)
  fs.mkdirSync(path.join(L.OUT, 'heard' + L.TAG), { recursive: true }); fs.writeFileSync(path.join(L.OUT, 'heard' + L.TAG, name + '.json'), JSON.stringify({ name, base, truth, heard: Object.fromEntries(Object.entries(dbg.heard ?? {}).map(([k, l]) => [k, l.map(({ t, end, ps, conf, str, slur, mute }) => ({ t, end, ps, conf, str, slur, mute }))])) }));
  console.log(`\n== ${name}: ${rec.seconds} s of music, ${rec.ms} ms (mix chart ${rec.msBase} ms), guitar from ${chart.parts.guitar.from.map(f => `${f.source} ${f.t.toFixed(0)}-${f.end.toFixed(0)}`).join(', ')}`); for (const k of Object.keys(dbg.heard ?? {})) if (truth[k]) { rec.ears[k] = ears(dbg.heard[k], truth[k]); console.log(`  ears ${k.padEnd(6)} ${earLine(rec.ears[k])}`); } else console.log(`  ears ${k.padEnd(6)} heard ${dbg.heard[k].length} where nothing is played`);
  console.log(' guitar, from the stems\n' + L.row(rec.parts) + '\n guitar, from the mix\n' + L.row(rec.mix)); if (rec.bass) console.log(' bass, from the stems\n' + L.row(rec.bass) + '\n bass, from the mix\n' + L.row(rec.bassMix)); out.push(rec); fs.writeFileSync(path.join(L.OUT, `bench${L.TAG}/${what}-${which}-${levels.join('+') || 'default'}.json`), JSON.stringify(out)); return { chart, base, dbg };
}
/** level and present the way src/stems works them out */
function asStored(parts, mix, songId) { const e = frameEnergy(mix), o = {}; for (const k of L.PARTS) { const q = parts[k] && presence(parts[k], e); o[k] = q && q.present > 0 ? { channels: parts[k], level: q.level, present: q.present } : null; } return { songId, sampleRate: L.SR, duration: mix[0].length / L.SR, parts: o }; }
const i16 = (f) => { const b = fs.readFileSync(f), i = new Int16Array(b.buffer, b.byteOffset, b.length >> 1), o = new Float32Array(i.length); for (let k = 0; k < i.length; k++) o[k] = i[k] / 32767; return o; };
const real = (name) => Object.fromEntries(L.PARTS.map(k => [k, [0, 1].map(i => i16(`${REAL}/${name}/${k}${i}.i16`))]));
/** Everything there is to test on: { name, parts, truth } one after the other, parts rendered or read from disk. */
function* cases(kind) {
  if (kind === 'demo') { for (const id of L.DEMOS) if (which === 'all' || id.includes(which)) { const d = L.demo(id); yield { name: id, parts: d.parts, truth: d.truth }; } return; }
  const root = path.join(L.OUT, '../dl/parts-guitarset'), files = fs.readdirSync(root + '/mix').filter(f => /^05_.*\.wav$/.test(f));
  for (const [i, f] of files.entries()) {
    if (which !== 'all' && !f.includes(which)) continue;
    const k = f.replace(/_mix\.wav$/, ''), g = wav(fs.readFileSync(`${root}/mix/${f}`)), A = JSON.parse(fs.readFileSync(`${root}/jams/${k}.jams`)).annotations, rows = (ns, n = 9) => A.filter(a => a.namespace === ns).slice(0, n).flatMap(a => Array.isArray(a.data) ? a.data : a.data.time.map((t, i) => ({ time: t, duration: a.data.duration[i], value: a.data.value[i] }))), notes = rows('note_midi').map(x => ({ t: x.time - .011, dur: x.duration, midi: [Math.round(x.value)] })).sort((a, b) => a.t - b.t);
    const dr = band(rows('beat_position'), rows('chord', 1), g.length, i), rms = (c) => Math.sqrt(c.reduce((s, v) => s + v * v, 0) / c.length), G = g.slice(), s = rms(dr.drums[0]) * 1.1 / rms(g); for (let j = 0; j < G.length; j++) G[j] *= s;
    const parts = { guitar: [G, G.slice()], drums: dr.drums, bass: dr.bass }; let top = 0; for (const c of L.mixOf(parts)) for (const v of c) top = Math.max(top, Math.abs(v)); for (const c of new Set(Object.values(parts).flat())) for (let j = 0; j < c.length; j++) c[j] *= .9 / top; yield { name: 'gs-' + k, parts, truth: { guitar: notes, bass: dr.notes } };
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const children = (names) => { const todo = [...names], one = () => { const n = todo.shift(); if (!n) return; const c = fork(import.meta.filename, [what, n, ...levels], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] }), b = []; c.stdout.on('data', d => b.push(d)); c.on('exit', (code) => { process.stdout.write(Buffer.concat(b)); if (code) { console.log(n, 'failed'); process.exitCode = 1; } one(); if (!--left) summary(what, levels); }); }; let left = todo.length; for (let i = 0; i < 4; i++) one(); };
  fs.mkdirSync(path.join(L.OUT, 'bench' + L.TAG), { recursive: true });
  if (what === 'summary') summary(which, levels);
  else if (which === 'all' && what === 'demo') children(L.DEMOS);
  else if (which === 'all' && what === 'guitarset') children(fs.readdirSync(path.join(L.OUT, '../dl/parts-guitarset/mix')).filter(f => /^05_.*\.wav$/.test(f)).map(f => f.replace(/_mix\.wav$/, '')));
  else if (what === 'mixes') for (const kind of ['demo', 'guitarset']) for (const c of cases(kind)) { const dir = path.join(REAL, c.name); if (fs.existsSync(dir + '/mix1.i16')) continue; fs.mkdirSync(dir, { recursive: true }); L.mixOf(c.parts).forEach((x, i) => L.save(`${dir}/mix${i}.i16`, x)); console.log(c.name); }
  else if (what === 'gtechs') {
    const dir = path.join(L.OUT, '../dl/parts-gtechs/p3'); for (const n of ['11', '12']) for (const kind of ['micamp', 'directinput']) { if (!fs.existsSync(`${dir}/${kind}_${n}.wav`)) continue; const x = wav(fs.readFileSync(`${dir}/${kind}_${n}.wav`)), b = fs.readFileSync(`${dir}/midi_${n}.mid`), heard = L.hear({ guitar: [x, x] }, 'guitar'); console.log(`${kind} ${n}: ${earLine(ears(heard, L.midiNotes(parseMidi(b)).map(n => ({ ...n, t: n.t - .021 }))))}`); }
  }
  else if (what === 'tune') {
    const l = levels[0] ?? 'real', acc = {}, names = fs.readdirSync(REAL).filter(d => which === 'all' || (which === 'demo' ? d.startsWith('demo') : d.includes(which))); which = 'all'; for (const n of names) { const kind = n.startsWith('gs-') ? 'guitarset' : 'demo'; which = n.replace('gs-', ''); const c = cases(kind).next().value, p = l === 'real' ? real(n) : L.imitateSeparator(c.parts, LEVELS[l]); for (const k of ['guitar', 'bass']) { if (!c.truth[k]) continue; const { ear, seconds } = L.hear(p, k, undefined, true); for (const strike of [.26, .34, .42, .5]) for (const pitch of [.3, .36, .44, .52]) { const e = ears(decode(ear, seconds, { strike, pitch }), c.truth[k]), a = (acc[k + ` strike ${strike} pitch ${pitch}`] ??= []); a.push([e.recall, e.precision, e.pitchR, e.pitchP, e.lowest]); } } }
    for (const [k, a] of Object.entries(acc)) { const m = [0, 1, 2, 3, 4].map(i => a.reduce((s, x) => s + x[i], 0) / a.length), f = (x, y) => 2 * x * y / (x + y); console.log(k.padEnd(32), 'strokes R', pc(m[0]), 'P', pc(m[1]), 'F', pc(f(m[0], m[1])), '| pitches R', pc(m[2]), 'P', pc(m[3]), 'F', pc(f(m[2], m[3])), '| lowest', pc(m[4]), `(${a.length})`); }
  }
  else for (const c of cases(what)) for (const l of levels.length ? levels : ['real', 'poor']) {
    if (l === 'real' && !fs.existsSync(`${REAL}/${c.name}/done`)) { console.log(`${c.name}: not taken apart yet (test/parts/separate.py)`); continue; }
    const p = l === 'real' ? real(c.name) : LEVELS[l] ? L.imitateSeparator(c.parts, LEVELS[l]) : c.parts; console.log(`\n${c.name} ${l}: ${Object.keys(c.parts).map(k => `${k} ${L.sdr(c.parts[k], p[k]).toFixed(1)}`).join('  ')} dB`); run(`${c.name} ${l}`, p, c.truth, c.name, l === 'real');
  }
}
/** Means over the songs measured so far, for every level asked for (all of them otherwise). */
function summary(kind, levels) {
  const all = fs.readdirSync(path.join(L.OUT, 'bench' + L.TAG)).filter(f => f.startsWith(kind + '-') && !f.startsWith(kind + '-all')).map(f => path.join(L.OUT, 'bench' + L.TAG, f)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs).flatMap(f => JSON.parse(fs.readFileSync(f))), names = levels.length ? levels : ['real', 'clean', 'good', 'poor'];
  for (const l of names) { const out = [...new Map(all.filter(o => o.name.endsWith(' ' + l)).map(o => [o.name, o])).values()]; if (!out.length) continue; const mean = (f) => { const v = out.map(f).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
    console.log(`\nMEAN of ${out.length} ${kind} ${l}`); for (const k of ['guitar', 'bass', 'keys', 'other']) if (out.some(o => o.ears[k])) console.log('ears', k.padEnd(7), 'strokes R', pc(mean(o => o.ears[k]?.recall)), 'P', pc(mean(o => o.ears[k]?.precision)), 'pitches R', pc(mean(o => o.ears[k]?.pitchR)), 'P', pc(mean(o => o.ears[k]?.pitchP)), 'lowest right', pc(mean(o => o.ears[k]?.lowest)), 'off', mean(o => o.ears[k]?.off).toFixed(1));
    for (const [n, g] of [['guitar from stems', 'parts'], ['guitar from mix', 'mix'], ['bass from stems', 'bass'], ['bass from mix', 'bassMix']]) for (const d of DF) if (out.some(o => o[g])) console.log(n.padEnd(18), d.padEnd(9), 'recall', pc(mean(o => o[g]?.[d].recall)), 'where it leads', pc(mean(o => o[g]?.[d].recallWhereLeading)), 'precision', pc(mean(o => o[g]?.[d].precision)), 'on the instrument', pc(mean(o => o[g]?.[d].onInstrument)), 'off', mean(o => o[g]?.[d].off).toFixed(1), 'notes', mean(o => o[g]?.[d].n).toFixed(0)); }
}
/** Drums and bass on the beats and chord roots GuitarSet's players were given. */
function band(beats, chords, n, seed) {
  const st = () => [new Float32Array(n), new Float32Array(n)], T = beats.map(b => b.time), hits = [], notes = [], drums = st(), bass = new Float32Array(n), R = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, rock = seed % 3; for (let i = 0; i < T.length; i++) { const t = T[i], d = (T[i + 1] ?? t + .5) - t, p = beats[i].value.position; hits.push({ t, d: p % 2 ? 'kick' : 'snare', v: .9 }, { t, d: 'hat', v: .7 }, { t: t + d / 2, d: 'hat', v: .5 }); if (rock && p === 3) hits.push({ t: t + d / 2, d: 'kick', v: .8 });
    const c = chords.find(q => t >= q.time - .01 && t < q.time + q.duration - .01), m = c && /^([A-G])([#b]?)/.exec(c.value); if (!m) continue; const root = 28 + ((R[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) - 4 + 24) % 12); if (p === 1 || p === 3 || rock === 2) { notes.push({ t, dur: d * .8, midi: [p === 3 && rock === 1 ? root + 7 : root] }); if (rock === 1 && p === 3) notes.push({ t: t + d / 2, dur: d * .4, midi: [root] }); } }
  renderDrums(drums[0], drums[1], hits.sort((a, b) => a.t - b.t), ['rock', 'arena', 'retro'][rock], { seed: seed + 3 }); notes.sort((a, b) => a.t - b.t).forEach((x, i) => pluck(bass, x.t, mtof(x.midi[0]), { stop: x.dur, bright: .35, pickPos: .3, t60: 3, seed: i + 1 })); const e = Math.sqrt(drums[0].reduce((s, v) => s + v * v, 0) / n) * .9 / (Math.sqrt(bass.reduce((s, v) => s + v * v, 0) / n) || 1); for (let i = 0; i < n; i++) bass[i] *= e; return { drums, bass: [bass, bass.slice()], notes };
}
function wav(b) { let p = 12, ch = 1, sr = 44100, bits = 16, o = null; while (p + 8 <= b.length) { const k = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4); if (k === 'fmt ') { ch = b.readUInt16LE(p + 10); sr = b.readUInt32LE(p + 12); bits = b.readUInt16LE(p + 22); } if (k === 'data') { const N = Math.floor(Math.min(n, b.length - p - 8) / ch / (bits / 8)); o = new Float32Array(N); for (let i = 0; i < N; i++) { let v = 0; for (let c = 0; c < ch; c++) { const q = p + 8 + (i * ch + c) * bits / 8; v += bits === 16 ? b.readInt16LE(q) / 32768 : bits === 24 ? b.readIntLE(q, 3) / 8388608 : b.readFloatLE(q); } o[i] = v / ch; } } p += 8 + n + (n & 1); } return sr === L.SR ? o : resample(o, sr, L.SR); }
function resample(x, a, b) { const n = Math.floor(x.length * b / a), o = new Float32Array(n), W = 24; for (let i = 0; i < n; i++) { const p = i * a / b, k = Math.floor(p); let s = 0; for (let j = k - W + 1; j <= k + W; j++) { if (j < 0 || j >= x.length) continue; const u = p - j, v = Math.PI * u; s += x[j] * (u ? Math.sin(v) / v : 1) * (.5 + .5 * Math.cos(v / W)); } o[i] = s; } return o; }
