// node test/materials-perf.mjs   Full-screen cost of single surfaces at 3440x1440 over a plain MeshStandardNodeMaterial, and generation time / memory per tier. Takes the GPU for itself.
import { launch, fileUrl } from '../tools/shot.mjs';
import { execFileSync } from 'node:child_process';
execFileSync(process.execPath, ['tools/build.mjs', '--entry=test/materials.js', '--out=test/out/materials_perf.html'], { stdio: ['ignore', 'ignore', 'inherit'] });
const what = process.argv[2] || 'cost', { browser, page, logs } = await launch({ size: what === 'cost' ? [3440, 1440] : [800, 450], exclusive: true }), kill = setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 112000);
const open = async q => { await page.goto(fileUrl('test/out/materials_perf.html?' + q)); await page.waitForFunction('window.H && (H.ready || H.errs.length)', null, { timeout: 60000 }); return page.evaluate('({e:H.errs.slice(0,1),s:H.stats,ms:Math.round(H.genMs)})'); };
if (what === 'cost') {
  const cam = 'view=wall&cam=0,1.7,1.2,0,1.6,0&noenv', runs = (process.argv[3] || 'std,brick,limestone,concrete,stage,steel_painted,velvet,nitro,skin').split(','); let base = 0;
  for (const tier of (process.argv[4] || 'ultra').split(',')) for (const m of runs) { const r = await open(`${cam}&tier=${tier}&m=${m}`); const v = []; for (let i = 0; i < 12; i++) { await page.waitForTimeout(90); v.push(await page.evaluate('H.gpuMs')); } v.sort((a, b) => a - b); const g = v[6]; if (m === 'std') base = g; console.log(tier.padEnd(7), m.padEnd(14), g.toFixed(2), 'ms', m === 'std' ? '(frame with a plain material)' : '+' + (g - base).toFixed(2), r.e.join('')); }
} else for (const tier of ['ultra', 'high', 'medium', 'low']) {
  const all = 'brick,limestone,concrete,concrete_polished,stage,hardwood,oak,steel_painted,steel_rusted,steel_brushed,tread_plate,chrome,brass,tolex,grille,leather,velvet,canvas,carpet,rubber,plastic,mud,grass,rock,cobble'; const r = await open(`view=balls&cols=9&m=${all}&tier=${tier}`); console.log(tier, JSON.stringify(r));
}
clearTimeout(kill); await browser.close(); process.exit(0);
