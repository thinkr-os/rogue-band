import { loadArtFonts, sheet, rng } from './draw.js';
import { POSTERS, poster } from './posters.js';
import { MARKS } from './marks.js';
const wait = () => new Promise(f => setTimeout(f));
const TORN = { 2: [0, 0, .12, 0], 3: [.08, 0, 0, 0], 5: [0, .10, 0, 0] };
// Each atlas is { color, surface, rects: { name: { u0, v0, u1, v1, aspect, soft } } }, v upwards for flipY textures.
export const atlasSize = (kind, size) => [size, kind === 'posters' ? size * .75 : size];
function begin(w, h, k, s0, into) { const [c, s] = into ? into.map(q => q.getContext('2d')) : [sheet(w * k, h * k), sheet(w * k, h * k)]; s.fillStyle = s0; s.fillRect(0, 0, w * k, h * k); const rects = {}; return { c, s, rects, add(name, x, y, a, b, soft) { const p = 1.5 / k; rects[name] = { u0: (x + p) / w, v0: 1 - (y + b - p) / h, u1: (x + a - p) / w, v1: 1 - (y + p) / h, aspect: a / b, soft }; }, end: () => ({ color: c.canvas, surface: s.canvas, rects }) }; }
/** Eight gig posters, 512 x 768 each at full size. */
export async function paintPosters(size = 2048, into) {
  await loadArtFonts(); const k = size / 2048, a = begin(2048, 1536, k, 'rgb(205,128,0)', into), W = 512, H = 768;
  for (const [i, n] of POSTERS.entries()) {
    const x = (i % 4) * W, y = Math.floor(i / 4) * H; a.c.save(); a.c.scale(k, k); poster(a.c, n, x + 4, y + 4, W - 8, H - 8, { seed: i + 1, age: .25 + (i * .37 % 1) * .6, torn: TORN[i] }); a.c.restore();
    // paste wrinkles and curling edges, as height
    const r = rng(i + 40), g = a.s; g.save(); g.scale(k, k); g.beginPath(); g.rect(x + 8, y + 8, W - 16, H - 16); g.clip(); g.fillStyle = 'rgb(205,160,0)'; g.fillRect(x, y, W, H); g.filter = 'blur(2px)'; for (let j = 0; j < 26; j++) { const px = x + r() * W, py = y + r() * H, l = 40 + r() * 190, t = Math.PI / 2 + (r() - .5) * .9; g.strokeStyle = `rgb(205,${j % 3 ? 196 : 130},0)`; g.lineWidth = 2 + r() * 5; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.cos(t) * l / 2 + r() * 20, py + Math.sin(t) * l / 2, px + Math.cos(t) * l, py + Math.sin(t) * l); g.stroke(); } g.restore();
    a.add('poster_' + n, x + 2, y + 2, W - 4, H - 4, 0); if (i % 2) await wait();
  }
  return a.end();
}
/** Stickers, stencils, graffiti, tape, cracks, chips, spills. */
export async function paintMarks(size = 2048, into) {
  await loadArtFonts(); const k = size / 2048, z = .92, a = begin(2048, 2048, k, 'rgb(200,128,0)', into);
  const list = Object.entries(MARKS).map(([name, m]) => ({ name, m, w: Math.ceil(m.w * z) + 8, h: Math.ceil(m.h * z) + 8 })).sort((p, q) => q.h - p.h || q.w - p.w), shelves = []; let n = 0, top = 0;
  for (const { name, m, w, h } of list) {
    let sh = shelves.find(q => q.x + w <= 2048 && q.h >= h); if (!sh) { if (top + h > 2048) throw new Error('decal atlas is full at ' + name); shelves.push(sh = { x: 0, y: top, h }); top += h; }
    const c = sheet(m.w, m.h), s = sheet(m.w, m.h), x = sh.x + 4, y = sh.y + 4; m.draw(c, s, rng(name)); for (const [to, from] of [[a.c, c], [a.s, s]]) { to.imageSmoothingQuality = 'high'; to.drawImage(from.canvas, x * k, y * k, (w - 8) * k, (h - 8) * k); }
    a.add(name, x, y, w - 8, h - 8, m.soft); sh.x += w; if (++n % 5 === 0) await wait();
  }
  return Object.assign(a.end(), { used: top / 2048 });
}
export const DECAL_NAMES = [...POSTERS.map(n => 'poster_' + n), ...Object.keys(MARKS)];
