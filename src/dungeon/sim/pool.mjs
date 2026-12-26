import net from 'node:net';
import { Worker, isMainThread } from 'node:worker_threads';
export { patch, realCharts, simLibrary } from './files.mjs';   // loading this also refuses to run in a child of another simulation, see there
/**
 * Plays many runs on a few threads. For tools only: nothing in the game imports this file.
 * It cannot get out of hand: never more than MAX_WORKERS threads, one pool at a time on the whole machine, no pool inside a thread, no new thread for one that died.
 */
export const MAX_WORKERS = 4;
const DOOR = process.platform === 'win32' ? { path: '\\\\.\\pipe\\rogue-band-sim' } : { host: '127.0.0.1', port: 47391 };
/** Holds the one seat there is. The system gives it back when this process ends, however it ends. */
const seat = () => new Promise((ok, no) => { const s = net.createServer(c => c.destroy()); s.once('error', (e) => no(e.code === 'EADDRINUSE' || e.code === 'EACCES' ? new Error('Another simulation is already running on this machine. Wait for it to finish.') : e)); s.listen(DOOR, () => { s.unref(); ok(s); }); });

/**
 * Plays all jobs (options of playRun) and returns their logs in order. `seconds`: stop handing out work after this long; what was not played is left out.
 * Time in which this process was held (the machine slept, or somebody paused it because a real song is being played) does not count.
 * A run that throws is a bug in the game: it ends everything, unless `errors` is an array to collect them in.
 */
export async function playAll(jobs, { workers = MAX_WORKERS, seconds = Infinity, patch = null, errors = null } = {}) {
  if (!isMainThread) throw new Error('A simulation thread may not start a pool.'); if (!jobs.length) return [];
  const n = Math.max(1, Math.min(MAX_WORKERS, Math.floor(workers) || 1, jobs.length)), door = await seat(), out = new Array(jobs.length).fill(null), team = []; let next = 0, live = 0, used = 0, last = Date.now();
  const clock = setInterval(() => { const t = Date.now(); used += Math.min(t - last, 400) / 1000; last = t; }, 100);
  try {
    return await new Promise((ok, no) => {
      const feed = (w) => { if (next < jobs.length && used < seconds) { w.postMessage({ i: next, o: jobs[next] }); next++; } else { w.done = true; w.postMessage(null); if (--live <= 0) ok(out.filter(Boolean)); } };
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { sim: true, patch }, resourceLimits: { maxOldGenerationSizeMb: 1024 } }); team.push(w); live++;
        w.on('message', (m) => { if (m.error) { if (!errors) { no(new Error(m.error)); return; } errors.push(m.error); } else out[m.i] = { ...m.log, tag: jobs[m.i].tag }; feed(w); }); w.on('error', no); w.on('exit', (code) => { if (!w.done) no(new Error(`A simulation thread stopped by itself (code ${code}).`)); }); feed(w);
      }
    });
  } finally { clearInterval(clock); await Promise.all(team.map(w => w.terminate())); await new Promise(r => door.close(r)); }
}
