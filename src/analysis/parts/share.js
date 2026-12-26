/** Two workers listen to one song, half the instruments each. What the writer of the chart needs from the other half goes over as plain arrays. */

/** Who listens to what: guitar and bass here, keys and the rest there. One instrument, one worker. */
export const halves = (names) => names.length < 2 ? [names] : [names.filter((_, i) => i % 4 === 0 || i % 4 === 3), names.filter((_, i) => i % 4 === 1 || i % 4 === 2)];

/** ears: a PartEars that has finished, heard: what it returned → { pack, transfer } for postMessage. */
export function pack(ears, heard) {
  const one = (e) => ({ on: e.on.a.slice(0, e.on.n), heads: e.heads.a.slice(0, e.heads.n), rate: e.front.env.rate, bands: e.front.env.bands.map(b => b.view().slice()) }), l = ears.ears.map(one);
  return { pack: { names: ears.names, heard, ears: l }, transfer: l.flatMap(e => [e.on.buffer, e.heads.buffer, ...e.bands.map(b => b.buffer)]) };
}
/** Packs of all halves → { heard, ears } as if one had listened to everything, in the order of `names`. */
export function join(packs, names) {
  const find = (k) => { for (const p of packs) { const i = p.names.indexOf(k); if (i >= 0) return { heard: p.heard[k], ear: p.ears[i] }; } throw new Error('nobody listened to ' + k); }, all = names.map(find);
  return { heard: Object.fromEntries(names.map((k, i) => [k, all[i].heard])), ears: { names, ears: all.map(({ ear: e }) => ({ on: { a: e.on, n: e.on.length }, heads: { a: e.heads, n: e.heads.length }, front: { env: { rate: e.rate, bands: e.bands.map(b => ({ a: b, n: b.length, view: () => b })) } } })) } };
}
