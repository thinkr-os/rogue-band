// node tools/build.mjs --entry=test/drums-chart.js --out=test/out/drums-chart.html && node test/drums-chart.browser.mjs [songId]
import { launch, fileUrl } from '../tools/shot.mjs';
const id = process.argv[2] || 'demo-devil-takes-the-wheel', { browser, page, logs } = await launch({ size: [900, 500], args: ['--use-fake-device-for-media-stream'] });
try { await page.goto(fileUrl('test/out/drums-chart.html')); await page.waitForFunction(() => window.ready); const ask = async (n, f, a) => console.log(n, JSON.stringify(await page.evaluate(f, a)));
  await ask('worker', (i) => T.add(i), id); await ask('again', (i) => T.add(i), id); await ask('same as on the page thread', (i) => T.same(i), id); await ask('abort', (i) => T.abort(i), id); await ask('without workers', (i) => T.noWorker(i), id); await ask('live expert', (i) => T.live(i, 'expert'), id); await ask('live easy', (i) => T.live(i, 'easy'), id);
} catch (e) { console.log('ERR', e.message); process.exitCode = 1; } console.log([...new Set(logs)].slice(0, 20).join('\n')); await browser.close();
