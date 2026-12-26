// node test/materials-shots.mjs <montage.png> <cols> <tileWidth> <size> "<query>" "<query>" ...   One build, one browser, a contact sheet of gallery views. --nobuild --page=
import { launch, fileUrl } from '../tools/shot.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const flags = process.argv.filter(a => a.startsWith('--')), [out, cols, tw, size, ...qs] = process.argv.slice(2).filter(a => !a.startsWith('--')), page = flags.find(f => f.startsWith('--page='))?.slice(7) || 'materials';
if (!flags.includes('--nobuild')) execFileSync(process.execPath, ['tools/build.mjs', `--entry=test/${page}.js`, `--out=test/out/${page}.html`, '--dev'], { stdio: ['ignore', 'ignore', 'inherit'] });
const [w, h] = size.split('x').map(Number), { browser, page: P, logs } = await launch({ size: [w, h], exclusive: flags.includes('--exclusive') }), shots = [], kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-6).join('\n').slice(0, 1500)); process.exit(2); }, 115000);
for (const q of qs) {
  logs.length = 0; await P.setViewportSize({ width: w, height: h }); await P.goto(fileUrl(`test/out/${page}.html?${q}`));
  try { await P.waitForFunction('window.H && (H.ready || H.errs.length)', null, { timeout: 40000 }); const f = await P.evaluate('H.frames'); await P.waitForFunction(`H.errs.length || H.frames > ${f + 20}`, null, { timeout: 20000 }); await P.waitForTimeout(600); } catch (e) { console.log('SLOW', q); }
  const r = await P.evaluate('({errs:H.errs.slice(0,2),s:H.stats,ms:Math.round(H.genMs),gpu:H.gpuMs,fps:H.fps,x:H.extra})'), bad = [...new Set(logs)].filter(l => !/GPU stall|willReadFrequently|powerPreference|ReadPixels/.test(l)); shots.push((await P.screenshot({ type: 'png' })).toString('base64'));
  console.log(q.slice(0, 90), '|', r.errs.join(' ').slice(0, 600), r.s ? `${r.s.tier} sets ${r.s.sets} var ${r.s.variants} ${r.s.megabytes}MB gen ${r.s.generateMs} load ${r.ms}` : '', 'gpu', JSON.stringify(r.gpu), r.x ? JSON.stringify(r.x) : '', bad.slice(0, 3).join('\n').slice(0, 900));
}
const th = Math.round(tw * h / w), rows = Math.ceil(qs.length / cols); await P.setViewportSize({ width: cols * tw + (cols - 1) * 4, height: rows * th + (rows - 1) * 4 });
await P.setContent(`<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(${cols},${tw}px);gap:4px">${shots.map(x => `<img style="width:${tw}px;height:${th}px;display:block" src="data:image/png;base64,${x}">`).join('')}`); await P.waitForTimeout(150);
fs.writeFileSync('test/out/' + out, await P.screenshot({ type: 'png' })); clearTimeout(kill); await browser.close(); process.exit(0);
