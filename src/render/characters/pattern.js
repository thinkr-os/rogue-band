// Cloth patterns. Drawn by the material, because vertices are too far apart to paint a stripe: the figure is unrolled in bind space (round the
// torso and skirts, round each trouser leg, along each sleeve, with the seams at the sides where a tailor puts them) and every line is filtered over the size of a pixel, so
// a pattern melts into its average far away instead of shimmering. It exists only in the material of somebody who wears one.
import * as THREE from 'three/webgpu';
import { abs, atan, attribute, dot, exp2, float, floor, fract, fwidth, max, min, mix, saturate, select, smoothstep, uniform, vec2, vec3, Fn } from 'three/tsl';
import { JI, HALVES, JOINTS } from './build/rig.js';
import { lin, ROLE } from './build/mats.js';
import { DUST, lum } from './build/dye.js';
import { DYES, PATTERNS } from './wardrobe/dyes.js';

/** Part of every period that is covered, averaged over a pixel w wide (all in periods). */
const cover = (x, duty, w) => { const h = max(w, 1e-4).mul(.5), I = (t) => floor(t).mul(duty).add(min(fract(t), duty)); return I(x.add(h)).sub(I(x.sub(h))).div(h.mul(2)); };
/** The same, for a band around the middle of the period. */
const band = (x, at, duty, w) => cover(x.sub(at - duty / 2), duty, w);
/** Each: (u across, v down, in metres; du, dv the size of a pixel) → [share of the first ink, share of the second, share of black]. What is left stays the garment. */
const DRAW = {
  tartan(u, v, du, dv) { const P = 1 / .19, set = (t, d) => { const x = t.mul(P), w = d.mul(P); return vec3(band(x, .5, .34, w).sub(band(x, .5, .05, w)), band(x, 0, .055, w), band(x, .5, .05, w).add(band(x, .26, .05, w)).add(band(x, .74, .05, w))); }; return set(u, du).add(set(v, dv)).mul(.5); },
  pinstripe(u, v, du) { const P = 1 / .042; return vec3(band(u.mul(P), .5, .17, du.mul(P)).mul(.85), 0, 0); },
  houndstooth(u, v, du, dv) { const P = 1 / .085, a = u.mul(P), b = v.mul(P), over = cover(a.sub(b).mul(2), .5, du.add(dv).mul(P * 2)); return vec3(mix(cover(b, .5, dv.mul(P)), cover(a, .5, du.mul(P)), over), 0, 0); },
  gingham(u, v, du, dv) { const P = 1 / .075, a = cover(u.mul(P), .5, du.mul(P)), b = cover(v.mul(P), .5, dv.mul(P)); return vec3(a.add(b).mul(.5), 0, 0); },
  argyle(u, v, du, dv) { const x = u.div(.115), y = v.div(.19), w = du.div(.115).add(dv.div(.19)), a = x.add(y), b = x.sub(y), p = cover(a, .5, w), q = cover(b, .5, w), line = max(band(a, .75, .035, w), band(b, .75, .035, w)), d = p.mul(q).add(p.oneMinus().mul(q.oneMinus())); return vec3(d.mul(line.oneMinus()), line, 0); },
  hazard(u, v, du, dv) { const P = 1 / .17, a = cover(u.add(v).mul(P), .5, du.add(dv).mul(P)); return vec3(a, a.oneMinus(), 0); },
  deckchair(u, v, du) { const P = 1 / .15, x = u.mul(P), w = du.mul(P); return vec3(band(x, .5, .40, w).sub(band(x, .5, .07, w)), band(x, .5, .07, w).add(band(x, 0, .10, w)), 0); },
  polka(u, v, du, dv) { const P = 1 / .082, R = .27, w = max(du, dv).mul(P), d = (o) => { const c = fract(vec2(u.mul(P).add(o), v.mul(P).mul(.5774).add(o))).sub(.5); return c.mul(vec2(1, 1.732)).length(); }, r = min(d(0), d(.5)), hit = smoothstep(float(R).add(w.mul(.6)), float(R).sub(w.mul(.6)), r); return vec3(mix(hit, .264, smoothstep(.45, 1.1, w)), 0, 0); }
};
export const DRAWN = Object.keys(DRAW);

