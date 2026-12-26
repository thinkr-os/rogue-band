// The game's own strike model over recorded joints: node tools/drums/train/play.mjs <in.bin> <out.json> [--weights=file.js]
// in.bin: uint32 header length, JSON [{n, aspect, lefty, kick?, places?, plan?}] padded to 8 bytes, then for each clip float64 t[n] (ms), float32 ok[n], float32 kp[n][51], float32 move[n][3], each padded to 8 bytes. Written by eval.py.
// A clip with a `plan` goes through fitSoundcheck first (frames up to plan.end) and is then played with what that learned.
import fs from 'node:fs'; import path from 'node:path'; import { createStrike, fitSoundcheck } from '../../../src/drums/strike/index.js';
const [src, out, ...o] = process.argv.slice(2), w = o.find(x => x.startsWith('--weights='))?.slice(10), weights = w ? await import(new URL(w, 'file:///' + process.cwd().replaceAll('\\', '/') + '/').href) : undefined;
const b = fs.readFileSync(src), L = b.readUInt32LE(0), H = JSON.parse(b.subarray(4, 4 + L).toString()), pad = (x) => x + 7 & ~7, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); const lock = process.env.RB_LOCK || path.join(process.env.LOCALAPPDATA || '', 'RogueBand', 'chrome', 'lockfile'), nap = new Int32Array(new SharedArrayBuffer(4)); let at = pad(4 + L), ms = 0, count = 0; const R = [];
for (const c of H) {
  while (fs.existsSync(lock)) Atomics.wait(nap, 0, 0, 3000);      // the player's game is open: stand still, see guard.py
  const n = c.n, t = new Float64Array(buf, at, n); at += n * 8; const ok = new Float32Array(buf, at, n); at = pad(at + n * 4); const kp = new Float32Array(buf, at, n * 51); at = pad(at + n * 204); const mv = new Float32Array(buf, at, n * 3); at = pad(at + n * 12);
  const frames = Array.from({ length: n }, (_, i) => ({ t: t[i], dt: i ? t[i] - t[i - 1] : 33, w: c.aspect * 720, h: 720, kp: kp.subarray(i * 51, i * 51 + 51), ok: ok[i] > 0, move: mv.subarray(i * 3, i * 3 + 3) })); let fit = null, fitMs = 0;
  if (c.plan) { const a = performance.now(); fit = fitSoundcheck(frames.filter(f => f.t <= c.plan.end), c.plan, { weights }); fitMs = performance.now() - a; } else if (c.places) fit = { version: 2, places: c.places, lefty: c.lefty };
  const s = createStrike({ weights, fit, lefty: c.lefty, double: !!c.double }), hits = [], signs = []; s.setKick(c.kick || 'auto'); const a = performance.now(); for (const f of frames) for (const h of s.push(f)) if (h.type === 'hit') hits.push([f.t, h.time, h.limb === 'L' ? 0 : h.limb === 'R' ? 1 : 2, h.lane, h.velocity, h.conf, h.where ? h.where[h.lane] : 1]); else signs.push([f.t, h.type]); ms += performance.now() - a; count += n;
  R.push({ hits, signs, kick: s.kick, fit: c.plan ? fit && { ...fit, ms: fitMs } : undefined });
}
fs.writeFileSync(out, JSON.stringify({ usPerFrame: ms / count * 1000, clips: R }));
