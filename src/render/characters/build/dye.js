// Dyeing: every vertex remembers what it is made for (role) and how light it is against its own material (shade), so new
// colours are a matter of milliseconds and keep every fold, stain and worn edge.
import { lin, ROLES, ROLE } from './mats.js';
import { noise, ss } from './sdf.js';
export const packShade = (r) => Math.max(0, Math.min(255, Math.round(128 + Math.log2(Math.max(r, .02)) * 22)));
/** How light a shade makes a dye, and how much of it is worn off: what was lighter than its cloth is bare thread, dust or trim, and takes the dye badly instead of glowing in it. */
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => { const r = 2 ** ((i - 128) / 22); return r > 1 ? 1 + .35 * (1 - 1 / r) : r; }), PALE = Float32Array.from({ length: 256 }, (_, i) => { const r = 2 ** ((i - 128) / 22); return r > 1.08 ? .55 * (1 - 1 / (1 + (r - 1.08) * .35)) : 0; });
export const DUST = lin('#6a5a48'), THREAD = lin('#b9a88a'), lum = (c) => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
/** Years on the road, the same for every dye: patches where it has faded (a) and blotches where it took unevenly (b), -127..127 per vertex. Made once per figure. */
const LIVED = new WeakMap(); export function lived(d) {
  let w = LIVED.get(d.role); if (w) return w; const n = d.role.length, P = d.pos; w = { a: new Int8Array(n), b: new Int8Array(n) }; for (let i = 0; i < n; i++) if (d.role[i]) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; w.a[i] = 127 * noise(x * 4.1 + 11, y * 3.3, z * 4.1); w.b[i] = 127 * noise(x * 17, y * 11 + 5, z * 17); }
  LIVED.set(d.role, w); return w;
}
/** @returns the vertex colours (rgb as square roots, a = occlusion) of figure data `d` in the colours of `dye`; the original array when there is nothing to do. */
export function dyed(d, dye) {
  const C = ROLES.map(r => dye?.[r] ? lin(dye[r]) : null); if (!d.role || !C.some(Boolean)) return d.col; const out = d.col.slice(), { role, shade, pos } = d, { a, b } = lived(d), dirt = dye.dirt || 1, old = C.map(c => c && c.map(v => v * .45 + lum(c) * .55 * [1.12, 1, .80][c.indexOf(v)]));
  for (let i = 0; i < role.length; i++) {
    const R = role[i], c = C[R]; if (!c) continue; const q = i * 4, s = shade[i], g = a[i] / 127, h = b[i] / 127, cloth = R !== ROLE.metal, k = LIGHT[s] * (1 + (cloth ? .30 : .12) * dirt * g + .22 * dirt * h), pale = cloth ? PALE[s] : 0, f = cloth ? Math.max(0, .22 + .75 * g + .2 * h) : 0, y = pos[i * 3 + 1] + .14 * g + .05 * h, hem = cloth ? .34 * dirt * ss(.56, .04, y) : 0;
    for (let t = 0; t < 3; t++) { let v = c[t] + (old[R][t] - c[t]) * Math.min(.6, f); v *= k; v += (THREAD[t] * .42 - v) * pale; v += (DUST[t] * .5 - v) * hem; out[q + t] = Math.max(0, Math.min(255, Math.sqrt(Math.max(v, 0)) * 255 + .5)); }
  }
  return out;
}
/** Cloth woven with metal: a dye with `lame` turns the garments it colours metallic. @returns the surface numbers (roughness, metalness, layer, strength), the original array for every other dye. */
export function sheened(d, dye) {
  const L = dye?.lame; if (!d.role || !L) return d.mt; const out = d.mt.slice(), { b } = lived(d); for (let i = 0; i < d.role.length; i++) if (L.on.includes(ROLES[d.role[i]])) { const h = b[i] / 127; out[i * 4] = 255 * Math.min(1, L.r + .22 * h); out[i * 4 + 1] = 255 * L.m * (1 - 1.6 * PALE[d.shade[i]]); } return out;
}
