import { rng } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { skillFromPercent } from '../career/heroes.js';
import { RUN_RULES } from './perks.js';

/**
 * A Heist for two to four people. Everything in here is pure: who is featured at which stop, what is asked of whom, and how a stop went.
 * heist.js keeps the run and calls this only when `run.crew` is there, so a run for one person never comes past.
 *
 * run.crew = { people: Member[], counts: {id: how often featured}, last: [ids of the last one alone on stage], gone: Member[] }
 * Member   = { id, name, colour, hex, part, difficulty, frets, noFail, kind, who }   who = their character, see who.js
 * node.crew = { kind, who: [ids] }   kind: see KIND; who: the people it is about, [] = everybody
 */
export const KIND = {
  all: { name: 'Everybody', text: 'The best 45 seconds of a song, all of you at once. Beat the riff score, take a perk.' },
  spot: { name: 'Spotlight', text: 'One of you, alone on stage. The others may cheer.' },
  pair: { name: 'Pair Up', text: 'Two of you. What you get right together counts double.' },
  pass: { name: 'Pass It On', text: 'Three clips in one go, and somebody else leads each one. Better prize.' },
  champ: { name: 'Rival Act', text: 'One rival, one champion. The others may cheer.' },
  guards: { name: 'Battle Of The Bands', text: 'Everybody against two rivals. Short, loud, good prize.' },
  boss: { name: 'The Headliner', text: 'The whole song, all of you, against whoever owns this stage and everybody on the payroll.' },
};
export const CREW = {
  most: 4,
  /** What it means to be the one a stop is about, for sharing them out. */
  weight: { spot: 1, champ: 1, pair: .5, pass: 1 / 3 },
  /** A trick that changes the run, brought by one of several: this much of it, by size of the crew. */
  share: [1, .6, .45, .35],
  /** Nobody can bring in more than this, however far above their own usual, nor lose more. */
  best: .6, worst: -1.2,
  /** Several people together are steadier than one: their good and bad days cancel out. So the line moves with how many play, or a crew would always or never make it. By number of players. */
  need: { riff: [0, .045, 0, -.02], fight: [-.03, -.03, -.07, -.11] },
  /** Two who play about as well as each other are steadier still, and neither holds the other back: so much more is asked of a pair on the same level, less with every point their last hit rates are apart, nothing from `apart` on, half on neighbouring levels. */
  alike: { more: .045, same: 3, apart: 12 },
  /** Nobody has heard this person play yet: their first stop counts this much. */
  stranger: .25,
  /** Every act asks for fewer misses. For whoever misses more than this many in a hundred, that is a lot of notes: they are let off this much of the rest. */
  easy: 18, off: .16,
  /** Together: per unison and harmony, and at most. Pairs get double of both. A leader's clip counts this much more. */
  unison: .02, harmony: .02, together: .1, lead: .5,
  /** Cheering: one press per phrase and person. All of them together are worth this. */
  cheer: .1,
};
const FIGHT = new Set(['champ', 'guards', 'boss']), SOLO = new Set(['spot', 'champ']);
export const isFight = (kind) => FIGHT.has(kind);
/** Heist's own word for a stop, for the rules that go by type (loot, length of a clip, contracts). */
const TYPES = new Set(['gig', 'medley', 'elite', 'boss']);

// ---------- sharing out the stops
const pickFrom = (r, odds) => { let sum = 0; for (const k in odds) sum += odds[k]; let x = r() * sum; for (const k in odds) if ((x -= odds[k]) < 0) return k; return Object.keys(odds)[0]; };
/**
 * Gives every playable stop of a map its kind and its people. Walks the map from the bottom, and at every stop asks who has been featured least on the ways that lead there,
 * so whichever way the crew takes, everybody gets about the same. Works on `map.nodes` in place and has dice of its own: the map itself never changes.
 *
 * @param {object} o
 * @param {{nodes:object[]}} o.map  @param {string} o.seed  @param {{id:string, part:string}[]} o.people
 * @param {(part:string) => boolean} [o.can]  are there songs for this part?  @param {Object<string,number>} [o.counts] from earlier acts  @param {string[]} [o.last]
 * @param {(node:object) => boolean} [o.only] leave the others as they are (somebody joined or left half way)  @param {Set<string>} [o.done] stops behind the crew: `counts` knows them already
 */
