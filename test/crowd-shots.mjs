// node test/crowd-shots.mjs <page.html> <outdir|-> <page query> <WxH> <venue:t:shot[:u[:mood]],...> [cost]   Same moment, same camera, every time. With `cost` GPU ms per pass with and without the audience (EXCL=1 for numbers that count).
import { launch, fileUrl } from '../tools/shot.mjs';
const [html, dir, query, size, specs, cost] = process.argv.slice(2), list = specs.split(',').map(s => s.split(':')); let cur = list[0][0];
const { browser, page, logs } = await launch({ size: size.split('x').map(Number), exclusive: !!process.env.EXCL }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-8).join('\n').slice(0, 1500)); browser.close().finally(() => process.exit(2)); }, 170e3); page.setDefaultTimeout(0);
await page.goto(fileUrl(`${html}?v=${cur}&${query}`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)'); console.log('ready', await page.evaluate('JSON.stringify({errs:H.errs.slice(0,3),crowdMs:H.crowdMs,build:C.buildMs|0,people:C.count})'));
const line = (r) => `${r.total} (${Object.entries(r).filter(([k]) => !/total|span/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v}`).join(', ')})`;
for (const [v, t, shot, u = '.5', mood] of list) {
  if (v !== cur) { await page.evaluate(x => swap(x), v); cur = v; }
  await page.evaluate(([t, shot, u, mood]) => { H.mood = mood === undefined ? undefined : +mood; return go(+t, shot, +u); }, [t, shot, u, mood]);
  if (dir !== '-') { const out = `${dir}/${v}-${t}-${shot}${mood ? '-m' + mood : ''}-${size}.jpg`; await page.screenshot({ path: out, type: 'jpeg', quality: 90 }); console.log(out); }
  if (cost) { const a = [], b = []; for (let i = 0; i < 3; i++) { a.push(await page.evaluate('cost(true)')); b.push(await page.evaluate('cost(false)')); } const m = (l) => l.sort((x, y) => x.total - y.total)[1], A = m(a), B = m(b); await page.evaluate('live(true)'); await page.waitForTimeout(1500); const cpu = await page.evaluate('(()=>{const c=[...H.cpu].sort((a,b)=>a-b);live(false);return [c[c.length>>1],c[c.length*.95|0]].map(x=>+x.toFixed(2))})()');
    console.log(`${v} ${t} ${shot}: crowd ${(A.total - B.total).toFixed(2)} ms | with ${line(A)} | without ${line(B)} | cpu p50/p95 ${cpu} | ${JSON.stringify(await page.evaluate('C.stats()'))}`); }
}
const w = [...new Set(logs)].filter(l => !/GPU stall|willReadFrequently|powerPreference|inline 'Fn/.test(l)); if (w.length) console.log(w.slice(0, 6).join('\n').slice(0, 2000)); console.log('errors', await page.evaluate('JSON.stringify(H.errs.slice(0,4))')); clearTimeout(kill); await browser.close(); process.exit(0);
