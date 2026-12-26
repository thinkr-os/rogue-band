// Round the neck: a football scarf, a mayor's chain, a ruff.
import { V, ss, clamp, mix, noise, curve, lathe, tubeMesh, merge, moved, plate, M, tint, lin, JI, torus, rot } from '../common.js';
import { cloth, tidy, onTorso, under, hanging, hairOver, taut, shade, TAU } from './fit.js';
const { sin, cos, PI, abs, max, min, floor } = Math;
const PEA = lin('#66702c'), BEET = lin('#4c1a38'), WHITE = lin('#8f846c');
/**
 * Neck and collar as seen from the spine: (angle) → radius, hoods and helmets included, beaks and shoulders not: those are too wide to tie anything round.
 * And how high the clothes are at a point beside it, so that whatever is tied there rests on the shoulders.
 */
function collar(S, { n = 40, head = .11 } = {}) {
  const C = cloth(S, { head }), T = cloth(S, {}), y = S.rig.J.neck[1], Z = S.rig.J.neck[2], D = tidy([...Array(n)].map((_, i) => { const a = i / n * TAU, r = [.05, .065, .08, .095].map(e => C.out([0, y + e, Z], [sin(a), 0, cos(a)], .26)).sort((p, q) => q - p); return min(.158, max(.062, mix(r[1], r[3], ss(.45, .9, cos(a))))); }), true, 4);
  const R = (a) => { const x = ((a / TAU) % 1 + 1) % 1 * n, i = floor(x) % n; return mix(D[i], D[(i + 1) % n], x - floor(x)); }, top = (x, z) => { const d = T.out([x, y - .30, z], [0, 1, 0], .40); return d ? y - .30 + d : y - .2; }; return { C, R, top, Z };
}
const NECKW = (S) => { const y = S.rig.J.neck[1]; return (x, h, z, o) => { o.fill(0); const n = .35 * ss(y - .01, y + .09, h); o[0] = JI.chest; o[1] = 1 - n; o[2] = JI.neck; o[3] = n; }; };

