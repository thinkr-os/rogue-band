import os from 'node:os';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { playRun } from './play.js';
import { patch, simLibrary } from './files.mjs';
/** One thread of pool.mjs: takes a job, plays it, answers. It does not know the pool, so it cannot start one. */
if (isMainThread || !workerData?.sim) throw new Error('worker.mjs is a thread of pool.mjs, not a program.');
try { os.setPriority(os.constants.priority.PRIORITY_LOW); } catch { }
patch(workerData.patch); const library = simLibrary();
parentPort.on('message', (job) => { if (!job) { parentPort.close(); return; } try { parentPort.postMessage({ i: job.i, log: playRun({ library, ...job.o }) }); } catch (e) { parentPort.postMessage({ i: job.i, error: `${JSON.stringify(job.o).slice(0, 300)}\n${e.stack}` }); } });
