// Tileable noise baked in code: one small RGBA texture every weather effect shares, plus the 3D cloud volumes.
import * as THREE from 'three/webgpu';
import { rng } from '../../core/rng.js';

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

/** Periodic 2D gradient noise in about [-1, 1]. */
export function makePerlin(seed, period) {
  const r = rng(seed), g = new Float32Array(period * period * 2);
  for (let i = 0; i < period * period; i++) { const a = r() * Math.PI * 2; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
  const at = (ix, iy, fx, fy) => { const k = (((iy % period) + period) % period * period + ((ix % period) + period) % period) * 2; return g[k] * fx + g[k + 1] * fy; };
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fade(fx), v = fade(fy);
    const a = at(ix, iy, fx, fy), b = at(ix + 1, iy, fx - 1, fy), c = at(ix, iy + 1, fx, fy - 1), d = at(ix + 1, iy + 1, fx - 1, fy - 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.55;
  };
}

/** Periodic 2D cellular noise, 0 at a feature point rising to about 1. */
export function makeWorley(seed, period) {
  const r = rng(seed), p = new Float32Array(period * period * 2); for (let i = 0; i < p.length; i++) p[i] = r();
  const w = i => ((i % period) + period) % period;
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y); let m = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = (w(iy + j) * period + w(ix + i)) * 2, dx = ix + i + p[k] - x, dy = iy + j + p[k + 1] - y, d = dx * dx + dy * dy; if (d < m) m = d; }
    return Math.min(1, Math.sqrt(m));
  };
}

const fbm = (seed, base, octaves, gain = .5) => {
  const n = Array.from({ length: octaves }, (_, i) => makePerlin(seed + i * 17, base << i));
  return (u, v) => { let a = 1, s = 0, t = 0; for (let i = 0; i < octaves; i++) { const p = base << i; s += n[i](u * p, v * p) * a; t += a; a *= gain; } return s / t; };
};

/** Pixels of the shared tile. R: gust fronts, G: fBm, B: cellular fBm, A: a second, finer fBm. */
export const TILE = 256;
export const tilePixels = /*@__PURE__*/ (() => {
  let cache = null;
  return () => {
    if (cache) return cache;
    const px = new Uint8Array(TILE * TILE * 4), gust = fbm(11, 3, 4, .45), base = fbm(101, 4, 5), fine = fbm(301, 16, 4, .6), w1 = makeWorley(7, 8), w2 = makeWorley(8, 16), w3 = makeWorley(9, 32);
    const to8 = x => Math.max(0, Math.min(255, Math.round(x * 255)));
    for (let y = 0, k = 0; y < TILE; y++) for (let x = 0; x < TILE; x++, k += 4) {
      const u = x / TILE, v = y / TILE;
      px[k] = to8(gust(u, v) * .9 + .5); px[k + 1] = to8(base(u, v) * .8 + .5);
      px[k + 2] = to8((1 - w1(u * 8, v * 8)) * .6 + (1 - w2(u * 16, v * 16)) * .28 + (1 - w3(u * 32, v * 32)) * .12); px[k + 3] = to8(fine(u, v) * .8 + .5);
    }
    return cache = px;
  };
})();

let tile = null;
/** Lazily built so importing this module costs nothing. */
export function tileTexture() {
  if (tile) return tile;
  tile = new THREE.DataTexture(tilePixels(), TILE, TILE, THREE.RGBAFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.magFilter = THREE.LinearFilter; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.generateMipmaps = true; tile.anisotropy = 4;
  tile.name = 'Atmosphere / tile noise'; tile.needsUpdate = true;
  return tile;
}

/** Bilinear read of the same pixels on the CPU, so flags, hair and audio follow the wind the grass shows. */
export function sampleTile(u, v, channel) {
  const px = tilePixels(), x = (u - Math.floor(u)) * TILE - .5, y = (v - Math.floor(v)) * TILE - .5, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, m = TILE - 1;
  const g = (i, j) => px[(((iy + j) & m) * TILE + ((ix + i) & m)) * 4 + channel] / 255;
  return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy;
}
