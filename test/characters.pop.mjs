// How much the picture jumps when a figure changes its level of detail: the same frozen frame drawn with both levels, at the distance where the change happens.
// node test/characters.pop.mjs <sheet.html> <levels, pixels per metre> <who,who> [outdir]     off: mean difference over the figure's pixels, 0..255; px>16: share of its pixels that jump visibly
import { launch, fileUrl } from '../tools/shot.mjs'; import fs from 'node:fs';
const [html, lv, who, dir] = process.argv.slice(2), levels = lv.split(',').map(Number), size = [900, 1100], { browser, page } = await launch({ size });
try {
  for (const w of who.split(',')) { const out = [];
    for (let l = 0; l < levels.length; l++) {
      const d = (1.0 * size[1]) / (2 * levels[l] * Math.tan(15 * Math.PI / 180)); // figure at z -2
      await page.goto(fileUrl(`${html}?gi=none&tier=high&who=${w}&n=1&beats=0&t0=33&cam=0,2.3,${(-2 + d).toFixed(3)},0,2.15,-2&fov=30`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)', null, { timeout: 60000 });
      const shot = async (k) => { await page.evaluate(k => { const f = H.perf[0].fig; f.lod = () => { }; if (k < 0) f.group.visible = false; else { f.group.visible = true; f.level = k; f.mesh.geometry = f.geos[k]; } }, k); await page.waitForTimeout(500); return (await page.screenshot({ path: dir ? `${dir}/pop-${w}-${l}-${k}.png` : undefined })).toString('base64'); };
      if (dir) fs.mkdirSync(dir, { recursive: true }); const im = [await shot(-1), await shot(l), await shot(l), await shot(l + 1)];
      out.push(await page.evaluate(async (im) => { const D = []; for (const b of im) { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); D.push(c.getImageData(0, 0, i.width, i.height).data); }
        const [no, a, a2, b] = D, df = (x, y, i) => (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2])) / 3; let n = 0, s = 0, z = 0, big = 0; for (let i = 0; i < a.length; i += 4) if (df(no, a, i) > 6) { n++; const e = df(a, b, i); s += e; z += df(a, a2, i); if (e > 16) big++; } return { off: (s / n).toFixed(2), rest: (z / n).toFixed(2), big: (big / n * 100).toFixed(2), n }; }, im)); }
    console.log(w.padEnd(9), out.map((o, i) => `${levels[i]}px/m: off ${o.off} (still ${o.rest}) px>16 ${o.big}%`).join(' | ')); }
} finally { await browser.close(); }
