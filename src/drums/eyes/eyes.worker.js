import { Tracker } from './tracker.js';
import { bytesOf } from './net/net.js';
import * as W from './net/weights.js';
import { Watch } from './watch.js';
/**
 * Camera frames → joints. Reads the camera's frames itself (the stream is handed over once), always takes the newest and lets older ones go, and says when each was taken.
 * in:  {type:'start', flip, origin} · {type:'camera', readable} · {type:'frame', frame, at} (browsers without MediaStreamTrackProcessor) · {type:'flip', flip} · start carries ports, one per helper thread
 * out: {type:'ready', ms} · {type:'frame', t, dt, w, h, kp, ok, move, tip, seen, watch, ms, age} · {type:'end'} · {type:'error', message}
 */
let tr = null, reader = null, shift = 0, off = null, lastT = -1, others = 0, asked = 0; const watch = new Watch(), GW = 48, GH = 27, grid = new Uint8Array(GW * GH), seen = { hands: 0, knees: 0, feet: 0 };
class Helper {
  constructor(port, net) { this.port = port; this.jobs = new Map(); this.id = 0; this.free = []; this.up = new Promise(r => this.ready = r); port.onmessage = ({ data }) => { if (data.ready) { this.ready(); return; } this.free.push(data.input); this.jobs.get(data.id)(data.r); this.jobs.delete(data.id); }; port.postMessage({ net }); }
  run(view) { const input = this.free.pop() || new Float32Array(view.length), id = ++this.id; input.set(view); return new Promise(r => { this.jobs.set(id, r); this.port.postMessage({ id, input }, [input.buffer]); }); }
}
/** Several helpers as one: each close look goes to the one with the least to do. */
class Helpers {
  constructor(ports, net) { this.all = ports.map(p => new Helper(p, net.slice())); this.up = Promise.all(this.all.map(h => h.up)); }
  run(view) { let b = this.all[0]; for (const h of this.all) if (h.jobs.size < b.jobs.size) b = h; return b.run(view); }
}
/**
 * When the picture was taken, in the page's performance.now(). Chrome stamps camera frames with the system clock (the same that performance.now() counts, from another zero), so the two differ by a constant:
 * the quickest arrival so far gives it, to within the 1 or 2 ms a frame needs to get here. It may creep up very slowly, for sources whose clock runs at its own speed.
 */
function when(frame) {
  const now = performance.now(), c = frame.metadata?.()?.captureTime; if (c > 0 && now - c > -5 && now - c < 2000) return c + shift;
  const ts = frame.timestamp / 1000, d = now - ts; if (off === null || d < off || d - off > 1500) off = d; else off += .001; return ts + off + shift;
}
/** Every few pixels of brightness, straight from the copy the tracker works on. */
function glance(h, fmt, w, rows) { const v = h.view, st = h.layout[0].stride, rgba = fmt === 'RGBA'; for (let y = 0, k = 0; y < GH; y++) { const o = (y + .5) * rows / GH | 0; for (let x = 0; x < GW; x++, k++) { const c = (x + .5) * w / GW | 0; grid[k] = rgba ? v[o * st + c * 4 + 1] : v[o * st + c]; } } }
async function look(frame, given) {
  const t0 = performance.now(), t = given ?? when(frame); let fmt = frame.format; const r = frame.visibleRect, w = r.width & ~1, h = r.height & ~1, o = { rect: { x: r.x, y: r.y, width: w, height: h } };
  if (fmt === 'I420A') fmt = 'I420'; if (fmt !== 'I420' && fmt !== 'NV12') { fmt = 'RGBA'; o.format = 'RGBA'; o.colorSpace = 'srgb'; }
  const m = tr.hold(fmt, w, h), cs = frame.colorSpace; o.layout = m.layout; try { await frame.copyTo(m.view, o); } finally { frame.close(); }
  tr.colours(fmt === 'RGBA' || !!cs?.fullRange, cs?.matrix === 'bt709'); glance(m, fmt, w, h); const f = await tr.pushFast(t), kp = f.kp.slice(), move = f.move.slice(), tip = f.tip.slice(); watch.see(grid, t); watch.sway(move[0] || move[1] || move[2], f.dt);
  const c = (...j) => { let s = 1; for (const i of j) s = Math.min(s, kp[i * 3 + 2]); return s; }, g = (k, v) => { seen[k] += (v - seen[k]) * (1 - Math.exp(-Math.max(5, f.dt || 33) / 500)); }; if (f.ok) { g('hands', (c(5) + c(6)) / 2); g('knees', c(11, 12)); g('feet', Math.max(c(13, 15), c(14, 16))); }
  const now = performance.now(); postMessage({ type: 'frame', t, dt: lastT < 0 ? 0 : t - lastT, w, h, kp, ok: f.ok, move, tip, seen: { ...seen }, others, watch: { mean: watch.mean, spread: watch.spread, change: watch.change, still: watch.still, same: watch.same, fps: watch.fps, moved: watch.moved }, ms: now - t0, age: now + shift - t }, [kp.buffer, move.buffer, tip.buffer]); lastT = t;
  if (f.ok && t - asked > 2500 && now - t0 < 18) { asked = t; others += (tr.others() - others) * .4; }                                                                       // a spare moment: is somebody else there?
}
async function drink(readable) {
  const me = reader = readable.getReader(); off = null; lastT = -1; others = 0; try { for (; ;) { const { value, done } = await me.read(); if (done || me !== reader) { value?.close(); break; } try { await look(value); } catch (e) { postMessage({ type: 'error', message: e.message }); } } } catch (e) { postMessage({ type: 'error', message: e.message }); } if (me === reader) { reader = null; postMessage({ type: 'end' }); }
}
let busy = false, started = null;
onmessage = async ({ data: d }) => {
  switch (d.type) {
    case 'start': { shift = performance.timeOrigin - d.origin; const t = performance.now(); started = (async () => { const limb = bytesOf(W.limb); const helper = d.ports?.length && limb.length ? new Helpers(d.ports, limb) : null; tr = await Tracker.create({ body: bytesOf(W.body), limb }, { flip: d.flip, helper }); await helper?.up; postMessage({ type: 'ready', ms: performance.now() - t }); })(); started.catch(e => postMessage({ type: 'error', message: e.message, fatal: true })); break; }
    case 'camera': await started; tr.reset(); drink(d.readable); break;
    case 'frame': if (busy || !tr) { d.frame.close(); break; } busy = true; try { await look(d.frame, d.at); } catch (e) { postMessage({ type: 'error', message: e.message }); } busy = false; break;
    case 'flip': await started; tr.flip = d.flip; break;
  }
};
