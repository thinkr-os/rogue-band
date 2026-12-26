import { FS } from './constants.js';
/** Overlapping bands, roughly as wide as the ear hears them, over the bins of a 1024-point spectrum. */
const EDGES = [80, 160, 250, 350, 460, 590, 740, 920, 1130, 1390, 1710, 2100, 2580, 3180, 3920, 4830, 5950, 7300];
export const NB = EDGES.length - 2, CENTRES = EDGES.slice(1, -1);
const LIST = [], AT = new Float32Array(513), IN = new Uint8Array(513);
for (let b = 0; b < NB; b++) { const [lo, c, hi] = [EDGES[b], EDGES[b + 1], EDGES[b + 2]], w = []; let from = -1; for (let k = 1; k < 513; k++) { const f = k * FS / 1024, g = f <= lo || f >= hi ? 0 : f < c ? (f - lo) / (c - lo) : (hi - f) / (hi - c); if (g > 0) { if (from < 0) from = k; w.push(g); } } LIST.push({ from, w: Float32Array.from(w) }); }
for (let k = 0; k < 513; k++) { const f = k * FS / 1024; let b = 0; while (b < NB - 1 && CENTRES[b + 1] < f) b++; const a = CENTRES[b], c = CENTRES[b + 1] ?? a + 1; IN[k] = b; AT[k] = Math.max(0, Math.min(1, (f - a) / (c - a))); }
export const toBands = (P, out) => { for (let b = 0; b < NB; b++) { const { from, w } = LIST[b]; let s = 0; for (let i = 0; i < w.length; i++) s += P[from + i] * w[i]; out[b] = s; } return out; };
/** A value per band as a smooth curve over the bins. */
export const toBins = (v, out) => { for (let k = 0; k < 513; k++) { const b = IN[k], c = b + 1 < NB ? b + 1 : b; out[k] = v[b] + (v[c] - v[b]) * AT[k]; } return out; };
