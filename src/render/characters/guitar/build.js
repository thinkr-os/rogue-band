// buildGuitar(id): the whole instrument is one mesh and one draw. Origin at the balance point, neck along +x, face +z.
// Wood that carries a picture (top, fingerboard, headstock) reads the painted sheet of art.js; everything else is coloured per vertex.
import * as THREE from 'three/webgpu';
import { texture, attribute, mix as tmix, smoothstep, luminance } from 'three/tsl';
import { DESIGNS } from './designs.js';
import { outline, solid, round, prism, knurl, patch, inset, neckLoft } from './shape.js';
import { paintSheet, UV } from './art.js';
import { Sculpt, lathe, dome, plate, roundRect, tubeMesh, moved } from '../build/sculpt.js';
import { V, mix, curve, rot, clamp } from '../build/sdf.js';
import { M, tint } from '../build/mats.js';
import { figureMaterial, figureGeometry, stageEnv } from '../material.js';
const { sin, cos, PI, pow, abs, max, min } = Math, T = .021;
const HEADS = {
  claw: { pts: [[0, .0215], [.020, .0255], [.045, .042], [.100, .050], [.150, .058], [.205, .088, 1], [.190, .044], [.172, .012], [.150, -.008], [.110, -.016], [.060, -.0205], [.022, -.0235], [0, -.0215]], tun: [0, 1, 2, 3, 4, 5].map(i => [.036 + .0235 * i, .0265 + .0044 * i, 1]) },
  spade: { pts: [[0, .0215], [.018, .0245], [.042, .042], [.100, .048], [.142, .040], [.196, 0, 1], [.142, -.040], [.100, -.048], [.042, -.042], [.018, -.0245], [0, -.0215]], tun: [[.125, .028, 1], [.088, .031, 1], [.051, .029, 1], [.051, -.029, -1], [.088, -.031, -1], [.125, -.028, -1]] },
  fang: { pts: [[0, .0215], [.018, .0255], [.046, .046], [.110, .062], [.205, .080, 1], [.168, .042], [.138, .010, .006], [.138, -.010, .006], [.168, -.042], [.205, -.080, 1], [.110, -.062], [.046, -.046], [.018, -.0255], [0, -.0215]], tun: [[.128, .045, 1], [.090, .038, 1], [.052, .031, 1], [.052, -.031, -1], [.090, -.038, -1], [.128, -.045, -1]] },
  spade4: { pts: [[0, .0225], [.020, .026], [.050, .050], [.120, .058], [.180, .048], [.235, .010, 1], [.235, -.010, 1], [.180, -.048], [.120, -.058], [.050, -.050], [.020, -.026], [0, -.0225]], tun: [[.140, .034, 1], [.075, .033, 1], [.075, -.033, -1], [.140, -.034, -1]] },
  claw4: { pts: [[0, .0225], [.022, .027], [.055, .046], [.130, .056], [.190, .064], [.255, .098, 1], [.232, .046], [.205, .010], [.170, -.012], [.110, -.020], [.050, -.024], [0, -.0225]], tun: [0, 1, 2, 3].map(i => [.046 + .043 * i, .028 + .005 * i, 1]) }
};
/** Finish of the top: roughness, metalness, clearcoat, detail layer and its strength. */
const FIN = { villain: [.30, 0, 1, 0, 0], widow: [.22, 0, 1, 0, 0], coffin: [.36, 0, 1, 11, .05], steel: [.34, .9, .15, 5, .08], briar: [.30, .1, 1, 0, 0], iron: [.46, .85, 0, 14, .26], rust: [.62, .55, 0, 14, .30], raven: [.26, .15, .9, 0, 0], bone: [.42, 0, .35, 7, .30], moth: [.32, 0, 1, 0, 0], toll: [.26, 0, 1, 0, 0] };
const HW = {
  black: tint(M.gunmetal, { hex: '#4b4b54', r: .17, str: 0, wear: null }), chrome: tint(M.chrome, { hex: '#d6d9df', r: .07, str: 0 }),
  brass: tint(M.brass, { hex: '#d9a743', r: .16, str: 0, wear: null }), iron: tint(M.steel, { hex: '#77706a', r: .30, str: .08, wear: null })
}, WIRE = [tint(M.steel, { hex: '#b9b8b4', r: .34, str: 0, wear: null }), tint(M.brass, { hex: '#c79a48', r: .34, str: 0, wear: null })], NICKEL = tint(M.steel, { hex: '#c3c3c2', r: .18, str: 0, wear: null }), DARK = tint(M.rubber, { hex: '#050505', r: .7, str: 0 }), BLACK = tint(M.gloss, { hex: '#0f0e10', r: .34, coat: .6 }), CREAM = tint(M.gloss, { hex: '#dccfae', r: .3, coat: .7 });
const cache = new Map();

