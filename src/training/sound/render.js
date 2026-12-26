import { SR, compress, db, eq, gain, mixInto, mtof, noiseGen, reverb } from '../../library/demo/dsp.js';
import { amp, leadString, pluck } from '../../library/demo/guitar.js';
import { makeKit } from '../../library/demo/drums.js';
import { renderPart } from '../../library/demo/band.js';
import { lufs } from '../../library/demo/master.js';
import { STYLES, styleOf } from './styles.js';
import { eventsOf, keyOf, roleOf } from './theory.js';
import { arrange } from './arrange.js';
/** Turns riffs into sound. Runs in the sound worker (and in Node for tests); nothing here touches Web Audio. */

/** Samples in front of the first beat, for picks and sticks that come a hair early. */
export const PRE = 960;
const TAIL = 2.4, stereo = (n) => [new Float32Array(n), new Float32Array(n)], kits = new Map(), kitOf = (name) => { let k = kits.get(name); if (!k) kits.set(name, k = makeKit(name, 7)); return k; };
/** Synthesise the drums of a style ahead of time, so the first riff is not the slow one. */
export function warmStyle(style) { const st = STYLES[styleOf(style)], kit = kitOf(st.kit); for (const g of st.grooves) for (const d in g.r) kit.get(d); for (const d of ['kick', 'snare', 'ghost', 'tom1', 'tom2', 'tom3', 'crash', 'crash2', 'rim', 'pedal']) kit.get(d); }

/** The demo songs' drum renderer builds its kit anew for every call; riffs come every few seconds, so this one keeps the kits. */
function drums(hits, name, n, { room = 1, seed = 1 } = {}) {
  const kit = kitOf(name), [l, r] = stereo(n), [sl, sr] = stereo(n), count = {}; let open = null;
  const place = (e, x, at, g, end) => { const gl = g * e.pan[0], gr = g * e.pan[1], rs = e.room, stop = Math.min(x.length, n - at, end - at), f0 = end < at + x.length ? stop - 700 : stop; for (let k = Math.max(0, -at); k < stop; k++) { const v = k > f0 ? x[k] * (stop - k) / 700 : x[k], a = v * gl, b = v * gr; l[at + k] += a; r[at + k] += b; sl[at + k] += a * rs; sr[at + k] += b * rs; } };
  for (const h of hits) {
    const e = kit.get(h.d, h.len), i = count[h.d] = (count[h.d] ?? seed % 5) + 1, x = e.s[i % e.s.length], at = Math.round(h.t * SR), hat = h.d === 'hat' || h.d === 'pedal' || h.d === 'ohat';
    if (hat && open) { place(open.e, open.x, open.at, open.g, Math.max(open.at + 720, at + 700)); open = null; } // closing the hat chokes it
    if (h.d === 'ohat') open = { e, x, at, g: e.g * h.v }; else place(e, x, at, e.g * h.v, Infinity);
  }
  if (open) place(open.e, open.x, open.at, open.g, Infinity);
  reverb(l, r, sl, sr, { time: kit.K.roomTime, mix: kit.K.room * 5 * room, pre: .012, damp: .28, size: .7, lowCut: 180, highCut: 7500, gate: kit.K.gate || 0 }); return [l, r];
}
/** Cuts silence off the end and fades what is left over the last few milliseconds. */
function trim(chs, least) { let n = chs[0].length; const loud = (i) => chs.some(x => Math.abs(x[i]) > 6e-5); while (n > least && !loud(n - 1)) n -= 16; n = Math.max(least, n); const f = Math.min(2400, n >> 2), out = chs.map(x => x.slice(0, n)); for (const x of out) for (let i = 0; i < f; i++) x[n - 1 - i] *= i / f; return out; }

