import * as THREE from 'three/webgpu';
import { settings } from '../../../core/settings.js';
import { BRAND } from '../../../core/palette.js';
import { NS } from '../../../core/types.js';
import { clamp } from '../../../core/math.js';
import { DRUM_LANES, HAND_LANES, HAT, CRASH, KICK, drumHex } from '../../../drums/lanes.js';
import { Board } from '../board.js';
import { BOARD } from '../layout.js';
import { Pool, S } from '../state.js';
import { powerFx, rnd, span } from '../effects.js';
import { geometries } from '../parts.js';
import { drumGeometries, KICK as BAR } from './pads.js';
import { padMaterial, thumpMaterial } from './material.js';

const L = BOARD.length, BEHIND = 2.1, EMPTY = Object.freeze([]), SIDES = [-1, 1], LEMON = '#ffe21c';
/** Parts of the guitar neck a drummer never sees. They leave the scene, so they cost no pipeline and no draw call. */
const UNUSED = ['strum', 'hopo', 'tap', 'roll', 'link', 'tail', 'open', 'string'];
/** Notes quieter than this are drawn a size smaller. */
export const SOFT = .45;
export const laneOf = (n) => 31 - Math.clz32(n.mask);
/** Spreads the wear and the way of falling apart over the notes. Kept in a table: a frame should make no new numbers. */
const SEED = Float32Array.from({ length: 256 }, (_, i) => (i * .6180339) % 1);

/** The palette colour as pigment under the overlay's tone curve. The same sum as in ../board.js, which keeps it to itself. */
export const pigment = (hex, top = .86, out = new THREE.Color()) => {
  out.set(hex); const m = Math.max(out.r, out.g, out.b), k = Math.min(1, top / m), r = out.r * k, g = out.g * k, b = out.b * k;
  const inv = (y) => { y = clamp(y, 0, .97); const A = 1 - .983729 * y, B = .0245786 - .432951 * y, C = -.000090537 - .238081 * y; return (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A); };
  const x = inv(.64304 * r + .31119 * g + .04578 * b), y = inv(.05927 * r + .93144 * g + .00929 * b), z = inv(.00596 * r + .06393 * g + .93011 * b);
  return out.setRGB(Math.max(.002, 1.76474 * x - .67577 * y - .08897 * z) * .6, Math.max(.002, -.14703 * x + 1.16025 * y - .01322 * z) * .6, Math.max(.002, -.03634 * x - .16244 * y + 1.19877 * z) * .6);
};

/** How a drum note looks right now, or null when there is nothing to draw. One shared answer: read it before asking again. */
const LOOK = { d: .5, alpha: .5, dead: .5, crumble: .5 };   // fractions, so the engine keeps the fields as plain doubles
export function noteLook(m, t, speed, win) {
  const missed = m.state === NS.MISSED; if (m.state !== NS.PENDING && !missed) return null;
  if (!missed && m.struck !== -1) return null;                 // hit already, only not booked yet: the flame is burning
  const d = (m.t - t) * speed; if (d < -BEHIND || d > L + .3) return null;
  // Behind the line and still open: a camera may yet report the hit, so it is no miss, but it is no longer something to aim at either.
  const open = missed ? 0 : clamp((t - m.t - win) / .12); LOOK.d = d; LOOK.dead = missed ? 1 : 0; LOOK.crumble = missed ? clamp((-d - .7) / 1.35) : 0; LOOK.alpha = 1 - .65 * open; return LOOK;
}

/**
 * What a drum session looks like to a guitar neck: the same state, no notes of its own to draw, and only the events a neck should react to.
 * `strike` becomes the hit, at once; the `hit` that books it later is kept quiet.
 */
export class DrumFace {
  notes = EMPTY; heldMask = 0; whammyV = 0; raid = null;
  constructor(session) { this.s = session; this.chart = session.chart; this.src = null; this.sync(); }
  get tuning() { return this.s.tuning; }
  /** The kit hangs the way the drummer sits (drumLefty), whatever the guitarist prefers. */
  sync() { const s = this.s.state; if (this.src !== s) { this.src = s; this.state = Object.create(s); this.view = this.state.view = Object.create(s.view); } this.view.flip = (!!settings.v.drumLefty !== !!s.view.flip) !== !!settings.v.leftyFlip; }
  on(type, fn) { this.tell = fn; return () => { this.tell = null; }; }
}

