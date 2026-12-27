import { rng } from '../../core/rng.js';
/**
 * All print textures are drawn once at boot into small bitmaps and exposed as CSS custom properties:
 *   --tx-bone --tx-red --tx-ink --tx-kraft --tx-brass --tx-rogue   torn paper, used as a 9-slice border-image (slice 64, tiles along the edges)
 *   --tx-gaff --tx-masking --tx-redtape                 tape with ripped ends (slice 0 40)
 *   --tx-ht --tx-ht-flat                                halftone ramp / flat dots (masks)
 *   --tx-wear                                           ink dropout mask for big type
 *   --tx-grain                                          overlay grain tile
 * Only border-image, mask and background are used on static layers, so none of this costs anything per frame.
 */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const TAU = Math.PI * 2;
/** Periodic 1D noise: continuous across tiles of length `period`. */
function torn(r, period, rough, k0 = 1, k1 = 70) { const t = []; for (let k = k0; k <= k1; k++) t.push([rough * (r() * .7 + .3) / Math.pow(k, .82), TAU * k / period, r() * TAU]); return (u) => { let s = 0; for (const [a, w, p] of t) s += a * Math.sin(u * w + p); return s; }; }
function edgePath(ctx, S, inset, fns) {
  ctx.beginPath(); const st = 1.5;
  for (let u = inset; u <= S - inset; u += st) ctx.lineTo(u, inset + fns[0](u));
  for (let u = inset; u <= S - inset; u += st) ctx.lineTo(S - inset + fns[1](u), u);
  for (let u = S - inset; u >= inset; u -= st) ctx.lineTo(u, S - inset + fns[2](u));
  for (let u = S - inset; u >= inset; u -= st) ctx.lineTo(inset + fns[3](u), u);
  ctx.closePath();
}
function grain(ctx, w, h, amt, r, { fibres = 0, alphaOnly = false } = {}) {
  const im = ctx.getImageData(0, 0, w, h), d = im.data; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const n = (r() - .5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n * .95; } ctx.putImageData(im, 0, 0);
  if (fibres) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; for (let i = 0; i < fibres; i++) { ctx.strokeStyle = r() < .5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.07)'; ctx.lineWidth = .8; const x = r() * w, y = r() * h, a = r() * TAU, l = 6 + r() * 18; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * .5 + r() * 5, y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); } ctx.restore(); }
}
export const SLICE = 64;
function paper({ base, fibre, seed, tear = 3.4, lip = 5, noise = 13, shadow = .55 }) {
  const S = 512, P = S - 2 * SLICE, r = rng(seed), c = canvas(S, S), x = c.getContext('2d', { willReadFrequently: true });
  const a = [0, 1, 2, 3].map(() => torn(r, P, tear)), b = [0, 1, 2, 3].map(() => torn(r, P, tear * .9)), sign = [1, -1, -1, 1];
  x.save(); x.shadowColor = `rgba(0,0,0,${shadow})`; x.shadowBlur = 16; x.shadowOffsetY = 7; x.shadowOffsetX = 2; edgePath(x, S, 20, a); x.fillStyle = fibre; x.fill(); x.restore();
  edgePath(x, S, 20, a.map((f, i) => (u) => f(u) + sign[i] * (lip * .5 + Math.abs(b[i](u)) * 1.1))); x.fillStyle = base; x.fill(); x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 1; x.stroke();
  grain(x, S, S, noise, r, { fibres: 260 }); return c;
}
function tape({ base, seed, weave = 1, alpha = 1, gloss = .1 }) {
  const W = 512, H = 96, r = rng(seed), c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
  const saw = (i) => { const p = []; for (let y = 4; y <= H - 6; y += 3 + r() * 4) p.push([(r() ** 1.6) * 13 + 3, y]); return p; }; const L = saw(), R = saw();
  x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 8; x.shadowOffsetY = 4; x.globalAlpha = alpha; x.beginPath(); x.moveTo(L[0][0], 3); x.lineTo(W - R[0][0], 3); for (const [d, y] of R) x.lineTo(W - d, y); x.lineTo(W - R.at(-1)[0], H - 7); for (const [d, y] of L.reverse()) x.lineTo(d, y); x.closePath(); x.fillStyle = base; x.fill(); x.restore();
  x.save(); x.globalCompositeOperation = 'source-atop';
  if (weave) { for (let i = 0; i < W; i += 3) { x.fillStyle = i % 6 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.10)'; x.fillRect(i, 0, 1.2, H); } for (let i = 0; i < H; i += 3) { x.fillStyle = i % 6 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.09)'; x.fillRect(0, i, W, 1.2); } }
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgba(255,255,255,${gloss * 1.4})`); g.addColorStop(.25, `rgba(255,255,255,${gloss * .3})`); g.addColorStop(.8, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) { const u = 50 + r() * (W - 100); x.strokeStyle = r() < .5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.13)'; x.lineWidth = 1 + r() * 1.5; x.beginPath(); x.moveTo(u, 0); x.lineTo(u + (r() - .5) * 26, H); x.stroke(); }
  x.restore(); grain(x, W, H, 14, r); return c;
}
/** Dots grow from nothing (top) to solid (bottom); tiles horizontally. */
function halftoneRamp() { const s = 14, rows = 30, c = canvas(s * 2, s * rows / 2 + s), x = c.getContext('2d'); x.fillStyle = '#000'; for (let j = -1; j <= rows + 2; j++) { const t = Math.min(1, j / rows), rad = s * .74 * Math.sqrt(Math.max(0, t)); for (let i = -1; i < 4; i++) { x.beginPath(); x.arc(i * s + (j % 2 ? s / 2 : 0), j * s / 2, rad, 0, TAU); x.fill(); } } return c; }
function halftoneFlat() { const s = 16, c = canvas(s, s), x = c.getContext('2d'); for (const [a, b] of [[0, 0], [s, 0], [0, s], [s, s], [s / 2, s / 2]]) { x.beginPath(); x.arc(a, b, s * .22, 0, TAU); x.fill(); } return c; }
function wear() {
  const W = 512, c = canvas(W, W), x = c.getContext('2d', { willReadFrequently: true }), r = rng(77); x.fillStyle = '#000'; x.fillRect(0, 0, W, W); x.globalCompositeOperation = 'destination-out';
  const dot = (px, py, rad, a) => { x.globalAlpha = a; for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) { if (px + ox < -rad || px + ox > W + rad || py + oy < -rad || py + oy > W + rad) continue; x.beginPath(); x.arc(px + ox, py + oy, rad, 0, TAU); x.fill(); } };
  for (let i = 0; i < 1500; i++) dot(r() * W, r() * W, .4 + r() ** 5 * 2.4, .85);
  for (let k = 0; k < 15; k++) { const cx = r() * W, cy = r() * W, a = r() * TAU; for (let i = 0; i < 70; i++) { const d = (r() - .5) * 150; dot(cx + Math.cos(a) * d + (r() - .5) * 22, cy + Math.sin(a) * d + (r() - .5) * 22, .4 + r() * 1.3, .8); } }
  return c;
}
function grainTile() { const W = 220, c = canvas(W, W), x = c.getContext('2d'), r = rng(5), im = x.createImageData(W, W), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = r(); d[i] = d[i + 1] = d[i + 2] = n < .5 ? 0 : 255; d[i + 3] = Math.abs(n - .5) * 30; } x.putImageData(im, 0, 0); return c; }

/** The wall behind the menus: plaster, old paste-ups, cropped wood type. */
export function paintWall(c, { seed = 11, fonts = true } = {}) {
  const W = c.width, H = c.height, x = c.getContext('2d'), r = rng(seed); x.fillStyle = '#0d0c0f'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { const rad = 30 + r() * 210, a = r() * W, b = r() * H, g = x.createRadialGradient(a, b, 0, a, b, rad); const l = r() < .5; g.addColorStop(0, l ? 'rgba(70,62,64,.07)' : 'rgba(0,0,0,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(a - rad, b - rad, rad * 2, rad * 2); }
  const words = ['ROGUE', 'Tonight', 'LOUD', 'One Night Only', 'NO REFUNDS', 'Encore', 'SOLD OUT', 'Curfew', '666', 'All Ages', 'ENCORE!', 'Banned'], cols = ['#2a1512', '#3a1610', '#1d1b1d', '#2c2721', '#332c22', '#201013', '#191719'];
  for (let i = 0; i < 26; i++) {
    const w = 130 + r() * 190, hh = w * (1.25 + r() * .3); x.save(); x.translate(r() * W * 1.05 - 40, r() * H * 1.1 - 60); x.rotate((r() - .5) * .16);
    const f = [0, 1, 2, 3].map(() => torn(r, 240, 7, 1, 40)); x.beginPath(); for (let u = 0; u <= w; u += 3) x.lineTo(u, f[0](u)); for (let u = 0; u <= hh; u += 3) x.lineTo(w + f[1](u), u); for (let u = w; u >= 0; u -= 3) x.lineTo(u, hh + f[2](u) * 2.2); for (let u = hh; u >= 0; u -= 3) x.lineTo(f[3](u), u); x.closePath();
    x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 12; x.fillStyle = r.pick(cols); x.fill(); x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(239,230,210,.09)'; x.lineWidth = 1.4; x.stroke(); x.clip();
    const ink = r() < .4 ? 'rgba(255,48,25,.13)' : r() < .6 ? 'rgba(239,230,210,.075)' : 'rgba(0,0,0,.4)'; x.fillStyle = ink;
    if (r() < .55) { const s = 9 + r() * 5, gy = r() < .5; for (let a = 0; a < w + s; a += s) for (let b = 0; b < hh + s; b += s) { const t = gy ? b / hh : 1 - b / hh; x.beginPath(); x.arc(a + ((b / s | 0) % 2 ? s / 2 : 0), b, s * .62 * Math.sqrt(Math.max(0, t - .25)), 0, TAU); x.fill(); } }
    if (r() < .35) { x.save(); x.translate(w / 2, hh * .42); for (let k = 0; k < 24; k += 2) { x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, hh, k / 24 * TAU, (k + 1) / 24 * TAU); x.fill(); } x.restore(); }
    if (fonts) { x.fillStyle = r() < .5 ? 'rgba(239,230,210,.12)' : 'rgba(255,48,25,.17)'; x.font = `900 ${50 + r() * 110}px ${r() < .5 ? '"Grenze Gotisch"' : '"Big Shoulders"'}`; x.fillText(r.pick(words), -20 + r() * 20, hh * (.3 + r() * .5)); x.font = '800 20px "Big Shoulders"'; for (let k = 0; k < 4; k++) x.fillRect(12, hh * .84 + k * 9, w * (.3 + r() * .55), 3); }
    x.restore();
  }
  for (let i = 0; i < 40; i++) { x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = .6 + r(); let a = r() * W, b = r() * H; x.beginPath(); x.moveTo(a, b); for (let k = 0; k < 7; k++) { a += (r() - .5) * 60; b += r() * 34; x.lineTo(a, b); } x.stroke(); }
  for (let i = 0; i < 30; i++) { x.fillStyle = 'rgba(199,154,75,.16)'; x.save(); x.translate(r() * W, r() * H); x.rotate(r() * 3); x.fillRect(0, 0, 9, 1.6); x.restore(); }
  const v = x.createRadialGradient(W * .5, H * .46, H * .25, W * .5, H * .5, W * .62); v.addColorStop(0, 'rgba(11,10,12,.22)'); v.addColorStop(1, 'rgba(11,10,12,.86)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
}
const url = (c) => new Promise(res => c.toBlob(b => res(`url("${URL.createObjectURL(b)}")`)));
let done;
export function loadTextures(root = document.documentElement) {
  return done ??= (async () => {
    const T = {
      bone: () => paper({ base: '#eadfc7', fibre: '#fffaf0', seed: 3 }), red: () => paper({ base: '#d92512', fibre: '#f6eee0', seed: 8, noise: 16 }),
      ink: () => paper({ base: '#141216', fibre: '#8f867b', seed: 21, noise: 9, lip: 2.5, shadow: .8 }), kraft: () => paper({ base: '#b98f5c', fibre: '#e2c79d', seed: 14, noise: 22 }), brass: () => paper({ base: '#c79a4b', fibre: '#f5e6c6', seed: 31 }), rogue: () => paper({ base: '#b4ec14', fibre: '#eaffa0', seed: 47, noise: 18 }),
      gaff: () => tape({ base: '#1c1a1e', seed: 4, gloss: .13 }), masking: () => tape({ base: '#e5d3a4', seed: 9, weave: 0, gloss: .2, alpha: .97 }), redtape: () => tape({ base: '#c4200f', seed: 12, gloss: .16 }),
      ht: halftoneRamp, 'ht-flat': halftoneFlat, wear, grain: grainTile,
    };
    await Promise.all(Object.entries(T).map(async ([k, f]) => root.style.setProperty('--tx-' + k, await url(f()))));
  })();
}
