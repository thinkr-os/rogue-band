// Opens test/out/venues-swap.html and waits until the first venue plays. Build it first: node tools/build.mjs --entry=test/venues-swap.js --out=test/out/venues-swap.html
// Test browsers are suspended while the player is in a song, so nothing here may run on wall-clock limits: `seconds` counts only time this process was awake.
import { launch, fileUrl } from '../tools/shot.mjs';
export async function open(query, size, seconds = 240, init) {
  const { browser, page, logs } = await launch({ size, args: ['--use-fake-device-for-media-stream'] }); page.setDefaultTimeout(0); page.setDefaultNavigationTimeout(0); let awake = 0;
  const watch = setInterval(() => { if (++awake > seconds) { console.log('TIMEOUT', logs.slice(-6).join('\n').slice(0, 1500)); browser.close().finally(() => process.exit(2)); } }, 1000);
  if (init) await page.addInitScript(init);
  await page.goto(fileUrl('test/out/venues-swap.html?' + query)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)'); console.log(`ready after ${awake} s awake`);
  return { page, logs, awake: () => awake, async done() { const errs = await page.evaluate('H.errs.slice(0,5)'), w = [...new Set(logs)].filter(l => !/GPU stall|willReadFrequently|powerPreference/.test(l)); if (w.length) console.log(w.slice(0, 8).join('\n').slice(0, 2500)); console.log('errors', JSON.stringify(errs)); clearInterval(watch); await browser.close(); process.exit(errs.length ? 1 : 0); } };
}
