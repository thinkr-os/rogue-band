// node test/drums-ui-shots.mjs 1920x1080 "name?query" "name2?query::js to run before the picture" ...   → test/out/drums-ui/<name>-<w>.png
// Like test/ui-shots.mjs, but on the drum page and with Chrome's fake camera, so no real device can ever be opened.
import fs from 'node:fs'; import { launch, fileUrl } from '../tools/shot.mjs';
const [size, ...jobs] = process.argv.slice(2), wh = size.split('x').map(Number); fs.mkdirSync('test/out/drums-ui', { recursive: true });
const { browser, ctx } = await launch({ size: wh, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), seen = new Set(), kill = setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 170000);
const one = async (j) => {
  const at = j.indexOf('::'), spec = at < 0 ? j : j.slice(0, at), js = at < 0 ? '' : j.slice(at + 2), i = spec.indexOf('?'), name = i < 0 ? spec : spec.slice(0, i), query = i < 0 ? '?screen=' + spec : spec.slice(i), page = await ctx.newPage(), log = []; await page.setViewportSize({ width: wh[0], height: wh[1] });
  page.on('console', m => { if (m.type() !== 'log' && m.type() !== 'info') log.push(`[${m.type()}] ${m.text()}`); }); page.on('pageerror', e => log.push('[pageerror] ' + (e.stack || e.message).split('\n').slice(0, 4).join(' < ')));
  try { await page.goto(fileUrl('test/out/drums-ui.html' + query)); await page.waitForFunction('window.ready', null, { timeout: 25000 }); await page.waitForTimeout(js ? 300 : 2600); if (js) { const r = await page.evaluate(`(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms)),until=async(f,ms=20000)=>{const t=performance.now();while(!f()&&performance.now()-t<ms)await wait(20);return !!f()};${js}})()`); if (r !== undefined && r !== null) console.log(name, JSON.stringify(r)); } await page.screenshot({ path: `test/out/drums-ui/${name}-${wh[0]}.png` }); } catch (e) { log.push('ERR ' + e.message.split('\n')[0]); }
  for (const l of new Set(log)) if (!seen.has(l)) { seen.add(l); console.log(name, l.slice(0, 700)); } await page.close();
};
for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(one)); clearTimeout(kill); await browser.close(); console.log('done', jobs.length);
