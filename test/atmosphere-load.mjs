// node test/atmosphere-load.mjs [--q=tier=high] [html ...]   loading cost of the atmosphere step by step: [main thread ms, until the card is done ms]. A fresh browser has no shader cache: this is the very first start.
// Build first: node tools/build.mjs --entry=test/atmosphere-load.js --out=test/out/atmosphere-load.html
import { launch, fileUrl } from '../tools/shot.mjs';
const a = process.argv.slice(2), q = (a.find(x => x.startsWith('--q=')) || '--q=tier=high').slice(4), pages = a.filter(x => !x.startsWith('--')), rows = {}; if (!pages.length) pages.push('test/out/atmosphere-load.html');
for (const html of pages) { const { browser, page, logs } = await launch({ size: [1280, 536] }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-5)); process.exit(2); }, 60000); await page.goto(fileUrl(`${html}?${q}`)); await page.waitForFunction('H.ready||H.errs.length', null, { timeout: 55000 }); const r = await page.evaluate('H'); if (r.errs.length) console.log(r.errs); for (const k in r.log) (rows[k] ||= {})[html.includes('base') ? 'before' : 'after'] = r.log[k].join(' / '); clearTimeout(kill); await browser.close(); }
console.table(rows);
