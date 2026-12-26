// Test processes are put to sleep while the player is in a song. Time-outs must not count that time, and a job that was cut in two is done again.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { launch, fileUrl } from '../tools/shot.mjs';
export { fileUrl };
let holds = 0, last = Date.now(); const clocks = new Set();
setInterval(() => { const now = Date.now(), gap = now - last; last = now; if (gap > 6000) { holds++; console.log(`(asleep for ${(gap / 1000).toFixed(0)} s)`); return; } for (const c of [...clocks]) if ((c.left -= gap) < 0) { clocks.delete(c); c.end(); } }, 1000);
/** Runs `end` after so many seconds awake. Returns a function that cancels it. */
export function budget(seconds, end = () => { console.log('TIMEOUT'); process.exit(2); }) { const c = { left: seconds * 1000, end }; clocks.add(c); return () => clocks.delete(c); }
/** Repeats `job` when it failed because time stood still, or because the machine was too slow for a time-out. */
export async function steady(job, { tries = 5, slow = 2 } = {}) { for (let k = 1, s = 1; ; k++) { const h = holds; try { return await job(); } catch (e) { await new Promise(r => setTimeout(r, 1100)); const held = holds !== h; if (k >= tries || !held && (!/imeout/.test(e.message) || s++ >= slow)) throw e; console.log(`(once more: ${held ? 'was asleep' : e.message.split('\n')[0]})`); } } }
const dropSlots = () => { const dir = path.join(os.tmpdir(), 'gv-browser-slots'); for (const f of fs.readdirSync(dir)) try { const p = path.join(dir, f); if (+fs.readFileSync(p, 'utf8') === process.pid) fs.unlinkSync(p); } catch { } };
export const open = (options) => steady(async () => { try { return await launch(options); } catch (e) { dropSlots(); throw e; } }, { tries: 6, slow: 3 });
