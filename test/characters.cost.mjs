// What the band costs, old page against new, same frozen moment, alternating.  node test/characters.cost.mjs <old.html> <new.html> [--tier=high] [--webgl] [--size=3440x1440] [--view=wide|close] [--rounds=2]   (takes the whole card)
import { launch, fileUrl } from '../tools/shot.mjs';
const [A, B, ...rest] = process.argv.slice(2), o = Object.fromEntries(rest.map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; })), size = (o.size || '3440x1440').split('x').map(Number), tier = o.tier || 'high';
const Q = `?v=foundry&t=33&crowd=0&scale=${o.scale || 1}&frames=60&tier=${tier}${o.webgl ? '&webgl' : ''}${o.view === 'close' ? '&on=lead&off=.5,-.1,1.9,0,-.45,0&fov=40' : ''}`, med = (a) => a.sort((x, y) => x - y)[a.length >> 1], R = { old: [], new: [] };
const { browser, page } = await launch({ size, exclusive: true });
try {
  for (let r = 0; r < +(o.rounds || 2); r++) for (const [n, f] of r & 1 ? [['new', B], ['old', A]] : [['old', A], ['new', B]]) {
    await page.goto(fileUrl(f + Q)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)', null, { timeout: 40000 }); const s = await page.evaluate(async () => { const g = [], c = []; H.cpu = { band: 0, crowd: 0, n: 0 }; for (let i = 0; i < 150; i++) { await new Promise(requestAnimationFrame); if (H.engine.stats.gpuMs) g.push(H.engine.stats.gpuMs); c.push(H.engine.stats.cpuMs); } const j = JSON.parse(H.stat()); return { errs: H.errs, g, c, band: j.cpu.band, build: j.info.band, compile: j.info.compile, scale: j.scale, prof: j.prof }; });
    if (s.errs.length) console.log(n, 'ERR', JSON.stringify(s.errs).slice(0, 400)); R[n].push({ gpu: med(s.g), cpu: med(s.c), band: s.band, build: s.build, compile: s.compile, scale: s.scale }); if (o.prof) console.log(n, JSON.stringify(s.prof));
  }
} finally { await browser.close(); }
for (const n in R) console.log(n.padEnd(4), tier + (o.webgl ? '&webgl' : ''), o.view || 'wide', size.join('x'), Object.keys(R[n][0]).map(k => k + ' ' + R[n].map(r => r[k]?.toFixed?.(3)).join('/')).join('  '));