/** Backing for one pass (or a bridge). @returns {{L, R, pre, bars}} the first beat is at sample `pre`; cymbals and rooms ring past the end */
export function renderBack(job) {
  const { S, tracks, style } = arrange(job, { pre: PRE / SR, tail: TAIL }), n = Math.ceil(S.duration * SR), [L, R] = drums(S.drums, style.kit, n, { room: style.roomScale, seed: job.dir.seed });
  if (style.crush) compress(L, R, { thresh: -14, ratio: 3, attack: .012, release: .09, makeup: style.crush }); for (const x of [L, R]) { if (style.drumEq.length) eq(x, ...style.drumEq); gain(x, .95); }
  for (const t of tracks) for (const part of t.kind === 'synths' ? t.layers.map((_, layer) => ({ layer })) : [{}]) { const p = renderPart(S, [{ tracks: [t] }], { stem: 0, track: 0, ...part }); if (p) { mixInto(L, p.l, p.at); mixInto(R, p.r, p.at); } }
  const g = db(style.trim); for (const x of [L, R]) { eq(x, ['hp', 30, .7], ...style.tone); gain(x, g); }
  const [l, r] = trim([L, R], Math.round((S.duration - TAIL) * SR)); return { L: l, R: r, pre: PRE };
}

/** Loudness of the band without the guitar, per style (LUFS before the bus, measured over the whole riff book): the guitar is levelled against it. */
const BAND = { hardrock: -10.1, metal: -11.1, thrash: -10.7, stoner: -10.2, punk: -10, blues: -11.2, arena: -10, funk: -10.8, synthwave: -11.1, hiphop: -12.4, trapmetal: -11.7 };
/** High, sparse or thin riffs come out quieter than chords; this brings every riff to within a decibel or so of the band without flattening it. */
function level(out, style) { const a0 = Math.min(...out.map(v => v.at)), n = Math.max(...out.map(v => v.at + v.L.length)) - a0, L = new Float32Array(n), R = new Float32Array(n); for (const v of out) for (let i = 0, o = v.at - a0; i < v.L.length; i++) { L[o + i] += v.L[i]; R[o + i] += v.R[i]; } const is = lufs(L, R); if (is < -40) return; const g = db(Math.max(-4, Math.min(5, (BAND[style] + .8 - is) * .8))); for (const v of out) { gain(v.L, g); if (v.R !== v.L) gain(v.R, g); } }

/** How long an unsustained note rings (seconds), by part. */
const RING = { riff: .42, lead: .5, short: .17 };
/**
 * Every note as something a hand does: when, how long it sounds, muted or not, and on which of a few independent strings ("voices").
 * Notes that sound at the same time but are judged apart (a held note under a run) never share a voice, so each can be silenced or bent alone.
 */
export function performance(riff, bpm) {
  const key = keyOf(riff), ev = eventsOf(riff, key), role = roleOf(ev), style = styleOf(riff.style), q = 60 / bpm, end = riff.bars * riff.beatsPerBar * q, heavy = !['funk', 'hiphop', 'synthwave', 'blues'].includes(style), low = Math.min(...ev.map(e => e.p[0])), chords = ev.some(e => e.p.length > 1), marked = riff.art?.some?.(a => /[mx]/.test(a || '')), ends = [], out = [];
  ev.forEach((e, k) => {
    const n = riff.notes[e.i], t = e.beat * q, gap = Math.min(e.gap * q, end - t + .005), pv = ev[k - 1], nx = ev[k + 1], single = e.p.length === 1, hold = n.dur > 0, scale = q * riff.bpm / 60; // scale: how much slower or faster than written
    const mute = n.mute ?? (/[mx]/.test(e.art) ? true : marked ? false : role === 'riff' && heavy && single && !hold && e.kind === 0 && gap < .32 && e.p[0] <= low + (chords ? 1 : 0) && e.p[0] < 53 && (chords || pv?.p[0] === e.p[0] || nx?.p[0] === e.p[0]));
    const legato = e.kind === 1 || e.kind === 2, tieNext = nx && (nx.kind === 1 || nx.kind === 2) && nx.p.length === 1 && single && gap < .4, ring = STYLES[style].lead[role].short ? RING.short + (e.accent > .6 ? .12 : 0) : RING[role];
    let dur = hold || e.kind === 3 ? Math.max(.05, n.dur * scale) : tieNext ? gap : Math.min(gap * (mute ? .94 : .97), ring); if (e.kind !== 3 && hold && dur > gap && dur - gap < .03) dur = gap; dur = Math.min(dur, Math.max(.05, end - t + .02));
    const was = out.at(-1); let v = was && ends[was.voice] <= t + .012 ? was.voice : ends.findIndex(z => z <= t + .012); if (v < 0) v = ends.length; if (v > 3) { v = 3; } ends[v] = t + dur;
    out.push({ i: e.i, t, dur, p: e.p, kind: e.kind, hold, mute, sing: e.art.includes('v'), legato: legato && was?.voice === v && t - was.t < .45 && was.p.length === 1 && single, vel: (mute ? .92 : .9) + .16 * e.accent, voice: v });
  });
  return { list: out, role, style, voices: ends.length, end };
}