/** How hard a guitar strap presses on something at x: it lies flat there instead of carrying the strap in the air. */
const press = (S, x) => Math.exp(-(((x - S.rig.prop.shoulder * .60) / .060) ** 4));
export function scarf(S) {
  const { J } = S.rig, ny = J.neck[1], K = collar(S), N = 54, wool = tint(M.cloth, { hex: '#66702c', layer: 12, scale: 5, str: 1, r: .95, sheen: .12, role: 0, dirt: .5 }), t = clamp(S.rig.prop.shoulder * .16, .028, .036);
  /** Bars across the length, s in metres; a scarf somebody's nan made for a club that was never founded. */
  const bars = (s, k) => { const q = ((s / .15) % 1 + 1) % 1, c = q < .46 ? PEA : q < .54 ? WHITE : BEET; const f = 1 + .25 * noise(s * 9, k, 4); return c.map(v => v * f); };
  /** Wool pulled round a neck lies in folds that wander along it. */
  const fold = (j, k, seed) => .10 * cos(j / 12 * TAU * 3 + sin(k / N * TAU * 2 + seed) * 2.2);
  const loop = (grow, rise, seed, r) => {
    const Y = tidy([...Array(N)].map((_, i) => { const a = i / N * TAU, q = K.R(a) + grow; let y = -9; for (const e of [-.02, .02]) y = max(y, K.top(sin(a) * (q + e), K.Z + cos(a) * (q + e))); return max(.05, y - ny + .3); }), true, 5).map(v => v + ny - .3), P = Y.map((y, i) => { const a = i / N * TAU, q = K.R(a) + grow + .004 * sin(a * 3 + seed); return [sin(a) * q, max(y + r * .62, ny - .055 - .03 * (.5 + .5 * cos(a))) + rise - press(S, sin(a) * q) * (r * .45 + max(0, rise) * .6) + .005 * sin(a * 2 + seed), K.Z + cos(a) * q]; });
    let s = 0; const L = [0]; for (let i = 1; i <= N; i++) L.push(s += V.dist(P[i - 1], P[i % N])); const T = tubeMesh(P, (q) => r * (1 + .10 * sin(q * TAU * 5 + seed)), 12, { closed: true, section: [1.22, .74], normals: P.map((p, i) => V.norm([sin(i / N * TAU), .5, cos(i / N * TAU)])), ridges: 0 }), row = 13; T.pos.forEach((_, i) => { if (i % 3) return; const v = i / 3, j = v % row, k = floor(v / row), a = i / 3 / row; const f = 1 + .07 * noise(j * 1.1, k * .23, seed) + fold(j, k, seed) - .24 * press(S, P[k % N][0]); for (let e = 0; e < 3; e++) T.pos[i + e] = P[k % N][e] + (T.pos[i + e] - P[k % N][e]) * f; });
    S.mesh(T, wool, { w: NECKW(S), lived: false, paint: (p, n, c, u, i) => { const k = floor(i / row), q = bars(L[min(N, k)] * (Math.round(L[N] / .15) * .15 / L[N]), seed), f = (.62 + .38 * ss(-.6, .5, n[1])) * (1 + 3.2 * min(0, fold(i % row, k, seed))); for (let e = 0; e < 3; e++) u.c[e] = q[e] * f; } });
    const lie = P.flatMap((p, i) => [V.mad(p, V.norm([sin(i / N * TAU), 1.2, cos(i / N * TAU)]), r * 1.2), V.mad(p, V.norm([sin(i / N * TAU), .2, cos(i / N * TAU)]), r * 1.05)]); under(S, lie); taut(S, lie); return P;
  };
  loop(t * .72, t * .95, 1, t * .92); const P = loop(t * 1.45, -t * .1, 3, t);
  // two ends: a short one on the chest, on the side without the guitar strap, and a long one down the back
  const paint = (len, off) => (p, n, c, s, u, v) => { const q = bars(off + v * len, 7), f = 1 - .25 * abs(u - .5); for (let e = 0; e < 3; e++) s.c[e] = q[e] * f; }, W = (v) => mix(.075, .135, ss(0, .25, v)), end = (H, n, len) => { const rag = tint(wool, { hex: '#4c1a38' }), last = H.c.bone + H.c.pts.length - 2; for (let i = 0; i < n; i++) { const p = H.pos((i + .5) / n, 1); S.mesh(tubeMesh([p, V.add(p, [.004 * sin(i * 2.3), -len * .55, .003 * sin(i)]), V.add(p, [.009 * sin(i * 1.7), -len, .005 * cos(i * 2)])], (t) => .0052 * (1 + .5 * t), 5), i & 1 ? rag : wool, { w: (x, y, z, o) => { o.fill(0); o[0] = last; o[1] = 1; } }); } };
  const down = (x, y0, len, dir, lift) => { const r = [...Array(7)].map((_, i) => { const y = y0 - len * i / 6; return K.C.out([x, y, 0], [0, 0, dir], .42); }), D = tidy(r, false, 1); let m = 0; return D.map((d, i) => { m = dir < 0 ? max(m * .985, d) : d; return [x + (dir < 0 ? -.012 * i : 0), y0 - len * i / 6, dir * ((dir < 0 ? m : d) + lift)]; }); };
  const near = (x, dir) => P.reduce((b, p) => p[2] * dir > 0 && abs(p[0] - x) < abs(b[0] - x) ? p : b, [9, 0, 0]), sx = S.rig.prop.shoulder;
  { const x = -sx * .42, p = near(x, 1), Q = down(x, p[1] - .02, .20, 1, .016); Q[0] = V.add(p, [0, -.01, .012]); const H = hanging(S, 'scarfA', Q.filter((_, i) => i % 2 === 0), wool, { width: W, nu: 6, nv: 17, face: [0, 0, 1], seed: 2, stiff: .08, rad: .03, paint: paint(.26, .02) }); end(H, 9, .045); }
  { const x = -sx * .30, p = near(x, -1), Q = down(x, p[1] - .02, .78, -1, .030); Q[0] = V.add(p, [0, .012, -.012]); const H = hanging(S, 'scarfB', Q, wool, { width: W, nu: 6, nv: 40, seed: 4, grav: .8, wind: .8, rad: .055, paint: paint(.80, .1) }); end(H, 10, .055); }
  hairOver(S, .045); shade(S, torus([0, ny - .005, K.Z], .15, .035, rot(90, 0, 0)));
}

