// Real tab capture end to end: a second tab plays known music, the game captures it, charts it and plays it back late. node test/live-e2e.mjs [bench]
import { fileUrl } from '../tools/shot.mjs';
import { launchSilent } from './live-browser.mjs';
const mode = process.argv[2] || 'timing', opts = { style: process.argv[3] || 'house', bpm: +(process.argv[4] || 124), bars: +(process.argv[5] || 10) }, diff = process.argv[6] || 'hard', extra = process.argv[7] || '';
const { browser, newPage, logs } = await launchSilent({ args: ['--auto-select-tab-capture-source-by-title=GVSOURCE'] }); const dl = setTimeout(() => { console.log('TIMEOUT', logs.slice(-20)); browser.close().finally(() => process.exit(2)); }, 58000);
try {
  const src = await newPage('src'); await src.goto(fileUrl('test/out/live-source.html')); const page = await newPage('game'); await page.goto(fileUrl(`test/out/live-page.html?${process.env.ENGINE ? 'engine' : 'stub'}&diff=${diff}${extra}`)); await page.bringToFront();
  await page.click('#go'); await page.waitForFunction('T.result', null, { timeout: 15000 }); console.log('start:', await page.evaluate('T.result'), JSON.stringify(await page.evaluate('T.live.source')));
  await page.evaluate('T.recording = true'); const d = (await src.evaluate((o) => window.S.play(o), opts)).duration; const wait = async (ms) => page.waitForTimeout(ms);
  if (mode === 'timing') { await wait((d + 4.6) * 1000); console.log(JSON.stringify(await page.evaluate((o) => window.T.measure(o), opts), null, 1)); console.log('back', await page.evaluate('T.back')); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT }); }
  if (mode === 'lags') { await wait(11000); console.log(JSON.stringify(await page.evaluate((o) => T.lags(o, -.39), opts))); }
  if (mode === 'shot') { await wait(9000); await page.screenshot({ path: 'test/out/live/page.png' }); console.log(JSON.stringify(await page.evaluate('T.live.stats'))); }
  console.log(JSON.stringify(await page.evaluate('T.events'))); 
} catch (e) { console.log('ERR', e.message); }
console.log(logs.join('\n')); clearTimeout(dl); await browser.close();
