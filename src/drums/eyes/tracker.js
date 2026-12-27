import { JOINT_COUNT, J } from '../joints.js';
import { Kernel, Net } from './net/net.js';
import { Mover } from './move.js';
/**
 * Pictures in, joints out. Pure: no DOM, no camera, no clock. The same code runs in the page's worker and in Node (tools/drums/track.mjs).
 * Nothing here smooths: every joint is what the networks see in this one picture. Only the places they look at remember the past.
 *
 *   body: the whole player at once, all joints, 224 x 224
 *   limb: a second, sharper look at each hand and each foot, 128 x 128 for about 55 cm. Feet where they were a moment ago (they hardly travel), so other workers can already
 *         look at them while the body network runs. Hands where the body network sees them now; at 60 pictures a second they too are looked at ahead of time, where they are
 *         heading, and a second time if the body network then sees them somewhere else.
 *         The look at a hand also finds the tip of the stick in it, if there is one. The tip is further away than the hand is wide, so a hand with a stick gets a window WIDER times as
 *         large; an empty one gets such a window now and then (PROBE), in case somebody has picked one up.
 * Where both networks see the same joint in the same place, the answer is the mean of the two: their mistakes are different ones. Where they disagree, the close look is right about
 * hands (7 to 9 times in 10) and the body network about feet, which the close look sometimes mistakes for the tip of the shoe (test/drums-eyes/disagree.py).
 *
 * image: {format:'I420'|'NV12'|'RGBA', w, h, planes:[{data:Uint8Array, stride}], full?:boolean (0..255 luma), bt709?:boolean}
 */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, N = JOINT_COUNT, FEET = 2, QUICK = 22, LEAD = .8, SAME = .24, MIX = [.7, .45], HOLD = .14, WIDER = 1.35, PROBE = 14, STICK = .3, REACH = 1.1;                                                 // QUICK ms between pictures: hands ahead of time; LEAD: how much of the last movement to expect again; SAME: agreement, of half a metre; MIX: weight of the close look for hands and for feet (test/drums-eyes/mix.py); HOLD: how far a hand may leave the middle of its window, of the window
