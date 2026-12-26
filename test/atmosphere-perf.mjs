// GPU cost per component on the real engine. node test/atmosphere-perf.mjs [--size=1720x720] [--exclusive] [--scale=1] "query" ["query2" ...]
import { launch, fileUrl } from '../tools/shot.mjs';
const args = process.argv.slice(2), o = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; })), qs = args.filter(a => !a.startsWith('--'));
const { browser, page, logs } = await launch({ size: (o.size || '1720x720').split('x').map(Number), exclusive: !!o.exclusive }); const kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-4)); process.exit(2); }, 57000);
for (const q of qs.length ? qs : ['hours=17']) {
  await page.goto(fileUrl('test/out/atmosphere.html') + `?${q}&scale=${o.scale || 1}`); await page.waitForFunction('window.H && (H.ready || H.errs.length)', null, { timeout: 30000 });
  const r = await page.evaluate(`(async () => {
    const med = a => { const b = [...a].sort((x, y) => x - y); return +(b[b.length >> 1] || 0).toFixed(3); }, wait = ms => new Promise(f => setTimeout(f, ms)), P = H.engine.profiler, out = {}; P.detail = true; const ms = ${+(o.ms || 700)};
    const run = async (name, set, reset) => { set(); await wait(250); for (const k in P.passes) delete P.passes[k]; H.passes = []; await wait(ms); const rep = P.report(); out[name] = { offscreen: med(H.passes), gbuffer: rep['g-buffer'] ?? rep.forward, transparent: rep.transparent, shadows: rep['shadows + grid'] ?? rep.shadows, total: rep.total }; reset(); };
    const parts = { nothing: [], grass: A.grass && [A.grass.group], ocean: A.ocean && [A.ocean.mesh], dome: [A.dome, A.stars], land: [L.group, ...A.parts.filter(p => p.constructor.name === 'Plants').map(p => p.group)], particles: [A.rain?.group, A.snowfall?.mesh, A.dust?.mesh, A.mist?.mesh, A.leaves?.mesh].filter(Boolean) };
    for (const [k, list] of Object.entries(parts)) if (list) { const par = list.map(o => o.parent); await run('without ' + k, () => list.forEach(o => o.removeFromParent()), () => list.forEach((o, i) => par[i].add(o))); }
    if (${!!o.passes}) { // sky passes one by one: skip each and see what the rest cost
      const noop = () => {}, skip = async (n, ob, k) => { const f = ob[k]; await run('skip ' + n, () => { ob[k] = noop; }, () => { delete ob[k]; if (ob[k] !== f) ob[k] = f; }); };
      await skip('clouds', A.clouds, 'update'); await skip('env', A.env, 'update'); await skip('sky lut', A.sky, 'update'); if (A.ocean) await skip('ocean sim', A.ocean, 'update');
    }
    return { size: [H.engine.stats.width, H.engine.stats.height], cpuAtm: med(H.cpu), cpuAll: +H.engine.stats.cpuMs.toFixed(2), fps: +H.fps.toFixed(0), grassVerts: A.grass?.stats, out, passes: P.report() };
  })()`);
  console.log('\n== ' + q, r.size.join('x'), 'cpu atm', r.cpuAtm, 'cpu frame', r.cpuAll, 'fps', r.fps, 'grass verts', JSON.stringify(r.grassVerts)); console.table(r.out); console.log(JSON.stringify(r.passes));
}
clearTimeout(kill); await browser.close();
