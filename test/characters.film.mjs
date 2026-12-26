// Contact sheets of the real stage: n moments of a running song per scene, many scenes in one browser. Needs test/out/<page>.html (see characters.stage.sh).
// node test/characters.film.mjs <tag> <page> <WxH> <scene,...|all> ["query"]   e.g. node test/characters.film.mjs after characters.stage 1400x900 fret,drums
import { launch, fileUrl } from '../tools/shot.mjs'; import { execFile } from 'node:child_process'; import fs from 'node:fs';
export const SCENES = {
  fret: { t: 49, on: 'lead', off: [1.1, -.35, 1.15, .45, -.55, .3], fov: 30, n: 8, step: .0835 }, riff: { t: 41, on: 'lead', off: [.9, -.25, 1.5, .25, -.55, .2], fov: 34, n: 8, step: .1 }, pick: { t: 41, on: 'lead', off: [-.5, -.5, 1.3, -.05, -.75, .2], fov: 30, n: 8, step: .0668 },
  drums: { t: 41, on: 'drums', off: [1.3, .75, 1.5, 0, -.35, .2], fov: 40, n: 8, step: .0668 }, seat: { t: 28, on: 'drums', off: [-2.2, .1, 1.2, 0, -.55, .1], fov: 40, n: 4, step: .125 }, singer: { t: 42, on: 'singer', off: [.9, -.1, 1.7, 0, -.3, 0], fov: 34, n: 8, step: .25 },
  lead: { t: 42, on: 'lead', off: [.4, -.35, 3.6, 0, -.75, 0], fov: 36, n: 8, step: .125 }, bass: { t: 42, on: 'bass', off: [-.8, -.35, 3.2, 0, -.75, 0], fov: 38, n: 8, step: .125 }, drop: { t: 22.9, cam: [0, 2.3, 4.6, 0, 2, -3], fov: 50, n: 8, step: .2, cols: 2, w: 860 }, wide: { t: 26, cam: [0, 2.3, 4.6, 0, 2, -3], fov: 50, n: 8, step: .25, cols: 2, w: 860 },
  miss: { t: 42, on: 'lead', off: [.4, -.35, 3.6, 0, -.75, 0], fov: 36, n: 8, step: .125, ev: { 1: 'miss' } }, blame: { t: 42, cam: [0, 2.3, 4.6, 0, 2, -3], fov: 50, n: 4, step: .3, cols: 2, w: 860, streak: 60, drop: 1, ev: { 1: 'miss' } }, star: { t: 42, cam: [0, 2.3, 4.6, 0, 2, -3], fov: 50, n: 8, step: .3, cols: 2, w: 860, star: 1, ev: { 1: 'starOn' } }, rest: { t: 49, on: 'singer', off: [.9, -.1, 1.7, 0, -.3, 0], fov: 34, n: 4, step: .4 }
};
const [tag, pg = 'characters.stage', sz = '1400x900', which = 'all', q = 'v=foundry&villain=vane&crowd=0&t=1&pre=1'] = process.argv.slice(2), size = sz.split('x').map(Number), dir = 'test/out/polish/movement', names = which === 'all' ? Object.keys(SCENES) : which.split(','), jobs = [];
fs.mkdirSync(dir + '/f', { recursive: true }); const { browser, page, logs } = await launch({ size }), kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-6).join('\n')); browser.close().finally(() => process.exit(2)); }, 170e3), T0 = Date.now();
await page.goto(fileUrl(`test/out/${pg}.html?${q}`)); await page.waitForFunction('window.H&&(H.ready||H.errs.length)', null, { timeout: 90e3 });
const PY = `import sys
from PIL import Image
out,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ims=[Image.open(f).convert('RGB') for f in sys.argv[4:]]; h=round(w*ims[0].height/ims[0].width)
W=Image.new('RGB',(w*cols,h*((len(ims)+cols-1)//cols)))
for i,im in enumerate(ims): W.paste(im.resize((w,h),Image.LANCZOS),((i%cols)*w,(i//cols)*h))
W.save(out,quality=92)`;
for (const k of names) { const S = SCENES[k], files = []; await page.evaluate(o => H.scene(o), S); for (let i = 0; i < S.n; i++) { if (i) await page.evaluate(([d, e, lose]) => { if (lose) H.lock.streak = 0; H.advance(d, e); if (lose) H.show.streak = 0; }, [S.step, S.ev?.[i] || '', S.drop === i]); await page.waitForFunction('H.frames>=H.settle'); const f = `${dir}/f/${tag}-${k}-${i}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 92 }); files.push(f); } const out = `${dir}/${tag}-${k}.jpg`; jobs.push(new Promise(r => execFile('python', ['-c', PY, out, String(S.cols || Math.min(4, S.n)), String(S.w || 640), ...files], (e) => { if (e) console.log(e.message); for (const f of files) fs.rmSync(f, { force: true }); r(); }))); }
console.log(tag, names.join(), ((Date.now() - T0) / 1000).toFixed(0) + ' s in the browser, errors', JSON.stringify(await page.evaluate('H.errs'))); clearTimeout(kill); await browser.close(); await Promise.all(jobs);