/** Sculpt that also remembers which vertices read the painted sheet: [u, v, how much, inlay gloss]. */
class Luthier extends Sculpt {
  art = [];
  mesh(m, mt, o) { const n = this.count; super.mesh(m, mt, o); for (let i = n, k = 0; i < this.count; i++, k += 3) m.uv ? this.art.push(...m.uv(m.pos[k], m.pos[k + 1]), 1, m.pearl || 0) : this.art.push(0, 0, 0, 0); }
}

/** @param lite coarser rings and rounder shortcuts for the low and medium tiers */
export function guitarParts(id, lite = false) {
  const key = id + (lite ? ':lite' : ''); if (cache.has(key)) return cache.get(key); const d = DESIGNS[id]; if (!d) throw new Error('unknown guitar ' + id); const q = (a, b) => lite ? b : a;
  const bass = !!d.bass, SL = bass ? .80 : .628, bx = bass ? -.175 : -.118, nx = bx + SL, nS = bass ? 4 : 6, hw = HW[d.hw], hw2 = d.hw === 'brass' ? hw : NICKEL, saddle = d.hw === 'black' || d.hw === 'iron' ? NICKEL : hw;
  const O = outline(d.pts, q(.0065, .010)), holes = (d.holes || []).map(h => outline(h, q(.006, .010))), f = FIN[d.art], S = new Luthier({ J: {}, prop: {} }, one), put = (m, t, R, mt, s = 1) => S.mesh(moved(m, t, s, R), mt);
  // ---- body: sides, binding, facet and carved top are strips of one solid
  const [cw, drop] = d.carve, zE = T - drop, top = (e) => T - drop * (1 - clamp(e / cw)) ** 2, hB = d.gold ? .0062 : .0036;
  const front = d.bevel === 'chamfer' ? [[0, 0, 'side'], [0, zE - .0088, 'facet', 1], [.0108, zE - .0006, d.bind ? 'bind' : 'facet', 1], ...(d.bind ? [[.0112, zE, 'bind'], [.0112 + hB, zE + .0001, 'top']] : [[.0116, zE, 'top']])]
    : [[0, 0, 'side'], ...(d.bind ? [[0, zE - .0085, 'bind']] : []), ...round(zE, .0055, q(4, 2), d.bind ? 'bind' : 'top'), ...(d.bind ? [[.0055 + hB * .6, zE + .0002, 'top']] : [])];
  if (!d.bind && d.bevel !== 'chamfer') front[1][3] = 1;
  const B = solid(O, { holes, front, back: [[0, 0, 'side'], ...round(T, .0060, q(3, 1), 'side')], top, rings: q([.018, .028, .042, .062], [.024, .050]) });
  const lacquer = (hex, o) => tint(M.gloss, { hex, r: .24, coat: f[2], ...o }), rawSide = f[1] > .5 ? { m: f[1], r: .5, layer: f[3], str: .3, scale: 10, coat: 0 } : {};
  S.mesh(Object.assign(B.top, { uv: UV.body }), tint(M.gloss, { hex: '#ffffff', r: f[0], m: f[1], coat: f[2], layer: f[3], str: f[4], scale: 10 })); S.mesh(B.side, lacquer(d.side, rawSide)); S.mesh(B.back, lacquer(d.side, rawSide));
  const gilt = tint(HW.brass, { hex: '#eebf5c', m: .62, r: .26, coat: .5 }), strip = d.gold ? gilt : d.bind && tint(M.gloss, { hex: d.bind, r: .34, coat: .6 }); if (B.bind) S.mesh(B.bind, strip); if (B.facet) S.mesh(B.facet, { black: lacquer('#0a0708', { r: .16 }), gold: gilt, steel: d.raw ? tint(M.steel, { hex: '#8f8a83', r: .34, str: .4, wear: null }) : HW.chrome }[d.facet]);
  if (d.edge) S.mesh(tubeMesh([[-.291, -.178], [-.16, -.156], [-.02, -.1425], [.101, -.130]].flatMap((p, i, a) => i < 3 ? [0, .33, .66].map(t => V.lerp([...p, 0], [...a[i + 1], 0], t)) : [[...p, 0]]), .010, 4, { section: [.62, 1.2], normals: Array(10).fill([.1, -1, 0]) }), HW.chrome);
  const zT = (x, y) => { let e = 1e9; for (const p of O) { const a = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (a < e) e = a; } return top(Math.sqrt(e)); }, shade = [];
  if (d.rivets) { const Q = inset(O, .0205), room = (p) => O.reduce((a, o) => min(a, Math.hypot(o[0] - p[0], o[1] - p[1])), 1); let acc = 9; Q.forEach((p, i) => { const e = Q[(i + 1) % Q.length]; acc += Math.hypot(p[0] - e[0], p[1] - e[1]); if (acc > .034 && room(p) > .0195) { acc = 0; put(dome(.0048, .0030, q(9, 6), q(3, 2)), [p[0], p[1], zT(...p) - .0002], null, NICKEL); shade.push({ x: p[0], y: p[1], r: .0050 }); } }); }
  const screw = (x, y, z, r = .0024, mt = hw2) => { put(lathe([[r, 0], [r * .9, r * .35], [0, r * .5]], q(7, 5)), [x, y, z], null, mt); if (!lite) put(patch(r * 1.35, r * .28, r * .52), [x, y, z], rot(0, 0, (x * 9e3 + y * 7e3) % 180), DARK); };
  // ---- neck, board, frets
  const hwid = x => mix(bass ? .0205 : .0212, bass ? .031 : .0285, clamp((nx - x) / (nx - .045))), zb = .0245, zt = .0300, wood = tint(M.oxblood, { hex: d.neck, layer: 11, str: .22, scale: 4, r: .34, coat: .5, wear: null }), ebony = tint(wood, { hex: d.board, r: .5, coat: 0, str: .2 }), K = q(8, 4), arch = (y, w) => zt + .0014 * (1 - (y / w) ** 2);
  const N = q(14, 8), sec = []; for (let i = 0; i <= N; i++) { const x = mix(nx + .004, .012, i / N), h = max(0, 1 - (x - .02) / .10); sec.push({ x, w: hwid(x) * 2, t: .0185 + .003 * (nx - x) / SL + h * h * .014, z: zb }); } S.mesh(neckLoft(sec, q(12, 8)), wood);
  { const xs = [.050, mix(.050, nx, .33), mix(.050, nx, .66), nx], face = { pos: [], nrm: [], idx: [], uv: UV.board, pearl: 1 }, R = K + 1; for (const x of xs) { const w = hwid(x); for (let k = 0; k <= K; k++) { const y = mix(w, -w, k / K); face.pos.push(x, y, arch(y, w)); face.nrm.push(...V.norm([0, y * .12 / w, 1])); } }
    for (let i = 0; i < 3; i++) for (let k = 0; k < K; k++) { const a = i * R + k; face.idx.push(a, a + 1, a + R, a + 1, a + R + 1, a + R); } S.mesh(face, tint(ebony, { hex: '#ffffff', layer: 0, str: 0, r: .6 }));
    const ply = (z0, z1, mt) => { for (const s of [1, -1]) { const a = hwid(.050) * s, b = hwid(nx) * s; S.mesh({ pos: [.050, a, z0, .050, a, z1, nx, b, z0, nx, b, z1], nrm: Array(4).fill([0, s, 0]).flat(), idx: s > 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3] }, mt); } }; ply(zb - .001, zt - .0016, ebony); ply(zt - .0016, zt, strip || ebony);
    const w = hwid(.050); S.mesh({ pos: [.050, w, zb - .004, .050, -w, zb - .004, .050, w, zt, .050, -w, zt, .050, 0, zt + .0014], nrm: Array(5).fill([-1, 0, 0]).flat(), idx: [0, 2, 1, 1, 2, 3, 2, 4, 3] }, ebony); }
  const fx = n => bx + SL * pow(2, -n / 12), frets = [], crown = [[-.0013, -.0002], [-.0008, .0009], [.0008, .0009], [.0013, -.0002]], cn = [[-.9, .45], [-.35, .94], [.35, .94], [.9, .45]], fk = q(4, 2);
  for (let n = 1; n <= (bass ? 21 : 22); n++) { const x = fx(n), w = hwid(x) - .0004; if (x < .053) break; frets.push([n, (x + fx(n - 1)) / 2, fx(n - 1) - x]); const m = { pos: [], nrm: [], idx: [] }; for (let k = 0; k <= fk; k++) { const y = mix(w, -w, k / fk); crown.forEach(([a, h], i) => { m.pos.push(x + a, y * (i % 3 ? .985 : 1), arch(y, w) + h); m.nrm.push(...V.norm([cn[i][0], 0, cn[i][1]])); }); } for (let k = 0; k < fk; k++) for (let i = 0; i < 3; i++) { const a = k * 4 + i; m.idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); } for (const [o, s] of [[0, 1], [fk * 4, -1]]) { const b = m.pos.length / 3; for (let i = 0; i < 4; i++) { m.pos.push(...m.pos.slice((o + i) * 3, (o + i) * 3 + 3)); m.nrm.push(0, s, 0); } s > 0 ? m.idx.push(b, b + 1, b + 2, b, b + 2, b + 3) : m.idx.push(b, b + 2, b + 1, b, b + 3, b + 2); } S.mesh(m, WIRE[+(d.hw === 'brass')]); }
  S.mesh(moved(plate(roundRect(.0045, hwid(nx) * 2, .001, 1), .0048, .0008), [nx + .0022, 0, zt - .0006]), tint(M.bone, { hex: '#e8dcc0', str: 0, r: .3, coat: .4 }));
  // ---- headstock, tuners, strings
  const H = HEADS[d.head], ha = 11 * PI / 180, hO = outline(H.pts, q(.005, .008), .004), hz = zt - .0045, hp = ([x, y, z = 0]) => [nx + .002 + x * cos(ha) + z * sin(ha), y, hz - x * sin(ha) + z * cos(ha)], HR = [cos(ha), 0, sin(ha), 0, 1, 0, -sin(ha), 0, cos(ha)];
  { const h = .0072, sl = tint(M.gloss, { hex: '#ffffff', r: .55, coat: .7 }), hT = (e) => h - .0024 * (1 - clamp(e / .034)) ** 2, m = solid(hO, { front: [[0, 0, 'side'], [0, h - .0046, 'top', 1], [.0022, h - .0024, 'top', 1]], back: [[0, 0, 'side'], ...round(h, .0025, q(2, 1), 'side')], top: hT, rings: q([.009, .020], [.014]) }); const at = hp([0, 0, -h]); m.top.uv = UV.head;
    const uv = m.top.uv, src = m.top.pos; const world = moved(m.top, at, 1, HR); world.uv = (() => { let k = 0; return () => { const o = uv(src[k], src[k + 1]); k += 3; return o; }; })(); S.mesh(world, sl); for (const n of ['side', 'back']) S.mesh(moved(m[n], at, 1, HR), tint(M.gloss, { hex: d.face, r: .3, coat: .7 })); }
  { const w = plate([[-.012, -.0065], [.010, -.0045], [.013, 0], [.010, .0045], [-.012, .0065]], .0016, .0005); put(w, hp([.024, 0, 0]), HR, d.hw === 'black' ? BLACK : hw); } // truss rod cover
  const post = lathe([[.0036, .0020], [.0033, .0100], [.0040, .0112], [.0034, .0130], [0, .0133]], q(9, 6)), nut = plate([...Array(6)].map((_, i) => [cos(i * PI / 3) * .0074, sin(i * PI / 3) * .0074]), .0024, .0008), wrapS = q(tubeMesh([...Array(10)].map((_, i) => { const a = i / 9 * PI * 2; return [cos(a) * .0042, sin(a) * .0042, .0082 - i * .00005]; }), .0011, 4, { cap: false }), null), bt = tubeMesh([[-.0090, 0, 0], [-.0072, 0, 0], [0, 0, 0], [.0072, 0, 0], [.0090, 0, 0]], t => .0050 + .0030 * sin(t * PI), q(10, 6), { section: [1.15, .50] }), box = plate(roundRect(.0135, .0175, .0035, 1), .0095, .0018), back = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const posts = H.tun.map(([x, y, s]) => { put(nut, hp([x, y, 0]), HR, hw); put(post, hp([x, y, 0]), HR, hw2); if (wrapS) put(wrapS, hp([x, y, 0]), HR, NICKEL); put(moved(box, [0, 0, 0], 1, back), hp([x, y + s * .002, -.0142]), HR, hw); const e = hO.reduce((a, p) => abs(p[0] - x) < .008 && p[1] * s > a ? p[1] * s : a, 0) + .010; S.mesh(tubeMesh([hp([x, y, -.0195]), hp([x, s * e, -.0195])], .0022, q(7, 5)), hw); put(bt, hp([x, s * (e + .0055), -.0195]), HR, d.head === 'spade' && d.hw === 'brass' ? CREAM : hw); return [x, y]; });
  const zN = zt + .0036, zS = bass ? .0385 : .0368, sy = i => (nS / 2 - .5 - i) / (nS / 2 - .5), sN = bass ? .0165 : .0170, sBr = bass ? .0290 : .0262, wire = i => (bass ? .00135 : .00092) * (1 - i * (bass ? .14 : .10)), strM = tint(M.steel, { hex: '#dcd8ce', r: .22, str: 0, wear: null, dirt: 0 }), wound = tint(strM, { hex: '#cbb48a', r: .30 }), claw = d.head.startsWith('claw'), lines = [];
  for (let i = 0; i < nS; i++) { const y = sy(i), P = claw ? posts[i] : i < nS / 2 ? posts[nS / 2 - 1 - i] : posts[nS / 2 + (nS - 1 - i)], e = hp([P[0], P[1] - .0034 * Math.sign(P[1] - y * sN || 1), .0082]); S.mesh(tubeMesh([[bx - .006, y * sBr, zS - .004], [bx, y * sBr, zS], [nx + .002, y * sN, zN], e], wire(i), q(5, 4), { cap: false }), i < (bass ? 4 : 3) ? wound : strM); lines.push([[bx, y * sBr], [.050, mix(y * sBr, y * sN, (.050 - bx) / SL)]]); }
  // ---- bridge
  const ys = [...Array(nS)].map((_, i) => sy(i) * sBr);
  if (d.bridge === 'tom') {
    const w = .043; S.mesh(prism([[bx + .0075, T + .0050], [bx + .0075, T + .0095], [bx + .0045, T + .0125], [bx - .0045, T + .0125], [bx - .0075, T + .0095], [bx - .0075, T + .0050]].reverse().reverse(), -w, w, .0025), hw); shade.push({ x: bx, y: 0, w: .015, h: .084 }, { x: bx - .045, y: 0, w: .017, h: .092 });
    for (const s of [1, -1]) { put(lathe([[.0085, 0], [.0085, .0024], [.0040, .0026], [.0040, .0056]], q(14, 8)), [bx, .037 * s, T], null, hw2); screw(bx, .0385 * s, T + .0123, .0030); put(lathe([[.0090, 0], [.0090, .0030], [.0062, .0034], [.0062, .0150], [.0050, .0162], [0, .0164]], q(14, 8)), [bx - .045, .041 * s, T], null, hw); if (!lite) put(patch(.0085, .0016, .0166), [bx - .045, .041 * s, T], null, DARK); }
    S.mesh(prism([[bx - .0375, T + .0050], [bx - .0365, T + .0095], [bx - .0400, T + .0135], [bx - .0450, T + .0148], [bx - .0500, T + .0130], [bx - .0530, T + .0085], [bx - .0520, T + .0045]], -.050, .050, .0030), hw);
    ys.forEach((y, i) => { S.mesh(prism([[bx + .0036, T + .0118], [bx + .0004, T + .0157], [bx - .0004, T + .0157], [bx - .0036, T + .0118]], y - .0033, y + .0033, 0), d.hw === 'brass' ? NICKEL : HW.brass); S.mesh(tubeMesh([[bx - .0465, y, T + .0135], [bx - .006, y, zS - .004]], wire(i), 4, { cap: false }), i < 3 ? wound : strM); });
  } else {
    const L = bass ? .078 : .052, w = bass ? .084 : .080, lift = d.bridge === 'trem' ? .0035 : .0002, x0 = bx + (bass ? .020 : .013) - L, zP = T + lift + .0042; shade.push({ x: x0 + L / 2, y: 0, w: L, h: w });
    put(plate([[0, -w / 2 + .004], [.004, -w / 2], [L - .010, -w / 2], [L, -w / 2 + .008], [L, w / 2 - .008], [L - .010, w / 2], [.004, w / 2], [0, w / 2 - .004]], .0042, .0012), [x0, 0, T + lift], null, hw); S.mesh(prism([[x0 + .0090, zP - .0004], [x0 + .0070, T + (bass ? .0125 : .0105)], [x0 + .0020, T + (bass ? .0140 : .0120)], [x0 - .0012, T + .0080], [x0 - .0004, zP - .0004]], -w / 2 + .002, w / 2 - .002, .0016), hw);
    if (d.bridge === 'trem') for (const s of [1, -1]) { put(lathe([[.0068, 0], [.0068, .0085], [.0055, .0100], [0, .0102]], q(12, 7)), [bx + .0115, .0335 * s, T], null, hw2); if (!lite) put(patch(.0075, .0014, .0104), [bx + .0115, .0335 * s, T], null, DARK); }
    ys.forEach((y, i) => { const hy = bass ? .0068 : .0046, zt2 = zS - .0006, a = x0 + .012, b = bx + (bass ? .010 : .0075);
      S.mesh(prism([[b, zP - .0002], [b, zP + .0040], [bx + .0016, zt2], [bx - .0016, zt2], [bx - (bass ? .012 : .009), zP + (bass ? .0060 : .0050)], [a, zP + .0042], [a, zP - .0002]], y - hy, y + hy, .0008), saddle); if (!lite) { screw(b - .0030, y - hy * .55, zP + .0046, .0011); S.mesh(tubeMesh([[a - .0005, y, zP + .0030], [x0 + .006, y, zP + .0030]], bass ? .0024 : .0015, 6, { cap: false }), hw2); if (d.bridge === 'trem') put(knurl(.0034, .0050, 7, { deep: .14 }), [x0 + .0042, y, T + .0108], null, saddle); else put(patch(.0036, wire(i) * 2.6, .0002), [x0 + .0045, y, T + (bass ? .0136 : .0116)], null, DARK); } });
    if (d.bridge === 'trem') { S.mesh(tubeMesh(curve([[bx + .002, -.0365, zP - .002], [bx + .003, -.0375, T + .024], [bx + .022, -.050, T + .036], [bx + .075, -.072, T + .035], [bx + .128, -.083, T + .033]], q(5, 3)), .0026, q(8, 5)), hw2); put(lathe([[.0058, 0], [.0058, .0040], [.0044, .0052], [0, .0054]], q(12, 7)), [bx + .002, -.0365, zP - .0005], null, hw2); S.mesh(tubeMesh([[bx + .106, -.0784, T + .0342], [bx + .110, -.0792, T + .0340], [bx + .134, -.0845, T + .0329], [bx + .1365, -.0850, T + .0328]], t => .0030 + .0022 * sin(min(1, t * 1.25) * PI * .5) * (t > .95 ? .6 : 1), q(8, 6)), d.hw === 'black' ? BLACK : CREAM); }
  }
  // ---- pickups
  const slots = { 2: [.018, -.066], 3: [.026, -.022, -.074] }[d.pick.length].map(x => bass ? x - .034 : x), py = (i) => sy(i) * mix(sBr, sN, .3), pole = q(8, 5);
  d.pick.forEach((k, i) => {
    const x = slots[i], z = T; if (k === 'hum') {
      shade.push({ x, y: 0, w: .047, h: .092 }); put(plate(roundRect(.047, .092, .0045, q(3, 1)), .0034, .0014), [x, 0, z - .0004], null, BLACK); for (const s of [1, -1]) screw(x, .0412 * s, z + .0028);
      if (d.cover === 'metal') { put(plate(roundRect(.0375, .0695, .0045, q(3, 1)), .0094, .0020), [x, 0, z], null, hw); for (let j = 0; j < 6; j++) screw(x + .0097, py(j), z + .0093, .0025); }
      else { put(plate(roundRect(.0350, .0560, .002, 1), .0072, .0008), [x, 0, z], null, DARK); for (const s of [1, -1]) { put(plate(roundRect(.0176, .0695, .0082, q(4, 2)), .0092, .0011), [x + s * .0093, 0, z], null, d.art === 'villain' && s < 0 ? CREAM : BLACK); for (let j = 0; j < 6; j++) s > 0 ? screw(x + .0093, py(j), z + .0090, .0026) : put(dome(.0026, .0007, pole, 2), [x - .0093, py(j), z + .0091], null, hw2); } }
    } else if (k === 'single') { shade.push({ x, y: 0, w: .0165, h: .078 }); put(plate(roundRect(.0165, .078, .0080, q(4, 2)), .0092, .0018), [x, 0, z], null, CREAM); for (let j = 0; j < 6; j++) put(lathe([[.0026, 0], [.0026, .0010], [0, .0013]], pole), [x, py(j), z + .0090], null, hw2); }
    else if (k === 'soap') { shade.push({ x, y: 0, w: .042, h: .086 }); put(plate(roundRect(.042, .086, .007, q(4, 2)), .0092, .0024), [x, 0, z], null, CREAM); for (let j = 0; j < 6; j++) screw(x, py(j), z + .0090, .0030); for (const s of [1, -1]) screw(x, .0375 * s, z + .0090, .0020); }
    else if (k === 'blade') { shade.push({ x, y: 0, w: .038, h: .078 }); put(plate(roundRect(.038, .078, .003, 1), .0082, .0012), [x, 0, z], null, BLACK); for (const s of [1, -1]) put(plate(roundRect(.0032, .066, .0012, 1), .0030, .0008), [x + s * .0085, 0, z + .0080], null, HW.chrome); for (const s of [1, -1]) screw(x, .0355 * s, z + .0081, .0020); }
    else { shade.push({ x, y: 0, w: .040, h: .100 }); put(plate(roundRect(.040, .100, .009, q(4, 2)), .0104, .0024), [x, 0, z], null, BLACK); for (let j = 0; j < 4; j++) for (const s of [1, -1]) put(dome(.0040, .0016, q(10, 6), 2), [x + s * .008, py(j), z + .0102], null, hw2); for (const s of [1, -1]) screw(x, .0445 * s, z + .0102, .0020); }
  });
  // ---- controls, jack, strap pins, back
  const knob = knurl(.0098, .0160, q(20, 10), { deep: .085, skirt: .0022 }), skirt = lathe([[.0114, 0], [.0114, .0010], [.0098, .0024]], q(20, 10));
  d.knobs.forEach(([x, y], i) => { const z = zT(x, y) - .0008, R = rot(0, 0, 40 + i * 70); shade.push({ x, y, r: .0116 }); put(knob, [x, y, z], R, hw); put(skirt, [x, y, z], null, hw2); put(moved(patch(.0062, .0014, .0168), [.0044, 0, 0]), [x, y, z], R, d.hw === 'black' ? CREAM : DARK); });
  { const [x, y] = [d.knobs[0][0] + .046, d.knobs[0][1] - Math.sign(d.knobs[0][1]) * .002], z = zT(x, y) - .0006; shade.push({ x, y, r: .0078 }); put(plate([...Array(6)].map((_, i) => [cos(i * PI / 3) * .0076, sin(i * PI / 3) * .0076]), .0024, .0006), [x, y, z], null, hw2); put(lathe([[.0048, 0], [.0044, .0052], [0, .0054]], q(12, 7)), [x, y, z], null, hw); S.mesh(tubeMesh([[x, y, z + .004], [x + .006, y, z + .016]], .0016, q(6, 4)), hw2); S.mesh(moved(dome(.0038, .0044, q(9, 6), q(4, 2)), [x + .006, y, z + .0145]), d.hw === 'black' ? BLACK : CREAM); }
  const edge = (score) => { let b = 0, v = -9; EO.forEach((p, i) => { const s = score(p); if (s > v) { v = s; b = i; } }); const a = EO[(b + EO.length - 3) % EO.length], c = EO[(b + 3) % EO.length], n = V.norm([c[1] - a[1], a[0] - c[0], 0]); return { p: [EO[b][0], EO[b][1], 0], n }; }, EO = lite ? outline(d.pts) : O; // the pins sit where they always sat, on every tier
  const sA = edge(p => p[1] > .05 && p[0] > -.06 ? p[0] * .8 + p[1] : -9), sB = edge(p => abs(p[1]) < .085 ? -p[0] - abs(p[1] - .01) * .6 : -9), pinM = lathe([[.0082, 0], [.0082, .0012], [.0052, .0040], [.0046, .0080], [.0078, .0120], [.0070, .0145], [0, .0150]], q(14, 8)), jack = edge(p => p[1] < -.06 && p[0] < -.05 ? -abs(p[0] + .16) - p[1] * .2 : -9);
  for (const e of [sA, sB]) S.place(pinM, e.p, e.n, hw, { up: [0, 0, 1] }); S.place(lathe([[.0120, 0], [.0115, .0014], [.0062, .0018], [.0058, .0034], [.0036, .0034], [.0034, .0006]], q(16, 8)), jack.p, jack.n, hw2, { up: [0, 0, 1] });
  { const flip = [1, 0, 0, 0, -1, 0, 0, 0, -1]; put(plate(roundRect(.052, .062, .006, q(3, 1)), .0020, .0008), [.048, 0, -T + .0002], flip, hw); if (!lite) for (const s of [1, -1]) for (const t of [1, -1]) put(lathe([[.0036, 0], [.0030, .0010], [0, .0014]], 8), [.048 + s * .019, t * .024, -T - .0018], flip, hw2); put(plate(roundRect(.070, .046, .010, q(3, 1)), .0016, .0006), [-.125, 0, -T + .0002], flip, BLACK); }
  const h = S.finish(), body = figureGeometry((delete h.si, delete h.sw, h)); body.setAttribute('aArt', new THREE.BufferAttribute(Uint16Array.from(S.art, v => clamp(v) * 65535 + .5), 4, true));
  const r = { id, d, O, holes, body, tris: h.idx.length / 3, sheet: { O, holes, shade, strings: lines, head: hO, tuners: posts, frets }, hold: { bridgeX: bx, nutX: nx, scale: SL, boardZ: zt, strZ: x => mix(zS, zN, clamp((x - bx) / SL)), hw: hwid, sy: (i, x) => sy(i) * mix(sBr, sN, clamp((x - bx) / SL)), nS, fret: fx, pickX: bass ? -.075 : -.045, strapA: V.mad(sA.p, sA.n, .010), strapB: V.mad(sB.p, sB.n, .010), bass } }; cache.set(key, r); return r;
}
const one = (x, y, z, o) => { o.fill(0); o[1] = 1; };