/** The drummer's neck. Everything that is not a note is the guitar's: wood, rails, bars, Villainy, powers, words, flames. */
export class DrumBoard extends Board {
  constructor(o) {
    super(o); const P = this.P, B = this.shade, G = drumGeometries(), icons = o.assets.icons, quad = geometries().quad; this.group.name = 'drum highway' + o.slot; this.group.remove(this.raid.group); for (const n of UNUSED) this.group.remove(P[n].mesh);
    const round = (n, g) => { const old = P[n], p = new Pool('drum-' + n, g, old.stride / 4, old.cap, old.mesh.material, old.mesh.renderOrder); this.group.remove(old.mesh); old.dispose(); this.pools[this.pools.indexOf(old)] = P[n] = p; this.group.add(p.mesh); };
    round('housing', G.rim); round('plunger', G.skin);
    const add = (n, g, vec4s, cap, mat, order) => { const p = P[n] = new Pool(n, g, vec4s, cap, mat, order); this.pools.push(p); this.group.add(p.mesh); };
    add('thump', quad, 2, 1, thumpMaterial(B), 25.5); add('kick', G.kick, 3, 128, padMaterial(B, 'kick', icons), 14); add('collar', G.collar, 3, 128, padMaterial(B, 'collar', icons), 15); add('drum', G.drum, 3, 256, padMaterial(B, 'drum', icons), 16); add('cymbal', G.cymbal, 3, 256, padMaterial(B, 'cymbal', icons), 17);
    this.open.copy(pigment(BRAND.bone)); this.ev = { note: null, lanes: 0, acc: null, offsetMs: 0, auto: null, shielded: false }; this.face = null; this.first = 0; this.kickAge = 9; this.kickPow = 0; this.kickR = this.kickG = this.kickB = 0;
  }
  attach(session, opts = {}) { const f = new DrumFace(session); super.attach(f, { rival: opts.rival }); this.face = f; this.off.push(session.on('*', (e, type) => this.#event(type || e.type, e))); }
  detach() { super.detach(); this.face = null; }
  reset() { super.reset(); this.first = 0; this.kickAge = 9; this.kickPow = 0; }

  // ---------- events
  #event(type, e) {
    const tell = this.face?.tell; if (!tell) return; switch (type) {
      case 'strike': return e.note ? this.#hit(e, e.lane, false) : this.#air(e.pad, e.velocity);
      case 'hit': if (!e.struck) this.#hit(e, e.lane ?? laneOf(e.note), e.auto); return;      // a robot foot, a clone, lightning: nobody struck
      case 'miss': return this.#miss(e);
      case 'stray': return;                                                                    // the strike has shown it
      default: return tell(e, type);
    }
  }
  /** The stick came down and nothing was due: the pad gives way and lights up, no fire. */
  #air(pad, velocity = .7) { if (pad === KICK) { this.kickAge = 0; this.kickPow = .22; this.kickR = this.kickG = this.kickB = .5; return; } this.auto[pad] = Math.max(this.auto[pad], .07); this.flash[pad] = Math.max(this.flash[pad], .18 + .2 * velocity); this.plV[pad] -= 3; }
  #hit(e, lane, auto) {
    const m = e.note, ev = this.ev, loud = m.accent && !auto; ev.note = m; ev.acc = e.acc; ev.offsetMs = e.offsetMs; ev.auto = auto || null;
    if (lane === KICK) return this.#kicked(e, auto, loud);
    ev.lanes = 1 << lane; this.face.tell(ev, 'hit'); if (auto === 'lightning' || auto === 'overload') return; this.auto[lane] = Math.max(this.auto[lane], .07);
    if (loud) { const x = this.laneX[lane], c = this.laneColor[lane], k = settings.v.reduceFlashing ? .5 : 1; this.fx.ring(1, x, .03, 0, .55, 1.95, .34, (c.r + .5) * k, (c.g + .47) * k, (c.b + .42) * k, 1); this.fx.sparks(12, x, .2, 0, 1.5, 1.3, 1, 1.45); this.dropV -= .5; }
  }
  /** The foot: a beam along the whole strike line and a thud through the wood. It leaves the five pads alone, or every kick would look like five hits. */
  #kicked(e, auto, loud) {
    const fx = this.fx, acc = e.acc, k0 = acc === 'perfect' ? 1 : acc === 'great' ? .78 : .56, soft = settings.v.reduceFlashing ? .5 : 1, far = auto === 'lightning' || auto === 'overload', d = far ? Math.max(0, (e.note.t - this.t) * this.speed) : 0, o = this.open; if (d > L) return;
    if (far) { fx.ring(1, 0, 0, d, .8, 3.2, .4, o.r * 1.4, o.g * 1.4, o.b * 1.4, .55); return; }
    const venom = e.note.phrase >= 0 || this.session.state.starActive; this.kickAge = 0; this.kickPow = k0 * soft * (loud ? 1.35 : 1); this.kickR = venom ? .56 : 1; this.kickG = venom ? 1 : .86; this.kickB = venom ? .10 : .66;
    for (const s of SIDES) fx.sparks(loud ? 9 : 5, s * 2.35, .1, 0, o.r * 1.9, o.g * 1.8, o.b * 1.5, .8 + k0 * .3); this.dropV -= (loud ? 1.15 : .7) * settings.v.cameraShake;
    if (!auto) { const ms = e.offsetMs ?? 0; if (acc === 'perfect') this.#say('PERFECT', 1, .80, .42); else if (acc === 'great') this.#say('GREAT', .92, .86, .74); else this.#say(ms < -1 ? 'EARLY' : ms > 1 ? 'LATE' : 'GOOD', .62, .58, .54); }
  }
  #miss(e) {
    const lane = laneOf(e.note), ev = this.ev; if (lane !== KICK || e.shielded) { ev.note = e.note; ev.lanes = lane === KICK ? 0 : 1 << lane; ev.shielded = !!e.shielded; this.face.tell(ev, 'miss'); ev.shielded = false; return; }
    const fx = this.fx, o = this.open; this.flinch = Math.max(this.flinch, .8 * (settings.v.reduceFlashing ? .45 : 1)); this.dropV -= 1.1; this.#say('MISS', 1, .10, .05); for (let i = -2; i <= 2; i++) { fx.smoke(1, i, .05, -.7, .10, .09, .08, .22, .3); fx.shards(3, i, .1, -.8, o.r * .4, o.g * .4, o.b * .4, .8); }
  }
  #say(word, r, g, b) { if (settings.v.judgementText && !this.rival) this.letters.judge(word, 0, r, g, b, this.now); }

