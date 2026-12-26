/** Smallest recent value of something noisy, per band: minimum of a smoothed power over a few seconds, in two halves so it can also rise again. */
export class Floor {
  constructor(n, { hold = 300, smooth = .15, start = 0 } = {}) { this.n = n; this.hold = hold; this.k = smooth; this.s = new Float32Array(n).fill(start); this.a = new Float32Array(n).fill(Infinity); this.b = new Float32Array(n).fill(Infinity); this.v = new Float32Array(n).fill(start); this.t = 0; }
  step(x) {
    const { s, a, b, v, k, n } = this; if (++this.t >= this.hold) { this.t = 0; b.set(a); a.fill(Infinity); }
    for (let i = 0; i < n; i++) { s[i] += (x[i] - s[i]) * k; if (s[i] < a[i]) a[i] = s[i]; const m = a[i] < b[i] ? a[i] : b[i]; v[i] = m === Infinity ? s[i] : m; } return v;
  }
}
