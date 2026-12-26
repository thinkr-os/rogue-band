// Temporal stability by frame differencing: five frames in a row from a still camera, once with the clock stopped (what is left is noise and
// shimmer) and once running (what moves). node test/atmosphere-stability.mjs name=query ...   Levels are 0..255.
import { launch, fileUrl } from '../tools/shot.mjs';
const { browser, ctx, page, logs } = await launch({ size: [1720, 720] }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-3)); process.exit(2); }, 100000), lab = await ctx.newPage(), table = {}; await page.bringToFront();
for (const a of process.argv.slice(2)) {
  const i = a.indexOf('='), name = a.slice(0, i); await page.goto(fileUrl('test/out/atmosphere.html') + '?scale=1&' + a.slice(i + 1)); await page.waitForFunction('window.H && (H.ready || H.errs.length)', null, { timeout: 30000 }); await page.waitForTimeout(1500);
  for (const still of [true, false]) {
    await page.evaluate(`(async () => { H.freeze = ${still}; const f = H.frames; while (H.frames < f + 60) await new Promise(requestAnimationFrame); })()`); const shots = []; for (let k = 0; k < 5; k++) shots.push((await page.screenshot({ type: 'png' })).toString('base64'));
    table[`${name} ${still ? 'stopped' : 'running'}`] = await lab.evaluate(async list => {
      const px = []; for (const b of list) { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); px.push([x.getImageData(0, 0, im.width, im.height).data, im.width, im.height]); }
      const [, w, h] = px[0], hist = new Float64Array(256), band = [0, 0, 0], cnt = [0, 0, 0]; let sum = 0, n = 0;
      for (let k = 1; k < px.length; k++) { const a = px[k - 1][0], b = px[k][0]; for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i] - b[i]) * .3 + Math.abs(a[i + 1] - b[i + 1]) * .59 + Math.abs(a[i + 2] - b[i + 2]) * .11, z = Math.min(2, ((i / 4 / w | 0) / h * 3) | 0); sum += d; n++; hist[Math.min(255, Math.round(d))]++; band[z] += d; cnt[z]++; } }
      const q = p => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= n * p) return i; } }; return { mean: +(sum / n).toFixed(3), top: +(band[0] / cnt[0]).toFixed(3), middle: +(band[1] / cnt[1]).toFixed(3), bottom: +(band[2] / cnt[2]).toFixed(3), p99: q(.99), p999: q(.999) };
    }, shots);
  }
}
console.table(table); clearTimeout(kill); await browser.close();
