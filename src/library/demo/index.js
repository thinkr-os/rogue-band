import makeWorker from './demo.worker.js?worker';
import { SONGS } from './songs/index.js';
import { OPS, jobsOf, songById } from './render.js';
import { coverArt } from './art.js';
/** Bump when any demo song or instrument changes: cached renders are thrown away. */
export const DEMO_VERSION = 2;
const charts = new Map(), scores = new Map();
const scoreOf = (id) => { let s = scores.get(id); if (!s) scores.set(id, s = songById(id).build()); return s; };
/** The Chart object is shared: treat it as read-only, like every chart. */
export function demoChart(id) { let c = charts.get(id); if (!c) charts.set(id, c = scoreOf(id).toChart(id)); return c; }
export const demoSongs = () => SONGS.map(({ meta: { art, ...m }, mix }) => { const c = demoChart(m.id); return { ...m, kind: 'demo', analyzed: true, duration: c.duration, rating: c.rating, artUrl: coverArt(art), hasStems: true, previewAt: +scoreOf(m.id).time(mix.previewBar * 4).toFixed(2), addedAt: 0, charted: ['beginner', 'easy', 'medium', 'hard', 'expert'] }; });

/** Renders a song on up to eight workers. Resolves to WAV ArrayBuffers {mix, lead}. About 2 to 3 s on a desktop CPU. */
export async function renderDemo(id, { onProgress, workers } = {}) {
  const jobs = jobsOf(id), pool = [], total = jobs.length + 2; let done = 0; const step = (n = 1) => onProgress?.((done += n) / total);
  const open = () => { let w = null; if (makeWorker) try { w = makeWorker(); pool.push(w); } catch { } return (op, job, transfer = []) => w ? new Promise((res, rej) => { w.onmessage = ({ data }) => data.err ? rej(new Error(data.err)) : res(data.ok); w.onerror = (e) => rej(new Error(e.message || 'demo worker failed')); w.postMessage({ op, job }, transfer); }) : new Promise(r => setTimeout(r, 0)).then(() => OPS[op](job)); };
  try {
    const width = Math.max(1, Math.min(jobs.length, workers || 8, (globalThis.navigator?.hardwareConcurrency || 4) - 1)), mixer = open(); let queue = Promise.resolve();
    await Promise.all(Array.from({ length: width }, async () => { const run = open(); for (let part; part = jobs.shift();) { const piece = await run('part', { id, part }); if (piece) await (queue = queue.then(() => mixer('add', { id, part, piece }, piece.l === piece.r ? [piece.l.buffer] : [piece.l.buffer, piece.r.buffer]))); step(); } }));
    const out = await mixer('finish', { id }); step(2); return out;
  } finally { for (const w of pool) w.terminate(); }
}
