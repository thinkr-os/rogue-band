import { rng } from '../../core/rng.js';
import { COLS, STOP as NODE } from '../../modes/heist/map.js';
/**
 * The streets of an act. Same shape and same kinds of stops as the map of the simple Heist (src/modes/heist/map.js: walkers that climb, meet and never cross).
 * A stop is a clip now and not a whole song, so an act is five or six rows and a boss, or three on a quick job. Every row is a question: a riff or a
 * favour, safe or rich, fence or bed.
 */
const PLAN = {
  first: [{ gig: 1 }, { gig: 3, mystery: 3.5, medley: 2 }, { shop: 2.4, medley: 2, gig: 2, mystery: 1.5 }, { elite: 4, medley: 2.5, mystery: 1 }, { rest: 3, shop: 1.4 }],
  middle: [{ gig: 2, medley: 1 }, { mystery: 4, gig: 2, medley: 2 }, { elite: 3, medley: 2, gig: 1.5, shop: 1.5 }, { mystery: 3, shop: 2, gig: 1.5, medley: 1.5 }, { elite: 3, medley: 2.5, gig: 1 }, { rest: 3, shop: 1.4 }],
  last: [{ medley: 2, gig: 1.5, elite: 1 }, { mystery: 4, gig: 2, medley: 1.5, shop: 1.5 }, { elite: 3, medley: 2.5, gig: 1 }, { mystery: 2, shop: 1.5, medley: 2, gig: 2 }, { rest: 3, shop: 1.4 }],
  quick: [{ gig: 2, medley: 1 }, { elite: 3.5, medley: 2.5, mystery: 3 }, { rest: 3, shop: 2 }],
};
const SPECIAL = new Set(['medley', 'shop', 'rest', 'mystery', 'elite']), NEED = ['elite', 'medley', 'mystery', 'shop', 'rest'];
const deal = (r, odds) => { let x = r() * Object.values(odds).reduce((s, n) => s + n, 0); for (const k in odds) if ((x -= odds[k]) < 0) return k; return Object.keys(odds)[0]; };

/** Deals layouts until one has everything an act needs. A handful of tries is plenty; the last one is used whatever it looks like. `rows` counts the boss. */
export function makeMap(seed, act, kind = 'middle') {
  const r = rng(`${seed}:map:${act}`), plan = PLAN[kind] || PLAN.middle, boss = `${act}-${plan.length}-boss`; let list; for (let k = 0; k < 300; k++) { list = layout(r, act, plan.length, boss); if (dress(r, list, plan)) break; }
  return { act, rows: plan.length + 1, cols: COLS, nodes: [...list, { id: boss, row: plan.length, col: (COLS - 1) / 2, type: 'boss', next: [] }] };
}
function layout(r, act, rows, boss) {
  const nodes = new Map(), at = (row, col) => `${act}-${row}-${col}`, get = (row, col) => { const id = at(row, col); if (!nodes.has(id)) nodes.set(id, { id, row, col, type: 'gig', next: [] }); return nodes.get(id); }, starts = r.shuffle([0, 1, 2, 3]).slice(0, 3);
  for (const start of [...starts, r.pick(starts)]) {
    let col = start; get(0, col); for (let row = 0; row < rows - 1; row++) {   // never step diagonally across somebody else's diagonal
      const to = r.shuffle([-1, 0, 1]).map(d => col + d).find(c => c >= 0 && c < COLS && !(c !== col && nodes.get(at(row, c))?.next.includes(at(row + 1, col)))) ?? col, n = get(row, col), id = get(row + 1, to).id; if (!n.next.includes(id)) n.next.push(id); col = to;
    }
  }
  const list = [...nodes.values()].sort((a, b) => a.row - b.row || a.col - b.col); for (const n of list) n.next = n.row === rows - 1 ? [boss] : n.next.sort(); return list;
}
/** Hands out types. True when no stop repeats the special stop before it and nothing an act needs is missing. */
function dress(r, list, plan) {
  const last = plan.length - 1; for (const n of list) { const before = list.filter(p => p.next.includes(n.id)).map(p => p.type); let t; for (let k = 0; k < 8; k++) { t = deal(r, plan[n.row]); if (!SPECIAL.has(t) || !before.includes(t)) break; } if (SPECIAL.has(t) && before.includes(t)) { if (n.row === last) return false; t = 'gig'; } n.type = t; }
  return NEED.every(t => list.some(n => n.type === t)) && list.some(n => n.row === last && n.type === 'rest');
}
export { NODE };
