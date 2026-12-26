import { SR, compress, echo, eq, gain, mixInto, mtof, noiseGen, reverb } from './dsp.js';
import { amp, leadString, pluck } from './guitar.js';
import { renderDrums } from './drums.js';
import { gang, sub808, synthNote, voice } from './synth.js';
/** Turns a Score into sound, in pieces that add up: one instrument, one synth layer or one side of the rhythm guitars per job. */
const stereo = (n) => [new Float32Array(n), new Float32Array(n)];
const secs = (S, ev) => ev.map(e => ({ ...e, t: S.time(e.beat), dur: e.len * 60 / S.bpm })).sort((a, b) => a.t - b.t);

/** Double-tracked rhythm guitar: two takes with their own timing, tuning, pick position and cabinet. */
function rhythm(S, n, ev, { preset = 'crunch', width = .92, seed = 3, drive = 0, level = 1, bright = .55, side }) {
  const di = [new Float32Array(n), new Float32Array(n)], hits = secs(S, ev), q = 60 / S.bpm;
  di.forEach((out, k) => { if (side !== undefined && side !== k) return;
    const rnd = noiseGen(seed + k * 977); for (const h of hits) { const mute = h.f.has('m') ? .82 : h.f.has('x') ? 1 : 0, strokes = h.f.has('z') ? Math.round(h.dur / (q / S.trem)) : 1; for (let s = 0; s < strokes; s++) { const t = h.t + s * h.dur / strokes + rnd() * .0016 + (k ? .0009 : 0), d = h.dur / strokes; h.notes.forEach((m, i) => pluck(out, t + i * (mute ? .0007 : .0016), mtof(m + (k ? .035 : -.025) + rnd() * .02), { stop: h.f.has('x') ? .02 : Math.max(.03, d - (d > .15 ? .012 : .004)), vel: h.vel * (.93 + .07 * rnd()) * (i ? .82 : 1) * (s % 2 ? .88 : 1), mute, bright: bright + (k ? .06 : -.03), pickPos: k ? .13 : .18, t60: 6 - i, seed: seed * 71 + Math.round(h.beat * 48) * 3 + i + k * 5000 + s, release: mute ? .01 : .016 })); } }
  });
  amp(di[0], di[1], preset, { seed, drive, only: side }); const [l, r] = stereo(n), a = (1 + width) / 2, b = (1 - width) / 2; for (let i = 0; i < n; i++) { l[i] = (di[0][i] * a + di[1][i] * b) * level; r[i] = (di[1][i] * a + di[0][i] * b) * level; } return [l, r];
}
/** Lead guitar with ducked delay and plate. */
function lead(S, n, ev, { preset = 'lead', delay = .75, wet = .22, verb = .2, level = 1, drive = 0, bright = .75, seed = 21, vibDepth = .3 }) {
  const di = new Float32Array(n), r0 = new Float32Array(n), hits = secs(S, ev); const mono = [], extra = []; for (const h of hits) { const strokes = h.f.has('z') ? Math.round(h.dur * S.bpm / 60 * S.trem) : 1; for (let k = 0; k < strokes; k++) mono.push({ t: h.t + k * h.dur / strokes, dur: h.dur / strokes, midi: h.notes[h.notes.length > 1 ? 1 : 0], vel: h.vel, legato: h.f.has('h') || h.f.has('t'), slide: h.f.has('s'), bend: h.bend, vib: h.f.has('v'), mute: h.f.has('m'), pinch: h.f.has('p') }); if (h.notes.length > 1) h.notes.forEach((m, i) => { if (i !== 1) extra.push({ h, m }); }); }
  leadString(di, mono, { bright, seed, vibDepth }); for (const { h, m } of extra) pluck(di, h.t + .001, mtof(m), { stop: h.dur, vel: h.vel * .8, bright, seed: seed + m }); amp(di, r0, preset, { seed, drive, mono: true });
  const [l, r] = [di, r0]; compress(l, r, { thresh: -16, ratio: 3, attack: .004, release: .12, makeup: 2 }); const sl = l.slice(), sr = r.slice(); eq(sl, ['hp', 350], ['lp', 4200]); eq(sr, ['hp', 350], ['lp', 4200]); echo(l, r, sl, sr, { time: delay * 60 / S.bpm, fb: .34, mix: wet }); reverb(l, r, sl, sr, { time: 1.9, mix: verb, pre: .03 }); gain(l, level); gain(r, level); return [l, r];
}
/** Clean electric: two slightly detuned strings per note, light amp, chorus-like width. */
function clean(S, n, ev, { level = 1, verb = .3, wet = .2, delay = .75, seed = 41, bright = .6 }) {
  const l = new Float32Array(n), r = new Float32Array(n); for (const h of secs(S, ev)) h.notes.forEach((m, i) => { const o = { stop: h.dur, vel: h.vel * .8, bright, pickPos: .22, t60: 4.5, seed: seed + m + Math.round(h.beat * 8) }; pluck(l, h.t + i * .004, mtof(m - .05), o); pluck(r, h.t + i * .004 + .0006, mtof(m + .05), { ...o, seed: o.seed + 7 }); }); amp(l, r, 'clean', { seed }); compress(l, r, { thresh: -20, ratio: 3, makeup: 3 }); const a = l.slice(), b = r.slice(); eq(a, ['hp', 300]); eq(b, ['hp', 300]); echo(l, r, a, b, { time: delay * 60 / S.bpm, fb: .3, mix: wet }); reverb(l, r, a, b, { time: 2.2, mix: verb }); gain(l, level); gain(r, level); return [l, r];
}
/** Picked electric bass: string, a little grit in parallel, tight compression. */
function bass(S, n, ev, { grit = .35, level = 1, bright = .5, seed = 61 }) {
  const l = new Float32Array(n); for (const h of secs(S, ev)) pluck(l, h.t, mtof(h.notes[0]), { stop: Math.max(.04, h.dur - .012), vel: h.vel * (h.f.has('m') ? .9 : 1), mute: h.f.has('m') ? .25 : 0, bright, pickPos: .12, pickup: .2, t60: 4, seed: seed + Math.round(h.beat * 16), release: .02 });
  const g = l.slice(), g2 = new Float32Array(n); amp(g, g2, 'crunch', { seed, mono: true, drive: -4 }); eq(g, ['hp', 300], ['lp', 2600]); eq(l, ['ls', 100, 12], ['peak', 420, .7, -4], ['lp', 1800, .6]); mixInto(l, g, 0, grit * .9); compress(l, l, { thresh: -18, ratio: 5, attack: .006, release: .1, makeup: 5 }); eq(l, ['hp', 36, .8]); gain(l, level); return [l, l];
}
/** Sequenced synths repeat themselves: every distinct note is rendered twice at most (two takes, so repeats do not sound stamped) and then copied. */
function sequence(l, r, hits, p) {
  const takes = new Map(), count = new Map();
  for (const h of hits) for (const m of h.notes) { const dur = Math.max(.03, h.dur * (p.gate || 1)), id = `${m}|${dur.toFixed(4)}|${h.vel}`, k = count.get(id) || 0; count.set(id, k + 1); const key = id + '|' + k % 2; let b = takes.get(key); if (!b) { b = stereo(Math.ceil((dur + (p.r ?? .08) * 3) * SR) + 4); synthNote(b[0], b[1], 0, { ...p, midi: m, dur, vel: h.vel, take: k }); takes.set(key, b); } const at = Math.round(h.t * SR); mixInto(l, b[0], at); mixInto(r, b[1], at); }
}
function synths(S, n, layers) {
  const [L, R] = stereo(n);
  for (const p of layers) {
    const ev = S.parts[p.part]; if (!ev) continue; const [l, r] = stereo(n);
    if (p.kind === 'voice') voice(l, r, secs(S, ev).map(h => ({ t: h.t, dur: h.dur * .96, midi: h.notes[0], vel: h.vel, vowel: p.vowels ? p.vowels[Math.round(h.beat * 2) % p.vowels.length] : 'a', legato: h.f.has('h') || h.f.has('s') })), p); else if (p.kind === '808') for (const h of secs(S, ev)) sub808(l, r, h.t, { midi: h.notes[0], glideTo: h.notes[1], dur: h.dur, vel: h.vel, ...p }); else sequence(l, r, secs(S, ev), p);
    if (p.eq) { eq(l, ...p.eq); eq(r, ...p.eq); } if (p.pump) pump(S, l, r, p.pump); const a = p.delay || p.verb ? l.slice() : l, b = p.delay || p.verb ? r.slice() : r; if (p.delay) echo(l, r, a, b, { time: p.delay * 60 / S.bpm, fb: .35, mix: p.wet || .25 }); if (p.verb) reverb(l, r, a, b, { time: p.verbTime || 2, mix: p.verb }); mixInto(L, l, 0, p.level ?? 1); mixInto(R, r, 0, p.level ?? 1);
  }
  return [L, R];
}
/** Sidechain: ducks on every kick. */
function pump(S, l, r, depth) { const env = new Float32Array(l.length); for (const h of S.drums) if (h.d === 'kick') { const a = Math.round(S.time(h.beat) * SR), n = Math.round(.22 * SR); for (let i = 0; i < n && a + i < env.length; i++) { const u = i / n, v = Math.min(1, i / 120) * (1 - u) * (1 - u); if (v > env[a + i]) env[a + i] = v; } } for (let i = 0; i < l.length; i++) { const g = 1 - depth * env[i]; l[i] *= g; r[i] *= g; } }

