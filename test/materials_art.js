// Artwork viewer: ?show=posters|glass|marks|led
import { loadArtFonts, sheet } from '../src/render/materials/art/draw.js';
import { POSTERS, poster } from '../src/render/materials/art/posters.js';
import { paintMarks, paintPosters } from '../src/render/materials/art/atlas.js';
const q = new URLSearchParams(location.search), H = window.H = { ready: false, errs: [] }; addEventListener('error', e => H.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => H.errs.push(String(e.reason?.stack || e.reason)));
document.body.style.cssText = 'margin:0;background:#55585c'; const put = (c, w) => { c.style.cssText = `width:${w}px;margin:4px`; document.body.append(c); };
(async () => {
  await loadArtFonts(); const t = performance.now(), show = q.get('show') || 'posters';
  if (show === 'posters') { const g = sheet(2048, 1536); POSTERS.forEach((n, i) => poster(g, n, (i % 4) * 512, Math.floor(i / 4) * 768, 512, 768, { seed: i + 1, age: .3 + i * .08, torn: i === 5 ? [0, .1, 0, 0] : i === 2 ? [0, 0, .12, 0] : undefined })); put(g.canvas, +(q.get('w') || 1480)); }

  if (show === 'atlas') { const a = await (q.has('p') ? paintPosters : paintMarks)(2048); H.used = a.used; put(a.color, +(q.get('w') || 1480)); if (q.has('s')) put(a.surface, 1480); }
  if (show === 'glass') { const { paintGlass, GLASS_RATIO } = await import('../src/render/materials/art/glass.js'); for (const n in GLASS_RATIO) { const g = sheet(700, 700 * GLASS_RATIO[n]); paintGlass(g, n, 700, 700 * GLASS_RATIO[n]); put(g.canvas, 360); g.canvas.style.background = '#050505'; } }
  H.ms = performance.now() - t; H.ready = true;
})();
