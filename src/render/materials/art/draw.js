// Canvas toolkit for printed, painted and leaded artwork. Everything is drawn from paths, seeded, and shared by posters, decals and glass.
import grenze from './fonts/GrenzeGotisch.woff2';
import shoulders from './fonts/BigShoulders.woff2';
import stencil from './fonts/BigShouldersStencil.woff2';
import sedgwick from './fonts/SedgwickAveDisplay.woff2';
import { rng } from '../../../core/rng.js';
export { rng };
export const F = { gothic: '900 1px "GVM Gothic", "Old English Text MT", serif', block: '900 1px "GVM Block", Impact, sans-serif', stencil: '900 1px "GVM Stencil", Stencil, Impact, sans-serif', hand: '400 1px "GVM Hand", "Segoe Script", cursive' };
let loading = null;
/** Faces are embedded, so this works from file://. A failure falls back to system faces. */
export const loadArtFonts = () => loading ??= Promise.all([['GVM Gothic', grenze, '500 900'], ['GVM Block', shoulders, '400 900'], ['GVM Stencil', stencil, '900'], ['GVM Hand', sedgwick, '400']].map(async ([n, src, weight]) => { try { const f = new FontFace(n, `url(${src})`, { weight }); await f.load(); document.fonts.add(f); } catch (e) { console.warn('materials: font', n, e.message); } }));

