import * as THREE from 'three/webgpu';
import { rng } from '../../core/rng.js';
import { ICONS, drawIcon } from './icons.js';
import anton from './fonts/Anton.woff2';

export const canvas = (w, h, cpu = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: cpu }); g.lineJoin = 'round'; return [c, g]; };

/** Tileable RGBA noise: r fbm, g cells (distance to nearest point), b fine grain with x-streaks, a second fbm. */
export function noiseTexture(N = 256) {
  const r = rng(1977), data = new Uint8Array(N * N * 4), lat = (n) => Float32Array.from({ length: n * n }, () => r());
  const fbm = (base, oct) => { const L = []; for (let o = 0, n = base; o < oct; o++, n *= 2) L.push([n, lat(n)]); return (x, y) => { let s = 0, a = .5, t = 0; for (const [n, g] of L) { const fx = x * n, fy = y * n, ix = fx | 0, iy = fy | 0; let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const i = ix % n, j = iy % n, i1 = (i + 1) % n, j1 = (j + 1) % n; s += a * ((g[j * n + i] * (1 - u) + g[j * n + i1] * u) * (1 - v) + (g[j1 * n + i] * (1 - u) + g[j1 * n + i1] * u) * v); t += a; a *= .5; } return s / t; }; };
  const f1 = fbm(4, 6), f2 = fbm(5, 5), C = 9, pts = Array.from({ length: C * C }, (_, i) => [(i % C + r()) / C, ((i / C | 0) + r()) / C]);
  const streak = Float32Array.from({ length: N }, () => r());
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, o = (y * N + x) * 4, ci = u * C | 0, cj = v * C | 0; let m = 1, m2 = 1;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = pts[((cj + j + C) % C) * C + (ci + i + C) % C]; let dx = Math.abs(p[0] - u), dy = Math.abs(p[1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = Math.hypot(dx, dy) * C; if (d < m) { m2 = m; m = d; } else if (d < m2) m2 = d; }
    data[o] = Math.min(255, Math.max(0, (f1(u, v) - .5) * 1.9 + .5) * 255); data[o + 1] = Math.min(1, (m2 - m) * 1.4) * 255; data[o + 2] = (streak[y] * .55 + r() * .45) * 255; data[o + 3] = Math.min(255, Math.max(0, (f2(u, v) - .5) * 1.9 + .5) * 255);
  }
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const finish = (c, { mips = true, aniso = 8 } = {}) => { const t = new THREE.CanvasTexture(c); t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = aniso; t.flipY = false; t.premultiplyAlpha = false; return t; };

/** 8 x 4 atlas of icons, white on black (use .r as coverage). */
export const ICON_COLS = 8, ICON_ROWS = 4;
export function iconTexture(cell = 192) {
  const [c, g] = canvas(ICON_COLS * cell, ICON_ROWS * cell); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = g.strokeStyle = '#fff';
  ICONS.forEach((id, i) => { g.save(); g.translate((i % ICON_COLS + .11) * cell, ((i / ICON_COLS | 0) + .11) * cell); drawIcon(g, id, cell * .78); g.restore(); }); return finish(c);
}

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?&+-.,:/%x\'';
export const GLYPH_COLS = 12, GLYPH_ROWS = 4;
/** Lettering atlas plus advance widths. r = fill, g = fill + outline. */
export async function glyphAtlas(cell = 128) {
  let family = 'Impact, sans-serif'; try { const f = new FontFace('GV Anton', `url(${anton})`); await f.load(); document.fonts.add(f); family = '"GV Anton", Impact, sans-serif'; } catch (e) { console.warn('highway font', e); }
  const [c, g] = canvas(GLYPH_COLS * cell, GLYPH_ROWS * cell), px = cell * .62, width = {}, index = {}; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.font = `${px}px ${family}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalCompositeOperation = 'lighter';
  [...CHARS].forEach((ch, i) => { const x = (i % GLYPH_COLS + .5) * cell, y = ((i / GLYPH_COLS | 0) + .54) * cell; index[ch] = i; width[ch] = g.measureText(ch).width / cell; g.fillStyle = '#f00'; g.fillText(ch, x, y); g.strokeStyle = g.fillStyle = '#0f0'; g.lineWidth = cell * .11; g.fillText(ch, x, y); g.globalCompositeOperation = 'lighten'; g.strokeText(ch, x, y); g.globalCompositeOperation = 'lighter'; });
  return { texture: finish(c), index, width };
}
export { finish as canvasTexture };
