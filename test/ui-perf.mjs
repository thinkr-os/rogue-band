// node test/ui-perf.mjs [w h]   HUD cost while a bot plays: script time inside hud.update, and what Chrome spends on style, layout and paint for the whole page.
//   node test/ui-perf.mjs 3440 1440 solo,battle,raid,train
import { open, fileUrl, budget } from './ui-steady.mjs'; const W = +process.argv[2] || 3440, H = +process.argv[3] || 1440;
const { browser, ctx } = await open({ size: [W, H], exclusive: true }); budget(240);
for (const [name, req] of [['solo', { mode: 'quickplay' }], ['battle', { mode: 'battle', rival: { id: 'dex', skill: .9 } }], ['raid', 'raid'], ['train', 'train']]) {
  if (process.argv[4] && !process.argv[4].split(',').includes(name)) continue;
  const page = await ctx.newPage(); await page.setViewportSize({ width: W, height: H }); await page.goto(fileUrl('test/out/ui.html?rich=1&shed=1&dur=70&auto=.99')); await page.waitForFunction('window.ready', null, { timeout: 90000 }); const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
  await page.evaluate(r => r === 'raid' ? (heistTo('offer'), void app.play(heist.request(0))) : r === 'train' ? void app.train({ kind: 'set', minutes: 10, difficulty: 'hard' }) : app.play({ songId: library.songs.filter(x => x.analyzed)[4].id, difficulty: 'hard', ...r }), req); await page.waitForTimeout(9000); const M = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await page.evaluate(() => { const c = ui.hud.cost; c.n = c.sum = c.max = 0; window.fr = 0; const f = () => { fr++; requestAnimationFrame(f); }; f(); window.W = 0; new MutationObserver(l => { W += l.length; }).observe(ui.hud.el, { subtree: true, childList: true, attributes: true, characterData: true }); });
  const a = await M(); await page.waitForTimeout(10000); const b = await M(), r = await page.evaluate(() => ({ ...ui.hud.cost, fr, W })), d = (k) => ((b[k] - a[k]) * 1000 / r.fr).toFixed(3);
  console.log(name, `${W}x${H}`, `frames ${r.fr}`, `hud.update ${(r.sum / r.n).toFixed(4)} ms avg, ${r.max.toFixed(2)} max`, `| per frame, whole page: script ${d('ScriptDuration')} style ${d('RecalcStyleDuration')} layout ${d('LayoutDuration')} ms`, `| DOM writes ${(r.W / r.fr).toFixed(2)}/frame, layouts ${((b.LayoutCount - a.LayoutCount) / r.fr).toFixed(2)}/frame`); await page.close();
}
await browser.close(); process.exit(0);
