import makeWorker from './packs.worker.js?worker';
import { shelf } from './get/shelf.js';
/**
 * Big models next to index.html, for a page on file:// that can neither fetch nor importScripts a file, only run <script src>.
 * packs/index.js calls ROGUE_PACKS({name: {bytes, files, sha256: [per file], …}}); packs/<name>.<i>.js calls ROGUE_PACK(name, i, count, base64).
 * A player without that folder can fetch the same packs with a button (get/): those lie in IndexedDB, and everybody who asks here gets them the same way.
 * tools/packs/pack.mjs writes files of 2 MB, because V8 holds the main thread while it reads one (8 MB: about 19 ms beside the running menu). Decoding and checking run in a worker.
 */
export class PackError extends Error { constructor(code, msg) { super(msg); this.name = 'PackError'; this.code = code; } }
const G = globalThis, waiting = new Map(); let base = null, index = null, none = -Infinity;
/** Where packs/ is. Default: beside the page. Test pages elsewhere set it, or put data-packs="../../packs/" on <html>. */
export const setPackBase = (url) => { base = new URL(url.replace(/\/?$/, '/'), G.document?.baseURI).href; forgetPacks(); };
/** Look again: a pack came or went. */
export const forgetPacks = () => { index = null; none = -Infinity; };
const baseUrl = () => base ??= new URL(G.document.documentElement.dataset.packs || 'packs/', G.document.baseURI).href;
const run = (file, signal) => new Promise((res, rej) => {
  const s = document.createElement('script'), end = (f, v) => { signal?.removeEventListener('abort', stop); s.onload = s.onerror = null; s.remove(); f(v); }, stop = () => end(rej, abortError());
  if (signal?.aborted) return rej(abortError()); signal?.addEventListener('abort', stop); s.async = true; s.src = baseUrl() + file; s.onload = () => end(res); s.onerror = () => end(rej, new PackError('pack-missing', `packs/${file} is not there.`)); document.head.append(s);
});
export const abortError = () => new DOMException('Stopped.', 'AbortError');
/** The folder beside the page, and what the player fetched. A folder that is not there yet may be there later: that it is missing is remembered for ten seconds only. */
const readIndex = () => index ??= (async () => {
  if (!G.document) return {}; let got = null; const mine = shelf().catch(() => ({}));
  if (performance.now() - none > 1e4) { const was = G.ROGUE_PACKS; G.ROGUE_PACKS = (o) => { got = o; }; try { await run('index.js'); } catch { none = performance.now(); } finally { G.ROGUE_PACKS = was; } }
  if (!got) index = null; return { ...await mine, ...got };
})();
/** @returns {Promise<boolean>} Cheap. */
export const hasPack = async (name) => !!(await readIndex())[name];
/** @returns {Promise<{bytes:number, files:number, licence?:string, version?:string, stored?:boolean}|null>} stored: fetched by the player, in this browser */
export const packInfo = async (name) => (await readIndex())[name] || null;
/**
 * The whole pack as one buffer, checked. Nothing is kept here: drop the buffer (or transfer it to your worker) and it is gone.
 * Rejects with PackError 'pack-missing' or 'pack-damaged', or AbortError.
 * @param {{onProgress?: (p:number)=>void, signal?: AbortSignal}} [o]  @returns {Promise<ArrayBuffer>}
 */
export async function loadPack(name, { onProgress, signal } = {}) {
  const info = await packInfo(name); if (signal?.aborted) throw abortError(); if (!info) throw new PackError('pack-missing', `The pack "${name}" is not installed.`);
  G.ROGUE_PACK = (n, i, count, data) => waiting.get(n + ':' + i)?.(data);
  const w = makeWorker(), replies = []; w.onmessage = ({ data }) => { if (!data.part) replies.shift()?.(data); }; w.onerror = (e) => replies.shift()?.({ err: e.message || 'decoder failed' });
  const ask = (m) => new Promise((res) => { replies.push(res); w.postMessage(m); }), stop = () => { for (const r of replies.splice(0)) r({ aborted: true }); };
  signal?.addEventListener('abort', stop); const check = (r) => { if (r.aborted || signal?.aborted) throw abortError(); if (r.err) throw new PackError('pack-damaged', `The pack "${name}" is damaged (${r.err}). ${info.stored ? 'Remove it under Better Notes and fetch it again.' : 'Run "Full band setup", next to the game, again.'}`); return r; };
  try {
    if (info.stored) { w.addEventListener('message', ({ data }) => { if (data.part) onProgress?.(data.part * .98); }); const { buffer } = check(await ask({ stored: name, info })); onProgress?.(1); return buffer; }
    w.postMessage({ open: info.bytes }); let last = Promise.resolve({}), at = 0;
    for (let i = 0; i < info.files; i++) {
      const key = name + ':' + i; let data = null; waiting.set(key, (d) => { data = d; });
      try { await run(`${name}.${i}.js`, signal); } finally { waiting.delete(key); }
      check(await last); if (data === null) throw new PackError('pack-damaged', `packs/${name}.${i}.js is empty.`);
      last = ask({ data, at, sha: info.sha256?.[i] }); at += info.chunk; data = null; onProgress?.((i + 1) / (info.files + 1)); // one file is decoded while the next one loads
    }
    check(await last); const { buffer } = check(await ask({ close: true })); onProgress?.(1); return buffer;
  } finally { signal?.removeEventListener('abort', stop); w.terminate(); }
}
