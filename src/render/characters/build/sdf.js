// Signed distance modelling kit. A shape is a function (x,y,z) -> metres, optionally carrying a bounding
// sphere (.b = [cx,cy,cz,R]) that unions use to skip far away members.
const { sqrt, abs, min, max, floor, sin, cos, PI } = Math;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const B = (f, x, y, z, r) => { f.b = [x, y, z, r]; return f; };
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]), norm: (a) => { const l = V.len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], dist: (a, b) => V.len(V.sub(a, b)),
  mad: (a, d, s) => [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s]
};

// ---------- primitives ----------
export const sphere = (c, r) => { const [a, b, d] = c; return B((x, y, z) => sqrt((x - a) * (x - a) + (y - b) * (y - b) + (z - d) * (z - d)) - r, a, b, d, r); };
/** Round cone between two points: the workhorse for limbs. */
export function cone(a, b, r1, r2 = r1) {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz || 1e-9, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2, srr = Math.sign(rr) * rr * rr;
  return B((x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az, t = px * bx + py * by + pz * bz, u = t - l2;
    const qx = px * l2 - bx * t, qy = py * l2 - by * t, qz = pz * l2 - bz * t, x2 = qx * qx + qy * qy + qz * qz, y2 = t * t * l2, z2 = u * u * l2, k = srr * x2;
    if ((u > 0 ? 1 : -1) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
    if ((t > 0 ? 1 : -1) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
    return (sqrt(x2 * a2 * il2) + t * rr) * il2 - r1;
  }, ax + bx / 2, ay + by / 2, az + bz / 2, sqrt(l2) / 2 + max(r1, r2));
}
/** Row-major basis from euler degrees (applied X, then Y, then Z). */
export function rot(rx = 0, ry = 0, rz = 0) {
  const d = PI / 180, a = cos(rx * d), b = sin(rx * d), c = cos(ry * d), e = sin(ry * d), f = cos(rz * d), g = sin(rz * d);
  return [c * f, b * e * f - a * g, a * e * f + b * g, c * g, b * e * g + a * f, a * e * g - b * f, -e, b * c, a * c];
}
export const rotV = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export function ellipsoid(c, r, R) {
  const [a, b, d] = c, ix = 1 / r[0], iy = 1 / r[1], iz = 1 / r[2], m = max(r[0], r[1], r[2]);
  const f = (px, py, pz) => { const qx = px * ix, qy = py * iy, qz = pz * iz, k0 = sqrt(qx * qx + qy * qy + qz * qz); if (k0 < 1e-5) return -min(r[0], r[1], r[2]); const wx = qx * ix, wy = qy * iy, wz = qz * iz; return k0 * (k0 - 1) / sqrt(wx * wx + wy * wy + wz * wz); };
  return B(R ? (x, y, z) => { x -= a; y -= b; z -= d; return f(R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z); } : (x, y, z) => f(x - a, y - b, z - d), a, b, d, m);
}
/** Rounded box, half extents h, edge radius r. */
export function box(c, h, r = .005, R) {
  const [a, b, d] = c, hx = h[0] - r, hy = h[1] - r, hz = h[2] - r;
  const f = (px, py, pz) => { const qx = abs(px) - hx, qy = abs(py) - hy, qz = abs(pz) - hz, ux = max(qx, 0), uy = max(qy, 0), uz = max(qz, 0); return sqrt(ux * ux + uy * uy + uz * uz) + min(max(qx, qy, qz), 0) - r; };
  return B(R ? (x, y, z) => { x -= a; y -= b; z -= d; return f(R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z); } : (x, y, z) => f(x - a, y - b, z - d), a, b, d, sqrt(h[0] * h[0] + h[1] * h[1] + h[2] * h[2]));
}
/** Torus around the local Z axis. */
export function torus(c, R0, r, R) {
  const [a, b, d] = c, f = (x, y, z) => { const q = sqrt(x * x + y * y) - R0; return sqrt(q * q + z * z) - r; };
  return B(R ? (x, y, z) => { x -= a; y -= b; z -= d; return f(R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z); } : (x, y, z) => f(x - a, y - b, z - d), a, b, d, R0 + r);
}
/** Capped cylinder with rounded rim, axis = local Y. */
export function cyl(c, rad, hh, r = .004, R) {
  const [a, b, d] = c, f = (x, y, z) => { const qx = sqrt(x * x + z * z) - rad + r, qy = abs(y) - hh + r, ux = max(qx, 0), uy = max(qy, 0); return min(max(qx, qy), 0) + sqrt(ux * ux + uy * uy) - r; };
  return B(R ? (x, y, z) => { x -= a; y -= b; z -= d; return f(R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z); } : (x, y, z) => f(x - a, y - b, z - d), a, b, d, sqrt(rad * rad + hh * hh));
}
export const plane = (p, n) => { const [a, b, c] = V.norm(n), d = a * p[0] + b * p[1] + c * p[2]; return (x, y, z) => a * x + b * y + c * z - d; };

/** Tube through points with radii, optionally flattened: pts [[x,y,z,r],...]. Smoothly blended round cones along a Catmull-Rom curve. */
export function tube(pts, sub = 4, k = .3) {
  const P = curve(pts, sub), fs = []; for (let i = 0; i + 1 < P.length; i++) fs.push(cone(P[i], P[i + 1], P[i][3], P[i + 1][3]));
  return fs.length === 1 ? fs[0] : U(...fs);
}
/** Catmull-Rom through points of any dimension. */
export function curve(p, sub = 6, closed = false) {
  const n = p.length, out = [], D = p[0].length, at = i => closed ? p[(i + n) % n] : p[clamp(i, 0, n - 1)];
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), o = [];
    for (let k = 0; k < D; k++) o.push(.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
    out.push(o);
  }
  if (!closed) out.push(p[n - 1].slice()); return out;
}

// ---------- operators ----------
const bound = (fs) => { if (!fs.every(f => f.b)) return null; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const { b } of fs) for (let i = 0; i < 3; i++) { lo[i] = min(lo[i], b[i] - b[3]); hi[i] = max(hi[i], b[i] + b[3]); } const c = V.mul(V.add(lo, hi), .5); let R = 0; for (const { b } of fs) R = max(R, V.dist(c, b) + b[3]); return [...c, R]; };
/** Bounding spheres side by side; a member without one is never skipped. */
const flat = (fs) => { const b = new Float64Array(fs.length * 4); fs.forEach((f, i) => b.set(f.b || [0, 0, 0, 1e30], i * 4)); return b; };
/** Hard union. */
export function U(...fs) {
  fs = fs.filter(Boolean); const n = fs.length, b = flat(fs);
  const f = (x, y, z) => { let d = 1e9; for (let i = 0, o = 0; i < n; i++, o += 4) { if (d < 1e8) { const m = d + b[o + 3]; if (m <= 0) continue; const a = x - b[o], c = y - b[o + 1], e = z - b[o + 2]; if (a * a + c * c + e * e > m * m) continue; } const v = fs[i](x, y, z); if (v < d) d = v; } return d; };
  f.b = bound(fs); return f;
}
/** Smooth union with blend radius k. */
export function SU(k, ...fs) {
  fs = fs.filter(Boolean); const n = fs.length, b = flat(fs), k4 = .25 / k;
  const f = (x, y, z) => { let d = 1e9; for (let i = 0, o = 0; i < n; i++, o += 4) { if (d < 1e8) { const m = d + b[o + 3] + k; if (m <= 0) continue; const a = x - b[o], c = y - b[o + 1], e = z - b[o + 2]; if (a * a + c * c + e * e > m * m) continue; } const v = fs[i](x, y, z), h = k - abs(d - v); d = min(d, v); if (h > 0) d -= h * h * k4; } return d; };
  f.b = bound(fs); return f;
}
/** Smooth subtraction: a minus the others. */
export function cut(k, a, ...fs) {
  const c = U(...fs), k4 = .25 / (k || 1e-6), cb = c.b;
  const f = (x, y, z) => { const d = a(x, y, z); if (cb) { const p = x - cb[0], q = y - cb[1], r = z - cb[2], m = cb[3] + k - d; if (m <= 0 || p * p + q * q + r * r > m * m) return d; } const v = -c(x, y, z), h = k - abs(d - v); return (d > v ? d : v) + (h > 0 ? h * h * k4 : 0); };
  f.b = a.b; return f;
}
export function I(k, a, c) { const k4 = .25 / (k || 1e-6), f = (x, y, z) => { const d = a(x, y, z), v = c(x, y, z), h = k - abs(d - v); return max(d, v) + (h > 0 ? h * h * k4 : 0); }; f.b = a.b; return f; }
export const grow = (f, r) => { const g = (x, y, z) => f(x, y, z) - r; if (f.b) g.b = [f.b[0], f.b[1], f.b[2], f.b[3] + r]; return g; };
/** Hollow shell of thickness t, grown outwards. */
export const shell = (f, t) => { const g = (x, y, z) => abs(f(x, y, z) - t / 2) - t / 2; if (f.b) g.b = [f.b[0], f.b[1], f.b[2], f.b[3] + t]; return g; };
/** Displacement: h(x,y,z) metres outward. m = largest |h| (kept in the bounds). */
export const disp = (f, h, m = .02) => { const g = (x, y, z) => { const d = f(x, y, z); return d > m * 3 || d < -m * 3 ? d : d - h(x, y, z); }; if (f.b) g.b = [f.b[0], f.b[1], f.b[2], f.b[3] + m]; return g; };
/** Symmetric over x: evaluates f at |x|. */
export const symX = (f) => { const g = (x, y, z) => f(abs(x), y, z); if (f.b) { const [a, b, c, r] = f.b, e = abs(a); g.b = [0, b, c, e + r]; } return g; };
/** Non-uniform squash along a direction about a point: s < 1 flattens. */
export function squash(f, c, n, s) { n = V.norm(n); const g = (x, y, z) => { const t = ((x - c[0]) * n[0] + (y - c[1]) * n[1] + (z - c[2]) * n[2]) * (1 / s - 1); return f(x + n[0] * t, y + n[1] * t, z + n[2] * t) * (s < 1 ? s : 1); }; if (f.b) g.b = [...f.b.slice(0, 3), f.b[3] * max(1, s) + V.dist(c, f.b)]; return g; }
/** Rigid placement: f is modelled around the origin, then rotated by R and moved to t. */
export function place(f, t, R = rot()) { const g = (x, y, z) => { x -= t[0]; y -= t[1]; z -= t[2]; return f(R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z); }; if (f.b) g.b = [...V.add(rotV(R, f.b), t), f.b[3]]; return g; }