const KINDS = { rhythm, lead, clean, bass }, COST = { rhythm: 4, lead: 4, clean: 4, drums: 3, bass: 2, synths: 2 };
/** The independent jobs of a song, slowest first. */
export const partsOf = ({ stems }) => stems.flatMap((s, stem) => s.tracks.flatMap((x, track) => (x.kind === 'rhythm' ? [{ side: 0 }, { side: 1 }] : x.kind === 'synths' ? x.layers.map((_, layer) => ({ layer })) : [{}]).map(o => ({ stem, track, ...o, cost: COST[x.kind] })))).sort((a, b) => b.cost - a.cost);
/** @returns {{l:Float32Array, r:Float32Array, at:number}|null} `at` = first sample; null when the song has no notes for this part */
export function renderPart(S, stems, { stem, track, layer, side }) {
  const x = stems[stem].tracks[track], ev = x.kind === 'drums' ? [...S.drums, ...S.shouts] : S.parts[x.kind === 'synths' ? x.layers[layer].part : x.part]; if (!ev?.length) return null;
  // only the stretch where this instrument plays, plus room for echoes to die away
  let a = 1e9, b = 0; for (const e of ev) { a = Math.min(a, S.time(e.beat)); b = Math.max(b, S.time(e.beat + (e.len || 0))); } a = Math.max(0, a - .1); b = Math.min(S.duration, b + 6); const n = Math.ceil((b - a) * SR), at = Math.round(a * SR); S = Object.create(S, { time: { value: (beat) => S0.time(beat) - at / SR } }); const S0 = Object.getPrototypeOf(S); let out;
  if (x.kind === 'drums') { out = stereo(n); renderDrums(out[0], out[1], S.drums.map(h => ({ ...h, t: S.time(h.beat) })).sort((a, b) => a.t - b.t), x.kit, x); if (S.shouts.length) { const [a, b] = stereo(n); gang(a, b, S.shouts.map(h => ({ t: S.time(h.beat), v: h.v })), x.gang || {}); const c = a.slice(), d = b.slice(); reverb(a, b, c, d, { time: 1.8, mix: .5 }); mixInto(out[0], a, 0, x.shout ?? .5); mixInto(out[1], b, 0, x.shout ?? .5); } if (x.crush) compress(out[0], out[1], { thresh: -14, ratio: 3, attack: .012, release: .09, makeup: x.crush }); }
  else out = x.kind === 'synths' ? synths(S, n, [x.layers[layer]]) : KINDS[x.kind](S, n, ev, { ...x, side });
  const [l, r] = out; for (const y of l === r ? [l] : out) { if (x.eq) eq(y, ...x.eq); if (x.gain !== undefined) gain(y, x.gain); } return { l, r, at };
}
