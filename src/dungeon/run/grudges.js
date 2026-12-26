import { rng } from '../../core/rng.js';
import { HEROES } from '../../modes/career/heroes.js';
import { MAX_GRUDGES } from './store.js';
import { dealTraits, traitView, wornBy } from './traits.js';
/**
 * Whoever ends a run remembers it. Heroes and elites do it for the glory; an ordinary guard who gets lucky is promoted on the spot.
 * They keep one of your parts and wear it, gain a trait, and wait for you in the act where it happened. Beat them and the part comes home a grade
 * better. Walk past them and they grow. Three can be alive at once; a fourth pushes the weakest one out.
 */
export const MAX_LEVEL = 3;
const FIRST = ['Big', 'Little', 'Lucky', 'Honest', 'Old', 'Nice', 'Uncle', 'Auntie', 'Sergeant', 'Early', 'Quiet', 'Double'], LAST = ['Colin', 'Maureen', 'Trevor', 'Brenda', 'Nigel', 'Sandra', 'Keith', 'Linda', 'Barry', 'Janet', 'Malcolm', 'Doreen', 'Graham', 'Pauline', 'Clive', 'Sheila'];
const SHE = new Set(['Maureen', 'Brenda', 'Sandra', 'Linda', 'Janet', 'Doreen', 'Pauline', 'Sheila']);
/** `{part}` is what they took, `{song}` where it happened. */
const LINES = {
  hero: ['"I still have your {part}. I had it cleaned."', '"You dropped this during {song}. I gave it a better home."', '"I tell the story of {song} at schools now. With your {part}. As a prop."', '"I wrote a song about beating you. It is mostly chorus."'],
  elite: ['"Remember {song}? I got a mug made."', '"This {part}? Oh, this old thing? It was yours."', '"They gave me a bigger torch after {song}. I named it after you."', '"I have been practising your bit. The bit where you stop."'],
  thug: ['"I was going to quit the day before. Then {song} happened. Then YOU happened."', '"My first week! They put me in the newsletter. With your {part}."', '"I used to do car parks."', '"My mum has {song} as her ringtone now."'],
};
const AGAIN = ['"Again? I barely had time to frame the last one."', '"We should get a loyalty card, you and I."', '"Same time next week?"'];
const DODGED = ['"You walked past me. I SAW you walk past me."', '"I waited. I brought a flask. You never came."', '"So you know where I work. Good. I know where you work."'];
const fill = (s, x) => s.replace(/\{(\w+)\}/g, (_, k) => x[k] ?? '');

/**
 * @param {object[]} list  the living grudges
 * @param {{kind:'hero'|'elite'|'thug', who:string, name?:string, part:object|null, partName?:string, partValue?:(part)=>number, song:string, act:number, at:number, seed:string, level?:number, she?:boolean, grudgeId?:string}} k
 * @returns {{list:object[], grudge:object, again:boolean, retired:object|null}} `retired` is the one that had to make room
 */
export function holdGrudge(list, k) {
  const r = rng(`grudge:${k.seed}`), out = list.map(g => ({ ...g })), old = out.find(g => k.grudgeId ? g.id === k.grudgeId : g.kind === 'hero' && k.kind === 'hero' && g.who === k.who);
  const lineOf = (pool) => fill(r.pick(pool), { part: k.partName || 'plectrum', song: k.song || 'that song' });
  if (old) {
    old.level = Math.min(MAX_LEVEL, old.level + 1); old.kills++; old.dodged = 0; old.act = Math.max(1, Math.min(3, k.act)); old.line = lineOf(AGAIN); grow(old, k.seed);
    if (k.part && (!old.part || (k.partValue?.(k.part) ?? 0) > (k.partValue?.(old.part) ?? 0))) old.part = k.part; return { list: out, grudge: old, again: true, retired: null };
  }
  const nick = r.pick(LAST), name = k.kind === 'hero' ? HEROES[k.who]?.name || k.name : `${r.pick(FIRST)} ${nick}`;
  const g = { id: `${k.kind}-${k.seed}`.slice(0, 80), kind: k.kind, who: k.who, name, she: k.kind === 'hero' ? !!k.she : SHE.has(nick), level: 1, traits: [], part: k.part || null, line: lineOf(LINES[k.kind]), act: Math.max(1, Math.min(3, k.act)), born: k.at, dodged: 0, kills: 1, song: (k.song || '').slice(0, 200) };
  g.level = Math.max(1, Math.min(MAX_LEVEL, k.level || 1)); for (let i = 0; i < g.level; i++) grow(g, k.seed); let retired = null; if (out.length >= MAX_GRUDGES) { retired = [...out].sort((a, b) => a.level - b.level || a.born - b.born)[0]; out.splice(out.indexOf(retired), 1); }
  out.push(g); return { list: out, grudge: g, again: false, retired };
}
/** One new trait, always one it does not have yet. */
function grow(g, seed) { g.traits = [...g.traits, ...dealTraits(`${seed}:${g.id}:${g.traits.length}`, 1, g.traits)].slice(-4); }
/** You were in the same act and took the other street. */
export function dodge(g, seed) { const r = rng(`dodge:${seed}:${g.id}`); g.dodged++; if (g.level < MAX_LEVEL) { g.level++; grow(g, seed); } g.line = r.pick(DODGED); return g; }
export function soften(g) { if (g.level > 1) g.level--; if (g.traits.length > 1) g.traits.pop(); return g; }
/** The one worth worrying about most. */
export const worst = (list) => [...list].sort((a, b) => b.level - a.level || b.kills - a.kills || b.born - a.born)[0] || null;

/** Everything it brings into the room: what it learned, and what your part does for it. */
export const grudgeTraits = (g) => [...g.traits, wornBy(g.part)].filter(Boolean);

const WORD = ['', 'Bitter', 'Furious', 'Obsessed'];
export function grudgeView(g, { partCard = () => null, now = 0, ago = () => '' } = {}) {
  return { id: g.id, kind: g.kind, who: g.who, name: g.name, title: `${WORD[g.level]}. ${g.kind === 'thug' ? 'Used to be nobody, until you' : g.kind === 'hero' ? 'A boss with a trophy' : 'Beat you once'}.`, level: g.level, line: g.line, act: g.act, since: ago(g.born, now), kills: g.kills,
    traits: grudgeTraits(g).map(traitView), part: g.part ? partCard(g.part) : null, text: `Waits in act ${g.act}. ${g.part ? 'Beat ' + (g.she ? 'her' : 'him') + ' to get your part back, one grade better.' : 'Beat ' + (g.she ? 'her' : 'him') + ' for a rare part.'}` };
}
