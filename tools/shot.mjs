// Headless real-GPU Chrome driver. Usage:
//   node tools/shot.mjs <file.html[?query#hash]> [--size=1720x720] [--wait=3000] [--out=path.png] [--eval="js"] [--until="js expr"] [--timeout=45000] [--exclusive]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
// Machine-wide limit so parallel agents cannot flood the user's GPU. Each slot is a pid file; dead owners are reclaimed.
const SLOTS = 4, dir = path.join(os.tmpdir(), 'gv-browser-slots'); fs.mkdirSync(dir, { recursive: true });
const held = [];
const tryTake = (i) => { const f = path.join(dir, 's' + i); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); held.push(f); return true; } catch { try { const pid = +fs.readFileSync(f, 'utf8'); let alive = true; try { process.kill(pid, 0); } catch (e) { alive = e.code === 'EPERM'; } if (!alive && pid) { fs.unlinkSync(f); } } catch { } return false; } };
const release = () => { for (const f of held.splice(0)) try { fs.unlinkSync(f); } catch { } };
process.on('exit', release); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
/** The player's own game window is open (it runs in its own Chrome profile, whose lock file exists only while it runs). Then one test browser at a time, at idle priority. */
const playing = () => fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'RogueBand', 'chrome', 'lockfile'));
async function takeSlots(exclusive) {
  try { os.setPriority(0, playing() ? 19 : 10); } catch { } // browsers inherit it
  if (exclusive && playing()) console.log('(the player is playing right now: timings from this run are not trustworthy, repeat them later)');
  const want = exclusive ? [...Array(SLOTS + 1).keys()] : null, t0 = Date.now();
  if (process.env.RB_FIRST && !exclusive) while (!tryTake(SLOTS)) await new Promise(r => setTimeout(r, 300)); // the integrator let this run go first: one place of its own beside the queue
  else if (exclusive) { for (const i of want) while (!tryTake(i)) await new Promise(r => setTimeout(r, 150)); }
  else for (; ;) { let ok = false; for (let i = (playing() ? Date.now() - t0 > 240e3 ? 2 : 1 : SLOTS) - 1; i >= 0 && !ok; i--) ok = tryTake(i); if (ok) break; await new Promise(r => setTimeout(r, 200 + Math.random() * 200)); }
  if (Date.now() - t0 > 3000) console.log(`(waited ${((Date.now() - t0) / 1000).toFixed(0)}s for a browser slot)`);
}
export async function launch({ size = [1720, 720], args = [], headless = true, exclusive = false } = {}) {
  await takeSlots(exclusive);
  const browser = await chromium.launch({
    channel: 'chrome', headless,
    args: ['--enable-unsafe-webgpu', '--enable-features=WebGPUDeveloperFeatures', '--ignore-gpu-blocklist', '--force-high-performance-gpu',
      '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--use-fake-device-for-media-stream', ...(process.env.RB_ARGS?.split(' ').filter(Boolean) || []), ...args] // a test never opens the real camera or microphone; RB_ARGS=--mute-audio for a quiet run
  });
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', e => logs.push(`[pageerror] ${e.stack || e.message}`));
  browser.on('disconnected', release);
  return { browser, ctx, page, logs };
}
export const fileUrl = (p) => { const m = p.match(/^([^?#]*)(.*)$/); return pathToFileURL(path.resolve(m[1])).href + m[2]; };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, ...rest] = process.argv.slice(2);
  const o = Object.fromEntries(rest.map(a => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)]; }));
  const size = (o.size || '1720x720').split('x').map(Number);
  const { browser, page, logs } = await launch({ size, exclusive: !!o.exclusive });
  const kill = setTimeout(() => { console.log('TIMEOUT'); console.log(logs.slice(-40).join('\n')); browser.close().finally(() => process.exit(2)); }, Number(o.timeout || 45000));
  try {
    await page.goto(fileUrl(file));
    if (o.until) await page.waitForFunction(o.until, null, { timeout: Number(o.timeout || 45000) - 3000 });
    await page.waitForTimeout(Number(o.wait || 3000));
    if (o.eval) console.log('EVAL', JSON.stringify(await page.evaluate(o.eval), null, 1));
    if (o.out) { await page.screenshot({ path: o.out }); console.log('shot', o.out); }
  } catch (e) { console.log('ERR', e.message); }
  const uniq = [...new Set(logs)];
  console.log(uniq.slice(0, 60).join('\n'));
  clearTimeout(kill); await browser.close();
}
