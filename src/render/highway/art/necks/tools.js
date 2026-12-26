import { AW, AH } from '../painter.js';
import { circle } from '../motifs.js';
export const CX = AW / 2, LANE = AW / 5.24, BRASS = '#c79a4b';
/**
 * Woven cloth. sett: [[colour, threads], …], mirrored at both ends as real tartans are. One repeat is `size` high, so it has to divide AH.
 * Warp and weft cross half and half, with the twill line of the weave on top.
 */
export function tartan(P, sett, { size = 512, dim = .5 } = {}) {
  const all = [...sett, ...sett.slice(1, -1).reverse()], sum = all.reduce((n, x) => n + x[1], 0), k = size / sum;
  const w0 = size * .84, kx = w0 / sum; for (let x = -((w0 * 2 - AW / 2) % w0) - w0; x < AW;) for (const [c, n] of all) { P.rect(x, 0, n * kx + 1, AH, { c, r: .92, h: .5 }); x += n * kx; }
  for (let y = 0; y < AH - 1;) for (const [c, n] of all) { P.rect(0, y, AW, n * k + .6, { c, a: dim }); y += n * k; }
  const twill = new Path2D(); for (let y = -AW; y < AH + AW; y += 12) { twill.moveTo(0, y); twill.lineTo(AW, y + AW); } P.stroke(twill, 3.4, { c: '#000', a: .22, h: .40, once: 1 });
  const weft = new Path2D(); for (let y = 0; y < AH; y += 6) { weft.moveTo(0, y); weft.lineTo(AW, y); } P.stroke(weft, 1.2, { c: '#000', a: .22, h: .44, once: 1 });
}
/** Boards across the neck, or along it. */
export function planks(P, cols, { across = 0, light = '#5a4632', a = .3, n = 130 } = {}) {
  if (!across) { const w = AW / cols.length; cols.forEach((c, k) => { P.rect(k * w, 0, w, AH, { c, r: .75 }); P.grain(k * w, k * w + w, { n, light, a }); P.rect(k * w - 2, 0, 4, AH, { c: '#040303', h: .28 }); }); return; }
  for (let y = 0, k = 0; y < AH; y += across, k++) { P.rect(0, y, AW, across, { c: cols[k % cols.length], r: .8 }); for (let i = 0; i < 26; i++) { const v = y + P.r() * across; P.stroke(new Path2D(`M0 ${v}Q${AW / 2} ${v + P.r.range(-14, 14)} ${AW} ${v + P.r.range(-6, 6)}`), P.r.range(.6, 2.6), { c: P.r() < .4 ? light : '#050403', a: a * P.r(), h: .46, once: 1 }); } P.rect(0, y - 3, AW, 6, { c: '#040303', h: .25 }); }
}
/** Twisted rope down both edges. */
export function ropes(P, { c = '#8f7a52', x = 2.45, w = 15 } = {}) { for (const s of [-1, 1]) { const X = CX + s * x * LANE; P.rect(X - w - 5, 0, w * 2 + 10, AH, { c: '#030303', a: .6, h: .4 }); for (let y = 0; y < AH; y += 32) P.stroke(new Path2D(`M${X - w} ${y + 22}Q${X - 2} ${y + 24} ${X + w} ${y - 4}`), 17, { c, h: .72, r: .85, once: y < 40 || y > AH - 60 ? 0 : 1 }), P.stroke(new Path2D(`M${X - w} ${y + 34}Q${X - 2} ${y + 36} ${X + w} ${y + 8}`), 3.5, { c: '#0c0804', h: .42, a: .8 }); } }
/** Two thin metal lines at the edges, as on a bound fretboard. */
export const binding = (P, c = BRASS, m = 1, w = 9, i = .15) => { for (const s of [-1, 1]) P.rect(CX + s * 2.47 * LANE - w / 2, 0, w, AH, { c, m, r: .32, h: .62, i }); };
/** Neon tube lettering: a dark shadow, the glow on the wall, the tube. */
export function neon(P, t, y, px, c, { x = CX, stretch = 1.4, hot = '#ffe2d8' } = {}) { P.text(t, x, y, px, { c, a: .5, blur: 26, i: .4 }, { stretch }); P.text(t, x, y, px, { c, lw: 13, h: .8, i: 1, r: .2 }, { stretch }); P.text(t, x, y, px, { c: hot, lw: 4, h: .9, i: 1 }, { stretch }); }
/** Old paint, wood or paper: stains that keep a big area from looking printed. */
export const stains = (P, n, c, a = .25, [r0, r1] = [60, 200]) => { for (let k = 0; k < n; k++) P.at(P.r() * AW, P.r() * AH, P.r.range(r0, r1) / 100, 0, q => q.fill(circle(0, 0, 100), { c, a: a * P.r.range(.4, 1), blur: 34 })); };
export const poly = (...p) => 'M' + p.map(([x, y]) => `${x} ${y}`).join('L') + 'Z';
export { AW, AH, circle };