/** Which way a chain of office runs: elevation of the ray at an angle from the front. */
export function chain(S) {
  const { J } = S.rig, C = cloth(S, {}), sh = S.rig.prop.shoulder, wt = onTorso(S), gold = tint(M.brass, { hex: '#b98a30', role: 0, r: .3, wearAmt: .6 }), enamel = tint(M.gloss, { hex: '#5a0f12', r: .22 }), N = 120, base = J.chest[1] + .045, O = [0, base, -.012];
  const E = (a) => { const f = .5 + .5 * cos(a); return mix(38, mix(46, -20, ss(.55, 1, f)), ss(0, .45, f)) * PI / 180; }, dir = (a) => V.norm([sin(a) * cos(E(a)) * mix(1, .86, .5 + .5 * cos(a)), sin(E(a)), cos(a) * cos(E(a))]);
  const D = tidy([...Array(N)].map((_, i) => C.out(O, dir(i / N * TAU), .40)), true, 5), P = D.map((d, i) => V.mad(O, dir(i / N * TAU), d + .009)); let len = 0; const L = P.map((p, i) => i ? len += V.dist(p, P[i - 1]) : 0); len += V.dist(P[0], P[N - 1]);
  const at = (s) => { s = ((s % len) + len) % len; let i = 0; while (i < N - 1 && L[i + 1] <= s) i++; const a = P[i], b = P[(i + 1) % N], h = (i < N - 1 ? L[i + 1] : len) - L[i], p = V.lerp(a, b, (s - L[i]) / h), T = V.norm(V.sub(P[(i + 3) % N], P[(i + N - 3) % N])), d = V.sub(p, O), n = V.norm(V.sub(d, V.mul(T, V.dot(d, T)))); return { p, n, T }; };
  // shields and roses in turn, joined by pairs of rings
  const K = min(24, Math.round(len / .062) & ~1), disc = lathe([[.0235, 0], [.0235, .003], [.0205, .0052], [.0175, .0036], [.012, .0046], [.006, .0072], [0, .0078]], 12), crest = plate([[0, -.027], [.014, -.017], [.021, 0], [.021, .019], [-.021, .019], [-.021, 0], [-.014, -.017]], .0055, .0016), red = plate([[0, -.020], [.010, -.012], [.015, .001], [.015, .013], [-.015, .013], [-.015, .001], [-.010, -.012]], .0018, .0006), ring = tubeMesh([...Array(8)].map((_, i) => { const a = i / 8 * TAU; return [cos(a) * .0105, sin(a) * .0065, 0]; }), .0021, 4, { closed: true });
  for (let i = 0; i < K; i++) { const s = (i + .5) / K * len, q = at(s), up = V.norm(V.cross(q.n, q.T)); if (i & 1) S.place(disc, q.p, q.n, gold, { up, w: wt }); else { const u = V.dot(up, [0, 1, 0]) < 0 ? V.mul(up, -1) : up; S.place(crest, q.p, q.n, gold, { up: u, w: wt }); S.place(red, V.mad(q.p, q.n, .005), q.n, enamel, { up: u, w: wt }); } const e = at(s + len / K / 2); S.place(ring, V.mad(e.p, e.n, .002), e.n, gold, { up: V.norm(V.cross(e.n, e.T)), w: wt }); }
  under(S, P.flatMap((p, i) => [V.mad(p, dir(i / N * TAU), .008)]));
  // the badge of office hangs from a ring below the front
  const f = at(0), j = [f.p[0], f.p[1] - .058, f.p[2]], z = C.out([0, j[1], 0], [0, 0, 1], .42), y2 = C.out([0, j[1] - .04, 0], [0, 0, 1], .42); j[2] = max(z, y2, f.p[2] - .03) + .010; const n = V.norm([0, -.10, 1]), star = [...Array(16)].map((_, i) => { const a = i / 16 * TAU + PI / 2, r = i & 1 ? .040 : .056; return [cos(a) * r, sin(a) * r]; });
  const B = merge(moved(tubeMesh([...Array(10)].map((_, i) => { const a = i / 10 * TAU; return [cos(a) * .011, sin(a) * .011, 0]; }), .0028, 5, { closed: true }), [0, .064, .002]), star2(star), lathe([[.041, .004], [.041, .0085], [.036, .011], [.0315, .0085], [.0315, .0075]], 26)); S.place(B, j, n, gold, { w: 'chest' }); S.place(lathe([[.0315, .0072], [.02, .0095], [0, .0105]], 22), j, n, enamel, { w: 'chest' });
  S.place(merge(...anchor()), V.mad(j, n, .0100), n, gold, { w: 'chest' }); under(S, [V.mad(j, n, .012), V.mad(V.add(j, [.03, 0, 0]), n, .012)]);
}
/** Flat star with a raised middle. */
const star2 = (S) => { const pos = [], nrm = [], idx = [], n = S.length; for (let i = 0; i < n; i++) { const a = S[i], b = S[(i + 1) % n], N = V.norm([(a[1] - b[1]) * -.25, (b[0] - a[0]) * -.25, .06]); const o = pos.length / 3; pos.push(0, 0, .0085, a[0], a[1], .001, b[0], b[1], .001); for (let k = 0; k < 3; k++) nrm.push(...N); idx.push(o, o + 1, o + 2); } return { pos, nrm, idx }; };
/** A fouled anchor, for a town that has no harbour. */
const anchor = () => [tubeMesh([[0, .020, 0], [0, -.018, 0]], .0021, 5), tubeMesh([[-.010, .011, 0], [.010, .011, 0]], .0017, 5), tubeMesh(curve([[-.016, -.006, 0], [-.010, -.016, 0], [0, -.020, 0], [.010, -.016, 0], [.016, -.006, 0]], 3), .0021, 5)];