export function dealStops({ map, seed, people, can = () => true, counts = {}, last = [], only = () => true, done = new Set() }) {
  const N = people.length, able = people.filter(p => can(p.part)).map(p => p.id), here = new Set(people.map(p => p.id)), nodes = [...map.nodes].sort((a, b) => a.row - b.row || a.col - b.col), way = new Map(), base = Object.fromEntries(people.map(p => [p.id, counts[p.id] || 0]));
  if (!able.length && N) able.push(people[0].id);
  for (const n of nodes) {
    if (done.has(n.id)) { way.set(n.id, { sum: { ...base }, prev: new Set(last), plain: false }); if (TYPES.has(n.type)) n.crew ??= { kind: n.type === 'boss' ? 'boss' : 'all', who: [] }; continue; }
    const from = nodes.filter(p => p.next.includes(n.id)).map(p => way.get(p.id)), sum = from.length ? Object.fromEntries(Object.keys(base).map(id => [id, from.reduce((s, w) => s + w.sum[id], 0) / from.length])) : { ...base }, prev = from.length ? new Set(from.flatMap(w => [...w.prev])) : new Set(last), plain = from.length ? from.some(w => w.plain) : true;
    const w = { sum, prev, plain }; way.set(n.id, w); if (!TYPES.has(n.type)) continue; const r = rng(`${seed}:crew:${n.id}`), tie = new Map(able.map(id => [id, r()])), least = (l) => [...l].sort((a, b) => sum[a] - sum[b] || tie.get(a) - tie.get(b));
    if (only(n) || !n.crew || n.crew.who.some(id => !here.has(id))) {
      // One kind of stop for everybody at the door of every act; and whoever has come this far without a special one gets one now.
      let kind = n.type === 'boss' ? 'boss' : n.type === 'medley' ? N > 1 ? 'pass' : 'all' : n.type === 'elite' ? N < 2 ? 'guards' : pickFrom(r, { champ: 3, guards: 2 }) : n.row === 0 || N < 2 ? 'all' : pickFrom(r, { all: plain && n.row > 2 ? 0 : 3, spot: 3, pair: able.length > 1 ? 2 : 0 });
      if (kind === 'pass' && able.length < 2) kind = 'all'; let who = [];
      if (SOLO.has(kind)) { const fresh = able.filter(id => !prev.has(id)); if (fresh.length) who = [least(fresh)[0]]; else kind = kind === 'champ' ? 'guards' : 'all'; } else if (kind === 'pair') who = least(able).slice(0, 2); else if (kind === 'pass') { const l = least(able); who = [l[0], l[1], l[2] ?? l[0]]; }
      n.crew = { kind, who };
    }
    for (const id of n.crew.who) sum[id] += CREW.weight[n.crew.kind] || 0; w.prev = SOLO.has(n.crew.kind) ? new Set(n.crew.who) : new Set(); w.plain = plain && !n.crew.who.length;
  }
  return map;
}
/** Somebody was featured: remember it for the next act. */
export function featured(crew, { kind, who }) { for (const id of who) crew.counts[id] = +((crew.counts[id] || 0) + (CREW.weight[kind] || 0)).toFixed(3); crew.last = SOLO.has(kind) ? [...who] : []; }

// ---------- who plays
/** Everybody a stop is about who is on stage: the people it names, or all of them. */
export const onStage = (crew, stop) => stop.kind === 'pass' || !stop.who.length ? crew.people : crew.people.filter(p => stop.who.includes(p.id));
/**
 * The songs a stop can use, and who can play them. Everybody's part should be in the song. When that leaves fewer than `least`, a bass player takes the guitar line,
 * and then whoever has the fewest songs sits this one out. `could`: songs that would do as well if somebody took them apart.
 * @param {object[]} songs entries of the pool  @param {(e) => {guitar, bass, drums, vocals}} has true, false, or null = nobody has looked
 */
