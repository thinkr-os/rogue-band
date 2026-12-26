import * as THREE from 'three/webgpu';
/**
 * All meshes are authored in board space (x across, y up, z towards the player, 1 unit = one lane) and carry
 *   aux = (zone, u along outline 0..1, v across band 0..1, sharpness)   chunk = (centroid xyz, random)   for crumbling
 */
export const ZONE = { METAL: 0, BODY: 1, CAP: 2, WELL: 3, GLOW: 4 };

const CREASE = Math.cos(38 * Math.PI / 180);
export class MeshBuilder {
  pos = []; nor = []; aux = []; chunk = []; idx = [];
  vert(p, n, a, c) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.aux.push(a[0], a[1], a[2], a[3] ?? 0); this.chunk.push(c[0], c[1], c[2], c[3]); return this.pos.length / 3 - 1; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aux', new THREE.Float32BufferAttribute(this.aux, 4)); g.setAttribute('chunk', new THREE.Float32BufferAttribute(this.chunk, 4)); g.setIndex(this.idx); return g;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---------- outlines: arrays of [x, z], counter-clockwise seen from above (+y), so (dx,dz) x up points outwards
/** Polygon with rounded corners. */
export function rounded(points, r, seg = 3) {
  const out = [], n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i], a = points[(i + n - 1) % n], b = points[(i + 1) % n], rad = Array.isArray(r) ? r[i] : r;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), t = Math.min(rad, la * .48, lb * .48);
    const A = [p[0] + (a[0] - p[0]) / la * t, p[1] + (a[1] - p[1]) / la * t], B = [p[0] + (b[0] - p[0]) / lb * t, p[1] + (b[1] - p[1]) / lb * t];
    if (rad <= 0) { out.push(p.slice()); continue; }
    for (let k = 0; k <= seg; k++) { const s = k / seg, m = 1 - s; out.push([m * m * A[0] + 2 * m * s * p[0] + s * s * B[0], m * m * A[1] + 2 * m * s * p[1] + s * s * B[1]]); }
  }
  return out;
}
export const octagon = (a, b, c, r = .04) => rounded([[a, b - c], [a - c * 1.25, b], [-a + c * 1.25, b], [-a, b - c], [-a, -b + c], [-a + c * 1.25, -b], [a - c * 1.25, -b], [a, -b + c]].reverse(), r, 2);
export const ellipse = (a, b, n = 28, p = 2) => Array.from({ length: n }, (_, i) => { const t = -i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [a * Math.sign(c) * Math.abs(c) ** (2 / p), b * Math.sign(s) * Math.abs(s) ** (2 / p)]; });
export const hexagon = (a, b, k = .5, r = .035) => rounded([[a, 0], [a * k, b], [-a * k, b], [-a, 0], [-a * k, -b], [a * k, -b]].reverse(), r, 2);
export const star = (a, b, n = 8, inner = .72, phase = 0) => Array.from({ length: n * 2 }, (_, i) => { const t = -(i / (n * 2) * Math.PI * 2 + phase), k = i % 2 ? inner : 1; return [Math.cos(t) * a * k, Math.sin(t) * b * k]; });
export const sawbar = (half, b, tooth, n) => {
  const near = [], far = []; const w = half * 2 / n;
  for (let i = 0; i < n; i++) { const x = -half + i * w; near.push([x + w * .06, b], [x + w * .30, b + tooth], [x + w * .62, b + tooth], [x + w * .94, b]); far.push([half - i * w - w * .06, -b], [half - i * w - w * .30, -b - tooth], [half - i * w - w * .62, -b - tooth], [half - i * w - w * .94, -b]); }
  return near.concat(far);
};
/** Move an outline inwards along its averaged normals. */
function inset(o, d) {
  if (!d) return o; const n = o.length;
  return o.map((p, i) => { const a = o[(i + n - 1) % n], b = o[(i + 1) % n]; let e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]]; const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1; let nx = e1[1] / l1 + e2[1] / l2, nz = -(e1[0] / l1 + e2[0] / l2); const l = Math.hypot(nx, nz) || 1, c = Math.max(.45, l / 2); nx /= l; nz /= l; return [p[0] + nx * d / c, p[1] + nz * d / c]; });
}
/**
 * Loft an outline through rings: [{ y, in: inset, s: [sx, sz], o: other outline (same length), zone }]. The zone belongs to the band that ENDS at that ring.
 * cap: zone of the closing lid, or null to leave it open. Adds to `B`.
 */
