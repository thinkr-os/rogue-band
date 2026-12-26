// node test/venues-cost.mjs [venue,venue] [tier] [WxH] [scale]   Real engine, full cast, no highway: GPU ms per pass and main-thread ms per module, section by section.
// Build first: node tools/build.mjs --entry=test/venues-swap.js --out=test/out/venues-swap.html
import { open } from './venues-page.mjs';
const [list = 'foundry,cathedral,coast', tier = 'high', size = '3440x1440', scale = '.5'] = process.argv.slice(2), ids = list.split(','), { page, done, awake } = await open(`v=${ids[0]}&tier=${tier}&scale=${scale}`, size.split('x').map(Number), 600);
const SECT = [['intro', 1], ['verse', 9], ['build', 19], ['drop', 24.3], ['breakdown', 34], ['chorus', 42], ['solo', 50]];
for (const id of ids) {
  if (id !== ids[0]) await page.evaluate((x) => swap(x), id); console.log(`== ${id} ${tier} ${size} x${scale}`, await page.evaluate('JSON.stringify(V.stats)'));
  for (const [name, t] of SECT) {
    await page.evaluate((t) => jump(t), t); const a0 = awake(); await page.waitForTimeout(2400); const cut = awake() - a0 < 2;
    const r = await page.evaluate(() => { const med = (k) => FT.map(x => x[k]).sort((a, b) => a - b)[FT.length >> 1], hi = (k) => FT.slice(5).map(x => x[k]).sort((a, b) => a - b)[Math.floor((FT.length - 6) * .98)]; return { gpu: E.profiler.report(), n: FT.length, cpu: [2, 3, 4, 5, 6].map(k => med(k)), p98: [2, 3, 4, 5, 6].map(k => hi(k)), lights: E.stats.lights, maps: E.stats.shadowMaps, d: E.renderer.info.render.drawCalls, shot: V.director.shot?.id, look: V.lightShow.lookId }; });
    const { total, span, ...p } = r.gpu; console.log(`${name.padEnd(10)} gpu ${total}  cpu venue/atmos/band/crowd/engine ${r.cpu.join(' ')}  p98 ${r.p98.join(' ')}  lights ${r.lights} maps ${r.maps} draws ${r.d} frames ${r.n}${cut ? ' (interrupted)' : ''} ${r.look} ${r.shot}\n           ${Object.entries(p).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
}
await done();