const LIMB = new Uint8Array(256), set = (re, v) => { JOINTS.forEach((n, i) => { if (re.test(n)) LIMB[i] = v; }); }; set(/^(arm|fore|twist)[LR]$/, 1); set(/^(thigh|shin)[LR]$/, 2); set(/^foot|^toe/, 3); set(/^hand|^(th|in|mi|ri|pi)\d/, 4); set(/^(head|jaw)$/, 5);
/** Which cloth takes a pattern and how it is unrolled: found once per figure, kept for every colour. A garment is a connected piece of real size; boots, gloves, belts and buttons stay plain. When most of what somebody wears is not 'main', their biggest other cloth takes the pattern too. */
const level = (C, i) => Math.sqrt(lum([0, 1, 2].map(t => (C[i * 4 + t] / 255) ** 2))), CUT = new WeakMap(); export function cutOf(d) {
  let c = CUT.get(d.role); if (c) return c; const n = d.role.length, { role, idx, pos: P, si, sw } = d, up = new Int32Array(n), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < n; i++) up[i] = i;
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]), b = find(idx[t + 1]); if (a !== b) up[a] = b; const e = find(idx[t + 1]), f = find(idx[t + 2]); if (e !== f) up[e] = f; }
  const kind = LIMB.slice(); if (d.half >= 0) HALVES.forEach(([j], h) => { kind[d.half + h] = LIMB[j]; }); for (const q of d.chains) for (let k = 0; k + 1 < q.pts.length; k++) kind[q.bone + k] = LIMB[q.attach] === 1 ? 1 : LIMB[q.attach] === 5 ? 5 : 0;
  const area = new Float32Array(n * 5), ends = new Float32Array(n * 5), head = new Float32Array(n * 5); for (let t = 0; t < idx.length; t += 3) { const i = idx[t], j = idx[t + 1], k = idx[t + 2], R = role[i]; if (!R || R === ROLE.metal) continue; const a = i * 3, b = j * 3, e = k * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], p = P[e] - P[a], q = P[e + 1] - P[a + 1], r = P[e + 2] - P[a + 2], s = Math.hypot(y * r - z * q, z * p - x * r, x * q - y * p) / 2, g = find(i) * 5 + R, f = kind[si[i * 4]]; area[g] += s; if (f === 3 || f === 4) ends[g] += s; if (f === 5) head[g] += s; }
  const sum = [0, 0, 0, 0, 0], fit = (g, R) => area[g] > (R === ROLE.main ? .035 : .10) && ends[g] < area[g] * .30 && (R === ROLE.main || head[g] < area[g] * .5); for (let i = 0; i < n; i++) if (up[i] === i) for (const R of [1, 2, 3]) if (fit(i * 5 + R, R)) sum[R] += area[i * 5 + R];
  const more = sum[2] > sum[3] ? 2 : 3, also = sum[1] < .55 * (sum[1] + sum[more]) ? more : 0, tan = d.tan.slice(), fx = d.fx.slice(), mt = new Uint8Array(n), on = new Uint8Array(n);
  let tone = 0, m = 0; const mean = new Float32Array(n * 2); if (also) { for (let i = 0; i < n; i++) if (role[i] === also) { const g = find(i); if (fit(g * 5 + also, also)) { const l = level(d.col, i); mean[g * 2] += l; mean[g * 2 + 1]++; tone += l; m++; } } tone = tone / (m || 1) + .02; } // a white jacket and black trousers of the same leather need an ink each
  for (let i = 0; i < n; i++) { const R = role[i], q = i * 4; let code = -127; if (R && (R === ROLE.main || R === also) && fit(find(i) * 5 + R, R)) { let arm = 0, leg = 0; for (let k = 0; k < 4; k++) { const f = kind[si[q + k]]; if (f === 1 || f === 4) arm += sw[q + k]; else if (f === 2 || f === 3) leg += sw[q + k]; } code = Math.round(66 + 61 * arm / 255 - 61 * leg / 255); fx[q + 1] = d.shade[i]; on[i] = R; if (R === also) mt[i] = mean[find(i) * 2] / mean[find(i) * 2 + 1] > tone ? 2 : 1; } tan[q + 3] = code; }
  const J = d.rig.J, at = [.15, J.hips[1], J.chest[1], J.neck[1]], girth = at.map((y, k) => { let s = 0, w = 0; for (let i = 0; i < n; i++) if (on[i] && tan[i * 4 + 3] > 35 && tan[i * 4 + 3] < 97) { const h = Math.abs(P[i * 3 + 1] - y), x = P[i * 3], z = P[i * 3 + 2] + .012; if (h > (k ? .08 : .3) || Math.abs(x) < Math.abs(z)) continue; const q = 1 / (.02 + h); s += Math.hypot(x, z) * q; w += q; } return w ? s / w : 0; }), some = girth.find(Boolean) || .2; // how far out the sides hang on average, at the hem, hips, chest and neck
  CUT.set(d.role, c = { tan, fx, flag: mt, on, also, at, girth: girth.map((g, k) => g || girth[k - 1] || some) }); return c;
}

