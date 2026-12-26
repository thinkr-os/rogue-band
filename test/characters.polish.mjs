// Before/after pictures of the shared character work, one browser for all.  node test/characters.polish.mjs <outdir> <set> [--size=WxH]
// sets: bench (all seven in the bind pose), hands (posed hands close up), stage (real engine), low (stage on low and webgl)
import { launch, fileUrl } from '../tools/shot.mjs'; import fs from 'node:fs';
const [dir, set = 'bench', ...rest] = process.argv.slice(2), o = Object.fromEntries(rest.map(a => a.replace(/^--/, '').split('='))); fs.mkdirSync(dir, { recursive: true });
const V = o.page ? o.page + '.' : '', SC = `test/out/${V}characters.sculpt.html?gi=none&`, SH = `test/out/${V}characters.sheet.html?gi=none&tier=high&`, ST = `test/out/${V}characters.stage.html?`, ALL = ['vane', 'gorehorn', 'static', 'stitch', 'hollow', 'boiler', 'vesper'];
const SETS = {
  bench: [['all', SC + 'who=' + ALL.join() + '&yaws=20&gap=1.05&cam=0,2.2,5.6,0,2.1,-2&fov=28&tier=high&detail=1.12', [2600, 860]]],
  bodies: ALL.map(w => ['body-' + w, SC + `who=${w}&yaws=25,160&gap=1.1&key=700&cam=0,2.3,2.2,0,2.2,-2&fov=32&tier=high&detail=1.12`, [1300, 1000]]),
  bind: ALL.map(w => ['bind-' + w, SC + `who=${w}&yaws=0&key=700&cam=.75,2.45,-1.0,.55,2.05,-2&fov=26&tier=high&detail=1.12`, [900, 700]]),
  hands: ALL.flatMap(w => [['hand-' + w, SH + `who=${w}&n=1&t0=33&beats=0&hand=L`, [900, 700]], ['pick-' + w, SH + `who=${w}&n=1&t0=33&beats=0&hand=R`, [900, 700]]]),
  knee: [["knee", ST + "v=foundry&t=33", [3440, 1440]], ["knee2", ST + "v=foundry&t=41", [3440, 1440]], ["knee3", ST + "v=foundry&t=57.3", [3440, 1440]]],
  poses: [['elbows', SH + 'who=vane,gorehorn&n=6&t0=33&beats=4&key=900', [2400, 1000]]],
  stage: [['wide', ST + 'v=foundry&t=33', [3440, 1440]], ['lead', ST + 'v=foundry&t=33&on=lead&off=.5,-.1,1.7,0,-.45,0&fov=40', [3440, 1440]], ['lead-mac', ST + 'v=foundry&t=33&on=lead&off=.5,-.1,1.7,0,-.45,0&fov=40', [1512, 982]], ['bass', ST + 'v=foundry&t=33&on=bass&off=-.4,-.1,1.6,0,-.4,0&fov=40', [3440, 1440]], ['singer', ST + 'v=foundry&t=33&on=singer&off=.4,0,1.3,0,-.25,0&fov=38', [3440, 1440]]],
  low: [['low', ST + 'v=foundry&t=33&tier=low&webgl&on=lead&off=.5,-.1,1.9,0,-.45,0&fov=40', [1512, 982]], ['medium', ST + 'v=foundry&t=33&tier=medium&on=lead&off=.5,-.1,1.9,0,-.45,0&fov=40', [1512, 982]]]
};
const jobs = SETS[set].filter(j => !o.only || o.only.split(',').some(k => j[0].includes(k))), { browser, page, logs } = await launch({ size: jobs[0][2] });
try {
  for (const [name, url, size] of jobs) {
    await page.setViewportSize({ width: size[0], height: size[1] }); await page.goto(fileUrl(url)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)', null, { timeout: 60000 }); await page.waitForTimeout(700);
    await page.screenshot({ path: `${dir}/${name}.png` }); const e = await page.evaluate('({e:H.errs,i:H.info,s:H.stat?JSON.parse(H.stat()):0})'); console.log(name, e.e.length ? JSON.stringify(e.e).slice(0, 900) : 'ok', 'info' in o ? JSON.stringify(e.s ? { gpu: e.s.gpu, tris: e.s.tris, draws: e.s.draws, info: e.s.info } : e.i).slice(0, 1800) : '');
  }
} finally { await browser.close(); }
