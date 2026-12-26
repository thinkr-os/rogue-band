export const clamp = (x, lo = 0, hi = 1) => x < lo ? lo : x > hi ? hi : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent exponential approach. `rate` = 1/seconds-ish; bigger is snappier. */
export const damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
/** Index of the last element <= x in a sorted array (or typed array), -1 if none. */
export function bisect(arr, x, key) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((key ? key(arr[m]) : arr[m]) <= x) lo = m + 1; else hi = m; } return lo - 1; }
export const popcount5 = (m) => ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1) + ((m >> 4) & 1));
