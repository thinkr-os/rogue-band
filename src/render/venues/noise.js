import * as THREE from 'three/webgpu';
import { rng } from '../../core/rng.js';
/** Tileable value-noise fields shared by haze, flames, water stains and LED content. Built once per session. */
function lattice(r, n, dims) { const a = new Float32Array(n ** dims); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }
const S = (t) => t * t * (3 - 2 * t);
let t2 = null, t3 = null;
/** RGBA8 256², channels = fbm at 4, 8, 16 cells and a ridged field. Repeat + mipmaps. */
export function noise2D() {
  if (t2) return t2; const N = 256, d = new Uint8Array(N * N * 4), r = rng(911), set = [4, 8, 16, 6].map(c => [0, 1, 2, 3].map(o => ({ c: c << o, l: lattice(r, c << o, 2) })));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < 4; k++) {
    let v = 0, a = .55; for (const { c, l } of set[k]) { const fx = x / N * c, fy = y / N * c, ix = fx | 0, iy = fy | 0, u = S(fx - ix), w = S(fy - iy), jx = (ix + 1) % c, jy = (iy + 1) % c; let q = (l[iy * c + ix] * (1 - u) + l[iy * c + jx] * u) * (1 - w) + (l[jy * c + ix] * (1 - u) + l[jy * c + jx] * u) * w; if (k === 3) q = 1 - Math.abs(q * 2 - 1); v += q * a; a *= .5; }
    d[(y * N + x) * 4 + k] = Math.min(255, v / 1.03 * 255);
  }
  t2 = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t2.wrapS = t2.wrapT = THREE.RepeatWrapping; t2.magFilter = THREE.LinearFilter; t2.minFilter = THREE.LinearMipmapLinearFilter; t2.generateMipmaps = true; t2.anisotropy = 4; t2.needsUpdate = true; t2.name = 'venue.noise2D'; return t2;
}
/** R8 48³ fbm, repeat. Haze density. */
export function noise3D() {
  if (t3) return t3; const N = 48, d = new Uint8Array(N * N * N), r = rng(404), oct = [4, 8, 16].map(c => ({ c, l: lattice(r, c, 3) }));
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    let v = 0, a = .58; for (const { c, l } of oct) { const f = (q) => { const t = q / N * c, j = t | 0; return [j, (j + 1) % c, S(t - j)]; }, [x0, x1, u] = f(x), [y0, y1, w] = f(y), [z0, z1, s] = f(z), g = (a1, b, e) => l[(e * c + b) * c + a1], m = (a1, b, t) => a1 + (b - a1) * t; v += a * m(m(m(g(x0, y0, z0), g(x1, y0, z0), u), m(g(x0, y1, z0), g(x1, y1, z0), u), w), m(m(g(x0, y0, z1), g(x1, y0, z1), u), m(g(x0, y1, z1), g(x1, y1, z1), u), w), s); a *= .5; }
    d[i] = Math.max(0, Math.min(255, ((v / 1.02 - .5) * 1.7 + .5) * 255));
  }
  t3 = new THREE.Data3DTexture(d, N, N, N); t3.format = THREE.RedFormat; t3.type = THREE.UnsignedByteType; t3.wrapS = t3.wrapT = t3.wrapR = THREE.RepeatWrapping; t3.minFilter = t3.magFilter = THREE.LinearFilter; t3.unpackAlignment = 1; t3.needsUpdate = true; t3.name = 'venue.noise3D'; return t3;
}
