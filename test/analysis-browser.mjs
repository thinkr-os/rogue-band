// Timing of analyzeSong in real Chrome on decoded PCM. node test/analysis-browser.mjs [--exclusive] name:rate:channels ...   (files: test/out/pcm/<name>.f32, interleaved)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { launch, fileUrl } from '../tools/shot.mjs';
const args = process.argv.slice(2), exclusive = args.includes('--exclusive'), stream = args.includes('--stream'), jobs = args.filter(a => !a.startsWith('--'));
const srv = http.createServer((q, r) => { r.setHeader('Access-Control-Allow-Origin', '*'); fs.createReadStream(path.join('test/out/pcm', path.basename(q.url) + '.f32')).on('error', () => { r.statusCode = 404; r.end(); }).pipe(r); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
const { browser, page, logs } = await launch({ size: [800, 300], exclusive, args: ['--enable-precise-memory-info'] });
try {
  await page.goto(fileUrl('test/out/analysis.html') + '?auto=0'); await page.waitForFunction(() => window.ready);
  for (const j of jobs) {
    const [name, rate = 48000, ch = 2, loop = 1] = j.split(':'), r = await page.evaluate(async ({ url, name, rate, ch, loop, stream }) => {
      let raw = new Float32Array(await (await fetch(url)).arrayBuffer()); const n = Math.floor(raw.length / ch), l = new Float32Array(n * loop), r = ch > 1 ? new Float32Array(n * loop) : null; for (let k = 0; k < loop; k++) for (let i = 0; i < n; i++) { l[k * n + i] = raw[i * ch]; if (r) r[k * n + i] = raw[i * ch + 1]; } raw = null;
      return stream ? window.streamPcm(l.subarray(0, rate * 120), rate) : window.analyzePcm(l, r, rate, name);
    }, { url: `http://127.0.0.1:${srv.address().port}/${name}`, name, rate: +rate, ch: +ch, loop: +loop, stream });
    console.log(JSON.stringify(r));
  }
} finally { for (const l of logs) console.log(l); await browser.close(); srv.close(); }