/** Player's part, dry: one stereo stem per voice, plus the regions that belong to each note. @returns {{voices:[{L, R, at, regions:[{i, a, b, hold}]}], fx}} */
export function renderLead({ riff, bpm }) {
  const { list, role, style, voices, end } = performance(riff, bpm), st = STYLES[style], tone = st.lead[role], double = role === 'riff', out = [];
  for (let v = 0; v < voices; v++) {
    const own = list.filter(e => e.voice === v); if (!own.length) continue; const t0 = own[0].t, at = Math.round(t0 * SR) - PRE, last = Math.max(...own.map(e => e.t + e.dur)), n = Math.ceil((last + .3) * SR) - at, di = stereo(n);
    di.forEach((x, side) => {
      if (side && !double) return; const rnd = noiseGen(31 + side * 977 + v * 71), cents = double ? side ? .03 : -.02 : 0, string = [];
      for (const e of own) {
        const t = e.t - at / SR + (double ? rnd() * .0009 + (side ? .0005 : 0) : 0), strokes = e.kind === 3 ? Math.max(1, Math.round(e.dur * strokeRate(bpm))) : 1;
        for (let s = 0; s < strokes; s++) {
          const ts = t + s * e.dur / strokes, d = e.dur / strokes, vel = e.vel * (s % 2 ? .88 : 1);
          if (e.p.length === 1 && !e.mute) string.push({ t: ts, dur: strokes > 1 ? d * .96 : d, midi: e.p[0] + cents, vel, legato: e.legato, vib: e.sing });
          else e.p.forEach((m, i) => pluck(x, ts + i * (e.mute ? .0006 : .0013), mtof(m + cents + rnd() * .015), { stop: Math.max(.03, d - (d > .15 ? .012 : .004)), vel: vel * (i ? .82 : 1) * (.95 + .05 * rnd()), mute: e.mute ? .82 : 0, bright: tone.bright + (side ? .05 : -.02), pickPos: side ? .13 : .18, t60: 6 - Math.min(4, i), seed: 71 + e.i * 13 + i + side * 5000 + s, release: e.mute ? .01 : .016 }));
        }
      }
      string.sort((a, b) => a.t - b.t); if (string.length) leadString(x, string, { bright: tone.bright, seed: 21 + side * 6, vibDepth: role === 'lead' ? .28 : .1 });
    });
    const [L, R] = di; amp(L, R, tone.preset, { seed: 21 + v, drive: tone.drive || 0, mono: !double }); for (const x of di) if (tone.eq) eq(x, ...tone.eq); if (!double) compress(L, R, { thresh: -16, ratio: 3, attack: .004, release: .12, makeup: 2 }); else if (tone.preset === 'clean') compress(L, R, { thresh: -20, ratio: 3, attack: .006, makeup: 3 });
    if (double) for (let i = 0; i < n; i++) { const a = L[i] * .9 + R[i] * .22, b = R[i] * .9 + L[i] * .22; L[i] = a; R[i] = b; } // two takes, wide but never hard left and right: this guitar is the star
    const g = tone.gain * db(st.trim); for (const x of di) { eq(x, ['hp', 30, .7], ...st.tone); gain(x, g); }
    const regions = own.map((e, k) => { const a = Math.round(e.t * SR), nx = own[k + 1]; return { i: e.i, a, b: Math.min(nx ? Math.round(nx.t * SR) : Infinity, Math.round((e.t + e.dur + .25) * SR)), e: Math.round((e.t + e.dur) * SR), hold: e.hold && e.kind !== 3, roll: e.kind === 3 }; });
    out.push({ L, R, at, regions });
  }
  if (out.length) level(out, style); const f = st.fx; return { voices: out, fx: { delay: f.delay * 60 / bpm, fb: f.fb, echo: role === 'lead' ? f.echoLead : f.echo, verb: role === 'lead' ? f.verbLead : f.verb, time: f.time }, role, end };
}
/** Tremolo strokes per second that sit on the beat grid. */
const strokeRate = (bpm) => { const q = bpm / 60; let best = 4; for (const s of [3, 4, 6, 8, 12]) if (q * s <= 14) best = s; return q * best; };
