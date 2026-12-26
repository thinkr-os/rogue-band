// Tileable micro-surface array: RG = tangent normal, B = height, A = roughness offset. Layers follow LAYER in mats.js.
const { sin, cos, abs, floor, sqrt, max, min, PI } = Math, TAU = PI * 2;
export const SIZE = 256, LAYERS = 16;
const h2 = (x, y, s = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const md = (a, n) => ((a % n) + n) % n;
/** periodic value noise, period in cells */
const vn = (u, v, px, py = px, s = 0) => { const x = u * px, y = v * py, i = floor(x), j = floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), q = (p, r) => h2(md(p, px), md(r, py), s); return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
const fb = (u, v, p, s = 0, o = 4, py = p) => { let a = .5, r = 0, t = 0; for (let i = 0; i < o; i++) { r += a * vn(u, v, p << i, py << i, s + i); t += a; a *= .5; } return r / t; };
/** periodic voronoi: [f1, f2] */
const vor = (u, v, n, s = 0) => { const x = u * n, y = v * n, i = floor(x), j = floor(y); let a = 9, b = 9; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const c = md(i + p, n), d = md(j + q, n), dx = i + p + h2(c, d, s) - x, dy = j + q + h2(c, d, s + 9) - y, r = sqrt(dx * dx + dy * dy); if (r < a) { b = a; a = r; } else if (r < b) b = r; } return [a, b]; };
const sm = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const weave = (u, v, n, fz = .25) => { const x = u * n, y = v * n, i = floor(x), j = floor(y), a = x - i - .5, b = y - j - .5, over = (i + j) & 1, w = 1 + (h2(over ? j : i, over, 3) - .5) * .3; const warp = sqrt(max(0, 1 - 4 * a * a)) * cos(b * PI) * w, weft = sqrt(max(0, 1 - 4 * b * b)) * cos(a * PI) * w; return (over ? warp * .75 + weft * .15 : weft * .75 + warp * .15) + fb(u, v, n * 2, 5, 2) * fz; };
// each returns [height 0..1ish, roughness offset -.5...5, slope gain]
const FN = [
  () => [.5, 0],
  (u, v) => { const [a, b] = vor(u + .02 * fb(u, v, 8), v, 34, 1), [c, d] = vor(u, v, 11, 7), g = sm(0, .28, b - a), k = sm(0, .16, d - c + .06 * fb(u, v, 32)); const h = g * .55 + k * .35 + fb(u, v, 24, 3) * .25; return [h, (1 - g) * .25 - .1 + (fb(u, v, 6, 11) - .5) * .5]; },
  (u, v) => [weave(u, v, 32), .05 + (fb(u, v, 8, 2) - .5) * .25],
  (u, v) => { const n = 32, x = u * n, y = v * n, t = md(x + y, 4) / 4, a = 1 - abs(t * 2 - 1), y2 = md(x - y, 2) / 2; return [sm(.1, .9, a) * .7 + sin(y2 * TAU) * .08 + fb(u, v, 64, 4, 2) * .3, (fb(u, v, 10, 6) - .5) * .3]; },
  (u, v) => { const [a, b] = vor(u, v, 46, 2), [c, d] = vor(u, v, 90, 5); return [sm(0, .3, b - a) * .5 + sm(0, .3, d - c) * .25 + fb(u, v, 14, 8) * .4, (fb(u, v, 5, 3) - .5) * .5]; },
  (u, v) => { const s = (n, k, sd) => { const y = v * n + sin(u * TAU) * k, j = floor(y), f = abs(y - j - .5), on = h2(md(j, n), sd) > .72 ? 1 : 0, a = h2(md(j, n), sd + 1), l = sm(0, .1, md(u - a, 1)) * (1 - sm(.25, .5, md(u - a, 1))); return on * l * (1 - sm(0, .22, f)); }; const q = max(s(60, .5, 1), s(90, -1, 5) * .7), t = max(q, (() => { const y = u * 50 + sin(v * TAU) * .6, j = floor(y), f = abs(y - j - .5), a = h2(md(j, 50), 8); const l = sm(0, .1, md(v - a, 1)) * (1 - sm(.2, .4, md(v - a, 1))); return h2(md(j, 50), 9) > .75 ? l * (1 - sm(0, .25, f)) * .7 : 0; })()); return [.6 - t * .5 + fb(u, v, 6, 2) * .12, (fb(u, v, 7, 4) - .5) * .7 + t * .25]; },
  (u, v) => { const w = weave(u + .006 * sin(v * TAU * 3), v + .006 * sin(u * TAU * 2), 16, .5), slub = vn(u, v, 4, 22, 9) * .3; return [w + slub, (fb(u, v, 6) - .5) * .2]; },
  (u, v) => { const [a, b] = vor(u + .05 * (fb(u, v, 6) - .5), v + .05 * (fb(u, v, 6, 9) - .5), 6, 4), crack = 1 - sm(0, .035, b - a), [c] = vor(u, v, 40, 8), pit = 1 - sm(.05, .22, c); return [.7 - crack * .55 - pit * .3 + fb(u, v, 12, 2) * .35, crack * .3 + (fb(u, v, 6, 5) - .5) * .5]; },
  (u, v) => { const n = fb(u + .03 * fb(u, v, 10), v + .03 * fb(u, v, 10, 5), 30, 1, 3), f = abs(fb(u, v, 48, 7, 2) - .5) * 2; return [n * .8 + f * .4, (fb(u, v, 6, 3) - .5) * .2]; },
  (u, v) => { const w = u + .012 * sin(v * TAU) + .01 * (fb(u, v, 4, 6, 2) - .5), a = vn(w, v, 90, 2, 1), b = vn(w, v, 40, 1, 4), c = vn(w, v, 180, 3, 6); return [a * .4 + b * .4 + c * .25, (a - .5) * .3]; },
  (u, v) => [.5 + (fb(u, v, 32, 2) - .5) * .5, (fb(u, v, 5, 4) - .5) * .5],
  (u, v) => { const r = v * 9 + (fb(u, v, 3, 2, 3) - .5) * 2.4, g = abs(md(r, 1) * 2 - 1), f = vn(u, v, 6, 160, 3); return [.5 + (g - .5) * .3 + f * .25, (f - .5) * .3]; },
  (u, v) => { const n = 16, y = v * n * 1.5, j = floor(y), x = u * n, i = floor(x), a = x - i - .5, b = y - j, s = abs(abs(a) - .24 - .12 * sin(b * PI)); return [1 - sm(0, .3, s) + fb(u, v, 64, 3, 2) * .3, (fb(u, v, 6) - .5) * .2]; },
  (u, v) => [fb(u, v, 48, 3, 2) * .6 + vn(u, v, 100, 12, 6) * .3, (fb(u, v, 4, 8) - .5) * .8],
  (u, v) => { const [a, b] = vor(u, v, 13, 3); return [sm(0, .7, a) * .9 + fb(u, v, 20, 7) * .15, (fb(u, v, 6, 1) - .5) * .5]; },
  (u, v) => { const [a, b] = vor(u + .08 * (fb(u, v, 4) - .5), v + .08 * (fb(u, v, 4, 7) - .5), 9, 6), k = 1 - sm(0, .02, b - a); return [.6 - k * .25 + fb(u, v, 5, 2, 2) * .1, k * .5]; }
];
const GAIN = [0, 5, 8, 6.2, 3.5, 5, 12, 5, 7, 6, 2, 3, 9.5, 5, 7, 3];
export function detailArray() {
  const S = SIZE, out = new Uint8Array(S * S * 4 * LAYERS), H = new Float32Array(S * S);
  for (let l = 0; l < LAYERS; l++) {
    const o = l * S * S * 4, ro = new Float32Array(S * S); let lo = 9, hi = -9;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const r = FN[l](i / S, j / S); H[j * S + i] = r[0]; ro[j * S + i] = r[1]; lo = min(lo, r[0]); hi = max(hi, r[0]); }
    const R = hi - lo || 1; let mean = 0; for (let i = 0; i < S * S; i++) { H[i] = (H[i] - lo) / R; mean += H[i]; } mean /= S * S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const q = j * S + i, dx = H[j * S + (i + 1) % S] - H[j * S + (i + S - 1) % S], dy = H[(j + 1) % S * S + i] - H[(j + S - 1) % S * S + i], g = GAIN[l] * .5; let x = -dx * g, y = -dy * g; const n = 1 / sqrt(x * x + y * y + 1), k = o + q * 4; out[k] = 127.5 + x * n * 127; out[k + 1] = 127.5 + y * n * 127; out[k + 2] = max(0, min(255, (H[q] - mean + .5) * 255)); out[k + 3] = max(0, min(255, (ro[q] + .5) * 255)); }
  }
  return out;
}