export function songsFor(songs, people, has, least = 3) {
  const cast = people.map(p => ({ ...p })), out = [], all = songs.map(e => [e, has(e)]), fits = (l, c) => l.filter(([, h]) => c.every(p => h[p.part] === true)), full = [...cast], could = all.filter(([, h]) => full.every(p => h[p.part] !== false) && full.some(p => h[p.part] !== true)).length; let list = fits(all, cast);
  const wants = Math.min(least, songs.length); while (list.length < wants && cast.length) {
    const count = (p) => all.reduce((n, [, h]) => n + (h[p.part] === true ? 1 : 0), 0), l = cast.map(p => ({ p, n: count(p) })).sort((a, b) => a.n - b.n), low = l[0]; if (low.p.part === 'guitar') break;
    if (low.p.part === 'bass') low.p.part = 'guitar'; else { cast.splice(cast.indexOf(low.p), 1); out.push({ id: low.p.id, name: low.p.name, part: low.p.part, songs: low.n }); } list = fits(all, cast);
  }
  return { list: list.map(x => x[0]), cast, out, could };
}

// ---------- characters
/** What a trick does to the run when it is one of several: a part of it, for everybody. Things that are counted stay whole. */
export function sharedRun(run, n) { const k = CREW.share[clamp(n, 1, CREW.most) - 1], o = {}; for (const id in run || {}) o[id] = RUN_RULES[id]?.[1] === 'mul' ? 1 + (run[id] - 1) * k : ['rerolls', 'choices', 'freeFails'].includes(id) ? run[id] : run[id] * k; return o; }

// ---------- what is asked, and how it went
const CURVE = [[0, 40], [.1, 45], [.2, 60], [.3, 70], [.4, 77], [.5, 83], [.6, 88], [.7, 92], [.8, 95.5], [.9, 98], [.97, 99.4]];
/** The hit rate that goes with a rival's skill: heroes.js the other way round. */
export function percentOf(skill) { const x = clamp(skill, 0, .97); for (let i = 1; i < CURVE.length; i++) if (x <= CURVE[i][0]) { const [a, p] = CURVE[i - 1], [b, q] = CURVE[i]; return p + (q - p) * (x - a) / (b - a); } return 99.4; }
export const roomFor = (percent) => { const over = 100 - percent - CREW.easy; return over > 0 ? Math.round((percent - over * CREW.off) * 2) / 2 : percent; };
/** Where a guard or boss of this skill ends up on this song: a hard song and a Contract cost them too. */
export const lineFor = (skill, { rating = 0, average = 0, sting = 0 } = {}) => Math.round(clamp(100 - (100 - percentOf(skill)) * (1 + clamp((rating - average) * .13, -.3, .5) + sting * .09), 40, 98.5) * 2) / 2;
/**
 * How a stop went, for the page afterwards and for the HUD while it is on: the same numbers in, the same answer out.
 *
 * Everybody is measured against what is fair for them on their own part and level (goal.each), in how much of the way to a flawless show they are above or below it.
 * What one person can add or cost is limited, and then the average counts. So a great night of one cannot carry the others, and a bad one cannot sink them.
 *
 * @param {{each:{id:string, percent:number, points?:number, weight?:number}[], need:number, kind:string}} goal
 * @param {{percent:number, score?:number, away?:boolean}[]} results in the order of goal.each
 * @param {{unisons?:number, harmonies?:number, cheers?:number}} [extra] cheers: 0..1, how many of the possible ones
 * @returns {{x:number, ok:boolean, behind:number, bonus:number, each:{id, percent, asked, x}[]}} behind: 0, or how far below the line
 */