const PAIR = [[J.wristL, J.handL], [J.wristR, J.handR], [J.ankleL, J.toeL], [J.ankleR, J.toeR]];                                                  // what each of the four close looks decides
/** A network's own certainty → the chance that the joint is within 5 cm, measured for that network by test/drums-eyes/calibrate.py. All limits below are such chances, so they hold for every network. */
const chance = (c, m) => 1 / (1 + Math.exp(-(m.a * Math.log(Math.max(1e-4, c) / Math.max(1e-4, 1 - c)) + m.b)));
const FOOT = [J.ankleL, J.ankleR, J.toeL, J.toeR];
export class Tracker {
  /** nets: {body:Uint8Array, limb?:Uint8Array}. flip: the picture is already a mirror image. helper: see Helper, runs close looks somewhere else. */
  static async create(nets, { flip = false, kernel, helper = null } = {}) { return new Tracker(await Kernel.create(kernel), nets, flip, helper); }
  constructor(k, nets, flip, helper) {
    this.k = k; this.body = new Net(k, nets.body); this.limb = nets.limb ? new Net(k, nets.limb) : null; this.flip = flip; this.helper = helper; this.K = this.body.header.K; this.goal = 70; this.most = 4; this.mover = new Mover(); this.lum = k.alloc(176 * 72 * 4);
    this.kp = new Float32Array(N * 3); this.raw = new Float32Array(this.K * 3); this.near = new Float32Array(4 * 6); this.ends = new Float32Array(2 * 3); this.tip = new Float32Array(2 * 3); this.stick = new Float32Array(2); this.wide = [true, true]; this.turn = 0; this.at = [null, null, null, null]; this.spot = new Float64Array(4); this.known = [false, false]; this.win = [null, null, null, null];
    this.need = 0; this.img = 0; this.coef = k.alloc(12 * 4); this.scr = k.alloc(1 << 18); this.yuv = [0, 1, 2].map(() => k.alloc(256 * 256 * 4)); this.res = k.alloc(this.K * 2 * 2 * 4); this.reset();
  }
  reset() { this.roi = this.ext = this.mid = this.home = null; this.lost = 0; this.t = -1; this.score = 0; this.S = 0; this.at.fill(null); this.win.fill(null); this.known.fill(false); this.stick.fill(0); this.wide.fill(true); this.ends.fill(0); this.mover.reset(); this.move = new Float32Array(3); }
  /** Memory for a picture of this shape: write the planes there, then push(). Lets a camera frame be copied once. */
  hold(format, w, h) {
    const cw = w + 1 >> 1, ch = h + 1 >> 1, s = format === 'RGBA' ? [[w * 4, h]] : format === 'NV12' ? [[w, h], [cw * 2, ch]] : [[w, h], [cw, ch], [cw, ch]]; let n = 0; const layout = s.map(([stride, rows]) => { const o = { offset: n, stride }; n += stride * rows; return o; });
    if (n > this.need) { this.need = n; this.img = this.k.alloc(n + 64); } this.fmt = format; this.w = w; this.h = h; this.pl = layout.map(l => ({ p: this.img + l.offset, stride: l.stride })); return { p: this.img, bytes: n, layout, view: this.k.u8(this.img, n) };
  }
  /** How to turn its colours into red, green, blue. */
  colours(full, bt709) { const g = full ? 1 : 255 / 219, c = full ? 1 : 255 / 224, m = bt709 ? [1.5748, -.1873, -.4681, 1.8556] : [1.402, -.344136, -.714136, 1.772]; this.k.f(this.coef, 12).set([full ? 0 : 16, g, m[0] * c, m[1] * c, m[2] * c, m[3] * c, 123.675, 116.28, 103.53, 1 / 58.395, 1 / 57.12, 1 / 57.375]); this.black = full ? 0 : 16; }
  load(im) {
    const h = this.hold(im.format, im.w, im.h); im.planes.forEach((p, i) => { const l = h.layout[i], rows = i ? im.h + 1 >> 1 : im.h, to = this.k.u8(h.p + l.offset, l.stride * rows); if (p.stride === l.stride) to.set(p.data.subarray(0, l.stride * rows)); else for (let y = 0; y < rows; y++) to.set(p.data.subarray(y * p.stride, y * p.stride + l.stride), y * l.stride); }); this.colours(im.full, im.bt709);
  }
  /** Did the camera turn or zoom since the last picture? Then everything we remember about the player goes along. */
  slide(t) {
    const { w, h, k, pl, fmt, mover } = this, [W, H] = Mover.size(w, h), e = this.ext, g = fmt === 'RGBA' ? 1 : 0; k.x.sample(pl[0].p + g, pl[0].stride, g ? 4 : 1, w, h, 0, 0, h / H, this.lum, W, H, 1, 0, this.scr); const m = mover.see(k.f(this.lum, W * H), W, H, e && e.map(v => v / h), this.t < 0 ? 0 : t - this.t);
    if (!m[0] && !m[1] && !m[2]) return; const z = 1 + m[2], X = (x) => (x - w / 2) * z + w / 2 + m[0] * h, Y = (y) => (y - h / 2) * z + h / 2 + m[1] * h;
    if (e) { e[0] = X(e[0]); e[1] = Y(e[1]); e[2] = X(e[2]); e[3] = Y(e[3]); } for (const a of [this.mid, this.home]) if (a) { a[0] = X(a[0]); a[1] = Y(a[1]); a[2] *= z; } if (this.roi) this.roi = { x: X(this.roi.x), y: Y(this.roi.y), s: this.roi.s * z }; const go = (a) => a && { x: X(a.x), y: Y(a.y), s: a.s * z }; this.at = this.at.map(go); this.win = this.win.map(go); this.S *= z; for (const i of [0, 1]) { this.spot[i * 2] = X(this.spot[i * 2]); this.spot[i * 2 + 1] = Y(this.spot[i * 2 + 1]); }
  }
  /** A window that is mostly dark is made brighter for the network, like a camera's own exposure would: a black room with one lamp in it keeps the lamp from deciding. Y: n sampled values, black level already as in the picture. */
  bright(Y, n, black, gain) { const y = this.k.f(Y, n); let s = 0, c = 0; for (let i = 3; i < n; i += 13) { s += Math.min(150, (y[i] - black) * gain); c++; } return clamp(this.goal / Math.max(1, s / c), 1, this.most); }
  /** Samples a window (centre and height in pixels) into a network's input. */
  look(net, at, mirror) {
    const { x } = this.k, [H, W] = net.shape, s = at.s / H, x0 = at.x - W * s / 2, y0 = at.y - at.s / 2, n = W * H, [Y, U, V] = this.yuv, { pl, w, h, fmt, scr } = this;
    if (fmt === 'RGBA') { for (let i = 0; i < 3; i++) x.sample(pl[0].p + i, pl[0].stride, 4, w, h, x0, y0, s, this.yuv[i], W, H, 1, 0, scr); const c = this.k.f(this.coef, 12), a = this.k.f(Y, n), b = this.k.f(U, n), d = this.k.f(V, n), o = this.k.f(net.input, n * 3), l = this.bright(U, n, 0, 1), q = (v) => Math.min(255, v * l); for (let i = 0; i < n; i++) { o[i * 3] = (q(a[i]) - c[6]) * c[9]; o[i * 3 + 1] = (q(b[i]) - c[7]) * c[10]; o[i * 3 + 2] = (q(d[i]) - c[8]) * c[11]; } }
    else {
      const nv = fmt === 'NV12', cw = w + 1 >> 1, ch = h + 1 >> 1; x.sample(pl[0].p, pl[0].stride, 1, w, h, x0, y0, s, Y, W, H, 1, this.black, scr);
      x.sample(pl[1].p, pl[1].stride, nv ? 2 : 1, cw, ch, x0 / 2, y0 / 2, s / 2, U, W, H, 1, 128, scr); x.sample(nv ? pl[1].p + 1 : pl[2].p, nv ? pl[1].stride : pl[2].stride, nv ? 2 : 1, cw, ch, x0 / 2, y0 / 2, s / 2, V, W, H, 1, 128, scr); const c = this.k.f(this.coef, 6), was = c.slice(), l = this.bright(Y, n, c[0], c[1]); if (l > 1) for (let i = 1; i < 6; i++) c[i] *= l; x.yuv2rgb(Y, U, V, net.input, n, this.coef, this.coef + 24); this.k.f(this.coef, 6).set(was);
    }
    if (mirror) x.mirror(net.input, H, W);
  }
  /** Runs the body network on a window; fills raw with picture pixels + confidence. */
  pose(roi) {
    const { body: net, raw, K } = this, { win, beta } = net.header, [H, W] = net.shape; this.look(net, roi); net.run(); const R = this.res, a = net.output(0).length / K, b = net.output(1).length / K; this.k.x.decode(net.t[net.header.out[0]], K, a, beta, win, R, this.scr); this.k.x.decode(net.t[net.header.out[1]], K, b, beta, win, R + K * 8, this.scr);
    const r = this.k.f(R, K * 4), w = roi.s * W / H; for (let j = 0; j < K; j++) { raw[j * 3] = roi.x + (r[j * 2] - .5) * w; raw[j * 3 + 1] = roi.y + (r[(K + j) * 2] - .5) * roi.s; raw[j * 3 + 2] = chance(r[j * 2 + 1] * r[(K + j) * 2 + 1], net.header.cal); }
    let q = 0; for (const j of [J.shoulderL, J.shoulderR, J.hipL, J.hipR]) q += raw[j * 3 + 2]; return this.score = Math.max(q / 4, (raw[5] + raw[8]) * .4);
  }
  /** About half a metre in pixels at the player: shoulder line to hip line. */
  size() { const r = this.raw, d = (a, b, c, e) => Math.hypot(a - c, b - e), sh = d(r[3], r[4], r[6], r[7]), h = J.hipL * 3, to = d((r[3] + r[6]) / 2, (r[4] + r[7]) / 2, (r[h] + r[h + 3]) / 2, (r[h + 1] + r[h + 4]) / 2); return Math.max(8, Math.min(r[h + 2], r[h + 5]) > .6 ? Math.max(to, sh * 1.25) : sh * 1.35); }
  /** Where to look for limb i, from the body joints of the moment. */
  aim(i) { const r = this.raw, [a, b] = PAIR[i], s = this.S * this.limb.header.size * (i < FEET && this.wide[i] ? WIDER : 1); return { x: (r[a * 3] + r[b * 3]) / 2, y: (r[a * 3 + 1] + r[b * 3 + 1]) / 2, s }; }
  /** Outputs of a limb network for limb i → near[i]: x, y, confidence of its two joints */
  take(i, at, net) { const { win, beta, K } = net.header, k = this.k, [H, W] = net.shape, R = this.res; k.x.decode(net.t[net.header.out[0]], K, W * 2, beta, win, R, this.scr); k.x.decode(net.t[net.header.out[1]], K, H * 2, beta, win, R + K * 8, this.scr); this.place(i, at, k.f(R, K * 4)); }
  place(i, at, r) { const K = r.length / 4, m = i & 1 ? -1 : 1, o = i < FEET ? 0 : 4; for (let j = 0; j < 2; j++) { const q = i * 6 + j * 3; this.near[q] = at.x + m * (r[(o + j) * 2] - .5) * at.s; this.near[q + 1] = at.y + (r[(K + o + j) * 2] - .5) * at.s; this.near[q + 2] = r[(o + j) * 2 + 1] * r[(K + o + j) * 2 + 1]; } if (i < FEET && K > 8) { const e = this.ends; e[i * 3] = at.x + m * (r[16] - .5) * at.s; e[i * 3 + 1] = at.y + (r[(K + 8) * 2] - .5) * at.s; e[i * 3 + 2] = r[17] * r[(K + 8) * 2 + 1]; } }
  close(i, at) { this.win[i] = at; if (at.x < -at.s * .4 || at.y < -at.s * .4 || at.x > this.w + at.s * .4 || at.y > this.h + at.s * .4) { this.near[i * 6 + 2] = this.near[i * 6 + 5] = 0; if (i < FEET) this.ends[i * 3 + 2] = 0; return null; } this.look(this.limb, at, i & 1); return this.limb; }
  /** First sight of a player: overlapping windows over the whole picture, then closer on the best. Someone standing where the player was a moment ago wins over someone elsewhere. */
  find() {
    const { w, h, home } = this, half = h / 2, xs = w <= h * 1.15 ? [w / 2] : w < h * 1.5 ? [half, w - half] : [half, w / 2, w - half]; let best = null, q = 0; for (const x of xs) { const s = this.pose({ x, y: h / 2, s: Math.max(h, w <= h * 1.15 ? w : 0) }) - Math.abs(x - w / 2) / w * .15 - (home ? Math.min(.3, Math.abs(this.centre()[0] - home[0]) / home[2] * .15) : 0); if (s > q) { q = s; best = this.box(); } }
    if (!best || q < .3) return null; for (let i = 0; i < 2; i++) { if (this.pose(best) < .4) return null; best = this.box(); } return best;
  }
  /** Middle of the shoulders and the size of the body, in pixels. */
  centre() { const r = this.raw; return [(r[3] + r[6]) / 2, (r[4] + r[7]) / 2, this.size()]; }
  /**
   * Is there a second person? One look at the wider free side of the player, so it costs one run of the body network: for a quiet moment, after the frame has been delivered. Overwrites raw. → 0 | 1
   */
  others() {
    const p = this.roi, m = this.mid; if (!p || !m) return 0; const { w, h, ext: e } = this, left = e[0], right = w - e[2], s = p.s, room = Math.max(left, right); if (room < s * .3) return 0;
    this.side = left > s * .3 && right > s * .3 ? !this.side : right > left; const x = this.side ? e[2] + Math.min(right, s) / 2 : left - Math.min(left, s) / 2, q = this.pose({ x, y: p.y, s }), c = this.centre(); return q > .75 && Math.abs(c[0] - m[0]) > Math.max(c[2], m[2]) * .8 && c[2] > m[2] * .35 ? 1 : 0;
  }
  /** Window around the joints we trust, with room for arms. Extents only shrink slowly, so the window does not breathe with every stroke. */
  box(keep = false) {
    const r = this.raw; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let j = 0; j < this.K; j++) if (r[j * 3 + 2] > .5) { const x = r[j * 3], y = r[j * 3 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < x0) return this.roi;
    if (Math.min(r[5], r[8]) > .5 && Math.max(...FOOT.map(j => r[j * 3 + 2])) < .5) y1 = Math.max(y1, Math.min(this.h, (r[4] + r[7]) / 2 + this.size() * 3));                   // no feet seen: they are missing from the window or in the dark. Keep the place where they should be in it, or they are never found
    const e = this.ext, q = .004; if (keep && e) { e[0] = x0 < e[0] ? x0 : e[0] + (x0 - e[0]) * q; e[1] = y0 < e[1] ? y0 : e[1] + (y0 - e[1]) * q; e[2] = x1 > e[2] ? x1 : e[2] + (x1 - e[2]) * q; e[3] = y1 > e[3] ? y1 : e[3] + (y1 - e[3]) * q; [x0, y0, x1, y1] = e; } else this.ext = [x0, y0, x1, y1];
    const H = y1 - y0, W = x1 - x0, m = Math.max(H, W * .8) * .11, a = this.body.shape[1] / this.body.shape[0]; y0 -= m * 1.5; y1 += m; x0 -= m; x1 += m; return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.max(y1 - y0, (x1 - x0) / a) };
  }
  /** Body network + the bookkeeping of where to look next. */
  whole() {
    if (!this.roi) { this.roi = this.find(); this.S = 0; this.at.fill(null); if (!this.roi) { this.raw.fill(0); return false; } }
    if (this.pose(this.roi) < .35) { if (++this.lost > 5) { this.roi = this.ext = this.mid = null; this.lost = 0; } return false; }
    const c = this.centre(), m = this.mid; if (m && this.lost < 6 && Math.hypot(c[0] - m[0], c[1] - m[1]) > m[2] * .7) { this.lost++; return false; }                // nobody jumps half a metre between two pictures: that is somebody else walking past
    this.mid = c; this.home = [...c]; this.lost = 0; const b = this.box(true), r = this.roi; if (Math.hypot(b.x - r.x, b.y - r.y) > r.s * .04 || Math.abs(b.s / r.s - 1) > .07) this.roi = b; const s = this.size(); this.S = this.S ? this.S + (s - this.S) * .05 : s; return true;
  }
  /** The window of the last close look, as long as it still fits: a window that trembles with the hand makes the answer tremble. */
  keep(i, b) { const a = this.win[i]; return a && Math.hypot(a.x - b.x, a.y - b.y) < b.s * (i < FEET ? HOLD : .06) && Math.abs(a.s / b.s - 1) < .1 ? a : b; }
  /** Did the early look at limb i miss it? Then look again where the body network sees it now. */
  stray(i, a) { const b = this.aim(i); return !a || Math.hypot(a.x - b.x, a.y - b.y) > a.s * .25 || Math.abs(a.s / b.s - 1) > .3 ? this.keep(i, b) : null; }
  /** The tips of the sticks in this picture, and which hands get the wider window in the next one. */
  rods(ok) {
    const e = this.ends, n = this.near, { a, b } = this.limb.header.cal.tip || {}, probe = ++this.turn % PROBE; for (let i = 0; i < FEET; i++) {
      const q = i * 6 + 3, c = !ok || !a || Math.hypot(e[i * 3] - n[q], e[i * 3 + 1] - n[q + 1]) > this.S * REACH ? 0 : chance(e[i * 3 + 2], { a, b }); e[i * 3 + 2] = c;
      if (this.wide[i] || c > STICK) this.stick[i] += (c - this.stick[i]) * (this.stick[i] < STICK && c > STICK ? .5 : .06); this.wide[i] = !!a && (this.stick[i] > STICK / 2 || probe === i * (PROBE >> 1));
    }
  }
  /** Next picture's early looks. Uses what the close look found, else the body network. */
  ahead(ok) {
    this.rods(ok);
    for (let i = 0; i < 4; i++) {
      if (!ok) { this.at[i] = null; if (i < FEET) this.known[i] = false; continue; } const n = this.near, q = i * 6, b = this.aim(i); if (Math.min(n[q + 2], n[q + 5]) > .1) { b.x = (n[q] + n[q + 3]) / 2; b.y = (n[q + 1] + n[q + 4]) / 2; }
      if (i >= FEET) { this.at[i] = this.keep(i, b); continue; }
      const p = this.spot, x = b.x, y = b.y; if (this.known[i]) { b.x += (x - p[i * 2]) * LEAD; b.y += (y - p[i * 2 + 1]) * LEAD; } p[i * 2] = x; p[i * 2 + 1] = y; this.known[i] = true; this.at[i] = this.keep(i, b);
    }
  }
  /** The looks that need not wait for the body network. */
  early(t) { const dt = this.t < 0 ? 99 : t - this.t; return this.at.map((a, i) => this.limb && this.roi && (i >= FEET || dt < QUICK) ? a : null); }
  /** One picture (already in hold(), or pass image). t: capture time in ms. → {t, dt, w, h, kp, ok, move, tip}; kp, move and tip are reused by the next call, copy them to keep them. move: see move.js, all 0 while the camera stands still. tip: end of the stick in the left and the right hand, x y confidence each, 0 = none seen. */
  push(image, t) {
    if (image) this.load(image); this.slide(t); const early = this.early(t), see = (i, a) => { if (a && this.close(i, a)) { this.limb.run(); this.take(i, a, this.limb); } }; early.forEach((a, i) => see(i, a));
    const ok = this.whole(); if (this.limb) { if (ok) for (const i of [2, 3, 0, 1]) see(i, this.stray(i, early[i])); this.ahead(ok); } return this.report(t, ok);
  }
  /** The same result as push(), with close looks sent to helpers on other threads while this one works. */
  async pushFast(t) {
    const H = this.helper; if (!H || !this.limb) return this.push(null, t); this.slide(t); const send = (i, b) => { const net = this.close(i, b); return net ? H.run(this.k.f(net.input, net.shape[0] * net.shape[1] * 3)).then(r => this.place(i, b, r)) : null; };
    const early = this.early(t), jobs = early.map((a, i) => a && send(i, a)), ok = this.whole(); await Promise.all(jobs);
    if (ok) { const late = []; for (const i of [2, 3, 0, 1]) { const b = this.stray(i, early[i]); if (b) late.push([i, b]); } const own = late.pop(), more = late.map(l => send(...l)); if (own && this.close(...own)) { this.limb.run(); this.take(...own, this.limb); } await Promise.all(more); }
    this.ahead(ok); return this.report(t, ok);
  }
  report(t, ok) {
    const { raw, kp, w, h, near } = this, f = this.flip, dt = this.t < 0 ? 0 : t - this.t; this.t = t;
    if (ok && this.limb) { const lim = this.S * .45, cal = this.limb.header.cal; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const q = i * 6 + j * 3, o = PAIR[i][j] * 3, c = near[q + 2], d = Math.hypot(near[q] - raw[o], near[q + 1] - raw[o + 1]); if (c > cal.min && (d < lim || raw[o + 2] < .3)) { const sure = raw[o + 2] > .3, m = !sure ? 1 : i < FEET ? (d < this.S * SAME ? MIX[0] : 1) : MIX[1] * clamp((.36 - d / this.S) / .24, 0, 1); raw[o] += (near[q] - raw[o]) * m; raw[o + 1] += (near[q + 1] - raw[o + 1]) * m; raw[o + 2] = chance(c, cal); } } }
    for (let j = 0; j < N; j++) { const o = f && j ? (j - 1 ^ 1) + 1 : j; kp[o * 3] = (f ? raw[j * 3] : w - raw[j * 3]) / h; kp[o * 3 + 1] = raw[j * 3 + 1] / h; kp[o * 3 + 2] = ok ? raw[j * 3 + 2] : 0; }
    const m = this.mover.move; this.move[0] = f ? m[0] : -m[0] || 0; this.move[1] = m[1]; this.move[2] = m[2]; const e = this.ends, z = this.tip; for (let i = 0; i < 2; i++) { const o = (f ? 1 - i : i) * 3; z[o] = (f ? e[i * 3] : w - e[i * 3]) / h; z[o + 1] = e[i * 3 + 1] / h; z[o + 2] = ok ? e[i * 3 + 2] : 0; }
    return { t, dt, w, h, kp, ok, move: this.move, tip: z };
  }
}
/** The other end of pushFast: a limb network on its own thread. */
export class Limb {
  static async create(file, kernel) { const l = new Limb(); l.k = await Kernel.create(kernel); l.net = new Net(l.k, file); l.res = l.k.alloc(l.net.header.K * 16); l.scr = l.k.alloc(4096); return l; }
  run(input) { const { k, net, res, scr } = this, { K, win, beta } = net.header, [H, W] = net.shape; k.f(net.input, input.length).set(input); net.run(); k.x.decode(net.t[net.header.out[0]], K, W * 2, beta, win, res, scr); k.x.decode(net.t[net.header.out[1]], K, H * 2, beta, win, res + K * 8, scr); return k.f(res, K * 4).slice(); }
}
