// Walks through every screen with the fake guitar only (no mouse, no keyboard) and looks for dead ends, dead buttons, text that does not fit and errors.
//   node test/ui-crawl.mjs 1720x720 [seconds=40] [name,name...]      report: test/out/ui-crawl-<w>x<h>.json
import { open, fileUrl, budget, steady } from './ui-steady.mjs'; import fs from 'node:fs'; import { RUNS, crawl } from './ui-crawler.mjs';
/** The walk in a browser that is already open. Returns how many things went wrong. */
export async function walk(browser, size = '1720x720', secs = '40', only) {
const wh = size.split('x').map(Number), names = only ? only.split(',') : Object.keys(RUNS), report = {}; const errors = [], AT_ONCE = 4, end = budget((+secs + 180) * Math.ceil(names.length / AT_ONCE));
const queue = names.map((n, i) => [n, i]); fs.copyFileSync('test/out/ui.html', `test/out/ui-crawl-${size}.html`); await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (; ;) {
    const job = queue.shift(); if (!job) return; const [name, i] = job; await steady(async () => { const own = await browser.newContext({ viewport: { width: wh[0], height: wh[1] } }), page = await own.newPage(); await page.setViewportSize({ width: wh[0], height: wh[1] }); page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${name}: [${m.type()}] ${m.text().slice(0, 400)}`); }); page.on('pageerror', e => errors.push(`${name}: ${(e.stack || e.message).split('\n').slice(0, 3).join(' < ')}`));
    const T0 = Date.now(), mark = errors.length; try { await page.goto(fileUrl(`test/out/ui-crawl-${size}.html` + RUNS[name])); await page.waitForFunction('window.ready', null, { timeout: 90000 }); report[name] = await page.evaluate(crawl, { secs: +secs, seed: 11 + i * 97 }); console.log(name, ((Date.now() - T0) / 1000).toFixed(0) + ' s', report[name].steps); } catch (e) { errors.length = mark; throw e; } finally { await own.close().catch(() => { }); } }).catch(e => errors.push(`${name}: ${e.message.split('\n')[0]}`));
  }
}));
end(); const seen = {}, issues = {}; for (const [n, r] of Object.entries(report)) { for (const k in r.seen) seen[k] = (seen[k] || 0) + r.seen[k]; for (const x of r.issues) { const e = issues[`${x.at} :: ${x.k}`] ??= { n: 0, trail: x.trail, run: n }; e.n += x.n; } if (!r.out) console.log('NO WAY OUT', n); }
fs.writeFileSync(`test/out/ui-crawl-${size}.json`, JSON.stringify({ report, seen, issues, errors }, null, 1));
console.log(`${size}: ${Object.values(report).reduce((s, r) => s + r.steps, 0)} steps, ${Object.values(report).reduce((s, r) => s + r.signatures, 0)} different states, ${Object.values(report).reduce((s, r) => s + r.escapes, 0)} trips back to the menu (longest ${Math.max(...Object.values(report).map(r => r.worst))} presses)`); console.log('screens:', Object.entries(seen).map(([k, v]) => k + ' ' + v).join(', '));
console.log('errors', new Set(errors).size); for (const e of new Set(errors)) console.log('  ' + e); console.log('issues', Object.keys(issues).length); for (const [k, v] of Object.entries(issues).slice(0, 90)) console.log(`  ${v.n}x ${k}`); return errors.length + Object.keys(issues).length;
}
if (process.argv[1]?.endsWith('ui-crawl.mjs')) { const [size, secs, only] = process.argv.slice(2), { browser } = await open({ size: (size || '1720x720').split('x').map(Number) }), bad = await walk(browser, size, secs, only); await browser.close(); process.exit(bad ? 1 : 0); }
