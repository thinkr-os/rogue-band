// Sparse surface nets over an SDF, followed by projection onto the true surface and gradient normals,
// so shading carries detail finer than the voxel size.
const { sqrt, abs, max, min, ceil, floor } = Math;

export function gradient(f, x, y, z, e, o) {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e), k = .25 / e;
  o[0] = (a - b - c + d) * k; o[1] = (-a - b + c + d) * k; o[2] = (-a + b - c + d) * k; return o;
}
/** Walk a point onto the surface. Returns {p,n}. */
export function project(f, p, it = 6, e = .002) {
  let [x, y, z] = p; const g = [0, 0, 0];
  for (let i = 0; i < it; i++) { const d = f(x, y, z); gradient(f, x, y, z, e, g); const l = max(.25, g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); let s = d / l; const m = sqrt(l) * abs(s); if (m > .05) s *= .05 / m; x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; if (abs(d) < 1e-5) break; }
  gradient(f, x, y, z, e, g); const l = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1; return { p: [x, y, z], n: [g[0] / l, g[1] / l, g[2] / l] };
}
/**
 * @param f sdf  @param box [x0,y0,z0,x1,y1,z1]  @param h voxel size  @param clipX0 keep only x>=0 (for mirrored halves)
 */
export function polygonize(f, box, h, { smooth = 1, eps = h * .3 } = {}) {
  const [x0, y0, z0] = box, nx = ceil((box[3] - x0) / h) + 2, ny = ceil((box[4] - y0) / h) + 2, nz = ceil((box[5] - z0) / h) + 2, sx = 1, sy = nx, sz = nx * ny;
  const F = new Float32Array(nx * ny * nz), BS = 8, SB = 4, R = BS * h * .866 * 1.2 + h, R2 = SB * h * .866 * 1.7 + h, live = [];
  for (let bz = 0; bz < nz; bz += BS) for (let by = 0; by < ny; by += BS) for (let bx = 0; bx < nx; bx += BS) {
    const d = f(x0 + (bx + 3.5) * h, y0 + (by + 3.5) * h, z0 + (bz + 3.5) * h), ez = min(bz + BS, nz), ey = min(by + BS, ny), ex = min(bx + BS, nx);
    if (abs(d) > R) { const v = d; for (let k = bz; k < ez; k++) for (let j = by; j < ey; j++) F.fill(v, bx + j * sy + k * sz, ex + j * sy + k * sz); continue; }
    live.push(bx, by, bz);
    for (let cz = bz; cz < ez; cz += SB) for (let cy = by; cy < ey; cy += SB) for (let cx = bx; cx < ex; cx += SB) { // most of a live block is still far from the surface: ask again in quarters
      const e = f(x0 + (cx + 1.5) * h, y0 + (cy + 1.5) * h, z0 + (cz + 1.5) * h), kz = min(cz + SB, ez), ky = min(cy + SB, ey), kx = min(cx + SB, ex), far = abs(e) > R2;
      for (let k = cz; k < kz; k++) for (let j = cy; j < ky; j++) { let o = cx + j * sy + k * sz; if (far) F.fill(e, o, o + kx - cx); else for (let i = cx; i < kx; i++) F[o++] = f(x0 + i * h, y0 + j * h, z0 + k * h); }
    }
  }
  const vid = new Map(), P = [], I = [], cell = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], c = new Float32Array(8);
  const vert = (i, j, k) => {
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return -1; const o = i + j * sy + k * sz; let v = vid.get(o); if (v !== undefined) return v;
    for (let q = 0; q < 8; q++) c[q] = F[o + (q & 1) + (q >> 1 & 1) * sy + (q >> 2) * sz];
    let ax = 0, ay = 0, az = 0, n = 0; for (const [a, b] of E) { const u = c[a], w = c[b]; if (u < 0 === w < 0) continue; const t = u / (u - w); ax += (a & 1) + ((b & 1) - (a & 1)) * t; ay += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; az += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    if (!n) return -1; v = P.length / 3; P.push(x0 + (i + ax / n) * h, y0 + (j + ay / n) * h, z0 + (k + az / n) * h); vid.set(o, v); return v;
  };
  const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; if (flip) cell.push(a, e, d, b); else cell.push(a, b, d, e); };
  for (let l = 0; l < live.length; l += 3) for (let k = live[l + 2], ez = min(k + BS, nz - 1); k < ez; k++) for (let j = live[l + 1], ey = min(j + BS, ny - 1); j < ey; j++) for (let i = live[l], ex = min(i + BS, nx - 1); i < ex; i++) {
    const o = i + j * sy + k * sz, s = F[o] < 0;
    if (s !== F[o + sx] < 0) quad(vert(i, j - 1, k - 1), vert(i, j, k - 1), vert(i, j, k), vert(i, j - 1, k), !s);
    if (s !== F[o + sy] < 0) quad(vert(i - 1, j, k - 1), vert(i - 1, j, k), vert(i, j, k), vert(i, j, k - 1), !s);
    if (s !== F[o + sz] < 0) quad(vert(i - 1, j - 1, k), vert(i, j - 1, k), vert(i, j, k), vert(i - 1, j, k), !s);
  }
  const n = P.length / 3, pos = new Float32Array(P), nrm = new Float32Array(n * 3), g = [0, 0, 0];
  const snap = (it) => { for (let v = 0; v < n; v++) { const q = v * 3; for (let t = 0; t < it; t++) { const x = pos[q], y = pos[q + 1], z = pos[q + 2], d = f(x, y, z); if (abs(d) < h * .004) break; gradient(f, x, y, z, eps, g); let s = d / max(.3, g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); s = max(-h * .6, min(h * .6, s)); pos[q] -= g[0] * s; pos[q + 1] -= g[1] * s; pos[q + 2] -= g[2] * s; } } };
  snap(smooth ? 1 : 2); // a rough landing will do before the points are spread out and landed again
  if (smooth) { // tangential relaxation evens out the triangles, then snap back
    const acc = new Float32Array(n * 3), cnt = new Uint8Array(n);
    for (let r = 0; r < smooth; r++) {
      acc.fill(0); cnt.fill(0);
      for (let q = 0; q < cell.length; q += 4) for (let e = 0; e < 4; e++) { const a = cell[q + e], b = cell[q + (e + 1 & 3)]; for (let t = 0; t < 3; t++) { acc[a * 3 + t] += pos[b * 3 + t]; acc[b * 3 + t] += pos[a * 3 + t]; } cnt[a]++; cnt[b]++; }
      for (let v = 0; v < n; v++) if (cnt[v]) { const q = v * 3; for (let t = 0; t < 3; t++) pos[q + t] += (acc[q + t] / cnt[v] - pos[q + t]) * .5; }
      snap(2);
    }
  }
  const cur = new Float32Array(n), ce = max(h * .9, .004);
  for (let v = 0; v < n; v++) {
    const q = v * 3, x = pos[q], y = pos[q + 1], z = pos[q + 2]; gradient(f, x, y, z, eps, g); const l = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1; nrm[q] = g[0] / l; nrm[q + 1] = g[1] / l; nrm[q + 2] = g[2] / l;
    cur[v] = (f(x + ce, y, z) + f(x - ce, y, z) + f(x, y + ce, z) + f(x, y - ce, z) + f(x, y, z + ce) + f(x, y, z - ce)) / (ce * ce);
  }
  for (let q = 0; q < cell.length; q += 4) { // split quads along the shorter diagonal
    const [a, b, d, e] = [cell[q], cell[q + 1], cell[q + 2], cell[q + 3]], D = (u, w) => (pos[u * 3] - pos[w * 3]) ** 2 + (pos[u * 3 + 1] - pos[w * 3 + 1]) ** 2 + (pos[u * 3 + 2] - pos[w * 3 + 2]) ** 2;
    if (D(a, d) <= D(b, e)) I.push(a, b, d, a, d, e); else I.push(a, b, e, b, d, e);
  }
  return { pos, nrm, cur, idx: new Uint32Array(I), n };
}
