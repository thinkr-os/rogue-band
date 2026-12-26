import { abortError } from './packs.js';
const pause = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/** Copies planar audio to a worker in pieces, so the page never stalls on 100 MB of memory traffic. */
export async function sendAudio(channels, post, signal) {
  const n = channels[0].length, step = 1 << 17; let t = performance.now();
  for (let at = 0; at < n; at += step) { const data = channels.map(c => c.slice(at, at + step)); post({ at, data, length: n }, data.map(d => d.buffer)); if (performance.now() - t > 3) { await pause(); if (signal?.aborted) throw abortError(); t = performance.now(); } }
}
