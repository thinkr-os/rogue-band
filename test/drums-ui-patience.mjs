// While the player is in a song, a helper on this PC suspends test programs and their browsers. So nothing here goes by the clock: time is counted in looks, one
// every quarter of a second in which this program was awake. A check that was asleep in the middle proves nothing and is done again; a page or a browser that never
// answers is reported and closed, instead of being waited for for ever.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const LOOK = 250; let naps = 0, last = Date.now(); const looking = new Set();
setInterval(() => { const now = Date.now(); if (now - last > 2500) naps++; last = now; for (const f of [...looking]) f(); }, LOOK).unref();
const eachLook = (f) => { looking.add(f); return () => looking.delete(f); };
/** The result of `job` (a promise), or an error after `looks` looks. */
export const within = (looks, job, what) => new Promise((done, fail) => { let n = 0; const stop = eachLook(() => { if (++n > looks) { stop(); fail(new Error(`${what}: no answer after ${looks} looks`)); } }), hold = setInterval(() => { }, 1000), end = (f) => (v) => { stop(); clearInterval(hold); f(v); }; job.then(end(done), end(fail)); });
/** Runs job() on a page. Every look asks the page for a sign of life: `silent` looks without one, or `looks` in all, and the page is given up. */
export async function onPage(page, job, { looks = 480, silent = 160, what = 'page' } = {}) {
  let quiet = 0, asked = false, stop; const dead = new Promise((_, fail) => { stop = eachLook(() => { if (!asked) { asked = true; page.evaluate('1').catch(() => { }).then(() => { asked = false; quiet = 0; }); } else if (++quiet > silent) fail(new Error(`${what}: the page gave no sign of life for ${silent} looks`)); }); });
  dead.catch(() => { }); try { return await within(looks, Promise.race([dead, job()]), what); } finally { stop(); }
}
/** Closes a page or a context; one that does not answer is left behind for the browser's own end. */
export const shut = (it) => within(40, it.close(), 'closing').catch(() => { });
/** launch(), but once this program has its place in the queue the browser must come up. If it does not, the program ends with code 3 (which takes the browser along). */
export async function started(launching, looks = 240) {
  const dir = path.join(os.tmpdir(), 'gv-browser-slots'), mine = () => { try { return fs.readdirSync(dir).some(f => { try { return fs.readFileSync(path.join(dir, f), 'utf8') === String(process.pid); } catch { return false; } }); } catch { return false; } };
  let n = 0; const stop = eachLook(() => { if (n || mine()) n++; if (n > looks) { console.log(`STUCK the browser did not start within ${looks} looks`); process.exit(3); } }); try { return await launching; } finally { stop(); }
}
/** job() → {ok, ...}. Again as long as it failed and the machine slept meanwhile. */
export async function patient(job, tries = 8) { for (let i = 1; ; i++) { const n = naps, r = await job(); await new Promise(f => setTimeout(f, 300)); if (r.ok || n === naps || i === tries) return n !== naps && i > 1 ? { ...r, note: ` (try ${i}, suspended meanwhile)` } : i > 1 ? { ...r, note: ` (try ${i}, the earlier ones were suspended)` } : r; } }
