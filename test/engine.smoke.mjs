// node test/engine.smoke.mjs "<query for engine.venue.html>" <out.png> [WxH]   does a stage come up and run on this tier or backend without an error? Prints what it is, frames drawn, late pipelines, console.
import { launch, fileUrl } from '../tools/shot.mjs'; import { idle, watchdog } from './engine.idle.mjs';
const [q = 'v=foundry&tier=low&webgl=1', out = 'test/out/eng-smoke.png', size = '1280x536'] = process.argv.slice(2); await idle(60);
const { browser, page, logs } = await launch({ size: size.split('x').map(Number), args: ['--use-fake-device-for-media-stream', '--mute-audio'] }); page.setDefaultTimeout(0); const dog = watchdog(browser, logs, 240);
await page.goto(fileUrl('test/out/engine.venue.html?' + q)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)');
const f0 = await page.evaluate('H.engine.frame'); await page.waitForTimeout(4000);
const r = await page.evaluate('({tier:H.engine.tier,backend:H.engine.backend,frame:H.engine.frame,late:H.engine.late.count,names:H.engine.late.names,errs:H.errs})'); await page.screenshot({ path: out });
console.log(q, JSON.stringify({ ...r, drawn: r.frame - f0 })); const u = [...new Set(logs)].filter(l => !/powerPreference|DevTools|inline 'Fn/.test(l)); if (u.length) console.log(u.slice(0, 8).join('\n').slice(0, 2500));
dog.done(); await browser.close(); process.exit(r.errs.length || r.frame <= f0 ? 1 : 0);
