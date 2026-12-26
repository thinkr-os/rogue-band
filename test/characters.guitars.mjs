// Pictures of the instruments, all from one browser, pages side by side.
// node test/characters.guitars.mjs <out dir> [--nobuild] [--stage] [name=query@WxH ...]
import { launch, fileUrl } from '../tools/shot.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const [dir, ...rest] = process.argv.slice(2), stage = rest.includes('--stage'), page = stage ? 'characters.stage' : 'characters.guitars', html = rest.find(a => a.startsWith('--html='))?.slice(7) || `test/out/${page}.html`, out = `test/out/polish/guitars/${dir}`; fs.mkdirSync(out, { recursive: true });
if (!rest.includes('--nobuild') && !rest.some(a => a.startsWith('--html='))) execFileSync(process.execPath, ['tools/build.mjs', `--entry=test/${page}.js`, `--out=test/out/${page}.html`, '--dev'], { stdio: ['ignore', 'ignore', 'inherit'] });
const close = (id, extra = '') => [id, `ids=${id}&cols=1&t=1&cam=0,2.6,-.1,0,2.6,-1&fov=48${extra}`, 1720, 900];
let jobs = rest.filter(a => !a.startsWith('--')).map(a => { const [, n, q, w, h] = a.match(/^([^=]+)=(.*)@(\d+)x(\d+)$/); return [n, q, +w, +h]; });
if (!jobs.length) jobs = [['all', 't=1', 3440, 1440], close('villain'), close('coffin'), close('gravedigger')];
const { browser, ctx } = await launch({ size: [1720, 900] }); let bad = 0;
const shot = async ([name, q, width, height]) => {
  const p = await ctx.newPage(), logs = []; p.on('pageerror', e => logs.push(e.message)); p.on('console', m => m.type() === 'error' && logs.push(m.text())); await p.setViewportSize({ width, height });
  if (/webgl/.test(q)) await p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined })); // the engine falls back to WebGL2 by itself, as on a machine without WebGPU
  try { await p.goto(fileUrl(`${html}?${q}`)); await p.waitForFunction('window.H&&(H.ready||H.errs.length)', null, { timeout: 50000 }); await p.waitForTimeout(1200); console.log(name, await p.evaluate('H.engine?H.engine.backend+" "+H.engine.tier:""'), await p.evaluate('H.stat?H.stat():JSON.stringify({e:H.errs,i:H.info})')); await p.screenshot({ path: `${out}/${name}.png` }); } catch (e) { bad++; console.log(name, 'FAILED', e.message); }
  if (logs.length) { bad++; console.log(name, [...new Set(logs)].slice(0, 6).join('\n')); } await p.close();
};
const at = stage ? 2 : 4; await Promise.all([...Array(at)].map(async () => { while (jobs.length) await shot(jobs.shift()); })); await browser.close(); process.exit(bad ? 1 : 0);
