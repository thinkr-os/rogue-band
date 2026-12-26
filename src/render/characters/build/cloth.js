// Drapes cloth over an SDF body at build time (position based dynamics), so mantles, robes and coat tails
// carry folds that physically follow the wearer. The result is a smooth patch pos(u,v).
import { gradient } from './mesher.js';
const { floor, min, max, sqrt } = Math, cl = (x, a, b) => x < a ? a : x > b ? b : x;
/**
 * @param o.init (u,v)->[x,y,z] pattern shape; its edge lengths are the rest lengths (times scale)
 * @param o.pin (u,v)->bool  @param o.body sdf collider  @param o.gap clearance to the body
 * @param o.wind [x,y,z] constant acceleration, o.bend 0..1 stiffness against folding
 */
export function drape({ nu = 48, nv = 18, init, pin, body, gap = .008, steps = 110, iter = 7, bend = .08, scale = 1, closedU = false, grav = 9.8, wind = [0, 0, 0], ground = 0, friction = .5, settle }) {
  const cols = closedU ? nu : nu + 1, rows = nv + 1, n = cols * rows, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), W = new Float32Array(n), C = [], id = (i, j) => (closedU ? (i + cols) % cols : i) + j * cols;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = id(i, j), p = init(i / nu, j / nv); P.set(p, k * 3); W[k] = pin(i / nu, j / nv) ? 0 : 1; } Q.set(P);
  const link = (a, b, s, ex = 1) => { const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2]; if (W[a] + W[b] > 0) C.push(a, b, sqrt(dx * dx + dy * dy + dz * dz) * scale * ex, s / (W[a] + W[b])); };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const r = closedU || i + 1 < cols, d = j + 1 < rows, r2 = closedU || i + 2 < cols, d2 = j + 2 < rows;
    if (r) link(id(i, j), id(i + 1, j), 1); if (d) link(id(i, j), id(i, j + 1), 1); if (r && d) { link(id(i, j), id(i + 1, j + 1), .35); link(id(i + 1, j), id(i, j + 1), .35); }
    if (bend) { if (r2) link(id(i, j), id(i + 2, j), bend); if (d2) link(id(i, j), id(i, j + 2), bend); }
  }
  const c = new Float32Array(C), g = [0, 0, 0], dt = 1 / 50, dt2 = dt * dt;
  for (let s = 0; s < steps; s++) {
    const damp = s > steps * .7 ? .90 : .975;
    for (let k = 0; k < n; k++) if (W[k]) { const q = k * 3; for (let t = 0; t < 3; t++) { const x = P[q + t], v = cl((x - Q[q + t]) * damp, -.03, .03); Q[q + t] = x; P[q + t] = x + v + ((t === 1 ? -grav : 0) + wind[t]) * dt2; } }
    for (let r = 0; r < iter; r++) for (let q = 0; q < c.length; q += 4) { const a = c[q] * 3, b = c[q + 1] * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (l - c[q + 2]) / l * c[q + 3], wa = W[c[q]] * f, wb = W[c[q + 1]] * f; P[a] += dx * wa; P[a + 1] += dy * wa; P[a + 2] += dz * wa; P[b] -= dx * wb; P[b + 1] -= dy * wb; P[b + 2] -= dz * wb; }
    for (let k = 0; k < n; k++) if (W[k]) { const q = k * 3, x = P[q], y = P[q + 1], z = P[q + 2], d = body(x, y, z) - gap; if (d < 0) { gradient(body, x, y, z, .003, g); const l = max(.3, g[0] * g[0] + g[1] * g[1] + g[2] * g[2]), m = max(d, -.03) / l; for (let t = 0; t < 3; t++) { P[q + t] -= g[t] * m; Q[q + t] += (P[q + t] - Q[q + t]) * friction; } } if (P[q + 1] < ground + gap) P[q + 1] = ground + gap; }
    settle?.(P, cols, rows, s);
  }
  const w4 = (t) => [((-.5 * t + 1) * t - .5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + .5) * t, (.5 * t - .5) * t * t];
  return (u, v) => {
    const x = closedU ? u * nu : cl(u, 0, 1) * nu, y = cl(v, 0, 1) * nv, i = closedU ? floor(x) : min(floor(x), nu - 1), j = min(floor(y), nv - 1), a = w4(x - i), b = w4(y - j); let ox = 0, oy = 0, oz = 0;
    for (let q = 0; q < 4; q++) { const jj = cl(j + q - 1, 0, nv) * cols; for (let p = 0; p < 4; p++) { const ii = closedU ? ((i + p - 1) % nu + nu) % nu : cl(i + p - 1, 0, nu), w = a[p] * b[q], k = (ii + jj) * 3; ox += P[k] * w; oy += P[k + 1] * w; oz += P[k + 2] * w; } } return [ox, oy, oz];
  };
}