// ---------- noise ----------
const P = new Uint8Array(512); { let s = 1234567; const r = () => (s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0, (s >>> 0) / 4294967296); const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
const gr = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
/** Gradient noise, about -1..1. */
export function noise(x, y, z) {
  const X = floor(x), Y = floor(y), Z = floor(z); x -= X; y -= Y; z -= Z; const a = X & 255, b = Y & 255, c = Z & 255;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = P[a] + b, AA = P[A] + c, AB = P[A + 1] + c, Q = P[a + 1] + b, BA = P[Q] + c, BB = P[Q + 1] + c;
  const x1 = mix(gr(P[AA], x, y, z), gr(P[BA], x - 1, y, z), u), x2 = mix(gr(P[AB], x, y - 1, z), gr(P[BB], x - 1, y - 1, z), u);
  const x3 = mix(gr(P[AA + 1], x, y, z - 1), gr(P[BA + 1], x - 1, y, z - 1), u), x4 = mix(gr(P[AB + 1], x, y - 1, z - 1), gr(P[BB + 1], x - 1, y - 1, z - 1), u);
  return mix(mix(x1, x2, v), mix(x3, x4, v), w);
}
export const fbm = (x, y, z, o = 3) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; a *= .5; } return s; };
/** Cloth crease field: soft rounded ridges running along direction d. freq = folds per metre across them. Returns 0..1, valleys pinched. */
export function crease(x, y, z, d, freq, seed = 0, stretch = .82) {
  const t = (x * d[0] + y * d[1] + z * d[2]) * stretch, a = (x - d[0] * t) * freq, b = (y - d[1] * t) * freq, c = (z - d[2] * t) * freq;
  const w = noise(a * .45 + seed, b * .45, c * .45) * 1.1, n = abs(noise(a + w + seed * 3.1, b + w, c - w)); const v = min(1, n * 2.6); return 1 - (1 - v) * (1 - v);
}

/** Creases that wrap around an axis (elbows, knees, waists, stacked ankles): no swirls, slanted by sl. Rounded rolls, tight valleys. */
export function ringCrease(x, y, z, c, a, freq, seed = 0, sl = 0, around = 9) {
  const px = x - c[0], py = y - c[1], pz = z - c[2], t = px * a[0] + py * a[1] + pz * a[2], rx = px - a[0] * t, ry = py - a[1] * t, rz = pz - a[2] * t, l = sqrt(rx * rx + ry * ry + rz * rz) + 1e-4, k = around * .1 / l, u = rx * k, v = ry * k, w = rz * k;
  const s = t + sl * (rx * .7 + rz * .7) + .022 * noise(u * 2.2 + seed, v * 2.2, w * 2.2 + t * 6), n = noise(s * freq, u * 1.9 + v * 1.3 + seed * 5.1, w * 1.9 - v * 1.1); const q = min(1, abs(n) * 2.4); return n > 0 ? .5 + .5 * q * (2 - q) : .5 - .42 * q;
}
