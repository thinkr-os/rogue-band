import { DRUM_LANES, SNARE, HAT, TOM, CRASH, FLOOR, KICK } from '../../drums/lanes.js';
/**
 * The soundcheck as data. Everything sits on one steady beat; a step is four beats of "coming up" and then its own beats.
 *
 * Plan handed to fitSoundcheck(frames, plan) once the player is done (all times performance.now() ms, `t` = the click leaving the speakers):
 *   { version:1, bpm, lefty, kick:'foot'|'knee'|'key'|'self', steps:[{ id, kind:'pad'|'kick'|'groove'|'still'|'up', lane|null, from, to, hits:[{t, lane}] }], beats:[t...] }
 */
export const BPM = 100, LEAD = 4, WAIT = 150;
const every = (n, lane) => Array.from({ length: n }, (_, beat) => ({ beat, lane }));
const PAD = [
  [SNARE, 8, 'Low, just left of the middle'], [HAT, 6, 'Out to the left, chest height'], [TOM, 6, 'Shoulder height, right of your chin'], [CRASH, 6, 'Up high, far out to the right'], [FLOOR, 6, 'Low, far out to the right'],
];
export function steps({ kick = 'foot', lefty = false, only = null } = {}) {
  const flip = (t) => lefty ? t.replace(/left|right/g, w => w === 'left' ? 'right' : 'left') : t, how = { foot: 'Stamp your foot, heel up or heel down', knee: 'Bounce your knee', key: 'Press your kick key' }[kick] || '';
  const all = [
    ...PAD.map(([lane, n, where]) => ({ id: DRUM_LANES[lane].id, kind: 'pad', lane, beats: n, say: DRUM_LANES[lane].name, sub: 'On every beat', where: flip(where), hits: every(n, lane) })),
    { id: 'kick', kind: 'kick', lane: KICK, beats: 8, say: 'Kick', sub: 'On every beat', where: how, hits: every(8, KICK) },
    { id: 'groove', kind: 'groove', lane: null, beats: 16, say: 'Boom, clap', sub: 'Kick, snare, kick, snare', where: 'You know this one', hits: Array.from({ length: 16 }, (_, beat) => ({ beat, lane: beat % 2 ? SNARE : KICK })) },
    { id: 'still', kind: 'still', lane: null, beats: 7, lead: 2, quiet: true, say: 'Freeze', sub: 'Do nothing at all', where: 'So I learn what "not drumming" looks like', hits: [] },
    { id: 'up', kind: 'up', lane: null, beats: 5, lead: 2, quiet: true, say: 'Hands up', sub: 'Both of them, high', where: 'In a song this makes you go Rogue', hits: [] },
  ];
  if (kick === 'self') { all.splice(all.findIndex(s => s.id === 'kick'), 1); const g = all.find(s => s.id === 'groove'); Object.assign(g, { say: 'Two and four', sub: 'The snare, every other beat', hits: g.hits.filter(h => h.lane !== KICK) }); }      // no foot in this band
  return only ? all.filter(s => only.includes(s.id)) : all;
}
export const seconds = (list, bpm = BPM) => list.reduce((a, s) => a + (s.lead ?? LEAD) + s.beats, 0) * 60 / bpm;
/** A step pinned to the clock. `at` = performance.now() ms of its first "coming up" beat. */
export function pin(step, at, bpm = BPM) { const b = 60000 / bpm, lead = step.lead ?? LEAD, from = at + lead * b; return { ...step, at, bpm, beat: b, from, to: from + step.beats * b, hits: step.hits.map(h => ({ t: from + h.beat * b, lane: h.lane })), clicks: Array.from({ length: lead + step.beats }, (_, i) => ({ t: at + i * b, n: i - lead })) }; }
export const makePlan = (pinned, { bpm = BPM, lefty = false, kick = 'foot' } = {}) => ({ version: 1, bpm, lefty, kick, steps: pinned.map(({ id, kind, lane, from, to, hits }) => ({ id, kind, lane, from, to, hits: hits.map(h => ({ ...h })) })), beats: pinned.flatMap(s => s.clicks.filter(c => c.n >= 0 && !s.quiet).map(c => c.t)) });

