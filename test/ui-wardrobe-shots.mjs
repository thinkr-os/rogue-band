// node test/ui-wardrobe-shots.mjs 3440x1440 "name?query" "name2?query::js before the picture" …   → test/out/wardrobe/team5/<name>-<w>.png
// Needs test/out/ui-wardrobe.html (see test/ui-wardrobe.js). Inside the js: await go('alt1', 'down', …) presses, await wait(ms). Every page is measured: nothing cut, off the screen, under the legend or on top of something else.
import fs from 'node:fs'; import { launch, fileUrl } from '../tools/shot.mjs';
const [size, ...jobs] = process.argv.slice(2), wh = size.split('x').map(Number); fs.mkdirSync('test/out/wardrobe/team5', { recursive: true }); const { browser } = await launch({ size: wh, args: ['--mute-audio'] }); let bad = 0;
const measure = () => {
  const H = innerHeight, W = innerWidth, scr = document.querySelector('.modal:not([hidden])') || document.querySelector('.screen.in'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), leg = H - 4.9 * rem, boxes = [], out = new Set();
  const w = document.createTreeWalker(scr, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) {
    const t = n.data.trim(), e = n.parentElement; if (!t || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('svg,.stamp,.tape,.sh-wanted')) continue; const g = document.createRange(); g.selectNodeContents(n); const c = { l: -1e9, r: 1e9, t: -1e9, b: 1e9 }; let scroll = false;
    for (let a = e; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (a.matches('.scroll')) scroll = true; if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const b = a.getBoundingClientRect(); c.l = Math.max(c.l, b.left); c.r = Math.min(c.r, b.right); c.t = Math.max(c.t, b.top); c.b = Math.min(c.b, b.bottom); } }
    for (const q of g.getClientRects()) { const i = q.height * .24, v = { l: Math.max(q.left, c.l), r: Math.min(q.right, c.r), t: Math.max(q.top + i, c.t), b: Math.min(q.bottom - i, c.b) }; if (v.r - v.l < 2 || v.b - v.t < 2) continue; const k = t.slice(0, 40); if (q.right - c.r > 3) out.add('cut: ' + k); if (!scroll && q.bottom - i - c.b > 3) out.add('cut below: ' + k); if (v.r > W + 1 || v.l < -1 || v.b > H + 1) out.add('off screen: ' + k); if (!scr.matches('.modal') && v.b > leg + 2) out.add('under the legend: ' + k); boxes.push({ ...v, e, k }); }
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue; if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 3 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 3) out.add(`on top of each other: ${a.k} + ${b.k}`); }
  return [...out].slice(0, 8);
};
const one = async (j) => {
  const at = j.indexOf('::'), spec = at < 0 ? j : j.slice(0, at), js = at < 0 ? '' : j.slice(at + 2), i = spec.indexOf('?'), name = spec.slice(0, i), own = await browser.newContext({ viewport: { width: wh[0], height: wh[1] }, deviceScaleFactor: 1 }), page = await own.newPage(), log = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ${m.text()}`); }); page.on('pageerror', e => log.push('[pageerror] ' + (e.stack || e.message).split('\n').slice(0, 4).join(' < ')));
  try { await page.goto(fileUrl('test/out/ui-wardrobe.html' + spec.slice(i))); await page.waitForFunction('window.dressed', null, { timeout: 40000 }); await page.waitForTimeout(500); if (js) { const r = await page.evaluate(`(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms)),go=async(...l)=>{for(const d of l){app.input.emit('input',{type:'nav',dir:d,device:'dev0',player:0});await wait(60);}};${js}})()`); if (r != null) console.log(name, typeof r === 'string' ? r : JSON.stringify(r)); }
    await page.waitForTimeout(450); for (const l of await page.evaluate(measure)) log.push('LAYOUT ' + l); await page.screenshot({ path: `test/out/wardrobe/team5/${name}-${wh[0]}.png` }); } catch (e) { log.push('ERR ' + e.message.split('\n')[0]); }
  if (log.length) { bad++; for (const l of [...new Set(log)].slice(0, 8)) console.log(name, l.slice(0, 500)); } await own.close();
};
// Three pages at a time: the browser is shared with other work, so it should not be held for long.
const todo = [...jobs]; await Promise.all([1, 2, 3].map(async () => { while (todo.length) await one(todo.shift()); }));
await browser.close(); console.log(size, 'done', jobs.length, 'with trouble', bad); process.exit(0);
