import { readPack } from './get/shelf.js';
/** Turns the base64 of a pack into bytes and checks them, away from the main thread. */
export function fromBase64(s) { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s); const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < o.length; i++) o[i] = b.charCodeAt(i); return o; }
if (typeof WorkerGlobalScope !== 'undefined') {
  let out; self.onmessage = async ({ data: m }) => {
    try {
      if (m.stored) { const buffer = await readPack(m.stored, m.info, (p) => { if (p < 1) self.postMessage({ part: p }); }); self.postMessage({ buffer }, [buffer]); return; }
      if (m.open !== undefined) { out = new Uint8Array(m.open); return; }
      if (m.close) { self.postMessage({ buffer: out.buffer }, [out.buffer]); return; }
      const b = fromBase64(m.data); if (m.at + b.length > out.length) throw new Error('too long');
      if (m.sha && self.crypto?.subtle) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b)); let s = ''; for (const x of h.subarray(0, 8)) s += x.toString(16).padStart(2, '0'); if (!m.sha.startsWith(s)) throw new Error('checksum of part at ' + m.at); }
      out.set(b, m.at); self.postMessage({ ok: b.length });
    } catch (e) { self.postMessage({ err: e.message || String(e) }); }
  };
}
export default null;
