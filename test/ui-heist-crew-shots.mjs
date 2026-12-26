// node test/ui-heist-crew-shots.mjs 3440x1440 "name?query" "name2?query::js before the picture" …   → test/out/crew/<name>-<w>.png
// Needs test/out/ui-heist-crew.html (see test/ui-heist-crew.js). Pages only, never a song. Chrome gets a fake camera and a fake microphone and the page asks for neither.
import fs from 'node:fs'; import { launch, fileUrl } from '../tools/shot.mjs';
const [size, ...jobs] = process.argv.slice(2), wh = size.split('x').map(Number); fs.mkdirSync('test/out/crew', { recursive: true });
const { browser } = await launch({ size: wh, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'] }); let bad = 0;
for (const j of jobs) {
  const at = j.indexOf('::'), spec = at < 0 ? j : j.slice(0, at), js = at < 0 ? '' : j.slice(at + 2), i = spec.indexOf('?'), name = spec.slice(0, i), own = await browser.newContext({ viewport: { width: wh[0], height: wh[1] }, deviceScaleFactor: 1 }), page = await own.newPage(), log = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ${m.text()}`); }); page.on('pageerror', e => log.push('[pageerror] ' + (e.stack || e.message).split('\n').slice(0, 4).join(' < ')));
  // Every page has a saved game of its own: a run left over from the page before would be somebody else's crew.
  try { await page.goto(fileUrl('test/out/ui-heist-crew.html' + spec.slice(i))); await page.waitForFunction('window.ready', null, { timeout: 60000 }); await page.waitForTimeout(900); if (js) { const r = await page.evaluate(`(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms));${js}})()`); if (r !== undefined && r !== null) console.log(name, typeof r === 'string' ? r : JSON.stringify(r)); await page.waitForTimeout(500); }
    // Anything that sticks out of its box or off the screen.
    const cut = await page.evaluate(() => { const W = innerWidth, H = innerHeight, out = []; for (const e of document.querySelectorAll('.hw-row *, .hw-strip *, .hw-side *, .hw-who *, .hs-terms *, .hs-info *')) { const b = e.getBoundingClientRect(); if (!b.width || e.closest('svg') || e.closest('.ch-ic')) continue; if (b.right > W + 1 || b.bottom > H + 1 || b.left < -1) out.push(`${e.className || e.tagName} off screen`); else if (e.children.length === 0 && e.scrollWidth > e.clientWidth + 2 && e.clientWidth && getComputedStyle(e).display !== 'inline') out.push(`${e.className || e.tagName} cut: ${e.textContent.slice(0, 40)}`); } return [...new Set(out)].slice(0, 8); }); if (cut.length) { bad++; console.log(name, 'LAYOUT', cut.join(' | ')); }
    await page.screenshot({ path: `test/out/crew/${name}-${wh[0]}.png` }); } catch (e) { log.push('ERR ' + e.message.split('\n')[0]); }
  if (log.length) { bad++; for (const l of [...new Set(log)].slice(0, 5)) console.log(name, l.slice(0, 600)); } await own.close();
}
await browser.close(); console.log('done', jobs.length, 'with trouble', bad);
