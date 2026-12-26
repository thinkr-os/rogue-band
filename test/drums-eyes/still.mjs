// Films by a camera that stands still: does move.js keep quiet? Only the motion detector, with the true joints left out: the player's box is guessed from nothing (none), the hardest case. node test/drums-eyes/still.mjs <film> [...]
import { decode } from '../../tools/drums/track.mjs'; import { Mover } from '../../src/drums/eyes/move.js'; import { Kernel } from '../../src/drums/eyes/net/net.js'; import path from 'node:path';
const k = await Kernel.create(), scr = k.alloc(1 << 18), out = k.alloc(176 * 72 * 4);
for (const film of process.argv.slice(2)) {
  let p = 0, need = 0, last = -1, n = 0, on = 0, ms = 0, top = 0; const m = new Mover(), at = [];
  await decode(film, { seconds: 12 }, (im, i, t) => { const Y = im.planes[0], N = Y.stride * im.h; if (N > need) { need = N; p = k.alloc(N + 64); } k.u8(p, N).set(Y.data.subarray(0, N)); const [W, H] = Mover.size(im.w, im.h), a = performance.now(); k.x.sample(p, Y.stride, 1, im.w, im.h, 0, 0, im.h / H, out, W, H, 1, 0, scr); const v = m.see(k.f(out, W * H), W, H, null, last < 0 ? 0 : t - last); ms += performance.now() - a; last = t; n++; if (Math.hypot(...v)) { on++; at.push(t / 1000 | 0); } top = Math.max(top, Math.hypot(v[0], v[1])); });
  console.log(path.basename(film), n, 'pictures, wrongly moving', on, on ? 'in seconds ' + [...new Set(at)].join() + ' by at most ' + top.toFixed(4) : '', (ms / n).toFixed(2), 'ms');
}
