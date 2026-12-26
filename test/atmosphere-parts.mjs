// node test/atmosphere-parts.mjs <html> [tier[+webgl]] [WxH] [t:shot,...] [hours:weather]   what each part of the real coast stage costs on the card: hide it, look what is left. ms saved per pass, medians.
import { launch, fileUrl } from '../tools/shot.mjs';
const [html, t0 = 'high', size = '3440x1440', shots = '42:cst_wide', sky = '17.6:clear'] = process.argv.slice(2), [tier, gl] = t0.split('+'), [hours, wx] = sky.split(':');
const { browser, page, logs } = await launch({ size: size.split('x').map(Number), args: ['--mute-audio'] }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-6)); browser.close().finally(() => process.exit(2)); }, 150000); page.setDefaultTimeout(0);
await page.goto(fileUrl(`${html}?v=coast&tier=${tier}${gl ? '&webgl' : ''}&scale=.6`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)');
await page.evaluate(([h, w]) => { A.autopilot = false; A.setTime(+h); A.setWeather(w, { transition: 0 }); A.hard = true; }, [hours, wx]);
for (const s of shots.split(',')) {
  const [t, shot] = s.split(':'); await page.evaluate((t) => jump(+t), t); await page.waitForTimeout(150); await page.evaluate((s) => { V.director.pin(s); }, shot);
  const rows = await page.evaluate(async () => {
    const wait = ms => new Promise(f => setTimeout(f, ms)), med = a => { const b = [...a].sort((x, y) => x - y); return b[b.length * .35 | 0] || 0; }, P = E.profiler, groups = {}, root = V.active?.group || E.scene.children.find(o => o.isGroup) || E.scene;
    const run = async () => { await wait(200); P.passes = {}; P.samples.length = 0; await wait(650); const r = Object.fromEntries(Object.entries(P.passes).map(([k, a]) => [k, med(a)])); r.total = med(P.samples); return r; };
    E.scene.traverse(o => { if (!o.isMesh || !o.visible) return; let n = o.name.split(/[:#]/)[0] || o.parent?.name || '?'; for (let p = o.parent; p; p = p.parent) { if (/band|crowd|Headland|Grass|Rain|Plants|Flags|inflatable|wheel/i.test(p.name)) { n = p.name; break; } } (groups[n] ||= []).push(o); });
    const full = await run(), out = []; for (const [n, list] of Object.entries(groups)) { const par = list.map(o => o.layers.mask); list.forEach(o => { o.layers.mask = 0; }); E.bundles?.flush?.(); const r = await run(); list.forEach((o, i) => { o.layers.mask = par[i]; }); E.bundles?.flush?.(); out.push([n, list.length, list.reduce((a, o) => a + (o.geometry.index?.count || 0) / 3 * (o.count ?? o.geometry.instanceCount ?? 1), 0) | 0, full.total - r.total, ...['g-buffer', 'forward', 'shadows + grid', 'transparent'].map(k => (full[k] || 0) - (r[k] || 0))]); }
    const again = await run(); return { full, again, out: out.sort((a, b) => b[3] - a[3]) };
  });
  console.log(`== ${t0} ${size} ${s} ${sky}`, JSON.stringify(Object.fromEntries(Object.entries(rows.full).map(([k, v]) => [k, +v.toFixed(2)]))), 'again', rows.again.total.toFixed(2)); for (const r of rows.out.slice(0, 22)) console.log(String(r[0]).padEnd(24), String(r[1]).padStart(3), String(r[2]).padStart(8), r.slice(3).map(x => (Number.isFinite(x) ? x : 0).toFixed(2).padStart(6)).join(' '));
}
console.log(JSON.stringify(await page.evaluate('H.errs.slice(0,2)'))); clearTimeout(kill); await browser.close();
