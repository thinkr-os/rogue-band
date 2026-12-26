import { clampInt } from '../dsp.js';
/** Who the guitar follows, when. Order of preference: guitar, then the better of keys and other, then bass or 808; the mix only where nobody plays. */
export const PRIOR = { guitar: 1.7, keys: 1, other: .9, bass: .5 }, FLOOR = .11;

/** How much of a part there is in bars a..z: 0 (nothing playable) .. ~1.2 (a clear busy riff). */
export function presence(list, bars, a, z) {
  const t0 = bars[a].t0, len = Math.max(.5, bars[z - 1].t1 - t0), cells = Math.max(1, Math.round((z - a) * 2)), hit = new Uint8Array(cells); let c = 0, n = 0, move = 0, ring = 0, last = null;
  for (let b = a; b < z; b++) for (const e of list[b]) { if (e.back) continue; const w = Math.min(1, .25 + e.conf) * Math.min(1, .35 + e.str); c += w; n++; const i = clampInt(Math.floor((e.t - t0) / len * cells), 0, cells - 1); hit[i] = 1; const j = clampInt(Math.floor((Math.min(e.end, t0 + len) - t0) / len * cells), i, cells - 1); if (e.end - e.t > .5) for (let k = i; k <= j; k++) hit[k] = 1; if (last !== null && e.key && e.key !== last) move++; if (e.key) last = e.key; ring += Math.min(1, e.end - e.t); }
  if (!n) return 0; const r = n / len, fit = r < 1.4 ? .3 + .7 * r / 1.4 : r > 11 ? .8 : 1, cover = hit.reduce((s, x) => s + x, 0) / cells; return c / n * fit * (.25 + .75 * cover) * (.75 + .25 * Math.min(1, move / Math.max(1, n - 1) * 2.5)) * (r < .6 && ring / n > .9 ? .7 : 1);
}
/**
 * One source per bar. Blocks are four bars long and never cross a section border; changing hands costs little at a border, much inside a section.
 * lists: { source: events per bar }. Returns { plan: string[], blocks: [{a, z, src, score}], rank: string[][] } (rank: every source per bar, best first)
 */
export function planSources(lists, bars, sections, levels, { prior = PRIOR, floor = FLOOR } = {}) {
  const names = [...Object.keys(lists).filter(k => prior[k]), 'mix'], blocks = []; for (const s of sections) for (let a = s.i0; a < s.i1; a += 4) { const z = s.i1 - a < 6 ? s.i1 : a + 4; blocks.push({ a, z, edge: a === s.i0 }); if (z === s.i1) break; } if (!blocks.length) return { plan: [], blocks, rank: [] };
  for (const q of blocks) { q.s = names.map(k => k === 'mix' ? floor : prior[k] * presence(lists[k], bars, q.a, q.z) * levels(k, bars[q.a].t0, bars[q.z - 1].t1)); }
  // who plays when a real guitar is there but thin: the guitar still, unless somebody else clearly leads
  let C = blocks[0].s.map(x => -x * (blocks[0].z - blocks[0].a)), back = []; for (let i = 1; i < blocks.length; i++) { const q = blocks[i], w = q.z - q.a, move = q.edge ? .5 : 3.2, bk = [], N = names.map((_, k) => { let v = 1e9, from = 0; for (let j = 0; j < names.length; j++) { const x = C[j] + (j === k ? 0 : move); if (x < v) { v = x; from = j; } } bk.push(from); return v - q.s[k] * w; }); C = N; back.push(bk); }
  let k = C.indexOf(Math.min(...C)); for (let i = blocks.length - 1; i >= 0; i--) { blocks[i].src = names[k]; blocks[i].score = blocks[i].s[k]; if (i) k = back[i - 1][k]; }
  const plan = new Array(bars.length).fill('mix'), rank = new Array(bars.length); for (const q of blocks) { const r = names.map((n, i) => [n, q.s[i]]).filter(x => x[0] !== 'mix' && x[1] > floor * .8).sort((a, b) => b[1] - a[1]).map(x => x[0]); for (let b = q.a; b < q.z; b++) { plan[b] = q.src; rank[b] = r; } } return { plan, blocks, rank };
}
/** Neighbouring stretches of the same source as [{t, end, source}], covering the song. */
export function spans(plan, bars, duration) { const o = []; plan.forEach((s, b) => { const p = o.at(-1); if (p && p.source === s) p.end = bars[b].t1; else { if (p) p.end = bars[b].t0; o.push({ t: o.length ? bars[b].t0 : 0, end: bars[b].t1, source: s }); } }); if (o.length) o.at(-1).end = duration; const r = (x) => Math.round(x * 1e4) / 1e4; return o.map(x => ({ t: r(x.t), end: r(x.end), source: x.source })); }
