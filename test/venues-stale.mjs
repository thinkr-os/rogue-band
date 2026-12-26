// node test/venues-stale.mjs [from] [to] [tier] [&hazefix]   Real engine: swaps venues and names every draw that still uses a texture or buffer the old venue has destroyed. Build venues-swap.html first.
import { open } from './venues-page.mjs';
const [from = 'coast', to = 'cathedral', tier = 'high', extra = ''] = process.argv.slice(2), { page, done } = await open(`v=${from}&tier=${tier}&scale=.5${extra}`, [1290, 540], 240, () => {
  const dead = new WeakSet(), viewOf = new WeakMap(), uses = new WeakMap(), inBundle = new WeakMap(); window.STALE = {};
  const wrap = (c, k, f) => { const o = c.prototype[k]; c.prototype[k] = function (...a) { return f.call(this, o, ...a); }; };
  wrap(GPUTexture, 'destroy', function (o) { dead.add(this); return o.call(this); }); wrap(GPUBuffer, 'destroy', function (o) { dead.add(this); return o.call(this); });
  wrap(GPUTexture, 'createView', function (o, ...a) { const v = o.apply(this, a); viewOf.set(v, this); return v; });
  wrap(GPUDevice, 'createBindGroup', function (o, d) { const g = o.call(this, d); uses.set(g, [d.label, d.entries.map(e => viewOf.get(e.resource) || (e.resource instanceof GPUTexture ? e.resource : e.resource?.buffer)).filter(Boolean)]); return g; });
  const test = (g, how) => { const u = g && uses.get(g); if (!u) return; for (const t of u[1]) if (dead.has(t)) { const k = `${how} | group ${u[0]} | ${t.label}`; if (!STALE[k]) STALE[k] = { n: 0, stack: new Error().stack.split('\n').slice(3, 16).map(s => s.trim().replace(/\(?file:.*?:(\d+:\d+)\)?/, '$1')).join(' < '), pass: window.PASS }; STALE[k].n++; } };
  for (const [c, n] of [[GPURenderPassEncoder, 'render'], [GPUComputePassEncoder, 'compute']]) wrap(c, 'setBindGroup', function (o, i, g, ...a) { test(g, n + ' ' + this.label); return o.call(this, i, g, ...a); });
  wrap(GPURenderBundleEncoder, 'setBindGroup', function (o, i, g, ...a) { (this.gs ||= []).push(g); return o.call(this, i, g, ...a); }); wrap(GPURenderBundleEncoder, 'finish', function (o, ...a) { const b = o.apply(this, a); inBundle.set(b, this.gs || []); return b; });
  wrap(GPURenderPassEncoder, 'executeBundles', function (o, l) { for (const b of l) for (const g of inBundle.get(b) || []) test(g, 'bundle in ' + this.label); return o.call(this, l); });
});
await page.waitForTimeout(1500);
await page.evaluate(() => { const r = E.renderer, d = r._renderObjectDirect.bind(r); r._renderObjectDirect = (o, m, s, ...a) => { window.PASS = `${o.name || o.type} / ${m.name || m.type} / scene ${s.name}`; return d(o, m, s, ...a); }; });
console.log(await page.evaluate((x) => swap(x), to)); await page.waitForTimeout(2000); console.log('during and after the swap:', JSON.stringify(await page.evaluate('STALE'), null, 1)); await done();