export function judge(goal, results, { unisons = 0, harmonies = 0, cheers = 0 } = {}) {
  let sum = 0, w = 0; const each = goal.each.map((g, i) => {
    const r = results[i]; if (!r || r.away || g.idle) return { id: g.id, percent: 0, asked: g.percent, x: 0, away: true }; const raw = g.points && r.score !== undefined ? (r.score / g.points - 1) * 2.2 : (r.percent - g.percent) / Math.max(1.5, 100 - g.percent), x = clamp(raw, CREW.worst, CREW.best), k = g.weight || 1; sum += x * k; w += k; return { id: g.id, percent: r.percent, asked: g.percent, x: +x.toFixed(3) };
  });
  const twice = goal.kind === 'pair' ? 2 : 1, bonus = Math.min(CREW.together, CREW.unison * unisons + CREW.harmony * harmonies) * twice + CREW.cheer * clamp(cheers), x = (w ? sum / w : CREW.worst) + bonus, d = x - goal.need; return { x: +x.toFixed(4), ok: d >= 0, behind: Math.max(0, -d), bonus: +bonus.toFixed(3), each };
}
/** What a crew of two is asked on top for being a match for each other. `forms`: their last hit rates, or none while nobody knows them. `levels`: 0..4 each. */
export const twins = (forms, levels = [0, 0]) => forms.length === 2 && forms.every(l => l.length) ? CREW.alike.more * clamp(1 - Math.abs(levels[0] - levels[1]) / 2) * (1 - clamp((Math.abs(mean(forms[0]) - mean(forms[1])) - CREW.alike.same) / (CREW.alike.apart - CREW.alike.same))) : 0;
const mean = (l) => l.reduce((s, x) => s + x.percent, 0) / l.length;
/** The number on the card: 100 = exactly what was asked. */
export const crewPercent = (j, goal) => Math.max(0, Math.round(100 * (1 + (j.x - goal.need) * .5)));

/** One press per phrase and person from those who are not on stage. Feed it InputEvents by person; `value` goes into judge(). */
export class Cheers {
  constructor(phrases, ids) { this.t = phrases.map(p => p.t ?? p); this.ids = new Set(ids); this.done = new Set(); }
  phrase(t) { let i = -1; while (i + 1 < this.t.length && this.t[i + 1] <= t) i++; return i; }
  press(id, t) { const i = this.phrase(t), k = `${id}:${i}`; if (i < 0 || !this.ids.has(id) || this.done.has(k)) return false; this.done.add(k); return true; }
  /**
   * Whose cheer is a strum of this device? Its owner's, if they are not on stage. Drummers and singers have nothing in their hands while they watch: a strum key on the keyboard is theirs,
   * unless somebody plays on it. Null: it belongs to the song.
   */
  who(device, room, t = 0) { if (!room) return null; const p = room.who(device); if (p) return this.ids.has(p.id) ? p : null; if (!String(device).startsWith('keyboard')) return null; const free = [...this.ids].map(id => room.get(id)).filter(p => p && (p.kind === 'drums' || p.kind === 'mic')), i = this.phrase(t); return free.find(p => !this.done.has(`${p.id}:${i}`)) || free[0] || null; }
  get value() { const n = this.t.length * this.ids.size; return n ? Math.min(1, this.done.size / (n * .7)) : 0; }
}

/**
 * Something that costs the crew. The first press asks, a press by anybody else agrees, and if nobody objects it happens by itself after a moment.
 * `now` in seconds. ask() says 'go' or 'wait'; tick() returns the thing whose time has come.
 */
export class Second {
  constructor(wait = 3) { this.wait = wait; this.held = null; }
  ask(key, by, now) { const h = this.held; if (h && h.key === key && h.by !== by) { this.held = null; return 'go'; } if (!h || h.key !== key) this.held = { key, by, at: now }; return 'wait'; }
  left(now) { return this.held ? Math.max(0, this.wait - (now - this.held.at)) : 0; }
  tick(now) { if (!this.held || this.left(now) > 0) return null; const k = this.held.key; this.held = null; return k; }
  stop() { const h = this.held; this.held = null; return !!h; }
}
/** A form in skill, for guards who are a match for whoever turns up. Null: a stranger. */
export const skillOf = (rows) => rows.length >= 3 ? skillFromPercent(rows.reduce((s, x) => s + x.percent, 0) / rows.length) : null;
