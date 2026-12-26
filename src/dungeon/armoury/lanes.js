import { FRETS, LANES } from './contract.js';
import { DIFFICULTIES, KIND } from '../../core/types.js';
import { TempoMap } from '../../game/tempo.js';
import { bits, pct } from './kit.js';
/**
 * What a song asks of a guitar, read from the chart itself. All shares are 0..1 of the notes on this difficulty and track.
 * @returns {{ notes:number, beats:number, density:number, lanes:number[], used:number[], open:number, chords:number, pairs:Object<string,number>, legato:number, legatoPairs:Object<string,number>,
 *   rolls:number, held:number, heldBeats:number, onBeat:number, rests:number, bass:number, best:number[], dead:number[], text:string, advice:string[] }}
 *   lanes: share of notes that touch each fret (chords count for each). used: how often, in plain numbers. pairs / legatoPairs: "0+1" → how often two frets are played together / hammered
 *   from one to the other. held: share of beats with a held note. density: notes per beat. rests: stretches of two silent beats or more. best: frets, busiest first. dead: frets it never uses.
 */
export function laneUsage(chart, { difficulty = 'medium', track = 'guitar', from = 0, to = Infinity } = {}) {
  const tr = chart?.tracks?.[track] || chart?.tracks?.guitar || {}, d = tr[difficulty] ? difficulty : DIFFICULTIES.find(x => tr[x]?.length) || difficulty, map = new TempoMap(chart?.tempo), all = (tr[d] || []).filter(n => n.t >= from && n.t < to);
  // Notes struck together but held for different lengths are one chord.
  const hits = []; for (const n of all) { const p = hits[hits.length - 1]; if (p && n.t - p.t < .002) { p.lanes |= n.lanes; p.dur = Math.max(p.dur, n.dur); } else hits.push({ t: n.t, dur: n.dur, lanes: n.lanes, kind: n.kind, beat: map.beatAt(n.t) }); }
  const N = hits.length, used = [0, 0, 0, 0, 0], pairs = {}, legatoPairs = {}; let open = 0, chords = 0, legato = 0, rolls = 0, onBeat = 0, heldBeats = 0, rests = 0, prev = null;
  for (const n of hits) {
    const l = [0, 1, 2, 3, 4].filter(i => n.lanes >> i & 1); for (const i of l) used[i]++; if (!n.lanes) open++; if (l.length > 1) { chords++; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) pairs[`${l[i]}+${l[j]}`] = (pairs[`${l[i]}+${l[j]}`] || 0) + 1; }
    if (n.kind === KIND.HOPO || n.kind === KIND.TAP) { legato++; if (prev && l.length === 1 && bits(prev.lanes) === 1 && prev.lanes !== n.lanes && n.beat - prev.beat <= .55) { const a = 31 - Math.clz32(prev.lanes), k = a < l[0] ? `${a}+${l[0]}` : `${l[0]}+${a}`; legatoPairs[k] = (legatoPairs[k] || 0) + 1; } }
    if (n.kind === KIND.ROLL) rolls++; else if (n.dur > 0) heldBeats += map.beatAt(n.t + n.dur) - n.beat; if (Math.abs(n.beat - Math.round(n.beat)) < .12) onBeat++; if (prev && n.beat - prev.beat >= 1.98) rests++; prev = n;
  }
  const beats = N ? Math.max(1, hits[N - 1].beat - hits[0].beat) : 0, of = (x) => N ? x / N : 0, best = [0, 1, 2, 3, 4].filter(i => used[i]).sort((a, b) => used[b] - used[a] || a - b), dead = [0, 1, 2, 3, 4].filter(i => !used[i]);
  const b = chart?.tracks?.bass, line = b?.[d] || b?.medium || []; let bass = 0; for (const n of line) if (n.t >= from && n.t < to) bass++;
  const u = { difficulty: d, notes: N, beats: Math.round(beats), density: beats ? +(N / beats).toFixed(2) : 0, lanes: used.map(of), used, open: of(open), chords: of(chords), pairs, legato: of(legato), legatoPairs, rolls, held: beats ? Math.min(1, heldBeats / beats) : 0, heldBeats: Math.round(heldBeats), onBeat: of(onBeat), rests, bass, best, dead };
  u.text = headline(u); u.advice = advise(u); return u;
}
const names = (l) => l.length < 2 ? LANES[l[0]] : `${l.slice(0, -1).map(i => LANES[i]).join(', ')} and ${LANES[l[l.length - 1]]}`;
const topPair = (u) => { const e = Object.entries(mergePairs(u)).sort((a, b) => b[1] - a[1])[0]; return e ? { lanes: e[0].split('+').map(Number), n: e[1] } : null; };
/** How often two frets react in this song: chords and hammer-ons together. */
export function mergePairs(u) { const o = { ...u.pairs }; for (const k in u.legatoPairs) o[k] = (o[k] || 0) + u.legatoPairs[k]; return o; }
/** One line for the scouting card. */
function headline(u) {
  if (!u.notes) return 'There is nothing to play here.'; const [a, b] = u.best, two = b !== undefined ? u.lanes[a] + u.lanes[b] : 1, sum = u.lanes.reduce((s, x) => s + x, 0);
  if (b === undefined) return `This song never leaves ${LANES[a]}.`; if (two / sum > .62) return `This song lives on ${names([a, b].sort())}.`; if (u.lanes[a] / sum > .36) return `This song keeps coming back to ${LANES[a]}.`; return `This song uses the whole hand, ${LANES[a]} a little more than the rest.`;
}
function advise(u) {
  const out = []; if (!u.notes) return out; const real = u.dead.filter(i => i < (FRETS[u.difficulty] || 5));
  if (real.length) out.push(`Nothing here touches ${names(real)}. A rune there would sleep through it.`);
  const p = topPair(u); if (p && p.n >= 6) out.push(`${cap(names(p.lanes))} go together ${p.n} times: that is where a reaction belongs.`); else out.push('Hardly any chords. Reactions will have a quiet night.');
  if (u.held > .32) out.push(`A note is held for ${pct(u.held)} of the song. Bring a whammy bar worth bending.`); else if (u.held < .06) out.push('Almost nothing to hold. Leave the long-note tricks in the case.');
  if (u.legato > .15) out.push(`${pct(u.legato)} hammer-ons and taps: fast fingers get paid.`); if (u.rolls >= 5) out.push(`${u.rolls} Shred Rolls.`); if (u.density < .7) out.push('Sparse. Every single hit has to count.'); else if (u.density > 1.5) out.push('Dense. Anything that works per hit works here.');
  if (u.open > .06) out.push(`${pct(u.open)} open strums.`); return out.slice(0, 4);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
