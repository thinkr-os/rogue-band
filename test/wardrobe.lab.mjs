// What a piece of clothing has to prove on the body. Used by test/wardrobe.<who>.test.mjs: fits('vane').
import test from 'node:test'; import assert from 'node:assert/strict'; import { makeBand, torn, THREE } from './characters.lab.mjs';
process.env.LAB_DETAIL ??= '2.2'; // at the lab's usual 5 two trouser legs melt together and look torn
import { buildCharacter } from '../src/render/characters/cast/index.js'; import { PIECES, EXTRAS, SHAPES } from '../src/render/characters/wardrobe/index.js';
export const DETAIL = +process.env.DETAIL || 1.45, made = new Map();
export const sew = (who, wear = {}) => { const k = who + JSON.stringify(wear); if (!made.has(k)) { const t = performance.now(), d = buildCharacter(who, { detail: DETAIL, wear }); d.took = performance.now() - t; made.set(k, d); } return made.get(k); };
/** Front and side view as coarse pictures (3 cm a cell): how much of a figure looks different from another one, 0..1 of the cells either of them covers. That is about what the back of a hall sees. */
export function differs(a, b, cell = .03) {
  let n = 0, all = 0; const W = 80, H = 100, pic = (d, side) => { const S = new Float64Array(W * H * 4); for (let i = 0; i < d.pos.length / 3; i++) { const u = d.pos[i * 3 + (side ? 2 : 0)], z = side ? 1 : d.nrm[i * 3 + 2]; if (z < 0) continue; const x = Math.floor(u / cell) + W / 2, y = Math.floor(d.pos[i * 3 + 1] / cell) + 4; if (x < 0 || x >= W || y < 0 || y >= H) continue; const q = (y * W + x) * 4; for (let t = 0; t < 3; t++) S[q + t] += d.col[i * 4 + t] / 255; S[q + 3]++; } return S; };
  for (const side of [0, 1]) { const A = pic(a, side), B = pic(b, side); for (let q = 0; q < A.length; q += 4) { const x = A[q + 3] > 0, y = B[q + 3] > 0; if (!x && !y) continue; all++; if (x !== y) { n++; continue; } let e = 0; for (let t = 0; t < 3; t++) e += Math.abs(A[q + t] / A[q + 3] - B[q + t] / B[q + 3]); if (e > .24) n++; } } return n / all;
}
export const LIMIT = { body: .15, head: .02, extra: .012 };
/** One figure in one set of clothes: sound, not heavier than the usual clothes, and room for a guitar. */
export function sound(who, wear, { spare = 0 } = {}) {
  const own = sew(who), d = sew(who, wear), n = d.pos.length / 3, name = `${who} ${JSON.stringify(wear)}`, tris = d.idx.length / 3; assert.ok(tris <= own.idx.length / 3 + spare, `${name}: ${tris} triangles, the usual clothes have ${own.idx.length / 3}`);
  for (const v of d.pos) assert.ok(Number.isFinite(v), name + ': a hole in space'); for (const v of d.nrm) assert.ok(Number.isFinite(v), name + ': a normal is broken'); { const flat = (m) => { let k = 0; for (let i = 0; i < m.nrm.length; i += 3) if (Math.hypot(m.nrm[i], m.nrm[i + 1], m.nrm[i + 2]) < 1e-3) k++; return k; }; assert.ok(flat(d) <= flat(own), `${name}: ${flat(d)} points without a normal, they burn white under the lights (a sheet that ends in a point, or a direction of no length)`); } assert.ok(d.bones <= 256, `${name}: ${d.bones} bones`); assert.ok(d.bones <= own.bones + 24, `${name}: ${d.bones} bones, usually ${own.bones}`);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 4; k++) { s += d.sw[i * 4 + k]; assert.ok(d.si[i * 4 + k] < d.bones, name + ': a bone that is not there'); } assert.ok(Math.abs(s - 255) < 3, `${name}: weights add up to ${s}`); }
  let lo = 9, hi = -9, wide = 0; for (let i = 0; i < n; i++) { lo = Math.min(lo, d.pos[i * 3 + 1]); hi = Math.max(hi, d.pos[i * 3 + 1]); wide = Math.max(wide, Math.abs(d.pos[i * 3]), Math.abs(d.pos[i * 3 + 2])); } assert.ok(lo > -.05 && hi < 2.75 && wide < 1.1, `${name}: ${lo.toFixed(2)}..${hi.toFixed(2)} m high, ${wide.toFixed(2)} m wide`);
  assert.ok(d.extra.front < own.extra.front + .10, `${name}: a guitar hangs ${d.extra.front.toFixed(3)} m out, usually ${own.extra.front.toFixed(3)}`); for (const s of d.extra.strap) for (const v of s.p) assert.ok(Number.isFinite(v), name + ': strap'); return { d, own, tris, more: d.took / own.took };
}
export function fits(who) {
  const P = PIECES[who], keys = Object.fromEntries(SHAPES.map(s => [s, Object.keys(P[s]).filter(k => k !== 'own')])), rounds = Math.max(...SHAPES.map(s => keys[s].length));
  for (const slot of SHAPES) for (const key of keys[slot]) test(`${who}: ${P[slot][key].name}`, () => { const { d, own, tris, more } = sound(who, { [slot]: key }), x = differs(d, own); console.log(`${who} ${slot}:${key} differs ${(x * 100).toFixed(1)}%, ${tris} of ${own.idx.length / 3} triangles, ${d.took.toFixed(0)} ms (${more.toFixed(2)}x)`); assert.ok(x >= LIMIT[slot], `from the back of the hall it looks like what they always wear: ${(x * 100).toFixed(1)}%`); for (const other of keys[slot]) if (other !== key) assert.ok(differs(d, sew(who, { [slot]: other })) >= LIMIT[slot], `${key} and ${other} look alike`); });
  for (let r = 0; r < rounds; r++) { const wear = Object.fromEntries(SHAPES.filter(s => keys[s].length).map(s => [s, keys[s][r % keys[s].length]])); test(`${who} plays in ${Object.values(wear).join(', ')}`, async () => { sound(who, wear); const band = await makeBand({ villain: who, wear: { [who]: wear } }), t = torn(band, { only: who }); assert.ok(t.worst < .2, `an edge stretched by ${t.worst.toFixed(3)} m: ${t.where}`); band.dispose(); }); }
  test(`${who} with nothing extra`, () => { sound(who, { extra: 'none' }); });
}
export { EXTRAS, THREE };
