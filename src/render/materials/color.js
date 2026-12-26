import { Color } from 'three/webgpu';
const _c = new Color();
/** '#hex', 0xhex, THREE.Color or linear [r, g, b] -> linear triple. */
export function linear(c, fallback = [1, 1, 1]) {
  if (c === null || c === undefined) return fallback; if (Array.isArray(c)) return typeof c[0] === 'number' ? c : fallback; if (c.isColor) return [c.r, c.g, c.b]; _c.set(c); return [_c.r, _c.g, _c.b];
}
