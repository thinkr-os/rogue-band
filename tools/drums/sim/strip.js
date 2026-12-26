/** Reads the picture number that fakecam.py draws into its films. For tests only. */
export const STRIP = { x: 8, y: 4, cell: 20, height: 14, bits: 16, of: [1280, 720] };
/** `src`: a video, canvas, bitmap or VideoFrame of the size `w`×`h`. Returns the number, or -1 when no valid strip is there. `ctx`: a 2-D context to work in (made on first use). */
let own;
export function readStrip(src, w, h, ctx = own ??= new OffscreenCanvas(420, 22).getContext('2d', { willReadFrequently: true })) {
  const s = h / STRIP.of[1], n = STRIP.bits + 4, W = STRIP.x * 2 + STRIP.cell * n, H = STRIP.y * 2 + STRIP.height; ctx.drawImage(src, 0, 0, W * s, H * s, 0, 0, W, H); const d = ctx.getImageData(0, 0, W, H).data, b = [];
  for (let i = 0; i < n; i++) { const x = STRIP.x + STRIP.cell * (i + .5) | 0, y = STRIP.y + STRIP.height / 2 | 0; let v = 0; for (let dx = -3; dx <= 3; dx += 3) v += d[(y * W + x + dx) * 4 + 1]; v /= 3; if (v > 90 && v < 165) return -1; b.push(v > 127 ? 1 : 0); }
  if (!b[0] || b[1] || !b[n - 1]) return -1; let k = 0, p = 0; for (let i = 0; i < STRIP.bits; i++) { k = k * 2 + b[2 + i]; p ^= b[2 + i]; } return p === b[n - 2] ? k : -1;
}

/** Places a film's truth on the page's clock, whatever Chrome does: when the PC is busy its fake camera falls behind and never catches up, so one offset between film and song is not enough.
 * `info` = <name>.cam.json. Call `see(captureTime, number)` for every picture (captureTime in ms from requestVideoFrameCallback, number from readStrip).
 * `timeOf(filmSeconds, round = 0)` → ms on the page's clock at which that moment of the film was in front of the camera, or null when it was not shown (yet) or a stall of more than `gap` ms hides it. round: how many times the film had begun again.
 * `state()` → {pictures, speed, worst}: how fast the film ran, and by how many ms it strayed from real time since its first picture. For a run against a song that keeps real time, demand worst < 50 or so: else the drummer on film is late, not the game. */
export function filmClock(info, { gap = 120 } = {}) {
  const N = info.frames, step = 1000 / info.fps, T = [], K = []; let turn = 0, last = -1;   // K counts on over the film's rounds
  return {
    see(t, k) { if (k < 0 || k === last) return; if (last >= 0 && k < last) turn++; last = k; T.push(t); K.push(turn * N + k); },
    timeOf(s, round = 0) { const x = round * N + s * info.fps - .5; let a = 0, b = K.length - 1; if (b < 1 || x < K[0] || x > K[b]) return null; while (b - a > 1) { const m = a + b >> 1; K[m] <= x ? a = m : b = m; } return T[b] - T[a] > gap ? null : T[a] + (T[b] - T[a]) * (x - K[a]) / (K[b] - K[a]); },
    state() { let worst = 0; for (let i = 1; i < T.length; i++) { const d = (K[i] - K[0]) * step - (T[i] - T[0]); if (Math.abs(d) > Math.abs(worst)) worst = d; } const n = T.length - 1; return { pictures: T.length, speed: n > 0 ? (K[n] - K[0]) * step / (T[n] - T[0]) : 0, worst }; }
  };
}