/** @returns {THREE.Group} userData.hold carries the playing geometry (string height, fret positions, strap pins). */
export function buildGuitar(id, { env = null, tier = 'high', renderer = null } = {}) {
  const lite = tier === 'low' || tier === 'medium', P = guitarParts(id, lite), g = new THREE.Group(), e = env || (renderer ? stageEnv(renderer) : null);
  let c = paintSheet(P.d, P.sheet); if (tier === 'low') { const s = document.createElement('canvas'); s.width = c.width / 2; s.height = c.height / 2; const x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, s.width, s.height); c = s; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  const a = attribute('aArt', 'vec4').toVarying('vArt'), paint = texture(t, a.xy).rgb.toVar('vPaint');
  const m = figureMaterial({ env: e, tier, colorNode: ({ base }) => tmix(base, paint, a.z) });
  m.roughnessNode = m.roughnessNode.sub(a.w.mul(smoothstep(.10, .35, luminance(paint))).mul(.30)).max(.04); // inlays are polished, the board around them is not
  const b = new THREE.Mesh(P.body, m); b.castShadow = b.receiveShadow = true; g.add(b);
  g.name = 'guitar:' + id; g.userData = { id, name: P.d.name, hold: P.hold, tris: P.tris, dispose() { t.dispose(); m.dispose(); } }; return g;
}
