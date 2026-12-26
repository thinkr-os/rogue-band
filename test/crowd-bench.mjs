// node test/crowd-bench.mjs <WxH> <page.html> <query> <out.png> [<page.html> <query> <out.png> ...]   Many bench pictures in one browser.
import { launch, fileUrl } from '../tools/shot.mjs';
const [size, ...L] = process.argv.slice(2), { browser, page, logs } = await launch({ size: size.split('x').map(Number) }); setTimeout(() => { console.log('TIMEOUT', logs.slice(-5).join('\n')); browser.close().finally(() => process.exit(2)); }, 110e3).unref();
for (let i = 0; i + 2 < L.length; i += 3) { await page.goto(fileUrl(`${L[i]}?gi=none&${L[i + 1]}`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)'); await page.waitForTimeout(600); await page.screenshot({ path: L[i + 2] }); console.log(L[i + 2], await page.evaluate('JSON.stringify({e:H.errs,i:H.info,s:H.stats})')); }
const w = [...new Set(logs)].filter(l => /error/i.test(l)); if (w.length) console.log(w.slice(0, 5).join('\n').slice(0, 3000)); await browser.close(); process.exit(0);