  // ---------- per frame
  update(show, t, input, extra) {
    const warm = this.warm > 0, v = settings.v; if (this.cbKey !== v.colorblind) { this.cbKey = v.colorblind; for (let k = 0; k < HAND_LANES; k++) { pigment(DRUM_LANES[k].color === 2 && !v.colorblind ? LEMON : drumHex(k, v.colorblind), .86, this.laneColor[k]); this.state.color(S.COL0 + k, this.laneColor[k], 1); } this.state.color(S.OPEN, this.open, 1); }
    if (t < this.lastT - .02) this.first = 0; this.face.sync(); super.update(show, t, null, extra); this.#pads(t, this.speed, warm); this.#thump(warm);
  }
  #pads(t, speed, warm) {
    const { kick, collar, drum, cymbal, shell, cage, pool, icon } = this.P, s = this.face.s, notes = s.notes, n = notes.length, tMax = t + (L + .4) / speed, tMin = t - BEHIND / speed, X = this.laneX, win = s.win || .1, swapE = Math.min(1, this.swapAge / .5);
    kick.begin(); collar.begin(); drum.begin(); cymbal.begin(); shell.begin(); cage.begin(); pool.begin(); icon.begin(); this.shown = 0;
    if (this.first > n) this.first = 0; while (this.first < n && notes[this.first].t < tMin) this.first++; let hi = this.first; while (hi < n && notes[hi].t <= tMax) hi++;
    for (let i = hi - 1; i >= this.first; i--) {
      const m = notes[i], q = noteLook(m, t, speed, win); if (q === null) continue; this.shown++; const lane = laneOf(m), d = q.d, dead = q.dead, crumble = q.crumble, alpha = q.alpha, seed = SEED[i & 255], phrase = m.phrase >= 0 && !dead, loot = m.loot && !dead, loud = m.accent;
      if (lane === KICK) { this.#put(kick, 0, 0, d, -1, 1, loud ? 1.35 : 1, loud ? 1.45 : 1, (loud ? 1 : 0) + (phrase ? 2 : 0), alpha, crumble, dead, seed); this.#shade(0, d, -1, 2.9, loud ? .62 : .48, dead ? 0 : loud ? .6 : .34, .75 * (1 - crumble) * alpha); if (loot) this.#emblem(m, 0, d); continue; }
      let shift = 1, hop = 0; if (swapE < 1 && m.t >= this.swapFrom && m.t <= this.swapTo) { const e = 1 - (1 - swapE) ** 3; shift = e * 2 - 1; hop = Math.sin(swapE * Math.PI) * .9; }
      const x = X[lane] * shift, size = (loud ? 1.08 : m.vel < SOFT ? .82 : 1) * (m.rusted ? .78 : 1), up = loud ? 1.3 : 1;
      this.#put(lane === HAT || lane === CRASH ? cymbal : drum, x, hop, d, lane, size, up * size, size, loud ? 1 : 0, alpha, crumble, dead, seed); if (loud) this.#put(collar, x, hop, d, lane, 1, 1, 1, 1, alpha, crumble, dead, seed);
      this.#shade(x, d, lane, loud ? 1.18 : .92, loud ? .92 : .70, dead ? 0 : loud ? .85 : .44, .8 * (1 - crumble) * alpha); if (phrase) this.#crown(shell, x, hop, d, loud ? 1.12 : 1, seed); if (loot) { this.#crown(cage, x, hop, d, 1, seed); this.#emblem(m, x, d); }
    }
    this.#emblemOut(); kick.commit(warm); collar.commit(warm); drum.commit(warm); cymbal.commit(warm); shell.commit(warm); cage.commit(warm); pool.commit(warm); icon.commit(warm);
  }
  #put(p, x, y, d, lane, sx, sy, sz, trim, alpha, crumble, dead, seed) { const o = p.next(); if (o < 0) return; const a = p.array; a[o] = x; a[o + 1] = y; a[o + 2] = d; a[o + 3] = lane; a[o + 4] = sx; a[o + 5] = sy; a[o + 6] = sz; a[o + 7] = trim; a[o + 8] = alpha; a[o + 9] = crumble; a[o + 10] = dead; a[o + 11] = seed; }
  /** Villainy crown or loot cage: the guitar's own, in the guitar's instance layout. */
  #crown(p, x, y, d, size, seed) { const o = p.next(); if (o < 0) return; const a = p.array; a[o] = x; a[o + 1] = y; a[o + 2] = d; a[o + 3] = -2; a[o + 4] = size; a[o + 5] = 1; a[o + 6] = size; a[o + 7] = 0; a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = 0; a[o + 11] = seed; }
  /** Dark wood below a note, and its light on it. */
  #shade(x, d, lane, w, h, light, dark) { const p = this.P.pool, o = p.next(); if (o < 0) return; const a = p.array; a[o] = x; a[o + 1] = 0; a[o + 2] = d; a[o + 3] = lane; a[o + 4] = w; a[o + 5] = h; a[o + 6] = light; a[o + 7] = dark; }
  /** One floating emblem per loot run, on its next note. Notes arrive far to near. */
  #emblem(m, x, d) { const l = this.lootNext, key = m.run ?? m.loot; if (l.key !== key) { this.#emblemOut(); l.key = key; l.id = m.loot; } l.x = x; l.d = d; l.on = true; }
  #emblemOut() {
    const l = this.lootNext, s = this.lootShow; if (!l.on) return; l.on = false; if (s.key !== l.key) { s.key = l.key; s.x = l.x; s.d = l.d; } else { const k = 1 - Math.exp(-this.dt * 16); s.x += (l.x - s.x) * k; s.d = l.d - s.d > 6 ? l.d : s.d + (l.d - s.d) * Math.min(1, k + .12); } l.key = null;
    const p = this.P.icon, o = p.next(); if (o < 0) return; const f = powerFx(l.id), a = p.array; a[o] = s.x; a[o + 1] = .80; a[o + 2] = s.d; a[o + 3] = 0; a[o + 4] = .30; a[o + 5] = f.icon; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = f.c[0]; a[o + 9] = f.c[1]; a[o + 10] = f.c[2]; a[o + 11] = 1;
  }
  #thump(warm) { const p = this.P.thump; this.kickAge += this.dt; p.begin(); if (this.kickAge < .6 && this.kickPow > 0) { const o = p.next(), a = p.array; a[o] = this.kickAge; a[o + 1] = this.kickPow; a[o + 2] = 0; a[o + 3] = 0; a[o + 4] = this.kickR; a[o + 5] = this.kickG; a[o + 6] = this.kickB; a[o + 7] = 1; } p.commit(warm); }
}
