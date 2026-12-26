// Shots of the raid on the neck. node test/highway-raid.mjs <name> [--size=3440x1440] [--q="foes=..."] [--do="js returning a value"] ...   several "name|query|js" triples may be given as plain arguments; --same=<reference highway>,<scratch> also proves that a song without a raid has not changed
import fs from 'node:fs';
import { launch, fileUrl } from '../tools/shot.mjs';
const args = process.argv.slice(2), size = (args.find(a => a.startsWith('--size='))?.slice(7) || '1720x720').split('x').map(Number), jobs = args.filter(a => !a.startsWith('--')).map(a => a.split('|')), dir = 'test/out/highway-raid'; fs.mkdirSync(dir, { recursive: true });
const { browser, page, logs } = await launch({ size, args: ['--use-fake-device-for-media-stream'] });
for (const [name, query, js] of jobs) {
  const t0 = Date.now(); logs.length = 0; await page.goto(fileUrl('test/out/highway-raid.html') + '?' + (query || '')); await page.waitForFunction('window.T && (T.ready || T.errs.length)', null, { timeout: 600000 });
  const steps = (js || 'T.run(8)').split(';;'); for (let i = 0; i < steps.length; i++) { const r = await page.evaluate(steps[i]).catch(e => 'ERROR ' + e.message.slice(0, 400)); await page.waitForTimeout(120); const f = `${dir}/${name}${steps.length > 1 ? '-' + i : ''}.png`; await page.screenshot({ path: f, timeout: 600000 }); console.log(f, JSON.stringify(r)); }
  const s = await page.evaluate('T.state ? T.state() : T.errs').catch(e => e.message); console.log(' ', ((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(s)); for (const l of new Set(logs)) if (!/Powered by|GPU stall/.test(l)) console.log('  ', l.slice(0, 700));
}
const same = args.find(a => a.startsWith('--same='))?.slice(7).split(','); if (same) { const { compare } = await import('./highway-same.mjs'); for (const size of [[1920, 1080], [3440, 1440]]) await compare({ page, logs, ref: same[0], work: same[1], size }).catch(e => console.log('ERROR', e.message)); }
await browser.close(); process.exit(0);