export function loft(B, outline, rings, { cap = null, at = [0, 0, 0], chunks = 9, seed = 1, sharp = 0 } = {}) {
  const N = outline.length, ring = (r) => { const base = inset(r.o || outline, r.in || 0); return base.map(([x, z]) => [x * (r.s?.[0] ?? 1) + at[0], r.y + at[1], z * (r.s?.[1] ?? 1) + at[2]]); };
  const rows = rings.map(ring), mid = [at[0], (rings[0].y + rings.at(-1).y) / 2 + at[1], at[2]];
  const chunkOf = (i) => { const k = Math.floor(i / N * chunks), a = (k + .5) / chunks * N, p = rows[0][Math.floor(a) % N], h = Math.sin((k + 1) * 78.233 * seed) * 43758.5453; return [mid[0] + (p[0] - mid[0]) * .55, mid[1], mid[2] + (p[2] - mid[2]) * .55, h - Math.floor(h)]; };
  let len = 0; const us = [0]; for (let i = 0; i < N; i++) { const a = rows[0][i], b = rows[0][(i + 1) % N]; len += Math.hypot(a[0] - b[0], a[2] - b[2]); us.push(len); }
  for (let r = 1; r < rows.length; r++) {
    const A = rows[r - 1], C = rows[r], zone = rings[r].zone, fn = [];
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; let n = cross(sub(A[j], A[i]), sub(C[i], A[i])); if (Math.hypot(...n) < 1e-9) n = cross(sub(A[j], A[i]), sub(C[j], A[i])); fn.push(unit(n)); }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, n = fn[i], p = fn[(i + N - 1) % N], q = fn[j], n0 = dot(n, p) > CREASE ? unit([n[0] + p[0], n[1] + p[1], n[2] + p[2]]) : n, n1 = dot(n, q) > CREASE ? unit([n[0] + q[0], n[1] + q[1], n[2] + q[2]]) : n, c = chunkOf(i);
      const a = B.vert(A[i], n0, [zone, us[i] / len, 0, sharp], c), b = B.vert(A[j], n1, [zone, us[i + 1] / len, 0, sharp], c), d = B.vert(C[j], n1, [zone, us[i + 1] / len, 1, sharp], c), e = B.vert(C[i], n0, [zone, us[i] / len, 1, sharp], c);
      B.tri(a, b, d); B.tri(a, d, e);
    }
  }
  if (cap !== null) { const T = rows.at(-1), y = T[0][1]; let cx = 0, cz = 0; for (const p of T) { cx += p[0] / N; cz += p[2] / N; } for (let i = 0; i < N; i++) { const j = (i + 1) % N, c = chunkOf(i); const o = B.vert([cx, y, cz], [0, 1, 0], [cap, .5, 0, sharp], c), a = B.vert(T[i], [0, 1, 0], [cap, us[i] / len, 1, sharp], c), b = B.vert(T[j], [0, 1, 0], [cap, us[i + 1] / len, 1, sharp], c); B.tri(a, b, o); } }
  return B;
}
const Z = ZONE;

