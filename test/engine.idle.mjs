// The player comes first: a test browser starts only while no song is on, and its time limit counts waking seconds, because the helper puts test jobs to sleep during songs.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const flag = path.join(os.tmpdir(), 'rbtest', 'state.txt');
export const busy = () => { try { return Date.now() - fs.statSync(flag).mtimeMs < 20000 && fs.readFileSync(flag, 'utf8').startsWith('busy'); } catch { return false; } };
/** Waits for a free moment, at most `minutes`; ends the process (code 3) when there is none. */
export async function idle(minutes = 25) { for (const t = Date.now(); busy();) { if (Date.now() - t > minutes * 60000) { console.log('the player is in a song: nothing run'); process.exit(3); } await new Promise(r => setTimeout(r, 1000)); } }
/** Ends the run after `limit` waking seconds, or (code 4) when a song is on and nothing put it to sleep. Returns { done(), slept }. */
export function watchdog(browser, logs, limit = 60) {
  let last = Date.now(), left = limit, awake = 0; const o = { slept: 0, done() { clearInterval(k); if (o.slept) console.log(`asleep for ${o.slept.toFixed(0)} s in between: do not trust the timings`); } }, end = (why, code) => { console.log(why, [...new Set(logs)].slice(-8).join('\n').slice(0, 2500)); browser.close().finally(() => process.exit(code)); };
  const k = setInterval(() => { const n = Date.now(), d = (n - last) / 1000; last = n; left -= Math.min(2, d); if (d > 3) o.slept += d; awake = busy() ? awake + Math.min(2, d) : 0; if (awake > 9) end('a song is on and nothing put this run to sleep: broken off', 4); else if (left < 0) end('TIMEOUT', 2); }, 1000); return o;
}
