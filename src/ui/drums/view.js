import { h } from '../core/dom.js';
import { DRUM_LANES, KICK, drumHex } from '../../drums/lanes.js';
import { J } from '../../drums/joints.js';
import { Body, SEE } from './body.js';
import { keyName } from './words.js';
/**
 * The mirror: the live picture with bones drawn over the player and the kit hanging in the air round them. One rig, one <video>, so only the
 * view that was mounted last shows the picture. draw() costs well under a millisecond and touches nothing but its own canvas.
 */
const SKULL = new Path2D('M24 3C12.500 3 5 10.800 5 21c0 5.400 2.300 9.300 6 12v6.500C11 42 12.600 44 15 44h18c2.400 0 4-2 4-4.500V33c3.700-2.700 6-6.600 6-12C43 10.800 35.500 3 24 3ZM16 18c3.300 0 5.700 2.300 5.700 5.500S19.300 29 16 29s-5.700-2.200-5.700-5.500S12.700 18 16 18Zm16 0c3.300 0 5.700 2.300 5.700 5.500S35.300 29 32 29s-5.700-2.200-5.700-5.500S28.700 18 32 18Zm-8 9 3.400 6.500h-6.800L24 27Zm-6.500 10h2.600v7h-2.600v-7Zm5.200 0h2.600v7h-2.600v-7Zm5.200 0h2.600v7h-2.600v-7Z');
const BONES = [[J.hipL, J.kneeL], [J.kneeL, J.ankleL], [J.ankleL, J.toeL], [J.hipR, J.kneeR], [J.kneeR, J.ankleR], [J.ankleR, J.toeR], [J.shoulderL, J.hipL], [J.shoulderR, J.hipR], [J.hipL, J.hipR], [J.shoulderL, J.shoulderR], [J.shoulderL, J.elbowL], [J.elbowL, J.wristL], [J.shoulderR, J.elbowR], [J.elbowR, J.wristR]];
const INK = '#0b0a0c', BONE = '#efe6d2', BLOOD = '#ff3019', WOOD = '#d9a45b', TAU = Math.PI * 2;
/** Where a pad's name goes, so that no two sit on top of each other: above the high ones, below the low ones. */
const NAME_UP = [false, false, true, true, false];
export class CamView {
  /** small: the inset in a song. names: write on the pads. follow: move in on the player instead of showing the whole room. */
  constructor(rig, { small = false, names = !small, follow = false, cls = '' } = {}) {
    this.rig = rig; this.small = small; this.names = names; this.follow = follow; this.canvas = h('canvas'); this.g = this.canvas.getContext('2d'); this.shade = h('div.dk-shade'); this.box = h('div.dk-pic'); this.el = h('div.dk-cam', { class: `${cls} ${small ? 'small' : ''}` }, this.box, this.shade, this.canvas);
    this.body = new Body({ lefty: rig.S.get('drumLefty'), places: rig.places }); this.glow = new Float32Array(6); this.hot = new Float32Array(6); this.lanes = null; this.target = null; this.pads = true; this.off = [rig.on('frame', f => { this.body.update(f); this.dirty = true; }), rig.on('hit', h => this.flash(h.lane, h.velocity)), rig.S.on('drumLefty', v => { this.body.lefty = v; }), rig.on('change', () => { this.body.places = rig.places; })];
    this.w = 0; this.last = performance.now(); this.lens = { z: 1, x: 0, y: 0 }; this.aim = { z: 1, x: 0, y: 0 }; if (rig.frame) this.body.update(rig.frame);
  }
  /** Bring the picture here. Call after the element is on the page. */
  mount() { this.box.append(this.rig.video); this.rig.replay(); this.resize(); return this; }
  resize() { const d = Math.min(1.5, devicePixelRatio || 1), w = Math.round(this.canvas.offsetWidth * d), hh = Math.round(this.canvas.offsetHeight * d); if (w && (w !== this.w || hh !== this.h)) { this.canvas.width = this.w = w; this.canvas.height = this.h = hh; this.dirty = true; } }
  dispose() { this.off.forEach(f => f?.()); this.off = []; }
  flash(lane, v = .7) { this.hot[lane] = Math.min(1, .55 + v * .5); this.dirty = true; }
  refit() { this.body.places = this.rig.places; this.body.lefty = this.rig.S.get('drumLefty'); }
  /**
   * Which part of the picture is shown. Moves in on head, hands and pads, and back out for the feet when the kick is asked for. It only sets off when the
   * player has really moved, then glides; the picture never breathes with them. Units: shares of the view, z = zoom.
   */
  #look(dt) {
    const b = this.body, L = this.lens, T = this.aim; let q = { z: 1, x: 0, y: 0 };
    if (this.follow && !b.fresh && b.sw > .02 && (this.w / this.h) / b.aspect < 1.3) {
      const feet = this.target === KICK, top = b.neck.y - b.sw * (this.small ? 1.4 : 1.75), bottom = b.neck.y + b.sw * (feet ? 4.1 : this.small ? 1.95 : 2.5), z = Math.max(1, Math.min(2.6, 1 / Math.max(.2, bottom - top), b.aspect / (b.sw * 4.3))), half = .5 / z, cx = b.neck.x / b.aspect, cy = Math.min(1, bottom) - half; q = { z, x: Math.max(0, Math.min(1 - 2 * half, cx - half)), y: Math.max(0, Math.min(1 - 2 * half, cy - half)) };
    }
    if (Math.abs(q.z / T.z - 1) > .1 || Math.hypot(q.x - T.x, q.y - T.y) * T.z > .09) this.aim = q; const k = this.seenOnce ? 1 - Math.exp(-dt / .22) : 1; if (!b.fresh) this.seenOnce = true; const n = this.aim; let moved = false;
    for (const i of ['z', 'x', 'y']) { const d = n[i] - L[i]; if (Math.abs(d) < .0008) { if (d) { L[i] = n[i]; moved = true; } } else { L[i] += d * k; moved = true; } } if (moved) { this.dirty = true; this.box.style.transform = L.z === 1 ? '' : `scale(${L.z.toFixed(4)}) translate(${(-L.x * 100).toFixed(3)}%, ${(-L.y * 100).toFixed(3)}%)`; }
  }

  draw(now = performance.now()) {
    const dt = Math.min(.1, (now - this.last) / 1000); this.last = now; let busy = false; for (let i = 0; i < 6; i++) if (this.hot[i] > 0) { this.hot[i] = Math.max(0, this.hot[i] - dt * (this.calm ? 2 : 4)); busy = true; } if (!this.w) this.resize(); if (!this.w) return false; this.#look(dt); if (!this.dirty && !busy && this.target === null) return false; this.dirty = false;
    const g = this.g, H = this.h, W = this.w, b = this.body, L = this.lens, s0 = Math.max(H, W / b.aspect), sx = s0 * L.z, ox = (W - b.aspect * s0) / 2 * L.z - L.x * W * L.z, oy = (H - s0) / 2 * L.z - L.y * H * L.z; this.S = sx; this.low = (H - oy) / sx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); if (!this.rig.running && !this.demo) return true; g.setTransform(sx, 0, 0, sx, ox, oy); g.lineCap = g.lineJoin = 'round';
    this.calm = this.rig.S.get('reduceFlashing'); const kit = this.pads && !b.fresh && now - this.rig.person < 1200, on = kit ? [3, 2, 1, 4, 0].filter(l => !this.lanes || this.lanes.includes(l)) : []; this.words = []; if (kit) this.#kick(g, now); for (const l of on) this.#pad(g, l, now); if (b.seen) this.#bones(g); if (b.sw * sx > H * .1 || this.target !== null) for (const w of this.words) this.#word(g, ...w); return true;
  }
  #bones(g) {
    const b = this.body, u = Math.min(.03, b.sw * .1) * (this.small ? 1.5 : 1), J_ = (i) => b.joint(i), line = (p, q, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); };
    for (const pass of [0, 1]) for (const [i, j] of BONES) { const p = J_(i), q = J_(j), c = Math.min(p.c, q.c); if (c < .2) continue; g.globalAlpha = c < SEE ? .3 : pass ? .95 : .8; line(p, q, pass ? u * .62 : u * 1.35, pass ? BONE : INK); }
    g.globalAlpha = 1; for (let q = 0; q < 2; q++) this.#stick(g, b.stick(q));
    const n = J_(J.nose); if (n.c > SEE) { const s = b.sw * (this.small ? .82 : .74) / 48; g.save(); g.translate(n.x - 24 * s, n.y - 25 * s); g.scale(s, s); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(SKULL); g.fillStyle = INK; g.fillRect(9, 16, 30, 24); g.fillStyle = BONE; g.fill(SKULL, 'evenodd'); g.restore(); }
  }
  /** What the drum has to feel is the red tip: of the stick in the hand, or of one that is drawn into an empty hand and goes where a real one would. The game counts the same point (src/drums/strike/features.js). */
  #stick(g, k) {
    if (k.c <= SEE) return; const w = this.body.sw * (this.small ? .1 : .075), dx = k.tx - k.x, dy = k.ty - k.y, l = Math.hypot(dx, dy) || 1e-6, nx = -dy / l, ny = dx / l, bx = k.x - dx * .3, by = k.y - dy * .3, shape = (a, z) => { g.beginPath(); g.moveTo(bx + nx * a, by + ny * a); g.lineTo(k.tx + nx * z, k.ty + ny * z); g.arc(k.tx, k.ty, z, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true); g.lineTo(bx - nx * a, by - ny * a); g.closePath(); };
    if (!k.held) { g.fillStyle = INK; shape(w * .95, w * .7); g.fill(); g.fillStyle = WOOD; shape(w * .6, w * .36); g.fill(); g.fillStyle = INK; g.beginPath(); g.arc(k.x, k.y, w * 1.25, 0, TAU); g.fill(); g.fillStyle = BONE; g.beginPath(); g.arc(k.x, k.y, w * .85, 0, TAU); g.fill(); }
    const r = this.body.sw * (this.small ? .13 : .1); g.fillStyle = INK; g.beginPath(); g.arc(k.tx, k.ty, r * 1.4, 0, TAU); g.fill(); g.fillStyle = BLOOD; g.beginPath(); g.arc(k.tx, k.ty, r, 0, TAU); g.fill(); g.fillStyle = BONE; g.beginPath(); g.arc(k.tx - r * .3, k.ty - r * .32, r * .28, 0, TAU); g.fill();
  }
  #pad(g, l, now) {
    const b = this.body, p = b.pad(l), col = drumHex(l, this.rig.S.get('colorblind')), cym = l === 1 || l === 3, over = b.over(l), hot = this.hot[l], tgt = this.target === l, dim = this.target !== null && !tgt; this.glow[l] += (over - this.glow[l]) * .4; const beat = tgt ? this.calm ? .5 : .5 + .5 * Math.sin(now / 95) : 0, lit = Math.max(this.glow[l] * .55, hot, tgt ? .28 + beat * .2 : 0), lw = Math.max(.004, b.sw * .035) * (this.small ? 1.5 : 1), sink = hot * p.ry * .5;
    g.globalAlpha = dim ? .28 : 1; g.save(); g.translate(p.x, p.y + sink); if (cym) g.rotate((l === 1 ? -.1 : .12) * (b.lefty ? -1 : 1) + (this.calm ? 0 : hot * .16));
    if (!cym) { const dh = p.ry * 1.9; g.beginPath(); g.moveTo(-p.rx, 0); g.lineTo(-p.rx * .96, dh); g.ellipse(0, dh, p.rx * .96, p.ry, 0, Math.PI, 0, true); g.lineTo(p.rx, 0); g.fillStyle = 'rgba(11,10,12,.42)'; g.fill(); g.setLineDash([lw * 2.4, lw * 2.4]); g.lineWidth = lw * .7; g.strokeStyle = col; g.stroke(); g.setLineDash([]); }
    g.beginPath(); g.ellipse(0, 0, p.rx, p.ry, 0, 0, TAU); g.fillStyle = 'rgba(11,10,12,.5)'; g.fill(); const a = g.globalAlpha; g.globalAlpha = a * (.16 + lit * .8); g.fillStyle = col; g.fill(); g.globalAlpha = a; g.lineWidth = lw * 2.1; g.strokeStyle = INK; g.stroke(); g.lineWidth = lw * (1 + lit * .7); g.strokeStyle = col; g.stroke();
    if (cym) { g.beginPath(); g.ellipse(0, -p.ry * .25, p.rx * .17, p.ry * .62, 0, 0, TAU); g.fillStyle = col; g.fill(); g.lineWidth = lw * .5; g.strokeStyle = INK; g.stroke(); }
    if (hot > 0 && !this.calm) { g.globalAlpha = a * hot; const r = 1 + (1 - hot) * .55; g.beginPath(); g.ellipse(0, 0, p.rx * r, p.ry * r, 0, 0, TAU); g.lineWidth = lw; g.strokeStyle = BONE; g.stroke(); g.globalAlpha = a; } g.restore();
    if (this.names && !dim) { const up = NAME_UP[l], size = this.#size(tgt); this.words.push([DRUM_LANES[l].name, p.x, up ? p.y - p.ry * (cym ? 1.6 : 1.2) - size * .55 : p.y + (cym ? p.ry * 1.4 + size * .55 : p.ry * 1.75), size]); }
    g.globalAlpha = 1;
  }
  /** Height of a name: a share of the body, but never too small to read from the drum stool. */
  #size(big) { return Math.max(this.body.sw * (big ? .3 : .19), this.h * (big ? .075 : .046) / this.S); }
  /** Text is laid out in canvas pixels: fonts of a few hundredths of a unit are not a thing. */
  #word(g, t, x, y, size) { const S = this.S; g.save(); g.scale(1 / S, 1 / S); g.font = `900 ${Math.max(12, size * S).toFixed(1)}px "Big Shoulders Stencil", "Big Shoulders", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = Math.max(3, size * S * .24); g.strokeStyle = INK; const s = t.toUpperCase(); g.strokeText(s, x * S, y * S); g.fillStyle = BONE; g.fillText(s, x * S, y * S); g.restore(); }
  #kick(g, now) {
    const b = this.body, mode = this.rig.kick, k = b.kick(mode), hot = this.hot[KICK], tgt = this.target === KICK, dim = this.target !== null && !tgt, lw = Math.max(.004, b.sw * .035) * (this.small ? 1.5 : 1); if (mode === 'self' || this.lanes && !this.lanes.includes(KICK)) return; const y = Math.min(k.y, this.low - b.sw * .09) + hot * .008, hgt = b.sw * .13, beat = tgt ? this.calm ? .5 : .5 + .5 * Math.sin(now / 95) : 0;
    g.globalAlpha = dim ? .28 : 1; if (mode === 'knee' && k.ok) { g.beginPath(); g.ellipse(k.x, k.y, k.rx, k.rx * .62, 0, 0, TAU); g.lineWidth = lw * 2.4; g.strokeStyle = INK; g.stroke(); g.lineWidth = lw * (1.1 + hot + beat * .6); g.strokeStyle = BONE; g.stroke(); g.globalAlpha *= .12 + hot * .7 + beat * .2; g.fillStyle = BONE; g.fill(); g.globalAlpha = dim ? .28 : 1; if (this.names && !dim) this.words.push(['Kick', k.x, k.y + k.rx * .95, this.#size(tgt)]); g.globalAlpha = 1; return; }
    g.fillStyle = INK; g.fillRect(k.x - k.rx - lw, y - hgt / 2 - lw, k.rx * 2 + lw * 2, hgt + lw * 2); g.globalAlpha *= .6 + Math.max(hot, beat) * .4; g.fillStyle = BONE; g.fillRect(k.x - k.rx, y - hgt / 2, k.rx * 2, hgt); g.globalAlpha = dim ? .28 : 1;
    if (this.names && !dim) { const size = this.#size(tgt); this.words.push([mode === 'key' ? `Kick: ${keyName(this.rig.S.get('drumKickKey'))}` : 'Kick', k.x, y - hgt / 2 - size * .6, size]); } g.globalAlpha = 1;
  }
}
