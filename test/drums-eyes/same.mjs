// Does the page see what the training tool sees? The same pictures through the tracker in Chrome (file://, one HTML file) and in Node. node test/drums-eyes/same.mjs <video> [pictures]
import { launch, fileUrl } from '../../tools/shot.mjs'; import { decode } from '../../tools/drums/track.mjs'; import { Tracker } from '../../src/drums/eyes/tracker.js'; import { loadNets } from '../../src/drums/eyes/net/load.mjs';
const [video, n = 12] = process.argv.slice(2), pics = [], { w, h } = await decode(video, { seconds: n / 30 }, (f) => { pics.push(Buffer.concat(f.planes.map(p => Buffer.from(p.data)))); });
const { browser, page, logs } = await launch({ size: [640, 480], args: ['--use-fake-device-for-media-stream'] }); let bad = 0;
try {
  await page.goto(fileUrl('test/out/drums-eyes.html')); await page.waitForFunction('window.track'); const nets = loadNets(), cw = w >> 1, ch = h >> 1;
  for (const kind of ['relaxed', 'simd']) {
    const r = await page.evaluate(([f, w, h, k]) => track(f, w, h, k), [pics.map(b => b.toString('base64')), w, h, kind]), t = await Tracker.create(nets, { kernel: kind }); let worst = 0; pics.forEach((d, i) => { const q = t.push({ format: 'I420', w, h, planes: [{ data: d.subarray(0, w * h), stride: w }, { data: d.subarray(w * h, w * h + cw * ch), stride: cw }, { data: d.subarray(w * h + cw * ch), stride: cw }] }, i * 33); q.kp.forEach((v, j) => { worst = Math.max(worst, Math.abs(v - r.out[i][j])); }); });
    r.ms.sort((a, b) => a - b); console.log(kind, 'largest difference', worst, 'picture heights over', pics.length, 'pictures; Chrome', r.ms[0].toFixed(1), 'ms fastest,', r.ms[r.ms.length >> 1].toFixed(1), 'median, one thread'); if (worst > 1e-3) bad++;
  }
} finally { if (logs.length) console.log(logs.slice(0, 5).join('\n')); await browser.close(); } process.exit(bad ? 1 : 0);
