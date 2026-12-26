/**
 * Is the camera itself moving? Webcams with a motor or "auto framing" turn and zoom after the person in front of them. Then the whole picture slides, and a tracker that only knows the picture
 * would see a kicking foot where there is a panning camera. Pure code, no DOM.
 *
 * Mover: how did the BACKGROUND go from the last picture to this one? Everything except the player, 72 rows of brightness, fitted with: shift x, shift y, zoom, light level, contrast
 * (Lucas-Kanade over two sizes; things that move on their own count less). A camera that stands still gives exactly 0, 0, 0.
 * Steady: puts joints back where they would be if the camera had never moved.
 */
const ROWS = 72, MAXW = 176, P = 5;
export class Mover {
  constructor() { this.a = this.b = null; this.H = new Float64Array(P * P); this.g = new Float64Array(P); this.move = new Float32Array(3); this.raw = new Float32Array(3); this.reset(); }
  reset() { this.has = false; this.v = [0, 0, 0]; this.moving = false; this.track = []; this.move.fill(0); this.raw.fill(0); this.sure = 0; }
  /** Size of the brightness picture wanted for a camera picture of w x h. */
  static size(w, h) { return [Math.min(MAXW, Math.max(48, Math.round(w / h * ROWS / 4) * 4)), ROWS]; }
  /** One size smaller, and slopes. */
  static level(s, w, h) { const l = { w, h, I: s, X: new Float32Array(w * h), Y: new Float32Array(w * h) }; return l; }
  prepare(w, h) { const m = () => { const a = [Mover.level(new Float32Array(w * h), w, h)]; a.push(Mover.level(new Float32Array((w >> 1) * (h >> 1)), w >> 1, h >> 1)); return a; }; this.a = m(); this.b = m(); this.keep = [new Uint8Array(w * h), new Uint8Array((w >> 1) * (h >> 1))]; this.w = w; this.h = h; this.reset(); }
  /**
   * lum: brightness, w x h (Mover.size). box: the player in the LAST picture [x0, y0, x1, y1] in picture heights (not mirrored), or null. dt in ms.
   * → move [dx, dy, zoom]: a point at x (from the middle of the picture, picture heights, not mirrored) is now at x + d + zoom * x
   */
  see(lum, w, h, box, dt) {
    if (w !== this.w || h !== this.h || !this.a) this.prepare(w, h); const t = this.a; this.a = this.b; this.b = t; const [L, S] = t; L.I.set(lum);
    for (let y = 0, k = 0; y < S.h; y++) for (let x = 0; x < S.w; x++, k++) { const o = y * 2 * w + x * 2; S.I[k] = (L.I[o] + L.I[o + 1] + L.I[o + w] + L.I[o + w + 1]) / 4; }
    for (const l of t) { const { I, X, Y } = l, W = l.w; for (let y = 1; y < l.h - 1; y++) for (let x = 1, k = y * W + 1; x < W - 1; x++, k++) { X[k] = (I[k + 1] - I[k - 1]) / 2; Y[k] = (I[k + W] - I[k - W]) / 2; } }
    const m = this.move, r = this.raw; m.fill(0); if (!this.has || !(dt > 0) || dt > 400) { this.has = true; this.v.fill(0); this.moving = false; this.track.length = 0; r.fill(0); this.sure = 0; return m; }
    const bx = box && [box[0] - .03, box[1] - .05, box[2] + .03, box[3] + .03], q = dt / 1000; let free = 0; this.keep.forEach((K, n) => { const l = this.a[n]; for (let y = 0, k = 0; y < l.h; y++) for (let x = 0; x < l.w; x++, k++) { const px = (x + .5) / l.h, py = (y + .5) / l.h; K[k] = x > 0 && y > 0 && x < l.w - 1 && y < l.h - 1 && !(bx && px > bx[0] && px < bx[2] && py > bx[1] && py < bx[3]) ? 1 : 0; if (!n) free += K[k]; } });
    this.sure = 0; r.fill(0); if (free > w * h * .08) { const guess = this.moving ? this.v.map(v => v * q) : [0, 0, 0], one = this.fit(guess); let f = one; if (this.moving && one) { const two = this.fit([0, 0, 0]); if (two && two.e < one.e) f = two; } if (f && Math.hypot(f.p[0], f.p[1]) < .2 && Math.abs(f.p[2]) < .15) { r.set(f.p); this.sure = f.sure; } }
    // moving or not: what the last tenth of a second adds up to, against what noise can do
    const T = this.track; T.push([q, r[0], r[1], r[2], this.sure]); let s = 0, x = 0, y = 0, z = 0, n = 0, c = 0; for (let i = T.length; i-- && s < .1;) { s += T[i][0]; x += T[i][1]; y += T[i][2]; z += T[i][3]; c += T[i][4]; n++; } if (T.length > 40) T.shift();
    const far = Math.hypot(x, y, z * .5), good = c / n > .5; if (!this.moving) this.moving = good && s > .04 && far > .0045 && n > 1; else if (far < .0012 || !good) this.moving = false; const k = 1 - Math.exp(-q / .05); for (let i = 0; i < 3; i++) this.v[i] += (r[i] / q - this.v[i]) * (this.moving ? k : 1); if (this.moving) m.set(r); return m;
  }
  fit(start) {
    const p = [start[0], start[1], start[2], 0, 0], { H, g } = this; let e = 0, sure = 0;
    for (const [n, turns] of [[1, 8], [0, 7]]) {
      const A = this.a[n], B = this.b[n], K = this.keep[n], w = A.w, h = A.h, cx = w / 2, cy = h / 2, I = B.I;
      for (let turn = 0; turn < turns; turn++) {
        H.fill(0); g.fill(0); let sum = 0, cnt = 0; const tx = p[0] * h, ty = p[1] * h, z = p[2], lim = turn ? this.lim : 12;
        for (let y = 1; y < h - 1; y++) for (let x = 1, k = y * w + 1; x < w - 1; x++, k++) {
          if (!K[k]) continue; const ux = x + .5 - cx, uy = y + .5 - cy, X = x + tx + z * ux, Y = y + ty + z * uy, i = Math.floor(X), j = Math.floor(Y); if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) continue;
          const fx = X - i, fy = Y - j, o = j * w + i, v = (I[o] * (1 - fx) + I[o + 1] * fx) * (1 - fy) + (I[o + w] * (1 - fx) + I[o + w + 1] * fx) * fy, a = A.I[k], c = (a - 110) / 60, r = v - a - p[3] - p[4] * c, ab = Math.abs(r), W = ab < lim ? 1 : lim / ab * (ab > lim * 4 ? .1 : 1);
          const gx = A.X[k], gy = A.Y[k], gz = (gx * ux + gy * uy) / h; sum += W * Math.min(r * r, lim * lim * 4); cnt++;                                          // unknowns: shift in rows, zoom x rows, level, contrast
          H[0] += W * gx * gx; H[1] += W * gx * gy; H[2] += W * gx * gz; H[3] -= W * gx; H[4] -= W * gx * c; H[6] += W * gy * gy; H[7] += W * gy * gz; H[8] -= W * gy; H[9] -= W * gy * c; H[12] += W * gz * gz; H[13] -= W * gz; H[14] -= W * gz * c; H[18] += W; H[19] += W * c; H[24] += W * c * c;
          g[0] -= W * gx * r; g[1] -= W * gy * r; g[2] -= W * gz * r; g[3] += W * r; g[4] += W * c * r;
        }
        if (cnt < w * h * .05) return null; e = sum / cnt; this.lim = Math.max(1.5, Math.sqrt(e) * 1.5); for (let i = 0; i < P; i++) { H[i * P + i] += i < 2 ? cnt * .003 : i < 3 ? cnt * .0003 : 1e-3; for (let j = 0; j < i; j++) H[i * P + j] = H[j * P + i]; }
        const spread = Math.min(H[0], H[6]) - Math.abs(H[1]); sure = spread > 0 ? 1 / (1 + (e + .3) / spread * 160 * 160 / 40) : 0;                               // sharp enough background to pin both directions down?
        const d = solve(H, g); if (!d) return null; p[0] += d[0] / h; p[1] += d[1] / h; p[2] += d[2] / h; p[3] += d[3]; p[4] += d[4]; if (Math.hypot(d[0], d[1], d[2]) < .003) break;
      }
    }
    return { p: p.slice(0, 3), e, sure };
  }
}
function solve(A, b) {
  const M = Float64Array.from(A), x = Float64Array.from(b); for (let i = 0; i < P; i++) { const d = M[i * P + i]; if (!(Math.abs(d) > 1e-9)) return null; for (let r = i + 1; r < P; r++) { const f = M[r * P + i] / d; for (let c = i; c < P; c++) M[r * P + c] -= f * M[i * P + c]; x[r] -= f * x[i]; } }
  for (let i = P; i--;) { for (let c = i + 1; c < P; c++) x[i] -= M[i * P + c] * x[c]; x[i] /= M[i * P + i]; } return x;
}
/**
 * Joints as a camera that never moved would see them. A camera that stands still changes nothing, to the last bit.
 *   const st = new Steady(); st.push(frame) → Float32Array(51): x, y put back, confidence as it was. The array is reused by the next call.
 * Use it for speeds and distances. "Is the joint outside the picture?" is still a question for frame.kp.
 */
export class Steady {
  constructor() { this.out = new Float32Array(51); this.reset(); }
  reset() { this.x = this.y = 0; this.k = 1; }
  push({ kp, move, w, h }) {
    const o = this.out, c = w / h / 2; if (move && (move[0] || move[1] || move[2])) { const z = 1 + move[2]; this.x = this.x * z + move[0]; this.y = this.y * z + move[1]; this.k *= z; }
    if (this.k === 1 && !this.x && !this.y) { o.set(kp); return o; } for (let i = 0; i < 51; i += 3) { o[i] = (kp[i] - c - this.x) / this.k + c; o[i + 1] = (kp[i + 1] - .5 - this.y) / this.k + .5; o[i + 2] = kp[i + 2]; } return o;
  }
}
