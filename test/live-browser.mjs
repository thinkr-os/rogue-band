// Like tools/shot.mjs launch(), but able to drop Playwright's default --mute-audio: with it Chrome also mutes what tab capture records.
// Sound can never reach the user's speakers: --disable-audio-output swaps every output device for a silent one.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const SLOTS = 4, dir = path.join(os.tmpdir(), 'gv-browser-slots'); fs.mkdirSync(dir, { recursive: true });
let slot = null;
const take = (i) => { const f = path.join(dir, 's' + i); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); slot = f; return true; } catch { try { const pid = +fs.readFileSync(f, 'utf8'); let alive = true; try { process.kill(pid, 0); } catch (e) { alive = e.code === 'EPERM'; } if (!alive && pid) fs.unlinkSync(f); } catch { } return false; } };
const release = () => { if (slot) try { fs.unlinkSync(slot); } catch { } slot = null; };
process.on('exit', release); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
export async function launchSilent({ args = [], size = [1280, 720] } = {}) {
  for (; ;) { let ok = false; for (let i = SLOTS - 1; i >= 0 && !ok; i--) ok = take(i); if (ok) break; await new Promise(r => setTimeout(r, 250)); }
  const browser = await chromium.launch({ channel: 'chrome', headless: true, ignoreDefaultArgs: ['--mute-audio'], args: ['--disable-audio-output', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...args] });
  browser.on('disconnected', release);
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
  const logs = []; const track = (page, name) => { page.on('console', m => logs.push(`[${name} ${m.type()}] ${m.text()}`)); page.on('pageerror', e => logs.push(`[${name} pageerror] ${e.stack || e.message}`)); return page; };
  return { browser, ctx, logs, newPage: async (name = 'page') => track(await ctx.newPage(), name) };
}