export function ruff(S) {
  const { J } = S.rig, ny = J.neck[1], K = collar(S, { head: .12 }), linen = tint(M.cloth, { hex: '#a89c84', role: 0, layer: 2, scale: 14, str: .3, r: .85, sheen: .15, dirt: 0 }), F = 21, seg = S.detail > 1.4 ? 6 : 8, NU = F * seg, NV = 6, lace = lin('#6e6250'), OUT = clamp(S.rig.prop.shoulder * .74, .112, .138);
  const sit = tidy([...Array(48)].map((_, i) => { const a = i / 48 * TAU; let y = -9; for (const e of [.02, .06, .10]) { const q = K.R(a) + e; y = max(y, K.top(sin(a) * q, K.Z + cos(a) * q) - .10 * e); } return max(.02, y - ny + .3); }), true, 6).map(v => v + ny - .3), base = (a) => { const x = ((a / TAU) % 1 + 1) % 1 * 48, i = floor(x) % 48; return mix(sit[i], sit[(i + 1) % 48], x - floor(x)); };
  /** One long strip set in figures of eight: deep folds all the way out, tilted up behind the head and down under the chin. */
  const fn = (u, v) => { const a = u * TAU, f = u * F * TAU, r = K.R(a) - .006 + OUT * v, h = .0315 * ss(-.15, .5, v) * (1 - .10 * v), tip = .16 * .022 * sin(f * 2), q = a + .055 * sin(f * 2) * ss(.1, 1, v) * .16 / max(.12, r), flat = press(S, sin(a) * r), seat = max(base(a) + .036, ny + .006), y = mix(seat + .030 * v * (.35 - cos(a)) * .9 - .012 * v * v, base(a) + .016, flat * ss(0, .3, v)) + h * sin(f) * (1 - .85 * flat); return [sin(q) * r, y + tip * v * (1 - .7 * flat), K.Z + cos(q) * r]; };
  const pos = [], nrm = [], idx = [], UV = [], row = NU + 1; for (const s of [1, -1]) for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const u = i / NU, v = j / NV, e = 1e-3, p = fn(u, v), n = V.norm(V.cross(V.sub(fn(u, min(1, v + e)), fn(u, max(0, v - e))), V.sub(fn(u + e, v), fn(u - e, v)))); pos.push(...V.mad(p, n, s * .0012)); nrm.push(...V.mul(n, s)); UV.push([u, v]); }
  const o2 = row * (NV + 1); for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; idx.push(a, c, b, b, c, d, a + o2, b + o2, c + o2, b + o2, d + o2, c + o2); } for (let i = 0; i < NU; i++) { const a = NV * row + i, b = a + 1; idx.push(a, a + o2, b, b, a + o2, b + o2); }
  S.mesh({ pos, nrm, idx }, linen, { w: NECKW(S), lived: false, paint: (p, n, c, s, i) => { const [u, v] = UV[i], w = sin(u * F * TAU) * (i < o2 ? 1 : -1), deep = .50 + .50 * ss(-1, .5, w), old = .82 + .5 * noise(p[0] * 15, p[1] * 15, p[2] * 15), rim = ss(.86, .97, v); for (let k = 0; k < 3; k++) s.c[k] = mix(s.c[k] * old, lace[k], rim * .75) * deep * mix(.42, 1, ss(0, .55, v)); s.ao *= mix(.45, 1, ss(0, .6, v)); } });
  const n = 36, B = [...Array(n)].map((_, i) => { const a = i / n * TAU, r = K.R(a) + .010; return [sin(a) * r, max(base(a) + .036, ny + .006) + .030, K.Z + cos(a) * r]; }); S.mesh(tubeMesh(B, .0075, 6, { closed: true, section: [.6, 1.5] }), tint(linen, { hex: '#1a1210' }), { w: NECKW(S) });
  hairOver(S, .050); const lie = [...Array(72)].flatMap((_, i) => [.35, .7, 1].map(v => { const p = fn((i + .5) / 72, v); return V.add(p, [0, .030 - .024 * press(S, p[0]), 0]); })); under(S, lie); taut(S, lie);
}
