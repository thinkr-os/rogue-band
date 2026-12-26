import * as THREE from 'three/webgpu';
import { rng } from '../../../core/rng.js';
import { canvas } from '../textures.js';

export const AW = 1024, AH = 3072;

/**
 * Paints one fretboard into five layers at once: colour, height, metalness, inlay (lights up with the music) and roughness.
 * The tile wraps vertically. Top of the canvas is the far end of the board.
 */
export class Painter {
  constructor(seed, { base = '#1a1512', height = .5, rough = .6 } = {}) {
    this.r = rng(seed); this.L = {}; for (const k of ['c', 'h', 'm', 'i', 'r']) this.L[k] = canvas(AW, AH, false)[1];
    this.all(g => { g.fillStyle = '#000'; g.fillRect(0, 0, AW, AH); }); this.rect(0, 0, AW, AH, { c: base, h: height, r: rough }); this.mats = [];
  }
  all(f) { for (const k in this.L) f(this.L[k], k); }
  #style(k, v) { return k === 'c' ? v : typeof v === 'number' ? `rgb(${v * 255},${v * 255},${v * 255})` : v; }
  /** style: {c: css colour, h, m, i, r: 0..1 or a CanvasGradient, a: alpha, blur, op} per layer; missing layers are left as they are. */
  #each(s, y0, y1, f) {
    for (const k of ['c', 'h', 'm', 'i', 'r']) { if (s[k] === undefined) continue; const g = this.L[k]; g.save(); g.globalAlpha = s.a ?? 1; if (s.op) g.globalCompositeOperation = s.op; if (s.blur) g.filter = `blur(${s.blur}px)`; const st = this.#style(k, s[k]); g.fillStyle = st; g.strokeStyle = st; for (const o of [0, -AH, AH]) { if (y1 + o < -40 || y0 + o > AH + 40) continue; g.save(); g.translate(0, o); if (s.blur && y1 - y0 < AH) { g.beginPath(); g.rect(0, y0 - s.blur * 3, AW, y1 - y0 + s.blur * 6); g.clip(); } f(g); g.restore(); } g.restore(); }
  }
  /** Draw with an arbitrary transform: x, y, scale (or [sx,sy]), rot. */
  at(x, y, scale, rot, f) { const old = this.T; const [sx, sy] = Array.isArray(scale) ? scale : [scale, scale]; const m = new DOMMatrix().translate(x, y).rotate(rot * 180 / Math.PI).scale(sx, sy); this.T = old ? old.multiply(m) : m; f(this); this.T = old; }
  #path(p) { const q = typeof p === 'string' ? new Path2D(p) : p; if (!this.T) return q; const o = new Path2D(); o.addPath(q, this.T); return o; }
  /** Rough vertical extent of what is being drawn, to skip the wrapped copies that cannot touch the tile. */
  #span(s) { if (s.once) return [1, AH - 1]; if (!this.T) return [-1e5, 1e5]; const k = Math.hypot(this.T.b, this.T.d) * 240 + 60; return [this.T.f - k, this.T.f + k]; }
  fill(p, s) { const q = this.#path(p), [a, b] = this.#span(s); this.#each(s, a, b, g => g.fill(q, s.rule || 'nonzero')); return this; }
  stroke(p, lw, s) { const q = this.#path(p), k = this.T ? Math.hypot(this.T.a, this.T.b) : 1, [a, b] = this.#span(s); this.#each(s, a, b, g => { g.lineWidth = lw * k; g.lineCap = s.cap || 'round'; g.stroke(q); }); return this; }
  rect(x, y, w, h, s) { this.#each(s, y, y + h, g => g.fillRect(x, y, w, h)); return this; }
  text(t, x, y, px, s, { font = '"GV Anton", Impact, sans-serif', align = 'center', rot = 0, stretch = 1 } = {}) { this.#each(s, y - px * 2, y + px * 2, g => { g.translate(x, y); g.rotate(rot); g.scale(1, stretch); g.font = `${px}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; s.lw ? (g.lineWidth = s.lw, g.strokeText(t, 0, 0)) : g.fillText(t, 0, 0); }); return this; }
  /** Raised or sunken shape with a soft shoulder: gives inlays and castings real thickness. */
  emboss(p, s, amount = .25, width = 6) { const q = this.#path(p), [a, b] = this.#span(s); this.#each({ h: .5 + amount, a: .55, blur: width }, a, b, g => g.fill(q, s.rule || 'nonzero')); return this.fill(p, { h: .5 + amount, ...s }); }
  clip(p, f) { const q = this.#path(p); this.all(g => { g.save(); g.clip(q); }); f(this); this.all(g => g.restore()); return this; }
  /** Vertical wood grain inside x0..x1 */
  grain(x0, x1, { dark = '#0a0705', light = '#3a2a1e', n = 260, a = .35, depth = .06 } = {}) {
    const r = this.r, w = x1 - x0;
    this.clip(new Path2D(`M${x0} 0H${x1}V${AH}H${x0}Z`), () => {
      for (let i = 0; i < n; i++) {
        const x = x0 + r() * w, amp = r.range(2, 14), k = r.int(1, 3), ph = r() * 7, p = new Path2D(); p.moveTo(x + Math.sin(ph) * amp, 0); for (let y = 0; y <= AH; y += 64) p.lineTo(x + Math.sin(ph + y / AH * Math.PI * 2 * k) * amp + Math.sin(y / AH * Math.PI * 2 * (k + 3) + ph * 3) * amp * .3, y);
        const up = r() < .4; this.stroke(p, r.range(.6, 3.4), { c: up ? light : dark, h: .5 + (up ? depth : -depth), a: a * r.range(.4, 1), once: 1 });
      }
      for (let i = 0; i < n * 2; i++) { const x = x0 + r() * w, y = r() * AH, l = r.range(20, 130); this.stroke(new Path2D(`M${x} ${y}v${l}`), r.range(.7, 1.6), { c: dark, h: .5 - depth * 1.6, a: a * .9, once: 1 }); } // pores
    }); return this;
  }
  /** Brushed / scratched metal */
  brushed(x, y, w, h, { c = '#6d6a66', a = .16, n = 500, vertical = true } = {}) { const r = this.r; this.clip(new Path2D(`M${x} ${y}h${w}v${h}h${-w}Z`), () => { for (let i = 0; i < n; i++) { const px = x + r() * w, py = y + r() * h, l = r.range(40, 380); this.stroke(new Path2D(vertical ? `M${px} ${py}v${l}` : `M${px} ${py}h${l}`), r.range(.5, 1.6), { c: r() < .5 ? '#000' : c, r: r.range(.25, .75), h: r.range(.46, .54), a: a * r() * 2, once: 1 }); } }); return this; }
  scratches(n, { c = '#cdbfa6', a = .25, len = 160 } = {}) { const r = this.r; for (let i = 0; i < n; i++) { const x = r() * AW, y = r() * AH, t = r() * Math.PI, l = r.range(.2, 1) * len; this.stroke(new Path2D(`M${x} ${y}q${Math.cos(t) * l * .5 + r.range(-9, 9)} ${Math.sin(t) * l * .5 + r.range(-9, 9)} ${Math.cos(t) * l} ${Math.sin(t) * l}`), r.range(.5, 1.8), { c, h: .40, r: .8, a: a * r(), once: 1 }); } return this; }
  splat(x, y, R, s, n = 26) { const r = this.r, p = new Path2D(); for (let i = 0; i < n; i++) { const a = r() * 7, d = R * r() ** 2.2 * 2.4, q = R * (.42 * (1 - d / (R * 3)) * r() + .02); p.moveTo(x + Math.cos(a) * d + q, y + Math.sin(a) * d); p.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, q, 0, 7); } p.moveTo(x + R * .5, y); p.arc(x, y, R * .5, 0, 7); return this.fill(p, s); }
  /** Edge-darkening for hand-rubbed wear down the middle of the neck. */
  finish({ grit = .10, relief = 3.2, warm = 1, wear = .25 } = {}) {
    const px = (k) => this.L[k].getImageData(0, 0, AW, AH).data, C = px('c'), H = px('h'), M = px('m'), I = px('i'), R = px('r'), n = AW * AH;
    const col = new Uint8Array(n * 4), srf = new Uint8Array(n * 4), hgt = new Float32Array(n); let seed = 12345;
    const G = 128, lat = Float32Array.from({ length: G * G }, () => this.r());
    for (let y = 0, o = 0; y < AH; y++) for (let x = 0; x < AW; x++, o++) { // cheap two-octave value noise, wraps vertically
      const u = x / 23, v = y / 24, i = u | 0, j = v | 0, fu = u - i, fv = v - j, a = lat[(j % G) * G + i % G], b = lat[(j % G) * G + (i + 1) % G], c = lat[((j + 1) % G) * G + i % G], d = lat[((j + 1) % G) * G + (i + 1) % G];
      seed = (seed * 1664525 + 1013904223) | 0; const fine = ((seed >>> 16) & 255) / 255 - .5, big = (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv - .5;
      const f = 1 + (fine * .9 + big * 1.6) * grit * 2, p = o * 4; hgt[o] = H[p] / 255 + (fine * .5 + big) * grit * .16;
      const w = 1 - wear * Math.max(0, big) * 1.4; col[p] = Math.min(255, C[p] * f * warm); col[p + 1] = Math.min(255, C[p + 1] * f); col[p + 2] = Math.min(255, C[p + 2] * f / warm); col[p + 3] = I[p]; srf[p + 2] = Math.max(8, Math.min(255, R[p] * w + fine * 26 + big * 50)); srf[p + 3] = M[p];
    }
    for (let y = 0, o = 0; y < AH; y++) { const up = ((y + AH - 1) % AH) * AW, dn = ((y + 1) % AH) * AW; for (let x = 0; x < AW; x++, o++) { const dx = (hgt[y * AW + Math.max(0, x - 1)] - hgt[y * AW + Math.min(AW - 1, x + 1)]) * relief, dy = (hgt[up + x] - hgt[dn + x]) * relief, l = 1 / Math.sqrt(dx * dx + dy * dy + 1), p = o * 4; srf[p] = (dx * l * .5 + .5) * 255; srf[p + 1] = (dy * l * .5 + .5) * 255; } }
    const tex = (d, srgb) => { const t = new THREE.DataTexture(d, AW, AH); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t; };
    this.all(g => { g.canvas.width = g.canvas.height = 1; }); return { color: tex(col, true), surface: tex(srf, false) };
  }
}
