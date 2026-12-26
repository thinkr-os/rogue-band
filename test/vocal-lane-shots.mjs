// Screenshots of the singing lane, many from one browser.   node test/vocal-lane-shots.mjs <outDir> "name~query[~WxH]" ...   a query starting with + runs js in the page that is open
// Test jobs are put to sleep while the player is in a song, so the time limit counts only the seconds this process was awake.
import fs from 'node:fs';
import { launch, fileUrl } from '../tools/shot.mjs';
const [dir, ...specs] = process.argv.slice(2), file = process.env.PAGE || 'test/out/vocal-lane.html'; fs.mkdirSync(dir, { recursive: true });
const { browser, page, logs } = await launch({ size: [1720, 720], args: ['--use-fake-device-for-media-stream'] }); page.setDefaultTimeout(0); let left = 110, last = Date.now(); const T0 = last;
const kill = setInterval(() => { const n = Date.now(); left -= Math.min(2, (n - last) / 1000); last = n; if (left < 0) { console.log('TIMEOUT', logs.slice(-20).join('\n')); browser.close().finally(() => process.exit(2)); } }, 1000);
for (const s of specs) {
  const [name, query, size] = s.split('~'), t0 = Date.now(); if (size) { const [w, h] = size.split('x').map(Number); await page.setViewportSize({ width: w, height: h }); }
  if (query.startsWith('+')) { const r = await page.evaluate(query.slice(1)); if (r !== undefined) console.log(name, JSON.stringify(r)); } else { await page.goto(fileUrl(file + '?' + query)); await page.waitForFunction('window.T && (T.ready || T.errs.length)', null, { timeout: 0 }); }
  const errs = await page.evaluate('T.errs'); if (errs.length) { console.log('ERRS', name, errs.join('\n').slice(0, 1800)); break; }
  await page.waitForTimeout(90); if (!name.startsWith('_')) await page.screenshot({ path: `${dir}/${name}.png`, timeout: 0 }); console.log(name, Date.now() - t0, 'ms');
}
const u = [...new Set(logs)].filter(l => !/DevTools|powerPreference/.test(l)); if (u.length) console.log(u.slice(0, 12).join('\n').slice(0, 4000)); clearInterval(kill); console.log('END', Date.now() - T0, 'ms'); await browser.close();
