// node test/venues-shots.mjs <page query> <outprefix> <size> <spec;spec;...>  spec = t:shot[:u][:mode]   One browser, many frames.
import { launch, fileUrl } from '../tools/shot.mjs';
const [query, prefix, size, specs, page0 = 'test/out/venues.html'] = process.argv.slice(2), { browser, page, logs } = await launch({ size: size.split('x').map(Number), args: ['--use-fake-device-for-media-stream'] }), t0 = Date.now(); const kill = setTimeout(() => { console.log('TIMEOUT', logs.slice(-12).join('\n').slice(0, 3000)); browser.close().finally(() => process.exit(2)); }, 110000);
const list = specs.split(';').map(s => s.split(':'));
try {
  await page.goto(fileUrl(`${page0}?${query}&t=${list[0][0]}`)); await page.waitForFunction('window.H && (H.ready || H.errs.length)', null, { timeout: 60000 }); console.log('ready', Date.now() - t0, JSON.stringify(await page.evaluate('({errs:H.errs.slice(0,3),stats:window.V&&V.stats})')).slice(0, 2500));
  let last = list[0][0]; for (const [t, shot, u, mode] of list) { await page.evaluate(([t, shot, u, mode, same]) => { if (!same || mode) T.go(+t, mode || undefined); if (shot && shot !== '-') T.pin(shot, +(u || .5)); }, [t, shot, u, mode, t === last]); last = t; const f = await page.evaluate('H.frames'); await page.waitForFunction(`H.frames > ${f + 24}`, null, { timeout: 30000 }).catch(() => console.log('slow')); const out = `${prefix}-${t}-${shot}.jpg`; await page.screenshot({ path: out, type: 'jpeg', quality: 88 }); }
  console.log(JSON.stringify(await page.evaluate('({gpu:H.gpuMs,fps:H.fps,info:H.info,errs:H.errs})')));
} catch (e) { console.log('ERR', e.message); }
const u = [...new Set(logs)].filter(l => !/GPU stall|willReadFrequently|powerPreference/.test(l)); console.log(u.slice(0, 14).join('\n').slice(0, 5000)); clearTimeout(kill); await browser.close(); process.exit(0);
