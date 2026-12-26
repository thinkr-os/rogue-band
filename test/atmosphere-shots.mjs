// node test/atmosphere-shots.mjs [--size=1720x720] [--wait=1500] [--exclusive] [--build] [--eval="js"] name=query name2=query2 ...
// Screenshots land in test/out/atm_<name>.png. One browser for all of them.
import { launch, fileUrl } from '../tools/shot.mjs';
import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2), o = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)]; })), shots = args.filter(a => !a.startsWith('--')).map(a => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)]; });
if (o.build) execFileSync(process.execPath, ['tools/build.mjs', '--entry=test/atmosphere.js', '--out=test/out/atmosphere.html', '--dev'], { stdio: 'inherit' });
const { browser, page, logs } = await launch({ size: (o.size || '1720x720').split('x').map(Number), exclusive: !!o.exclusive });
const kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-10).join('\n').slice(0, 3000)); process.exit(2); }, +(o.timeout || 55000));
const seen = new Set();
for (const [name, query] of shots) {
  logs.length = 0; await page.goto(fileUrl('test/out/atmosphere.html') + '?' + query);
  await page.waitForFunction('window.H && (H.ready || H.errs.length)', null, { timeout: 30000 }).catch(() => { }); await page.waitForTimeout(+(o.wait || 1500));
  const r = await page.evaluate(`({ fps: +(H.fps||0).toFixed(1), gpu: +(H.gpuMs||0).toFixed(2), errs: H.errs })`); const ev = o.eval ? await page.evaluate(o.eval) : undefined;
  await page.screenshot({ path: `test/out/atm_${name}.png` }); console.log(name, JSON.stringify(r).slice(0, 2500), ev === undefined ? '' : JSON.stringify(ev));
  const bad = [...new Set(logs)].filter(l => !/powerPreference|GPU stall|code is unreachable|used in an inline|due to a previous/.test(l) && !seen.has(l.slice(0, 200))); bad.forEach(l => seen.add(l.slice(0, 200))); if (bad.length) console.log(bad.slice(0, 5).map(l => l.slice(0, 900)).join('\n'));
}
if (o.sheet) { // contact sheet of everything just shot
  const cols = +(o.cols || 2), w = 860, fs = await import('node:fs'); const img = shots.map(([n]) => `<figure><img src="data:image/png;base64,${fs.readFileSync(`test/out/atm_${n}.png`).toString('base64')}"><figcaption>${n}</figcaption></figure>`).join('');
  await page.setViewportSize({ width: w * cols, height: 200 }); await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:6px;top:4px;color:#fff;font:14px monospace;text-shadow:0 0 3px #000}</style>${img}`); await page.screenshot({ path: `test/out/${o.sheet}.png`, fullPage: true });
}
clearTimeout(kill); await browser.close();
