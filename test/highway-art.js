// Flat contact sheet of every fretboard artwork, icons and lettering. window.ART = ms per board
import { BOARDS, boardTextures } from '../src/render/highway/art/boards.js';
import { iconTexture, glyphAtlas, noiseTexture } from '../src/render/highway/textures.js';
(async () => {
  document.body.style.cssText = 'margin:0;background:#222;display:flex;overflow:visible'; const q = new URLSearchParams(location.search), g = await glyphAtlas(), only = q.get('only'), out = window.ART = {};
  if (q.has('atlas')) { document.body.append(iconTexture(160).image, g.texture.image); window.done = 1; return; }
  if (q.has('noise')) { const n = noiseTexture(), c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); for (let k = 0; k < 4; k++) { const im = x.createImageData(256, 256); for (let i = 0; i < 65536; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = n.image.data[i * 4 + k]; im.data[i * 4 + 3] = 255; } x.putImageData(im, k * 256, 0); } document.body.append(c); window.done = 1; return; }
  for (const id in BOARDS) { if (only && !only.split(',').includes(id)) continue; const t0 = performance.now(), t = boardTextures(id); out[id] = Math.round(performance.now() - t0);
    for (const which of q.has('all') ? ['color', 'surface', 'inlay'] : ['color']) { const src = t[which === 'inlay' ? 'color' : which].image, c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d'), im = x.createImageData(src.width, src.height); for (let i = 0; i < im.data.length; i += 4) { for (let k = 0; k < 3; k++) im.data[i + k] = which === 'inlay' ? src.data[i + 3] : Math.min(255, src.data[i + k] * (which === 'color' ? 1.6 : 1)); im.data[i + 3] = 255; } x.putImageData(im, 0, 0); c.style.cssText = `height:${q.get('h') || 1000}px;margin:2px`; document.body.append(c); } }
  window.done = 1;
})();
