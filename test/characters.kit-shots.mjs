// node test/characters.kit-shots.mjs <page.html> <out prefix> [--q=query] [--size=3440x1440] [--t=33] [--views=a,b] [--cost] [--exclusive]   Drum kit, amps and microphones on the real stage, one browser, fixed views.
import { launch, fileUrl } from '../tools/shot.mjs';
const [file, prefix, ...rest] = process.argv.slice(2), o = Object.fromEntries(rest.map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.length ? v.join('=') : true]; }));
/** Free cameras in stage metres (deck y 1.2, riser 1.7, drums z -6) and the director's own shots. */
export const VIEWS = {
  kitfront: { cam: [-.9, 2.9, -3.2, 0, 2.25, -5.6], fov: 34 }, kitlow: { cam: [1.3, 2.1, -3.5, 0, 2.3, -5.6], fov: 34 }, kitside: { cam: [1.9, 3.1, -6.6, .1, 2.45, -5.8], fov: 40 }, kittop: { cam: [-1.0, 4.1, -7.3, 0, 2.4, -5.7], fov: 40 }, snare: { cam: [.75, 2.95, -5.35, .1, 2.42, -5.9], fov: 30 },
  amps: { cam: [1.4, 2.5, -4.4, 3.1, 2.1, -6.9], fov: 44 }, amphead: { cam: [2.2, 2.9, -5.6, 2.45, 2.75, -6.8], fov: 26 }, board: { cam: [.95, 1.95, -.4, .55, 1.25, -1.25], fov: 34 }, mic: { cam: [-2.45, 2.9, -1.35, -2.9, 2.75, -2.1], fov: 24 }, stand: { cam: [-3.1, 2.7, -.9, -3.95, 2.45, -2.0], fov: 32 },
  drums_front: { shot: 'drums_front' }, drums_side: { shot: 'drums_side' }, drums_kit: { shot: 'drums_kit' }, two_shot: { shot: 'two_shot' }, master: { shot: 'master' }, lead_low: { shot: 'lead_low' }, behind_lead: { shot: 'behind_lead' }, singer_close: { shot: 'singer_close' }
};
/** Several pages through one browser: --jobs="file|query|prefix|view,view|WxH;..." (a job without a prefix measures instead of taking pictures). */
const jobs = o.jobs ? o.jobs.split(';').map(j => { const [f, q, pre, v, sz] = j.split('|'); return { f, q, pre, v: v ? v.split(',') : Object.keys(VIEWS), size: sz }; }) : [{ f: file, q: o.q || '', pre: o.cost ? '' : prefix, v: o.views ? o.views.split(',') : Object.keys(VIEWS), size: o.size }];
const { browser, page, logs } = await launch({ size: [1720, 720], exclusive: !!o.exclusive }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-8).join('\n').slice(0, 2000)); browser.close().finally(() => process.exit(2)); }, 200e3); page.setDefaultTimeout(0);
for (const j of jobs) {
  const [w, h] = (j.size || '3440x1440').split('x').map(Number); await page.setViewportSize({ width: w, height: h }); await page.goto(fileUrl(`${j.f}?t=${o.t || 33}&${j.q}`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)'); console.log(`== ${j.f.split('/').pop()} ${j.q} ${w}x${h}`, JSON.stringify(await page.evaluate('({errs:H.errs.slice(0,3),s:H.stats?.()})')));
  for (const n of j.v) {
    await page.evaluate(v => H.look(v), VIEWS[n]); const f = await page.evaluate('H.frames'); await page.waitForFunction(`H.frames>${f + (j.pre ? 45 : 20)}`); if (j.pre) { await page.screenshot({ path: `${j.pre}-${n}.png` }); continue; }
    await page.evaluate('H.reset()'); const n0 = await page.evaluate('H.frames'); await page.waitForFunction(`H.frames>${n0 + +(o.n || 120)}`); const { gpu, draws, tris } = await page.evaluate('H.cost()'), { total, span, ...p } = gpu || {}; console.log(n.padEnd(13), 'gpu', total, 'draws', draws, 'tris', tris, 'band cpu', await page.evaluate('H.cpu()'), Object.entries(p).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(', '));
  }
}
const w = [...new Set(logs)].filter(l => !/GPU stall|willReadFrequently|powerPreference|Return statement/.test(l)); console.log(w.slice(0, 8).join('\n').slice(0, 2000), JSON.stringify(await page.evaluate('H.errs.slice(0,4)'))); clearTimeout(kill); await browser.close(); process.exit(0);
