// node test/venues-loose.mjs [venues] [tier] [WxH]   venue+fix = with the trial cloud fix, see venues-swap.js.   Real engine: what is drawn outside the replayed bundles, how often bundles are recorded again, and what each loose object costs the main thread. Build venues-swap.html first.
import { open } from './venues-page.mjs';
const [list = 'coast,cathedral', tier = 'high', size = '3440x1440'] = process.argv.slice(2), ids = list.split(','), { page, done } = await open(`v=${ids[0]}&tier=${tier}&scale=.5`, size.split('x').map(Number), 600);
await page.evaluate(() => {
  const b = E.bundles, plain = b.plain, r = E.renderer, draw = r._renderObjects; window.L = { on: false, frames: 0, loose: {}, solid: 0, records: 0, replayed: 0, n: 0 };
  b.plain = (items, ...a) => { const t = performance.now(); plain(items, ...a); if (L.on && b.on && items.length === 1) { const o = items[0].object; let p = o, path = o.name || o.type; while ((p = p.parent) && p.parent) path = (p.name || p.type) + '/' + path; const e = L.loose[path] ||= [0, 0]; e[0]++; e[1] += performance.now() - t; } };
  r._renderObjects = (items, ...a) => { const t = performance.now(), on = b.on; draw(items, ...a); if (L.on && on) { L.solid += performance.now() - t; L.n += items.length; } };
  window.sets = () => { // per draw set: how many draws it holds, and for those that keep falling out, what about them changed
    const out = []; for (const [cam, m] of b.sets) for (const [ctx, q] of m) for (const [half, S] of Object.entries(q)) {
      const all = [...S.map.values()], bad = all.filter(e => e.churn > 0 || !e.recorded), why = {}; if (!bad.length) continue;
      for (const e of bad) { let k = e.churn ? 'churn' + Math.min(e.churn, 4) : 'never recorded'; if (e.ro) { const g = e.ro.getBindings(); if (e.ro.pipeline !== e.pipeline) k += ' pipeline'; const p = e.ro.getDrawParameters(); if (!p || p.instanceCount !== e.instances || p.vertexCount !== e.count || p.firstVertex !== e.first) k += ` draw ${e.instances}x${e.count}->${p && p.instanceCount + 'x' + p.vertexCount}`; g.forEach((x, i) => { if (r.backend.get(x).group !== e.groups[i]) k += ` group:${x.name}(${x.bindings.filter(y => y.isSampledTexture).map(y => y.texture?.name || y.name).join('+')})`; }); } (why[k] ||= []).push(e.object.name || e.object.type); }
      out.push(`${cam.name || cam.type}#${cam.id} ctx${ctx.id} ${half}: recorded ${S.recorded} of ${all.length} at tick ${S.at}/${S.tick}; ` + Object.entries(why).sort((x, y) => y[1].length - x[1].length).slice(0, 5).map(([k, l]) => `${l.length} ${k} [${[...new Set(l)].slice(0, 5).join(', ')}]`).join('; '));
    } return out.slice(0, 40).join('\n   '); };
  const render = E.render.bind(E); E.render = (s) => { render(s); if (L.on) { L.frames++; L.records += b.records; L.replayed += b.replayed; } };
});
for (const id of ids) {
  await page.evaluate(([x, f]) => { window.CLOUDFIX = f; return swap(x); }, [id.split('+')[0], id.endsWith('+fix')]);
  for (const [name, t] of [['verse', 9], ['drop', 24.3], ['chorus', 42]]) {
    await page.evaluate((t) => { jump(t); }, t); await page.waitForTimeout(600); await page.evaluate(() => Object.assign(L, { on: true, frames: 0, loose: {}, solid: 0, records: 0, replayed: 0, n: 0 })); await page.waitForTimeout(3000);
    const l = await page.evaluate(() => { L.on = false; return L; }), f = l.frames || 1, per = (x) => (x / f).toFixed(2); console.log(`${id} ${name}: frames ${l.frames}, bundled passes ${per(l.solid)} ms and ${per(l.n)} objects a frame, replayed ${per(l.replayed)}, recorded again ${per(l.records)}`);
    for (const [k, [n, ms]] of Object.entries(l.loose).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14)) console.log(`   ${per(ms)} ms  ${per(n)} x  ${k}`);
  }
  console.log('sets\n   ' + await page.evaluate('sets()'));
}
await done();
