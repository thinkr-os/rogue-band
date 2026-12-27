import { h, svg } from '../core/dom.js';
import { hash, rng } from '../../core/rng.js';
import { emblem, villain, venueArt } from './illustrations.js';
/** Typesetting and halftone printing for song posters. Widths are in rem so posters scale with the UI. */
const pen = document.createElement('canvas').getContext('2d'), cache = new Map();
const FONT = { disp: '900 100px "Grenze Gotisch"', body: '900 100px "Big Shoulders"', sten: '900 100px "Big Shoulders Stencil"', mark: '400 100px "Sedgwick Ave Display"' };
/** Width of `text` in em for a type role. */
export function em(text, role = 'disp') { const k = role + text; let w = cache.get(k); if (w === undefined) { pen.font = FONT[role]; w = pen.measureText(text).width / 100; if (cache.size > 4000) cache.clear(); cache.set(k, w); } return w; }
/** Height of a capital in em for a type role. The two poster faces draw very different capitals at the same font size. */
export function capHeight(role = 'disp') { const k = '^' + role; let w = cache.get(k); if (w === undefined) { pen.font = FONT[role]; w = (pen.measureText('H').actualBoundingBoxAscent || 65) / 100; cache.set(k, w); } return w; }
/** Largest size (rem) at which `text` fits `width` rem on one line. */
export const fitSize = (text, width, role, max, min = 1.25) => Math.max(min, Math.min(max, width / Math.max(.2, em(text, role) * 1.02)));
/** Break into at most n balanced lines. */
export function breakLines(text, n, role = 'disp') {
  const w = String(text).trim().split(/\s+/); if (w.length === 1 || n === 1) return [w.join(' ')]; const L = w.map(x => em(x + ' ', role)); let best = null;
  const walk = (i, left, lines, worst) => { if (best && worst >= best.worst) return; if (left === 1) { const s = L.slice(i).reduce((a, b) => a + b, 0), m = Math.max(worst, s); if (!best || m < best.worst) best = { worst: m, lines: [...lines, w.slice(i).join(' ')] }; return; } let s = 0; for (let j = i; j < w.length - left + 1; j++) { s += L[j]; walk(j + 1, left - 1, [...lines, w.slice(i, j + 1).join(' ')], Math.max(worst, s)); } };
  if (w.length > 14) { const per = Math.ceil(w.length / n); return Array.from({ length: n }, (_, i) => w.slice(i * per, (i + 1) * per).join(' ')).filter(Boolean); }
  walk(0, Math.min(n, w.length), [], 0); return best.lines;
}
/** Wood-type block: every line scaled to the full measure, the way a gig poster stacks its bill. */
export function typeset(title, width, { role = 'disp', maxLines = 3, maxSize = 9, minSize = 1.7, maxHeight = 14, lead = .84, cls = 'misreg' } = {}) {
  const t = String(title || 'Untitled'); let pick = null;
  for (let n = 1; n <= maxLines; n++) { const ls = breakLines(t, n, role), sz = ls.map(l => fitSize(l, width, role, maxSize, minSize)), ht = sz.reduce((a, b) => a + b * lead, 0); if (ht > maxHeight && pick) break; const score = Math.min(...sz) * 1.6 + ht * .5 - (ht > maxHeight ? 99 : 0); if (!pick || score > pick.score) pick = { ls, sz, score }; if (ls.length < n) break; }
  return h('div', { class: 'setline' }, pick.ls.map((l, i) => h('div.' + role, { class: cls, style: { fontSize: pick.sz[i].toFixed(2) + 'rem', lineHeight: lead, whiteSpace: 'nowrap', overflow: em(l, role) * pick.sz[i] > width * 1.03 ? 'hidden' : 'visible', textOverflow: 'ellipsis' } }, l)));
}
const plates = new Map();
/** Two-colour halftone print of a cover. Runs once per song when it is looked at, about 10-20 ms. */
export async function printCover(url, { size = 520, key = '#16130f', spot = '#d92512', stock = '#eadfc7' } = {}) {
  const k = url + key + spot; if (plates.has(k)) return plates.get(k);
  const p = (async () => {
    const im = new Image(); im.decoding = 'async'; im.src = url; await im.decode(); const step = 5, n = Math.round(size / step), s = document.createElement('canvas'); s.width = s.height = n; const sx = s.getContext('2d', { willReadFrequently: true }), m = Math.min(im.width, im.height); sx.imageSmoothingQuality = 'high'; sx.drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, n, n);
    const d = sx.getImageData(0, 0, n, n).data, L = new Float32Array(n * n), hist = []; for (let i = 0; i < n * n; i++) hist.push(L[i] = (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255); hist.sort((a, b) => a - b); const lo = hist[Math.floor(n * n * .04)], hi = Math.max(lo + .12, hist[Math.floor(n * n * .94)]);
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.fillStyle = stock; x.fillRect(0, 0, size, size);
    const plate = (col, ang, f, ox, oy) => { x.fillStyle = col; x.beginPath(); const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(n * .75); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const u = (i * ca - j * sa) + n / 2, v = (i * sa + j * ca) + n / 2; if (u < 0 || v < 0 || u >= n || v >= n) continue; const t = Math.min(1, Math.max(0, (L[(v | 0) * n + (u | 0)] - lo) / (hi - lo))), r = f(1 - t) * step * .76; if (r < .35) continue; const px = u * step + ox, py = v * step + oy; x.moveTo(px + r, py); x.arc(px, py, r, 0, 6.283); } x.fill(); };
    plate(spot, 1.309, a => Math.sqrt(Math.max(0, Math.min(1, a * 1.5 - .25))), 4, 3); plate(key, .663, a => Math.sqrt(Math.max(0, a * 1.35 - .42)), 0, 0); return c;
  })();
  if (plates.size > 60) plates.delete(plates.keys().next().value); plates.set(k, p); p.catch(() => plates.delete(k)); return p;
}
const EMBLEMS = ['skull', 'bolt', 'crown', 'flame', 'eye', 'snake', 'fist', 'dynamite', 'star', 'disc', 'cat', 'poison', 'guitar', 'moustache', 'heart', 'dice', 'vampire', 'mic', 'radio', 'swords'];
/** Art block for a song: its cover as a print, or an emblem picked from its id. Returns an element immediately; the print fades in. */
export function songArt(meta, { delay = 120, red = false } = {}) {
  const box = h('div.songart'), seed = hash(meta?.id || 'x'); const fallback = () => svg(seed % 9 === 0 ? villain() : emblem(EMBLEMS[seed % EMBLEMS.length], { spin: (seed % 7) / 7 }));
  if (!meta?.artUrl) { box.append(fallback()); return box; }
  box.classList.add('printing'); const inks = red ? { key: '#1a0b08', spot: '#f3b53a', stock: '#f3e7d0' } : {};
  setTimeout(() => { if (!box.isConnected && delay) return; printCover(meta.artUrl, inks).then(c => { const v = document.createElement('canvas'); v.width = c.width; v.height = c.height; v.getContext('2d').drawImage(c, 0, 0); box.append(v); box.classList.remove('printing'); }, () => { box.append(fallback()); box.classList.remove('printing'); }); }, delay); return box;
}
export const stockFor = (id) => ['', 'red', '', 'kraft', '', 'brass'][hash(id || '') % 6];
export const roleFor = (id) => rng(hash('f' + id))() < .62 ? 'disp' : 'body';
export { venueArt };
