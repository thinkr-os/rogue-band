// node test/ui-shots.mjs 1920x1080 "name?query" "name2?query::js to run before the picture" ...   → test/out/ui-<name>-<w>.png, all in one browser.
// "@file" stands for the jobs in a JSON file; COLLECT=file only adds the jobs to that file, so that several scripts can share one browser.
import fs from 'node:fs'; import { open, fileUrl, budget, steady } from './ui-steady.mjs'; const list = (f) => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [], F = process.env.COLLECT; if (F && process.argv[1]?.endsWith('ui-shots.mjs')) { fs.writeFileSync(F, JSON.stringify([...list(F), ...process.argv.slice(3)])); process.exit(0); }
/** Takes the pictures in a browser that is already open. */
export async function shots(browser, size, args) {
const jobs = args.flatMap(a => a[0] === '@' ? list(a.slice(1)) : a), wh = size.split('x').map(Number), ctx = await browser.newContext({ viewport: { width: wh[0], height: wh[1] } }), seen = new Set(), end = budget(120 + jobs.length * 60);
const todo = [...jobs], one = async (j) => {
  const [spec, js] = j.split('::'), i = spec.indexOf('?'), name = i < 0 ? spec : spec.slice(0, i), query = i < 0 ? '?screen=' + spec : spec.slice(i), page = await ctx.newPage(), log = []; page.setDefaultTimeout(90000); await page.setViewportSize({ width: wh[0], height: wh[1] });
  page.on('console', m => { if (m.type() !== 'log' && m.type() !== 'info') log.push(`[${m.type()}] ${m.text()}`); }); page.on('pageerror', e => log.push('[pageerror] ' + (e.stack || e.message).split('\n').slice(0, 4).join(' < ')));
  try { await page.goto(fileUrl('test/out/ui.html' + query)); await page.waitForFunction('window.ready'); await page.waitForTimeout(700); if (js) { const r = await page.evaluate(`(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms));${js}})()`); if (r !== undefined && r !== null) console.log(name, JSON.stringify(r)); await page.waitForTimeout(500); } await page.screenshot({ path: `test/out/ui-${name}-${wh[0]}.png` }); }
  finally { for (const l of new Set(log)) if (!seen.has(l)) { seen.add(l); console.log(name, l.slice(0, 700)); } await page.close().catch(() => { }); }
};
await Promise.all([0, 1, 2].map(async () => { while (todo.length) { const j = todo.shift(); await steady(() => one(j)).catch(e => console.log(j.slice(0, 20), 'ERR ' + e.message.split('\n')[0])); } }));
await ctx.close(); end(); console.log('done', size, jobs.length);
}
if (process.argv[1]?.endsWith('ui-shots.mjs')) { const [size, ...args] = process.argv.slice(2), { browser } = await open({ size: size.split('x').map(Number) }); await shots(browser, size, args); await browser.close(); process.exit(0); }
