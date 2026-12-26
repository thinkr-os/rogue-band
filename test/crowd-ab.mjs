// node test/crowd-ab.mjs <before.html> <after.html> <page query> <WxH> <t:shot,...>   GPU ms of the audience (with minus without it) and its main-thread ms, old and new page in one browser. EXCL=1 waits for the whole card.
import { launch, fileUrl } from '../tools/shot.mjs';
const [A, B, query, size, specs, venue = 'foundry'] = process.argv.slice(2), { browser, page, logs } = await launch({ size: size.split('x').map(Number), exclusive: !!process.env.EXCL }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-6).join('\n').slice(0, 1200)); browser.close().finally(() => process.exit(2)); }, 150e3); page.setDefaultTimeout(0);
const med = (l) => [...l].sort((x, y) => x - y)[l.length >> 1];
for (const [name, html] of [['before', A], ['after', B]]) {
  await page.goto(fileUrl(`${html}?v=${venue}&${query}`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)');
  for (const s of specs.split(',')) { const [t, shot] = s.split(':'); await page.evaluate(([t, shot]) => go(+t, shot), [t, shot]); const on = [], off = []; for (let i = 0; i < 4; i++) { on.push(await page.evaluate('cost(true,36)')); off.push(await page.evaluate('cost(false,36)')); }
    const keys = [...new Set(on.flatMap(Object.keys))].filter(k => !/total|span/.test(k)), d = keys.map(k => [k, med(on.map(r => r[k] || 0)) - med(off.map(r => r[k] || 0))]).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
    console.log(`${name.padEnd(6)} ${s.padEnd(16)} frame ${med(on.map(r => r.total)).toFixed(2)}  audience ${med(on.map((r, i) => r.total - off[i].total)).toFixed(2)} (${d})`);
    await page.evaluate('live(true)'); await page.waitForTimeout(1200); const cpu = await page.evaluate('(()=>{const c=[...H.cpu].sort((a,b)=>a-b);live(false);return [c[c.length>>1],c[c.length*.95|0]].map(x=>x.toFixed(2)).join("/")})()'), st = await page.evaluate('C.stats()'), dr = await page.evaluate('E.renderer.info.render.drawCalls');
    console.log(`       cpu ${cpu}  tris ${(st.tris / 1e3) | 0}k draws ${st.draws} levels ${st.levels} shadow ${(st.shadowTris / 1e3) | 0}k x${st.shadowDraws} all draws ${dr} errs ${await page.evaluate('H.errs.length')}`); }
}
clearTimeout(kill); await browser.close(); process.exit(0);
