import { rng } from '../../core/rng.js';
/**
 * Act maps. A few walkers climb from the bottom row to the boss, sharing nodes where they meet and never crossing, so every node can be
 * reached and every node leads somewhere. Types are dealt afterwards, then repaired until each act has the stops a run needs.
 */
export const COLS = 4;
export const NODE = {
  gig: { name: 'Gig', text: 'Play a song, take a perk.' }, elite: { name: 'Rival Act', text: 'Harder song, better prize.' }, shop: { name: 'The Swap Meet', text: 'Spend your swag.' },
  rest: { name: 'Day Off', text: 'Recover, or prepare.' }, mystery: { name: '???', text: 'Could be anything.' }, boss: { name: 'The Headliner', text: 'No way around this one.' },
};
/** The same stops in this Heist, where work is a clip or a fight. */
export const STOP = {
  ...NODE, gig: { name: 'Riff Gig', text: 'The best 45 seconds of a song. Beat the riff score, take a perk.' }, medley: { name: 'Medley', text: 'Clips of three songs, one after the other, one riff score. Better prize.' },
  elite: { name: 'Rival Act', text: 'Somebody else wants your slot. Outplay them in a short duel for the better prize.' }, boss: { name: 'The Headliner', text: 'A whole song against whoever owns this stage. No way around.' },
};
/** Odds per row. The row before the boss is always a hideout or a shop. */
const PLAN = {
  full: [{ gig: 1 }, { gig: 5, mystery: 4 }, { gig: 3, medley: 2.5, mystery: 3, shop: 2, elite: 2 }, { elite: 3, gig: 2, medley: 2, mystery: 3, shop: 1 }, { gig: 3, medley: 2, mystery: 3, elite: 2.5 }, { rest: 3, shop: 1 }],
  quick: [{ gig: 1 }, { mystery: 4, gig: 3, elite: 2, medley: 2 }, { elite: 3, gig: 2, medley: 2, mystery: 2, shop: 1 }, { rest: 3, shop: 1 }],
};
const SPECIAL = new Set(['shop', 'rest', 'mystery', 'elite', 'medley']);
const deal = (r, odds) => { let sum = 0; for (const k in odds) sum += odds[k]; let x = r() * sum; for (const k in odds) { x -= odds[k]; if (x < 0) return k; } return Object.keys(odds)[0]; };

const NEED = ['elite', 'mystery', 'shop', 'rest', 'medley'];
/** Deals layouts until one has everything an act needs. A handful of tries is plenty; the last one is used whatever it looks like. */
export function makeMap(seed, act, length = 'full') {
  const r = rng(`${seed}:map:${act}`), plan = PLAN[length] || PLAN.full, boss = `${act}-${plan.length}-boss`; let list; for (let k = 0; k < 200; k++) { list = layout(r, act, plan.length, boss); if (dress(r, list, plan)) break; }
  return { act, rows: plan.length + 1, cols: COLS, nodes: [...list, { id: boss, row: plan.length, col: (COLS - 1) / 2, type: 'boss', next: [] }] };
}
function layout(r, act, rows, boss) {
  const nodes = new Map(), at = (row, col) => `${act}-${row}-${col}`, get = (row, col) => { const id = at(row, col); if (!nodes.has(id)) nodes.set(id, { id, row, col, type: 'gig', next: [] }); return nodes.get(id); };
  const starts = r.shuffle([0, 1, 2, 3]).slice(0, 3);
  for (const start of [...starts, r.pick(starts)]) {
    let col = start; get(0, col);
    for (let row = 0; row < rows - 1; row++) {
      // Never step diagonally across somebody else's diagonal.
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