// ---------- gems
export function strumGem() {
  const B = new MeshBuilder();
  loft(B, octagon(.455, .315, .15), [{ y: 0 }, { y: .075, zone: Z.METAL }, { y: .11, in: .03, zone: Z.METAL }, { y: .085, in: .05, zone: Z.WELL }, { y: .15, in: .052, zone: Z.BODY }, { y: .255, in: .125, zone: Z.BODY }, { y: .262, s: [.52, .40], zone: Z.BODY }, { y: .255, s: [.49, .37], zone: Z.WELL }, { y: .285, s: [.47, .35], zone: Z.METAL }, { y: .305, s: [.40, .26], zone: Z.METAL }], { cap: Z.CAP });
  return B.build();
}
export function hopoGem() {
  const B = new MeshBuilder();
  loft(B, ellipse(.43, .285, 28, 2.3), [{ y: 0 }, { y: .11, zone: Z.BODY }, { y: .175, in: .055, zone: Z.BODY }, { y: .190, s: [.66, .60], zone: Z.BODY }, { y: .165, s: [.63, .56], zone: Z.WELL }, { y: .225, s: [.55, .47], zone: Z.CAP }, { y: .258, s: [.42, .33], zone: Z.CAP }, { y: .268, s: [.22, .17], zone: Z.CAP }], { cap: Z.CAP });
  return B.build();
}
export function tapGem() {
  const B = new MeshBuilder();
  loft(B, hexagon(.475, .315, .56), [{ y: 0 }, { y: .10, zone: Z.BODY }, { y: .175, in: .035, zone: Z.GLOW }, { y: .175, in: .085, zone: Z.GLOW }, { y: .055, in: .125, zone: Z.BODY }], { cap: Z.WELL });
  loft(B, hexagon(.20, .13, .56, .02), [{ y: .05 }, { y: .10, zone: Z.WELL }, { y: .125, in: .03, zone: Z.WELL }], { cap: Z.WELL });
  return B.build();
}
/** Spiked crown worn by Villainy phrase notes. */
export function starShell() {
  const B = new MeshBuilder(), O = star(.60, .47, 10, .80, Math.PI / 20), I = ellipse(.475, .34, 20);
  loft(B, O, [{ y: .0 }, { y: .035, zone: Z.METAL }, { y: .135, o: star(.545, .42, 10, .86, Math.PI / 20), zone: Z.GLOW }, { y: .10, o: I, zone: Z.METAL }, { y: 0, o: I, zone: Z.WELL }], { chunks: 10 });
  return B.build();
}
/** Barred cage around loot notes. */
export function lootCage() {
  const B = new MeshBuilder(), bar = (x0, z0, x1, z1, top, w) => {
    const seg = 9, pts = []; for (let i = 0; i <= seg; i++) { const t = i / seg, a = Math.PI * t; pts.push([x0 + (x1 - x0) * (.5 - .5 * Math.cos(a)), Math.sin(a) ** .6 * top, z0 + (z1 - z0) * (.5 - .5 * Math.cos(a))]); }
    const dir = unit([x1 - x0, 0, z1 - z0]), side = [-dir[2], 0, dir[0]];
    for (let i = 0; i < seg; i++) { const p = pts[i], q = pts[i + 1], t = unit(sub(q, p)), up = unit(cross(side, t)); const u = up[1] < 0 ? up.map(v => -v) : up;
      const c = (o, s, h) => [o[0] + side[0] * s * w + u[0] * h * w, o[1] + side[1] * s * w + u[1] * h * w, o[2] + side[2] * s * w + u[2] * h * w], ring = [[-1, 0], [0, 1], [1, 0]], ch = [p[0] * .6, p[1] * .6, p[2] * .6, (i * .37 + x0) % 1];
      for (let k = 0; k < 2; k++) { const [s0, h0] = ring[k], [s1, h1] = ring[k + 1], ns = (s0 + s1), nh = (h0 + h1), n = unit([side[0] * ns + u[0] * nh, side[1] * ns + u[1] * nh, side[2] * ns + u[2] * nh]);
        const a = B.vert(c(p, s0, h0), n, [Z.METAL, i / seg, 0], ch), b = B.vert(c(p, s1, h1), n, [Z.METAL, i / seg, 1], ch), d = B.vert(c(q, s1, h1), n, [Z.METAL, (i + 1) / seg, 1], ch), e = B.vert(c(q, s0, h0), n, [Z.METAL, (i + 1) / seg, 0], ch); B.tri(a, b, d); B.tri(a, d, e); B.tri(a, d, b); B.tri(a, e, d); } }
  };
  loft(B, octagon(.525, .385, .18), [{ y: 0 }, { y: .06, zone: Z.METAL }, { y: .085, in: .025, zone: Z.GLOW }, { y: .06, in: .055, zone: Z.METAL }, { y: 0, in: .06, zone: Z.WELL }], {});
  for (const x of [-.30, 0, .30]) bar(x, .36, x, -.36, .48 - Math.abs(x) * .35, .019);
  return B.build();
}
export function openBar() {
  const B = new MeshBuilder();
  loft(B, rounded([[2.46, .13], [2.34, .21], [-2.34, .21], [-2.46, .13], [-2.46, -.13], [-2.34, -.21], [2.34, -.21], [2.46, -.13]].reverse(), .03, 2), [{ y: 0 }, { y: .05, zone: Z.METAL }, { y: .075, in: .025, zone: Z.METAL }, { y: .06, in: .04, zone: Z.WELL }, { y: .10, in: .042, zone: Z.BODY }, { y: .165, in: .095, zone: Z.BODY }, { y: .17, in: .135, zone: Z.CAP }], { cap: Z.CAP, chunks: 18 });
  loft(B, octagon(.40, .27, .16), [{ y: 0 }, { y: .10, zone: Z.METAL }, { y: .19, in: .05, zone: Z.METAL }, { y: .165, in: .08, zone: Z.WELL }], { cap: Z.WELL, chunks: 6, seed: 3 });
  for (const s of [-1, 1]) loft(B, octagon(.13, .25, .07), [{ y: 0 }, { y: .12, zone: Z.METAL }, { y: .18, in: .04, zone: Z.METAL }], { cap: Z.METAL, at: [s * 2.36, 0, 0], chunks: 3, seed: 5 + s });
  return B.build();
}
export function rollGem() {
  const B = new MeshBuilder();
  loft(B, sawbar(.49, .20, .16, 5), [{ y: 0 }, { y: .10, zone: Z.METAL }, { y: .135, in: .022, zone: Z.METAL }, { y: .12, s: [.90, .56], zone: Z.WELL }, { y: .20, s: [.88, .54], zone: Z.BODY }, { y: .25, s: [.80, .42], zone: Z.BODY }], { cap: Z.CAP, chunks: 8 });
  return B.build();
}
/** Unit bar along x (scaled per instance) that ties a chord together. */
export function chordLink() {
  const B = new MeshBuilder();
  loft(B, rounded([[.5, .055], [-.5, .055], [-.5, -.055], [.5, -.055]].reverse(), 0), [{ y: .035 }, { y: .10, zone: Z.METAL }, { y: .125, in: .02, zone: Z.GLOW }], { cap: Z.GLOW, chunks: 5 });
  return B.build();
}
// ---------- strike line
export function fretHousing() {
  const B = new MeshBuilder();
  loft(B, octagon(.492, .40, .17), [{ y: 0 }, { y: .10, zone: Z.METAL }, { y: .165, in: .035, zone: Z.METAL }, { y: .165, in: .065, zone: Z.METAL }, { y: .150, in: .075, zone: Z.GLOW }, { y: .150, in: .095, zone: Z.GLOW }, { y: .02, in: .115, zone: Z.WELL }], { cap: Z.WELL });
  return B.build();
}
export function fretPlunger() {
  const B = new MeshBuilder();
  loft(B, octagon(.365, .275, .125), [{ y: 0 }, { y: .10, zone: Z.METAL }, { y: .13, in: .02, zone: Z.BODY }, { y: .165, in: .075, zone: Z.BODY }, { y: .14, s: [.62, .55], zone: Z.CAP }], { cap: Z.CAP });
  return B.build();
}
/** Curved talon for the Shadow Clone and Pickpocket hands: base at the origin, reaches forward (-z) and down to the tip at y=0. */
export function talon() {
  const B = new MeshBuilder(), N = 8, rows = [], path = (t) => [0, .78 * Math.sin(Math.min(1, t * 1.12) * Math.PI) ** .8 * (1 - t * .25) + .02 * (1 - t), 1.55 * (1 - t) - .05], rad = (t) => (t < .72 ? .155 - .05 * t + .03 * Math.sin(t * 13) : (.125 * (1 - t) / .28)) + .004;
  const M = 18; for (let i = 0; i <= M; i++) { const t = i / M, p = path(t), q = path(Math.min(1, t + .01)), f = unit(t < 1 ? sub(q, p) : sub(p, path(.98))), s = [1, 0, 0], u = unit(cross(s, f)); const r = rad(t), row = []; for (let k = 0; k < N; k++) { const a = -k / N * Math.PI * 2, n = [Math.cos(a), u[1] * Math.sin(a), u[2] * Math.sin(a)]; row.push([[p[0] + n[0] * r * 1.1, p[1] + n[1] * r, p[2] + n[2] * r], n, t]); } rows.push(row); }
  for (let i = 0; i < M; i++) for (let k = 0; k < N; k++) { const j = (k + 1) % N, q = [rows[i][k], rows[i][j], rows[i + 1][j], rows[i + 1][k]].map(([p, n, t]) => B.vert(p, n, [t > .70 ? Z.CAP : Z.BODY, k / N, t], [0, 0, 0, 0])); B.tri(q[0], q[1], q[2]); B.tri(q[0], q[2], q[3]); }
  return B.build();
}
// ---------- sheets
/** Grid in x -1..1 (position.x) and v 0..1 (position.z), shaped by shaders. */
export function sheet(nx, nz, { profile = null } = {}) {
  const pos = [], nor = [], idx = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = i / nx * 2 - 1, p = profile?.(x); pos.push(x, p ? p[0] : 0, j / nz); nor.push(p ? p[1] : 0, p ? p[2] : 1, 0); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
/** Chamfered rail cross-section swept along the board; both sides in one mesh. aux.x: 0 metal 1 light channel, aux.y: v along the profile, aux.z: side */
export function rails(x0, w, d0, d1, seg = 72) {
  const P = [[0, -.35], [0, .10], [.045, .205], [.115, .225], [.125, .185], [.205, .185], [.215, .225], [.285, .205], [w, .11], [w, -.55]], chan = 4, B = new MeshBuilder();
  for (const side of [-1, 1]) for (let k = 0; k < P.length - 1; k++) {
    const a = P[k], b = P[k + 1], nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny), n = [nx / l * side, ny / l, 0], glow = k === chan ? 1 : 0; let prev = null;
    for (let s = 0; s <= seg; s++) { const t = s / seg, d = d0 + (d1 - d0) * t * (t * .4 + .6), z = -d, p0 = B.vert([(x0 + a[0]) * side, a[1], z], n, [glow, k / (P.length - 1), side, 0], [0, 0, 0, 0]), p1 = B.vert([(x0 + b[0]) * side, b[1], z], n, [glow, (k + 1) / (P.length - 1), side, 0], [0, 0, 0, 0]);
      if (prev) { const [q0, q1] = prev; if (side > 0) { B.tri(q0, q1, p1); B.tri(q0, p1, p0); } else { B.tri(q0, p1, q1); B.tri(q0, p0, p1); } } prev = [p0, p1]; }
  }
  return B.build();
}
/** Screw head that sits on a rail. */
export function screw() {
  const B = new MeshBuilder(); loft(B, ellipse(.105, .105, 14), [{ y: 0 }, { y: .03, zone: Z.METAL }, { y: .05, in: .022, zone: Z.METAL }], { cap: Z.CAP }); return B.build();
}
export function quad() { return sheet(1, 1); }