export const TAU = Math.PI * 2;
export function sheet(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: false }); g.lineJoin = g.lineCap = 'round'; return g; }
export const poly = (g, pts, close = true) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (close) g.closePath(); return g; };
/** Closed smooth curve through points (midpoint quadratics). */
export const blob = (g, pts) => { const n = pts.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; g.beginPath(); g.moveTo(...m(pts[n - 1], pts[0])); pts.forEach((p, i) => g.quadraticCurveTo(p[0], p[1], ...m(p, pts[(i + 1) % n]))); g.closePath(); return g; };
export const at = (g, x, y, s, r, fn) => { g.save(); g.translate(x, y); if (r) g.rotate(r); g.scale(s, s); fn(g); g.restore(); };
/** One line of type fitted to a width. Returns the height it took. */
export function type(g, text, x, y, width, { font = F.block, maxH = 1e9, color, align = 'center', stroke, lw = 0, squash = 1 } = {}) {
  g.save(); g.font = font.replace('1px', '100px'); g.textBaseline = 'alphabetic'; const m = g.measureText(text), up = m.actualBoundingBoxAscent, dn = m.actualBoundingBoxDescent; let k = width / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight); if ((up + dn) * k * squash > maxH) k = maxH / ((up + dn) * squash);
  const w = (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * k, x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; g.translate(x0 + m.actualBoundingBoxLeft * k, y + up * k * squash); g.scale(k, k * squash); if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw / k; g.strokeText(text, 0, 0); } if (color) g.fillStyle = color; g.fillText(text, 0, 0); g.restore(); return (up + dn) * k * squash;
}
/** Type bent along an arc, centred on angle a0. */
export function arcType(g, text, cx, cy, r, size, { font = F.block, color, a0 = -Math.PI / 2, track = 1.04, inside = false } = {}) {
  g.save(); g.font = font.replace('1px', size + 'px'); g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center'; const ws = [...text].map(c => g.measureText(c).width * track), tot = ws.reduce((a, b) => a + b, 0), dir = inside ? -1 : 1; let a = a0 - dir * tot / r / 2;
  [...text].forEach((c, i) => { a += dir * ws[i] / r / 2; g.save(); g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.rotate(a + dir * Math.PI / 2); g.fillText(c, 0, 0); g.restore(); a += dir * ws[i] / r / 2; }); g.restore();
}
/** Halftone of a tone function, clipped by whatever clip is set. angle in radians. */
export function halftone(g, x0, y0, w, h, step, tone, color, angle = .4) {
  g.fillStyle = color; const c = Math.cos(angle), s = Math.sin(angle), R = Math.hypot(w, h) / 2, cx = x0 + w / 2, cy = y0 + h / 2; g.beginPath();
  for (let j = -R; j < R; j += step) for (let i = -R; i < R; i += step) { const x = cx + i * c - j * s, y = cy + i * s + j * c; if (x < x0 - step || y < y0 - step || x > x0 + w + step || y > y0 + h + step) continue; const r = Math.sqrt(Math.max(0, Math.min(1.3, tone((x - x0) / w, (y - y0) / h)))) * step * .62; if (r > step * .06) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } } g.fill();
}
export function rays(g, cx, cy, n, r0, r1, color, twist = 0) { g.fillStyle = color; g.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * TAU + twist, b = a + TAU / n / 2; g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(b) * r1, cy + Math.sin(b) * r1); g.lineTo(cx + Math.cos(b) * r0, cy + Math.sin(b) * r0); } g.fill(); }
/** Speckle: ink that did not take, dust, overspray. */
export function speckle(g, x, y, w, h, n, color, r, rmin, rmax) { g.fillStyle = color; g.beginPath(); for (let i = 0; i < n; i++) { const a = x + r() * w, b = y + r() * h, q = rmin + (rmax - rmin) * r() ** 4; g.moveTo(a + q, b); g.ellipse(a, b, q, q * (.5 + r() * .5), r() * 3, 0, TAU); } g.fill(); }
/** Slow value noise as an image, for stains and mottling. */
export function mottle(w, h, cell, r, color, a0, a1) { const n = Math.max(2, Math.ceil(w / cell)), m = Math.max(2, Math.ceil(h / cell)), s = sheet(n, m), d = s.createImageData(n, m), c = parseInt(color.slice(1), 16); for (let i = 0; i < n * m; i++) { d.data[i * 4] = c >> 16; d.data[i * 4 + 1] = c >> 8 & 255; d.data[i * 4 + 2] = c & 255; d.data[i * 4 + 3] = 255 * (a0 + (a1 - a0) * r()); } s.putImageData(d, 0, 0); return s.canvas; }
export function stain(g, x, y, w, h, r, color, k = .3) { g.save(); g.imageSmoothingQuality = 'high'; for (const c of [w / 3, w / 7, w / 16, w / 40]) g.drawImage(mottle(w, h, c, r, color, 0, k), x, y, w, h); g.restore(); }
/** Coffee or beer ring. */
export function ring(g, x, y, rad, r, color) { g.save(); g.strokeStyle = color; for (let i = 0; i < 34; i++) { const a = r() * TAU, b = a + .5 + r() * 1.4; g.globalAlpha = .05 + r() * .10; g.lineWidth = rad * (.02 + r() * .05); g.beginPath(); g.arc(x + (r() - .5) * rad * .02, y + (r() - .5) * rad * .02, rad * (.97 + r() * .05), a, b); g.stroke(); } g.restore(); }
/** Hand-torn or straight paper outline as a path. */
export function paperPath(g, x, y, w, h, r, rough = 2, torn = [0, 0, 0, 0]) {
  const pts = [], side = (ax, ay, bx, by, t, nx, ny) => { const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len / 9); let o = 0; for (let i = 0; i < n; i++) { const k = i / n; o = o * .8 + (r() - .5) * (t ? t * .5 : rough); const d = t ? Math.abs(o) + t * .35 * Math.sin(k * 9 + r()) ** 2 : o; pts.push([ax + (bx - ax) * k + nx * d, ay + (by - ay) * k + ny * d]); } };
  side(x, y, x + w, y, torn[0], 0, 1); side(x + w, y, x + w, y + h, torn[1], -1, 0); side(x + w, y + h, x, y + h, torn[2], 0, -1); side(x, y + h, x, y, torn[3], 1, 0); return poly(g, pts);
}
/** Spray-paint stroke: soft core, overspray dots, drips. pts: [x, y] polyline. */
export function spray(g, pts, width, color, r, { drips = 0, dust = 1 } = {}) {
  g.save(); g.strokeStyle = g.fillStyle = color; for (const [k, a] of [[1.35, .10], [1.15, .18], [1, .55], [.82, 1]]) { g.globalAlpha = a; g.lineWidth = width * k; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
  g.globalAlpha = .55; for (let i = 0; i < pts.length * 9 * dust; i++) { const p = pts[Math.floor(r() * pts.length)], a = r() * TAU, d = width * (.5 + r() ** 2 * 1.3); g.beginPath(); g.arc(p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d, .4 + r() * width * .035, 0, TAU); g.fill(); }
  g.globalAlpha = .95; for (let i = 0; i < drips; i++) { const p = pts[Math.floor(r() * pts.length)], l = width * (1 + r() * 4), w = width * (.08 + r() * .08); g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + (r() - .5) * 2, p[1] + l); g.stroke(); g.beginPath(); g.arc(p[0], p[1] + l, w * .8, 0, TAU); g.fill(); } g.restore();
}