const seen = (c) => Math.sqrt(lum(c)), scaled = (c, k) => { const o = c.map(v => v * k), l = lum(o), g = k > 1 ? Math.min(.5, (k - 1) * .16) : 0; return o.map((v, i) => Math.min(.9, v + (l * [1.08, 1, .84][i] - v) * g)); };
/** An ink that can be told from the cloth below it: lighter on dark cloth, darker on light cloth. */
const against = (ink, G, gap) => { const g = seen(G), i = Math.max(.02, seen(ink)); if (Math.abs(i - g) >= gap) return ink; const want = g < .42 ? g + gap : g - gap; return scaled(ink, (want / i) ** 2); };
/** The two inks for the main garments, and for the darker and the lighter ones that go with them. */
export function inksOf(d, col, dye, key, cut) {
  const P = PATTERNS[key], G = [0, 1, 2].map(() => [0, 0, 0]), N = [0, 0, 0]; for (let i = 0; i < cut.on.length; i += 3) if (cut.on[i]) { const s = cut.flag[i]; N[s]++; for (let t = 0; t < 3; t++) G[s][t] += (col[i * 4 + t] / 255) ** 2; } for (const s of [0, 1, 2]) if (N[s]) G[s] = G[s].map(v => v / N[s]);
  const D = DYES[dye] || {}, own = !D.main, [a, b] = P.ink.map(lin), M = D.main && lin(D.main), S = D.second && lin(D.second), T = D.metal && lin(D.metal);
  return [0, 1, 2].map(s => { let A = own ? a : s && cut.also === ROLE.second ? M : S, B = own ? b : T; if (P.warn) return [lin('#0b0b0c'), own ? b : against(M, lin('#0b0b0c'), .32)]; A = against(A, G[s], P.gap ?? .13); B = against(B, G[s], .26); if (P.pale) B = own ? b : scaled(lin('#b7ab92'), 1); return [A, B]; });
}

/** What figureMaterial needs to draw a pattern on figure data `d`, and the figure's own numbers for it (tan, fx, mt take the place of the ones in d). */
export function patternFor(d, col, mt, wear) {
  if (!DRAW[wear.pattern] || !d.role) return null; const cut = cutOf(d), I = inksOf(d, col, wear.dye, wear.pattern, cut), { J, prop, hand } = d.rig, v3 = (a) => uniform(new THREE.Vector3(...a)), m2 = mt.slice(); for (let i = 0; i < cut.flag.length; i++) if (cut.flag[i]) m2[i * 4 + 2] = m2[i * 4 + 2] + 3 * cut.flag[i];
  const X = v3(hand.X), Y = v3(hand.Y), Z = v3(hand.Z), A = v3(J.armL), F = uniform(new THREE.Vector4(J.chest[1], J.neck[1], prop.shoulder * .85, J.thighL[0] + .012)), ink = I.map(p => p.map(v3)), H = uniform(new THREE.Vector4(...cut.at)), W = uniform(new THREE.Vector4(...cut.girth)), draw = DRAW[wear.pattern];
  const color = ({ base, pB, tan, mt: M, fx }) => Fn(() => {
    const code = tan.w.mul(127).toVar(), r3 = vec3(abs(pB.x), pB.y, pB.z).sub(A).toVar(), arm = code.greaterThan(96.5), leg = code.lessThan(35.5);
    const lx = pB.x.sub(select(leg, F.w.mul(pB.x.sign()), 0)), sx = select(arm, dot(r3, Y), lx).toVar(), sz = select(arm, dot(r3, Z), pB.z.add(.012)).toVar(), r = vec2(sx, sz).length().toVar(), a = atan(sx, abs(sz).max(1e-4)); // round the body from the middle of the front and of the back: they meet at the side seams
    const y = pB.y, even = select(y.lessThan(H.y), mix(W.x, W.y, saturate(y.sub(H.x).div(H.y.sub(H.x)))), select(y.lessThan(H.z), mix(W.y, W.z, y.sub(H.y).div(H.z.sub(H.y))), mix(W.z, W.w, saturate(y.sub(H.z).div(H.w.sub(H.z))))));
    const loose = abs(code.sub(66)).lessThan(30.5), u = a.mul(mix(r, even, select(loose, smoothstep(.45, 1.15, abs(a)), 0))).toVar(), yoke = smoothstep(F.x.sub(.06), F.y, pB.y), wide = mix(F.z, .085, smoothstep(F.y, F.y.add(.12), pB.y)), v = select(arm, dot(r3, X).negate(), pB.y.sub(r.sub(wide).mul(yoke))).toVar(); // over the shoulders and on a brim, down is outwards
    const w = draw(u, v, fwidth(u), fwidth(v)).clamp(0, 1).toVar(), k = exp2(fx.y.mul(255).sub(128).div(22)).toVar(), light = select(k.greaterThan(1), k.reciprocal().oneMinus().mul(.35).add(1), k), g = fract(M.z.mul(16).add(.5)).toVar(), pick = (n) => select(g.lessThan(.6), ink[0][n], select(g.lessThan(.78), ink[1][n], ink[2][n])); // which ink: hidden in the spare bits of the layer number
    const hem = smoothstep(.52, .04, pB.y).mul(.42), I1 = mix(pick(0).mul(light), vec3(...DUST).mul(.5), hem), I2 = mix(pick(1).mul(light), vec3(...DUST).mul(.5), hem);
    const out = base.mul(w.x.add(w.y).add(w.z).oneMinus().max(0)).add(I1.mul(w.x)).add(I2.mul(w.y)).add(base.mul(w.z.mul(.22)));
    return select(code.greaterThan(0), out, base);
  })();
  return { color, coat: ({ tan, fx }) => select(tan.w.greaterThan(0), 0, fx.y), tan: cut.tan, fx: cut.fx, mt: m2 };
}
