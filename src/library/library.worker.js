import { OPS } from './process.js';
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = async ({ data: { n, op, job } }) => { try { self.postMessage({ n, ok: await OPS[op](job) }); } catch (e) { self.postMessage({ n, err: { name: e?.name || 'Error', message: e?.message || String(e) } }); } };
export default null; // the bundler replaces this module by a worker factory; plain Node sees null and runs OPS inline