/** Ticks hits off against the prompts while they come in. The camera's delay is unknown, so it is learned on the way from whatever landed near a beat. A kick key has no camera behind it and says nothing about that delay. */
export class Tally {
  constructor({ delay = 130 } = {}) { this.delay = delay; this.off = []; this.steps = new Map(); this.open = new Map(); }
  begin(step) { this.steps.set(step.id, { step, got: new Array(step.hits.length).fill(false), extra: 0 }); }
  get(id) { const s = this.steps.get(id); return s ? { asked: s.step.hits.length, seen: s.got.filter(Boolean).length, extra: s.extra, got: s.got } : { asked: 0, seen: 0, extra: 0, got: [] }; }
  /** Returns {step, index} when the hit answers a prompt. Which pad it was, the question decides: where this player keeps their pads is what the soundcheck is about to learn. */
  add(h) {
    for (const s of this.steps.values()) {
      const { step } = s, key = h.source === 'keys', t = h.time - (key ? 15 : this.delay); if (t < step.from - step.beat * .55 || t > step.to + step.beat * .2) continue; if (!step.hits.length) { s.extra++; return { step, index: -1 }; }
      let b = -1, d = step.beat * .48; step.hits.forEach((p, i) => { const e = Math.abs(t - p.t); if (!s.got[i] && (p.lane === KICK) === (h.lane === KICK) && e < d) { d = e; b = i; } }); if (b < 0) { s.extra++; return { step, index: -1 }; }
      s.got[b] = true; if (!key) { this.off.push(h.time - step.hits[b].t); if (h.early && h.id) this.open.set(h.id, [this.off.length - 1, step.hits[b].t]); } if (this.off.length >= 3) this.delay = median(this.off.slice(-15)); return { step, index: b };
    }
    return null;
  }
  /** A hit that was foreseen has happened: now its moment is known. */
  settle(h) { const o = this.open.get(h.id); if (!o) return; this.open.delete(h.id); this.off[o[0]] = h.time - o[1]; }
  /** How much a hit is waited for around `t` (performance.now() of the hit as the camera dates it): the click says when, as the notes do in a song. For strike.expect. */
  due(t, kick, steps) { let d = 1e9; for (const s of steps) if (s) for (const p of s.hits) if ((p.lane === KICK) === !!kick) d = Math.min(d, Math.abs(t - this.delay - p.t)); return d >= WAIT ? 0 : Math.min(1, 2 - 2 * d / WAIT); }
  /** Average delay and spread, robust against a few wild ones. */
  get timing() { if (this.off.length < 4) return null; const m = median(this.off), s = 1.4826 * median(this.off.map(x => Math.abs(x - m))); return { offsetMs: m, spreadMs: s, n: this.off.length }; }
}
export const median = (l) => { const a = [...l].sort((x, y) => x - y), n = a.length; return n ? n % 2 ? a[n >> 1] : (a[n / 2 - 1] + a[n / 2]) / 2 : 0; };

/** One honest page out of whatever the fit and the tally know. Never throws on a fit that says little. chosen: the player wanted to kick with a key, instead of having nothing else. */
export function verdict(fit, tally, list, { fps = 0, kick = 'foot', busy = false, chosen = false } = {}) {
  const own = tally.timing, offset = fit?.offsetMs ?? own?.offsetMs ?? null, spread = fit?.spreadMs ?? fit?.sigmaMs ?? own?.spreadMs ?? null, rows = [], bad = [];
  for (const s of list) { if (!['pad', 'kick'].includes(s.kind)) continue; const t = tally.get(s.id), f = fit?.lanes?.[s.lane], seen = f?.seen ?? t.seen, asked = f?.asked ?? t.asked, r = asked ? seen / asked : 0; rows.push({ id: s.id, lane: s.lane, name: s.say, seen, asked, state: !asked ? 'skipped' : r >= .7 ? 'ok' : r >= .4 ? 'weak' : 'lost' }); }
  const lost = rows.filter(r => r.state === 'lost' || r.state === 'weak'), kickRow = rows.find(r => r.lane === KICK), pads = lost.filter(r => r.lane !== KICK);
  const sum = (l, k) => l.reduce((n, r) => n + r[k], 0), asked = sum(rows, 'asked'); if (offset === null || (rows.length > 2 && rows.filter(r => r.state === 'lost').length >= rows.length - 1) || (rows.length > 2 && sum(rows, 'seen') < asked * .35)) bad.push({ id: 'nothing', text: 'I saw almost nothing I could use.', fix: 'camera', label: 'Move the camera' });
  else {
    if (kickRow && kickRow.state !== 'ok' && kickRow.state !== 'skipped') bad.push(kick === 'key' && chosen ? { id: 'kick', text: 'The kick key stayed quiet.', fix: 'key', label: 'Pick another key' } : { id: 'kick', text: kick === 'key' ? 'I cannot see your legs, so I cannot see a kick.' : `Your ${kick === 'knee' ? 'knee' : 'foot'} is hard to see: ${kickRow.seen} of ${kickRow.asked} kicks.`, fix: 'self', label: 'Let the kick play itself' });
    if (pads.length) bad.push({ id: 'pads', text: pads.length > 3 ? `I saw ${sum(pads, 'seen')} of ${sum(pads, 'asked')} hits on those pads. Bring the red tip onto the pad and stop there, as if the skin were real.` : `${pads.map(r => `${r.name}: ${r.seen} of ${r.asked}`).join(', ')}.`, fix: 'again', only: pads.map(r => r.id), label: pads.length > 2 ? 'Do those again' : `Do the ${pads.map(r => r.name.toLowerCase()).join(' and the ')} again` });
    if (spread !== null && spread > 38) bad.push({ id: 'loose', text: 'You and the click disagreed a lot, so the delay is a rough guess.', fix: 'slow', label: 'Again, slower' });
    if (fps > 0 && fps < 21) bad.push({ id: 'slow', text: busy ? `This computer only managed ${Math.round(fps)} pictures a second. Close whatever else is running.` : `The camera only sends ${Math.round(fps)} pictures a second. More light usually fixes that.`, fix: 'camera', label: 'Look at the picture' });
    const still = tally.get('still'); if (still.extra > 1 || (fit?.falseHits ?? 0) > 1) bad.push({ id: 'jumpy', text: 'I heard drums while you stood still. Something behind you may be moving.', fix: 'again', only: ['still'], label: 'Freeze once more' });
  }
  const good = !bad.length ? 'great' : bad.some(b => b.id === 'nothing') ? 'no' : lost.length > 2 || (spread ?? 0) > 60 ? 'poor' : 'fine'; return { grade: good, offsetMs: offset === null ? null : Math.round(offset), spreadMs: spread === null ? null : Math.round(spread), rows, bad };
}
