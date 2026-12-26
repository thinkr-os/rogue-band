import * as THREE from 'three/webgpu';
import { settings } from '../../core/settings.js';
import { LANE_HEX, LANE_HEX_CB, OPEN_HEX } from '../../core/palette.js';
import { KIND, NS } from '../../core/types.js';
import { bisect, clamp, damp, lerp, smoothstep } from '../../core/math.js';
import { BoardState, S } from './state.js';
import { createShade } from './tsl.js';
import { createParts } from './parts.js';
import { BOARD, boardSpeed } from './layout.js';
import { BOARD_LOOKS, FLAME_LOOKS, GEM_LOOKS, resolveLook } from './looks.js';
import { boardTextures } from './art/boards.js';
import { PowerSlots, Spawner, powerFx, rnd, span } from './effects.js';
import { Lettering } from './lettering.js';
import { RaidView } from './raid.js';

/** The palette, with yellow pushed towards lemon: under warm stage light it must never pass for orange. */
const LANES_LIT = LANE_HEX.map((h, k) => k === 2 ? '#ffe21c' : h);
const L = BOARD.length, BEHIND = 2.1, SLACK = 1.7;
const color = (hex, boost = 1) => { const c = new THREE.Color(hex); c.multiplyScalar(boost); return c; };
/** Pigment that comes out of the overlay's ACES curve as the palette colour, not as its pastel cousin. */
const pigment = (hex, top = .86, out = new THREE.Color()) => {
  out.set(hex); const m = Math.max(out.r, out.g, out.b), k = Math.min(1, top / m), r = out.r * k, g = out.g * k, b = out.b * k;
  const inv = (y) => { y = clamp(y, 0, .97); const A = 1 - .983729 * y, B = .0245786 - .432951 * y, C = -.000090537 - .238081 * y; return (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A); };
  const x = inv(.64304 * r + .31119 * g + .04578 * b), y = inv(.05927 * r + .93144 * g + .00929 * b), z = inv(.00596 * r + .06393 * g + .93011 * b);
  return out.setRGB(Math.max(.002, 1.76474 * x - .67577 * y - .08897 * z) * .6, Math.max(.002, -.14703 * x + 1.16025 * y - .01322 * z) * .6, Math.max(.002, -.03634 * x - .16244 * y + 1.19877 * z) * .6);
};
/** Multiplier heat: ash, brass, amber, arterial. Venom stays reserved for Villainy. */
const HEAT = ['#8b8580', '#d79a3a', '#ff7a14', '#ff2a12', '#ff5a3a'].map(h => color(h));
const lane5 = (v = 0) => [v, v, v, v, v];

/** One player's highway: owns its shader state, its instanced parts, and the translation from game events to spectacle. */
export class Board {
  constructor({ renderer, assets, slot }) {
    this.slot = slot; this.assets = assets; this.renderer = renderer; this.state = new BoardState(); this.look = { board: null, gems: null, flames: null };
    this.shade = createShade(this.state, assets.noise); this.art = boardTextures('ebony');
    this.P = createParts(this.shade, assets, this.art); this.group = new THREE.Group(); this.group.name = 'highway' + slot; this.group.matrixAutoUpdate = false; this.pools = Object.values(this.P); for (const p of this.pools) this.group.add(p.mesh);
    this.fx = new Spawner(this.P); this.powers = new PowerSlots(this.state); this.letters = new Lettering(assets.glyphs, this.P); this.raid = new RaidView(this, assets); this.group.add(this.raid.group);
    this.lootNext = { key: null, id: null, x: 0, d: 0, on: false }; this.lootShow = { key: null, x: 0, d: 0 }; this.dt = 0; this.session = null; this.off = []; this.view = null; this.now = 0; this.warm = 0; this.cbKey = null; this.laneColor = LANES_LIT.map(h => pigment(h)); this.open = pigment(OPEN_HEX);
    this.pressed = lane5(); this.flash = lane5(); this.vib = lane5(); this.hitAge = lane5(9); this.hitPow = lane5(); this.burn = lane5(); this.broke = lane5(); this.auto = lane5(); this.plY = lane5(); this.plV = lane5(); this.hoY = lane5(); this.hoV = lane5(); this.talonY = lane5(1); this.laneX = lane5(); this.rollAge = 9; this.rollN = 0; this.rollLane = 0;
    this.metal = color('#fff'); this.setLook({}); this.reset(); this.#statics();
  }

  // ---------- setup
  setLook({ board, gems, flames } = {}) {
    const b = resolveLook('board', board ?? this.look.board), g = resolveLook('gems', gems ?? this.look.gems), f = resolveLook('flames', flames ?? this.look.flames), st = this.state;
    if (b !== this.look.board) { this.art = boardTextures(b); this.P.board.mesh.material.userData.setTextures(this.art); }
    this.look = { board: b, gems: g, flames: f }; const B = BOARD_LOOKS[b], G = GEM_LOOKS[g], F = FLAME_LOOKS[f]; this.artLevel = B.art; this.sparkle = F.sparks; this.flameLane = F.lane; this.flameMid = color(F.mid);
    st.color(S.GLOWC, color(B.glow), B.gloss); st.color(S.METAL, color(G.metal), G.rough); st.color(S.CAPC, color(G.cap), G.gloss); st.set(S.GEMK, G.inner, this.rival ? 1 : 0, 0, 0); st.color(S.FLA, color(F.core), F.lane); st.color(S.FLB, color(F.mid), F.smoke); st.color(S.FLC, color(F.edge), F.height);
  }
  attach(session, { rival = false, trainer = null } = {}) {
    const own = Object.getPrototypeOf(session); if (own?.chart?.ghosts && Object.hasOwn(own, 'chart')) session = own; // a view made for a neck that could not show lessons: this one can
    this.detach(); this.session = session; this.rival = rival; this.state.set(S.GEMK, this.state.get(S.GEMK, 0), rival ? 1 : 0, 0, 0); this.reset(); this.warm = 12; this.intro = 0;
    this.off.push(session.on('*', (e, type) => this.#event(type || e.type, e))); this.raid.attach(session, trainer);
  }
  detach() { for (const f of this.off.splice(0)) f?.(); this.session = null; for (const p of this.pools) p.geometry.instanceCount = 0; for (const p of [this.P.particle, this.P.ring, this.P.bolt]) p.clear(); this.raid.detach(); }
  reset() {
    this.lo = 0; this.lastT = -1e9; this.slam = { d: 99, amp: 0, v: 26 }; this.pitch = 0; this.pitchV = 0; this.drop = 0; this.dropV = 0; this.starMix = 0; this.starFront = 0; this.starFlash = 0; this.pop = 0; this.flinch = 0; this.railLevel = 0; this.railHeat = 0; this.fever = 0; this.build = 0; this.dead = 0; this.nextArc = 0; this.swapAge = 9; this.swapFrom = 0; this.swapTo = 0; this.screwTurn = 0; this.ready = false; this.quake = 0; this.jelly = 0; this.mist = 0; this.whammy = 0; this.intro ??= 1; this.rollAge = 9; this.bumpT = 0;
    for (let k = 0; k < 5; k++) { this.pressed[k] = this.flash[k] = this.vib[k] = this.hitPow[k] = this.burn[k] = this.broke[k] = this.auto[k] = this.plY[k] = this.plV[k] = this.hoY[k] = this.hoV[k] = 0; this.hitAge[k] = 9; this.talonY[k] = 1; }
    this.powers.reset(); this.letters.reset();
  }
  /** Parts whose instances never change. */
  #statics() {
    const P = this.P, one = (p, rows) => { p.begin(); for (const r of rows) { const o = p.next(); p.array.set(r, o); } this.fixed = (this.fixed || []); this.fixed.push([p, rows.length]); };
    one(P.board, [[0, 0, 0, 0]]); one(P.rail, [[0, 0, 0, 0]]); one(P.strike, [[0, 0, 0, 0]]); one(P.overlay, [0, 1, 2].map(i => [i, 0, 0, 0])); one(P.smoke, [0, 1, 2].map(i => [i, .32 + i * .24, 0, 0]));
    one(P.railfire, Array.from({ length: 36 }, (_, i) => { const k = 17 - (i >> 1); return [i % 2 ? 1 : -1, (i * .137) % 1, .1 + k * .62 + (i % 2) * .3, .40 + ((i * 7) % 5) * .05]; }));
    one(P.bridge, [[0, .0, 0, -2, 1, 1, 1, 0, 0, 0, 0, 0]]);
    for (const [p, n] of this.fixed) { p.n = n; p.touch(0, n); }
  }
  /** Camera framing from layout.js, written in the clip convention of the running backend. */
  frame(v) {
    this.view = v; const r = this.renderer, n = 2.2, f = 70, rev = r.reversedDepthBuffer === true, gl = r.coordinateSystem === THREE.WebGLCoordinateSystem && !rev;
    const A = rev ? -n / (f - n) : gl ? (f + n) / (f - n) : f / (f - n), C = rev ? f * n / (f - n) : gl ? -2 * f * n / (f - n) : -f * n / (f - n);
    this.state.set(S.PROJ, v.sx, v.sy, v.ox, v.oy); this.state.set(S.CAM, v.h, BOARD.zs, A, C);
  }

  // ---------- events
  #event(type, e) {
    const fx = this.fx, st = this.session?.state; if (!st) return; const soft = settings.v.reduceFlashing ? .45 : 1;
    switch (type) {
      case 'hit': return this.#hit(e, soft);
      case 'miss': {
        const lanes = e.lanes ?? e.note?.lanes ?? 0; if (e.shielded) { this.#shield(); break; } this.flinch = Math.max(this.flinch, .8 * soft); this.dropV -= 1.1; this.#word('MISS', lanes, 1, .10, .05);
        for (let k = 0; k < 5; k++) if (!lanes || lanes >> k & 1) { this.vib[k] = .5; { const q = this.laneColor[k]; fx.smoke(2, this.laneX[k], .05, -.7, .10, .09, .08, .20, .2); fx.shards(9, this.laneX[k], .1, -.8, .10 + q.r * .22, .10 + q.g * .22, .10 + q.b * .22, .8); } } break;
      }
      case 'overstrum': this.flinch = Math.max(this.flinch, .55 * soft); this.dropV -= .6; for (let k = 0; k < 5; k++) this.vib[k] = Math.max(this.vib[k], .55); break;
      case 'streakLost': this.pop = 0; this.flinch = soft; this.dropV -= 2.2; this.pitchV += .10; fx.smoke(10, 0, .1, .4, .10, .09, .08, .5, 2.4); break;
      case 'shield': case 'guardUp': this.#shield(); break;
      case 'guardNote': { const d = Math.min(L, Math.max(0, (e.at - this.t) * this.speed)); for (let k = 0; k < 5; k++) if (e.lanes >> k & 1) { fx.bolt(this.laneX[k] * 1.5, 3.4, L, this.laneX[k], .2, d, .5, 1.5, .85, .25, .12, .9, .6); fx.ring(1, this.laneX[k], 0, d, .4, 2.2, .5, 1.3, .8, .3, 1.2); fx.sparks(9, this.laneX[k], .3, d, 1.4, .95, .4, 1); } break; }
      case 'guardMissed': fx.smoke(10, this.#x({ lanes: e.note.mask }), .1, 0, .16, .03, .02, .5, 1.6); break;
      case 'mult': if (e.up !== false) { this.pop = 1; const c = this.#heat(); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) fx.sparks(1, s * (BOARD.half + .16), .2, i * 1.1, c.r * 1.6, c.g * 1.6, c.b * 1.6, .75); } break;
      case 'streak': { this.pop = 1; const c = this.#heat(); fx.ring(1, 0, 0, .4, .6, 6.5, .75, c.r, c.g, c.b, 1.6); for (const s of [-1, 1]) fx.bolt(s * 2.8, .2, 0, s * 2.8, .2, 15, .5, c.r * 1.4, c.g * 1.4, c.b * 1.4, .09, .5, .3); break; }
      case 'rollTick': {
        const lanes = e.note?.lanes ?? 1; this.rollAge = 0; this.rollN = e.n ?? this.rollN + 1; let c = 0, n = 0; for (let k = 0; k < 5; k++) if (lanes >> k & 1) { c += this.laneX[k]; n++; this.flash[k] = Math.max(this.flash[k], .7 * soft); this.hitAge[k] = .02; this.hitPow[k] = .5; this.vib[k] = 1; this.plV[k] -= 2.2; const q = this.laneColor[k]; fx.sparks(4, this.laneX[k], .15, 0, q.r * 1.4 + .3, q.g * 1.4 + .3, q.b * 1.4 + .3, .9); }
        if (!lanes) fx.sparks(6, span(-2, 2), .15, 0, this.open.r * 2, this.open.g * 2, this.open.b * 2, .9); this.rollLane = n ? c / n : 0; break;
      }
      case 'sustainEnd': { const n = e.note, lanes = n?.lanes ?? 0; for (let k = 0; k < 5; k++) if (lanes >> k & 1) { if (e.complete) { const q = this.laneColor[k]; fx.ring(0, this.laneX[k], 0, 0, .3, 1.15, .32, q.r, q.g, q.b); fx.embers(5, this.laneX[k], .1, 0, q.r + .2, q.g + .2, q.b + .2); } else fx.smoke(4, this.laneX[k], .1, .1, .11, .10, .10, .26, .18); } break; }
      case 'phrase': if (e.ok) { fx.ring(2, 0, 0, .3, .5, 5.2, .7, .56, 1, .012, 1.5); fx.embers(34, 0, .2, .3, .6, 1.1, .05, 1.5); for (const s of [-1, 1]) fx.bolt(0, .3, 0, s * 2.8, .25, 6, .4, .56, 1, .05, .11, .8, .6); } else { fx.smoke(8, 0, .1, .4, .10, .12, .05, .4, 2); } break;
      case 'starReady': for (const s of [-1, 1]) { fx.bolt(s * 2.8, .2, -1, s * 2.8, .2, 13, .7, .56, 1, .05, .10, .5, .3); fx.embers(14, s * 2.7, .2, 1, .6, 1.1, .05, 1); } break;
      case 'starOn': this.starFront = -1.5; this.starFlash = soft; this.#slam(.7, false); for (let i = 0; i < 7; i++) fx.bolt(span(-2.6, 2.6), .15, 0, span(-2.7, 2.7), .2, span(4, 16), span(.35, .8), .56, 1, .06, .13, 1.1, .9); fx.embers(60, 0, .2, .5, .6, 1.1, .05, 2); fx.ring(2, 0, 0, 0, .6, 7, .9, .56, 1, .012, 1.8); break;
      case 'starOff': fx.smoke(14, 0, .1, 1, .10, .14, .04, .5, 2.3); break;
      case 'drop': this.#slam(.75 + .5 * (e.strength ?? 1), true); break;
      case 'powerOn': if (e.kind !== 'battle') this.#stamp(e.power, e.dur === 0); break;
      case 'sabotage': this.#stamp(e.id ?? e.power, false, true); if (powerFx(e.id ?? e.power).key === 'brokenstring') this.#snap(e.lane ?? 0); if (powerFx(e.id ?? e.power).key === 'pickpocket') this.powers.pulse(e.id, this.now); break;
      case 'stolen': this.powers.pulse('pickpocket', this.now); this.stealAge = 0; for (let i = 0; i < 26; i++) fx.particle(3, span(-2, 2), span(.1, .4), span(0, 5), span(1, 6), span(4, 9), span(3, 9), span(.7, 1.2), .95, .62, .18, .06, 6, .5); break;
      case 'sabotageBlocked': this.#shield(); if (e.parry) { for (const s of [-1, 0, 1]) fx.bolt(s * 1.6, .3, 0, s * 1.1, .4, L, .5, 1.5, 1.05, .4, .14, .8, .7); fx.ring(2, 0, 0, 0, .6, 6.5, .7, 1.3, .9, .35, 1.6); } break;
      case 'sabotageOff': if (e.why === 'fixed' || e.why === 'purged') { const c = powerFx(e.id).c; fx.ring(1, 0, 0, 2, 5.5, .6, .55, c[0], c[1], c[2], 1.5); fx.embers(18, 0, .1, 1, 1, .85, .6, 1.4); } break;
      case 'loot': { const c = powerFx(e.power).c; fx.ring(2, 0, 0, .2, .4, 3.6, .6, c[0], c[1], c[2]); fx.sparks(26, 0, .3, .1, 1.3, .85, .35, 1.1); this.letters.stamp(powerFx(e.power).icon, 0, 2.2, 1.0, 1.05, c, this.now); break; }
      case 'arc': { const from = e.from, to = e.note, a = this.#x(from), b = this.#x(to), d = Math.max(0, (to.t - this.t) * this.speed), d0 = Math.max(0, (from.t - this.t) * this.speed); fx.bolt(a, .25, d0, b, .25, d, .34, .30, .62, 1.15, .13, .8, 1.1); fx.bolt(a, .25, d0, b, .25, d, .22, .5, .8, 1.2, .07, 1.1, 1.3); break; }
      case 'overload': this.powers.pulse('overload', this.now); this.#slam(1, true); fx.ring(3, 0, 0, 2, 2, 9, .5, 1.6 * soft, .7 * soft, .2 * soft, 2); break;
      case 'boom': this.#slam(1.1, true); this.flinch = 1; fx.sparks(60, 0, .3, .4, 1.6, .7, .2, 1.6); fx.smoke(26, 0, .3, .5, .13, .10, .08, .8, 2.2); fx.ring(4, 0, 0, .4, .5, 4.2, 6, 1, .3, .1, 1.3); break;
      case 'aftershock': this.#slam(e.slip === false && !e.stood ? .4 : .6, true); break;
      case 'mash': { const k = e.lane ?? 0; this.vib[k] = 1; fx.sparks(7, this.laneX[k], .15, .1, 1.4, .8, .4); this.plV[k] -= 2; break; }
      case 'pump': fx.sparks(12, span(-2.4, 2.4), .2, span(0, 3), 1.5, .9, .35); this.dropV -= .8; break;
      case 'gamble': if (e.won) for (let i = 0; i < 46; i++) fx.particle(3, span(-2.4, 2.4), .2, span(-.2, 2.5), span(-2, 2), span(4, 10), span(-.5, 2), span(.8, 1.5), 1.05, .68, .20, .065, 13, .5); else if (e.lost) { this.flinch = 1; this.#slam(.6, true); } break;
      case 'notesChanged': this.lo = 0; this.lastT = -1e9; if (this.raid.live) this.raid.relaid(); else if (!e.appended) { this.swapAge = 0; this.swapFrom = e.from; this.swapTo = e.to; } break;
      case 'seek': this.reset(); this.P.particle.clear(); this.P.ring.clear(); this.P.bolt.clear(); break;
      case 'fail': this.failing = true; this.#slam(1.2, true); break;
      case 'revived': this.failing = false; break;
      case 'fc': for (let i = 0; i < 5; i++) fx.ring(1, 0, 0, i * 2, .5, 7, .8 + i * .12, 1, .75, .35, 1.6); break;
    }
  }
  #x(n) { let c = 0, k = 0; for (let i = 0; i < 5; i++) if (n.lanes >> i & 1) { c += this.laneX[i]; k++; } return k ? c / k : 0; }
  #heat() { const st = this.session.state, c = st.combo ?? Math.min(st.mult, 4); return HEAT[clamp(c - 1, 0, HEAT.length - 1)]; }
  #hit(e, soft) {
    const fx = this.fx, lanes = e.lanes ?? e.note?.lanes ?? 0, acc = e.acc, remote = e.auto === 'lightning' || e.auto === 'overload', d = remote ? Math.max(0, (e.note.t - this.t) * this.speed) : 0;
    const k0 = acc === 'perfect' ? 1 : acc === 'great' ? .74 : .5, kick = acc === 'perfect' ? 1.35 : 1; if (d > L) return;
    if (!lanes) { const o = this.open; if (!remote) for (let k = 0; k < 5; k++) { this.flash[k] = Math.max(this.flash[k], .55 * soft); this.hitAge[k] = 0; this.hitPow[k] = .42 * k0; this.plV[k] -= 2.4; this.vib[k] = .8; } fx.ring(1, 0, 0, d, .8, 3.6, .42, o.r * 1.5, o.g * 1.5, o.b * 1.5, .55); for (let i = 0; i < 6; i++) fx.sparks(3 * k0, (i - 2.5) * .9, .1, d, o.r * 2, o.g * 2, o.b * 2, .9); }
    const star = this.session.state.starActive;
    for (let k = 0; k < 5; k++) if (lanes >> k & 1) {
      const x = this.laneX[k], c = this.laneColor[k], r = c.r, g = c.g, b = c.b, m = this.flameMid, w = this.flameLane, sr = lerp(m.r, r, w) + .25, sg = lerp(m.g, g, w) + .18, sb = lerp(m.b, b, w) + .10;
      if (!remote) { this.flash[k] = 1.25 * k0 * soft; this.hitAge[k] = 0; this.hitPow[k] = k0; this.auto[k] = e.auto || this.rival ? .10 : this.auto[k]; this.plV[k] -= 5.2 * kick; this.hoV[k] -= 1.7 * kick; this.vib[k] = 1; if (e.auto === 'clone') this.talonY[k] = -.35; }
      fx.sparks((acc === 'perfect' ? 20 : acc === 'great' ? 11 : 5) * this.sparkle, x, .12, d, sr, sg, sb, .8 + k0 * .4); fx.embers((acc === 'perfect' ? 7 : 3) * this.sparkle, x, .1, d, sr, sg, sb, 1);
      fx.ring(acc === 'perfect' ? 2 : 0, x, 0, d, .42, acc === 'perfect' ? 1.22 : acc === 'great' ? 1.0 : .85, acc === 'perfect' ? .27 : .20, r + .06, g + .06, b + .06, 1); if (acc !== 'good') fx.ring(3, x, .02, d, .55, acc === 'perfect' ? 1.35 : 1.05, .12, (r + .5) * soft, (g + .45) * soft, (b + .38) * soft, 1);
      if (star && !remote && rnd() < .7) fx.bolt(x, .2, 0, x + span(-1.6, 1.6), span(.1, .9), span(2, 6), .24, .56, 1, .05, .08, .9, .5);
    }
    if (this.powers.has('bloodsucker')) for (let i = 0; i < 7; i++) fx.particle(3, this.#x({ lanes }) + span(-.2, .2), .25, d + span(-.1, .1), -span(3, 7), span(2, 4.5), span(-.2, 1.2), span(.45, .8), .75, .02, .03, .05, 9, .4);
    this.pitchV -= .012 * k0; this.dropV -= .22 * kick;
    if (!remote && !e.auto) { const ms = e.offsetMs ?? 0; if (acc === 'perfect') this.#word('PERFECT', lanes, 1, .80, .42); else if (acc === 'great') this.#word('GREAT', lanes, .92, .86, .74); else this.#word(ms < -1 ? 'EARLY' : ms > 1 ? 'LATE' : 'GOOD', lanes, .62, .58, .54); }
  }
  #word(t, lanes, r, g, b) { if (settings.v.judgementText && !this.rival) this.letters.judge(t, clamp(this.#x({ lanes }), -1.5, 1.5), r, g, b, this.now); }
  #shield() { const fx = this.fx; fx.sparks(30, 0, .3, .2, 1.3, 1.15, .9, 1.3); fx.ring(1, 0, .05, 0, 1, 3.4, .4, .95, .88, .74, .8); this.powers.pulse('ironStreak', this.now, .5); this.dropV -= .8; }
  #stamp(id, instant, bad = false) { if (id == null) return; const f = powerFx(id); if (instant) this.powers.pulse(id, this.now); this.letters.stamp(f.icon, 0, 6.2, 1.9, 1.5, f.c, this.now); this.fx.ring(bad ? 1 : 0, 0, 0, 6, 1, 4.6, .6, f.c[0], f.c[1], f.c[2], 1.5); if (bad) { this.flinch = .8; this.#slam(.45, true); } }
  #snap(k) { const x = this.laneX[k] ?? 0, c = this.laneColor[k] || this.open; this.fx.sparks(34, x, .2, 1, 1.5, 1.1, .7, 1.4); this.fx.ring(2, x, 0, .6, .2, 2.2, .4, c.r, c.g, c.b); }
  /** The whole board takes a hit: a hump runs up the neck, the near end kicks, dust jumps. */
  #slam(k, dust) { const q = k * settings.v.cameraShake; this.slam.d = -1; this.slam.amp = .17 * q; /* low enough that the crest never hides a note behind it */ this.pitchV += .30 * q; this.dropV -= 4.6 * q; if (dust) { this.fx.dust(Math.min(1.3, k)); this.fx.ring(5, 0, 0, .3, 1, 5.5, .8, .20, .17, .13, 1.9); } }

  // ---------- per frame
  update(show, t, input, extra) {
    const se = this.session, st = se.state, P = this.P, u = this.state, v = settings.v, dt = Math.min(show.dt || 0, .05), vw = st.view || {}, U = this.fx;
    this.dt = dt; this.now += dt; const now = U.now = this.now; this.t = t; const rate = extra.speed, speed = this.speed = boardSpeed(v.noteSpeed) * (se.tuning?.noteSpeed || 1) * (rate || 1), flip = !!v.leftyFlip !== !!vw.flip;
    if (t < this.lastT - .02) this.lo = 0; this.lastT = t; const warm = this.warm > 0; if (warm) this.warm--;
    if (this.cbKey !== v.colorblind) { this.cbKey = v.colorblind; (v.colorblind ? LANE_HEX_CB : LANES_LIT).forEach((h, k) => pigment(h, .86, this.laneColor[k])); this.laneColor.forEach((c, k) => u.color(S.COL0 + k, c, 1)); u.color(S.OPEN, this.open, 1); }
    U.amount = (this.rival ? .4 : 1) * (v.reduceFlashing ? .6 : 1);

    // ---- slow state
    const calm = v.reduceFlashing ? .5 : 1, beatPulse = Math.exp(-show.beatPhase * 5) * (show.playing ? 1 : .4), combo = st.combo ?? Math.min(4, st.mult), cap = Math.max(2, st.multCap || 4), step = Math.max(3, 10 + (se.tuning?.streakStep || 0));
    this.intro = Math.min(1, this.intro + dt / .85); const introE = 1 - (1 - this.intro) ** 3;
    this.starMix = damp(this.starMix, st.starActive ? 1 : 0, st.starActive ? 14 : 3.2, dt); this.starFront = st.starActive ? Math.min(34, this.starFront + dt * 34) : this.starMix < .02 ? -1.5 : this.starFront; if (st.starActive && this.starFront < 30 && this.starMix < .05) this.starFront = -1.5; this.starFlash = damp(this.starFlash, 0, 2.4, dt);
    this.fever = damp(this.fever, st.fever > 0 ? .55 + .45 * Math.min(1, st.fever * 3) : 0, 5, dt); this.build = damp(this.build, Math.max(show.build || 0, st.build || 0) * (st.fever > 0 ? 0 : 1), 5, dt); this.pop = damp(this.pop, 0, 5, dt); this.flinch = damp(this.flinch, 0, 7, dt); this.dead = damp(this.dead, st.failed || st.down ? 1 : 0, 2.2, dt);
    const prog = combo >= cap ? 1 : (st.streak % step) / step; this.railLevel = damp(this.railLevel, prog, prog < this.railLevel ? 14 : 9, dt); this.railHeat = damp(this.railHeat, (combo - 1) / (cap - 1), 6, dt);
    const heat = HEAT[clamp(combo - 1, 0, HEAT.length - 1)]; u.set(S.RAIL, damp(u.get(S.RAIL, 0), heat.r, 8, dt), damp(u.get(S.RAIL, 1), heat.g, 8, dt), damp(u.get(S.RAIL, 2), heat.b, 8, dt), .55 + this.railHeat * .9 + this.pop * .5); u.set(S.MULT, this.railHeat, this.railLevel, this.pop * calm, this.flinch);
    u.set(S.STAR, this.starMix, this.starFront, beatPulse, this.starFlash + (st.starReady ? .10 : 0)); u.set(S.TENSION, this.build, show.drop || 0, this.fever, v.reduceFlashing ? 1 : 0); u.set(S.SONG, speed, beatPulse * calm, show.bass || 0, show.energy || 0); u.set(S.TIME, now, (t * speed % L + L) % L, show.beatPhase, (show.beatInBar + show.beatPhase) / 4);
    this.#stageLight(show, dt); u.set(S.LOOK, this.artLevel * (1 + this.fever * .25), v.colorblind ? 1 : 0, L * .80, .9 * calm); u.set(S.MOD, vw.hidden ? 9.2 : -99, vw.fadeIn ? 8.4 : 999, .55 + .45 * (show.energy || 0), this.dead);
    this.mist = damp(this.mist, vw.clone || 0, 4, dt); u.set(S.FIRE, damp(u.get(S.FIRE, 0), vw.fire ? .35 + .65 * vw.fire : 0, 5, dt), vw.blackout || 0, this.mist, vw.magnet || 0);

    // ---- board body: springs, slam wave, quake, whammy bomb wobble
    this.pitchV += (-this.pitch * 190 - this.pitchV * 15) * dt; this.pitch += this.pitchV * dt; this.dropV += (-this.drop * 520 - this.dropV * 24) * dt; this.drop += this.dropV * dt; if (this.failing && this.dead > .02) { this.pitch -= this.dead * dt * .06; }
    const sl = this.slam; sl.d += dt * 26; const sAmp = sl.d < 32 ? sl.amp * Math.exp(-Math.max(0, sl.d) * .05) : 0, shake = v.cameraShake; this.quake = damp(this.quake, vw.quake || 0, 6, dt); this.jelly = damp(this.jelly, (vw.fuse || 0) * .13 + (vw.ringing || 0) * .035, 5, dt);
    const q = this.quake * shake * (.45 + .55 * beatPulse), n1 = Math.sin(now * 61) + Math.sin(now * 37.7 + 1), n2 = Math.sin(now * 53.3 + 2) + Math.sin(now * 29.1), n3 = Math.sin(now * 23.9 + 4), rumble = this.build * .012 * shake;
    u.set(S.WARP, this.view.drop, L, this.pitch, this.drop - (1 - introE) * 5 - this.dead * 1.1); u.set(S.SHAKE, n1 * (.035 * q + rumble), n2 * (.045 * q + rumble), n3 * .022 * q + this.dead * .05, this.jelly * shake); u.set(S.WAVE, sl.d, sAmp * calm, 1.7, now * 6);

    // ---- lanes
    const mask = se.heldMask ?? input?.held?.[this.player] ?? 0, wh = clamp(input?.whammy?.[this.player] ?? se.whammyV ?? 0), swapE = Math.min(1, (this.swapAge += dt) / .5); this.whammy = damp(this.whammy, wh, 26, dt); for (let k = 0; k < 5; k++) this.burn[k] = damp(this.burn[k], 0, 16, dt);
    const R = this.raid, extraOn = R.live || se.raid || warm || R.group.visible; if (extraOn) R.begin(se.raid || null, t, speed, dt); this.#notes(t, speed, swapE, warm);
    const broken = vw.brokenLane ?? -1;
    for (let k = 0; k < 5; k++) {
      this.laneX[k] = flip ? 2 - k : k - 2; const down = mask >> k & 1; this.auto[k] = Math.max(0, this.auto[k] - dt); this.pressed[k] = damp(this.pressed[k], down || this.auto[k] > 0 ? 1 : 0, 42, dt); this.flash[k] = damp(this.flash[k], 0, 11, dt); this.vib[k] = damp(this.vib[k], this.burn[k] > .4 ? .8 : this.build * .35 * beatPulse, 4.5, dt); this.hitAge[k] += dt; this.broke[k] = broken === k ? (this.broke[k] || .001) + dt : 0;
      const rest = this.pressed[k] * -.075; this.plV[k] += ((rest - this.plY[k]) * 1500 - this.plV[k] * 34) * dt; this.plY[k] = clamp(this.plY[k] + this.plV[k] * dt, -.13, .13); this.hoV[k] += (-this.hoY[k] * 1100 - this.hoV[k] * 30) * dt; this.hoY[k] += this.hoV[k] * dt;
      u.set(S.LANE0 + k, this.pressed[k], this.flash[k], this.vib[k], this.laneX[k]); u.set(S.HOT0 + k, this.burn[k], this.hitAge[k], this.hitPow[k], this.broke[k]);
    }
    this.#strike(warm); this.#bars(show, t, speed, warm); this.#screws(show, dt, warm); this.#talons(vw, now, dt, warm);
    this.powers.update(st.active, vw, this.laneX, now, dt); this.#ambient(st, now, dt);

    // ---- lettering
    if (extraOn) R.frame(this.lo, this.hi, t, speed, dt, now, warm);
    this.rollAge += dt; this.letters.frame(this, show, t, speed, now, warm);
    for (const [p, n] of this.fixed) p.geometry.instanceCount = n; let hot = warm; for (let k = 0; k < 5; k++) if (this.hitAge[k] < .9 || this.burn[k] > .01) hot = true; P.flame.begin(); if (hot) for (let k = 0; k < 5; k++) { const o = P.flame.next(), a = P.flame.array; a[o] = this.laneX[k]; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = k; } P.flame.commit(warm);
    const fire = this.fever > .01 || u.get(S.FIRE, 0) > .01 || warm; P.railfire.geometry.instanceCount = fire ? 36 : 0; P.smoke.geometry.instanceCount = u.get(S.FIRE, 1) > .003 || this.mist > .003 || warm ? 3 : 0; P.overlay.geometry.instanceCount = u.get(S.POW0, 1) + u.get(S.POW1, 1) + u.get(S.POW2, 1) > 0 || warm ? 3 : 0;
    P.particle.flush(now, warm); P.ring.flush(now, warm); P.bolt.flush(now, warm); u.flush();
  }
  #stageLight(show, dt) { // the plating picks up the show: red from one side, cold light from the other, both breathing
    const s = this.starMix, e = .55 + .6 * (show.energy || 0) + .5 * (show.bass || 0), a = extraLight(show), u = this.state; u.set(S.ENVA, lerp(1.0, .56, s) * a, lerp(.10, 1, s) * a, lerp(.045, .02, s) * a, e * .75); u.set(S.ENVB, lerp(.22, .40, s), lerp(.42, .95, s), lerp(1.0, .06, s), e * .62);
  }

  #notes(t, speed, swapE, warm) {
    const { strum, hopo, tap, shell, cage, open, roll, link, pool, tail, icon } = this.P, notes = this.session.notes, n = notes.length, tMax = t + (L + .4) / speed, tMin = t - BEHIND / speed, X = this.laneX, star = this.session.state.starActive, R = this.raid.live ? this.raid : null;
    strum.begin(); hopo.begin(); tap.begin(); shell.begin(); cage.begin(); open.begin(); roll.begin(); link.begin(); pool.begin(); tail.begin(); icon.begin();
    if (this.lo > n) this.lo = 0; if (this.lo === 0 && n && notes[0].t < t - 40) { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (notes[m].t < t - 40) a = m + 1; else b = m; } this.lo = a; }
    while (this.lo < n && notes[this.lo].holdEnd < tMin && notes[this.lo].t < tMin) this.lo++;
    let hi = this.lo; while (hi < n && notes[hi].t <= tMax) hi++; this.hi = hi;
    for (let i = hi - 1; i >= this.lo; i--) {
      const m = notes[i], state = m.state, long = m.dur > 0, endT = m.holdEnd ?? m.t + m.dur; if ((long ? endT : m.t) < tMin) continue; let dx = 0, held = null; if (R) { if (R.hides(m)) continue; dx = R.slide(m); held = m.tag?.drop ?? null; }
      const d = (m.t - t) * speed, missed = state === NS.MISSED, dropped = state === NS.DROPPED, holding = state === NS.HOLDING, isRoll = m.kind === KIND.ROLL, phrase = m.phrase >= 0 && !missed ? 1 : 0, lanes = m.lanes, dead = missed || dropped ? 1 : 0;
      let shift = 1, hop = 0; if (swapE < 1 && m.t >= this.swapFrom && m.t <= this.swapTo) { const e = 1 - (1 - swapE) ** 3; shift = e * 2 - 1; hop = Math.sin(swapE * Math.PI) * .9; }
      if (long && (state === NS.PENDING || missed || holding || dropped)) {
        const from = holding ? 0 : dropped ? Math.max(-BEHIND, ((m.heldTo ?? m.t) - t) * speed) : Math.max(-BEHIND, d), to = Math.min(L + .3, (endT - t) * speed);
        if (to > from) for (let k = 0; k < 5; k++) { if (lanes ? !(lanes >> k & 1) : k) continue; const o = tail.next(); if (o < 0) break; const a = tail.array; a[o] = lanes ? X[k] * shift + dx : 0; a[o + 1] = to; a[o + 2] = from; a[o + 3] = lanes ? k : -1; a[o + 4] = holding ? 1 : 0; a[o + 5] = dead; a[o + 6] = holding ? this.whammy : 0; a[o + 7] = lanes ? isRoll ? .40 : .155 : isRoll ? 2.1 : 1.1; a[o + 8] = phrase; a[o + 9] = isRoll ? 1 : 0; a[o + 10] = (i * .173) % 1; if (holding) { if (lanes) this.burn[k] = 1; else for (let j = 0; j < 5; j++) this.burn[j] = Math.max(this.burn[j], .6); } }
      }
      if (state !== NS.PENDING && !missed) continue; if (d < -BEHIND || d > L + .3) continue;
      const crumble = missed ? clamp((-d - .7) / 1.35) : 0, seed = (i * .6180339) % 1;
      if (!lanes) { if (isRoll) { for (let k = 0; k < 5; k++) this.#gem(roll, (k - 2) * .98, hop, d, -1, 1, 0, crumble, dead, seed); } else this.#gem(open, 0, hop, d, -1, 1, m.kind === KIND.STRUM ? 0 : 1, crumble, dead, seed); this.#pool(0, d, -1, 2.9, .62, dead ? 0 : .55, .75 * (1 - crumble)); if (phrase) for (const s of SIDES) this.#gem(shell, s * 1.7, 0, d, -2, .8, 0, 0, 0, seed); if (m.loot && !missed) this.#lootAt(m, 0, d); continue; }
      const kindPool = isRoll ? roll : m.kind === KIND.HOPO ? hopo : m.kind === KIND.TAP ? tap : strum, body = m.leader ? 0 : m.mask ?? lanes; let a = 9, b = -9, count = 0;
      for (let k = 0; k < 5; k++) { if (body >> k & 1) { const x = X[k] * shift + dx; if (x < a) a = x; if (x > b) b = x; count++; } if (!(lanes >> k & 1)) continue; const x = X[k] * shift + dx; this.#gem(kindPool, x, hop, d, k, isRoll ? 1.02 : 1, star ? .12 : 0, crumble, dead, seed + k * .13); this.#pool(x, d, k, .92, .70, dead ? 0 : m.kind === KIND.HOPO ? .62 : .44, .8 * (1 - crumble)); if (phrase) this.#gem(shell, x, hop, d, -2, 1, 0, 0, 0, seed); if ((m.loot || held !== null || m.guard) && !missed) this.#gem(cage, x, hop, d, -2, 1, 0, 0, 0, seed); }
      if (count > 1) { const o = link.next(); if (o >= 0) { const q = link.array; q[o] = (a + b) / 2; q[o + 1] = hop; q[o + 2] = d; q[o + 3] = -2; q[o + 4] = b - a; q[o + 5] = 1; q[o + 6] = 1.15; q[o + 7] = 0; q[o + 8] = 0; q[o + 9] = crumble; q[o + 10] = dead; q[o + 11] = seed; } }
      if (m.guard && !missed && state === NS.PENDING) this.#shieldAt(m, (a + b) / 2, d); else if (m.loot && !missed) this.#lootAt(m, (a + b) / 2, d);
    }
    this.#lootFlush();
    strum.commit(warm); hopo.commit(warm); tap.commit(warm); shell.commit(warm); cage.commit(warm); open.commit(warm); roll.commit(warm); link.commit(warm); pool.commit(warm); tail.commit(warm);
  }
  #gem(p, x, y, d, lane, scale, glow, crumble, dead, seed) { const o = p.next(); if (o < 0) return; const a = p.array; a[o] = x; a[o + 1] = y; a[o + 2] = d; a[o + 3] = lane; a[o + 4] = scale; a[o + 5] = 1; a[o + 6] = 1; a[o + 7] = 0; a[o + 8] = glow; a[o + 9] = crumble; a[o + 10] = dead; a[o + 11] = seed; }
  #pool(x, d, lane, w, h, light, dark) { const p = this.P.pool, o = p.next(); if (o < 0) return; const a = p.array; a[o] = x; a[o + 1] = 0; a[o + 2] = d; a[o + 3] = lane; a[o + 4] = w; a[o + 5] = h; a[o + 6] = light; a[o + 7] = dark; }
  /** A block note wears the shield, bigger than any loot, and grows a little on its way down. A kit has one on each of its two pads. */
  #shieldAt(m, x, d) { const p = this.P.icon, o = p.next(); if (o < 0) return; const a = p.array, near = clamp(1 - d / L), beat = settings.v.reduceFlashing ? 1 : 1 + .25 * Math.sin(this.now * 9); a[o] = x; a[o + 1] = 1.02 + near * .1; a[o + 2] = d; a[o + 3] = 0; a[o + 4] = (m.guard.notes.length > 1 ? .40 : .54) + near * .06; a[o + 5] = SHIELD.icon; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = 1.25 * beat; a[o + 9] = .92 * beat; a[o + 10] = .38 * beat; a[o + 11] = 1; }
  /** One floating emblem per loot run: it sits on the next note to hit and hops along as the run is played. Notes arrive far to near. */
  #lootAt(m, x, d) { const l = this.lootNext, key = m.run ?? m.loot; if (l.key !== key) { this.#lootFlush(); l.key = key; l.id = m.loot; } l.x = x; l.d = d; l.on = true; }
  #lootFlush() { const l = this.lootNext; if (!l.on) return; l.on = false; const s = this.lootShow; if (s.key !== l.key) { s.key = l.key; s.x = l.x; s.d = l.d; } else { const k = 1 - Math.exp(-this.dt * 16); s.x += (l.x - s.x) * k; s.d = l.d - s.d > 6 ? l.d : s.d + (l.d - s.d) * Math.min(1, k + .12); } l.key = null; this.#icon(l.id, s.x, s.d); }
  #icon(id, x, d) { const p = this.P.icon, o = p.next(); if (o < 0) return; const f = powerFx(id), a = p.array; a[o] = x; a[o + 1] = .80; a[o + 2] = d; a[o + 3] = 0; a[o + 4] = .30; a[o + 5] = f.icon; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = f.c[0]; a[o + 9] = f.c[1]; a[o + 10] = f.c[2]; a[o + 11] = 1; }

  #strike(warm) {
    const { housing, plunger } = this.P; housing.begin(); plunger.begin(); const st = this.session.state, broken = st.view?.brokenLane ?? -1;
    for (let k = 0; k < 5; k++) { const x = this.laneX[k], p = this.pressed[k], f = Math.min(1.6, p * .75 + this.flash[k] * .8 + this.burn[k] * .5), gone = broken === k ? 1 : this.dead; this.#gem(housing, x, .035 + this.hoY[k], 0, k, 1, f, 0, gone, k * .21); this.#gem(plunger, x, .055 + this.plY[k], 0, k, 1, f, 0, gone, k * .37); }
    housing.commit(warm); plunger.commit(warm);
  }
  #bars(show, t, speed, warm) {
    const p = this.P.bar, c = show.chart, beats = c?.tempo?.beats; p.begin(); if (!beats || beats.length < 2) return p.commit(warm); const per = c.tempo.beatsPerBar || 4, first = c.tempo.firstDownbeat || 0, n = beats.length, tMax = t + L / speed; let i = Math.max(0, bisect(beats, t - BEHIND / speed)); const base = beats[1] - beats[0];
    if (t < beats[0]) for (let k = 1; k < 24; k++) { const b = beats[0] - k * base; if (b < t - BEHIND / speed) break; if (b < tMax) this.#bar(p, (((-k - first) % per) + per) % per ? 1 : 2, (b - t) * speed); }
    for (; i < n && beats[i] <= tMax; i++) { const bar = (((i - first) % per) + per) % per === 0; this.#bar(p, bar ? 2 : 1, (beats[i] - t) * speed); const next = beats[i + 1]; if (next && (next - beats[i]) * speed > 2.1) this.#bar(p, 0, ((beats[i] + next) / 2 - t) * speed); }
    const se = c.sections; if (se) for (let k = Math.max(0, show.sectionIndex); k < se.length && se[k].t <= tMax; k++) if (se[k].t > t - BEHIND / speed && se[k].t > .05) this.#bar(p, 3, (se[k].t - t) * speed);
    p.commit(warm);
  }
  #bar(p, kind, d) { const o = p.next(); if (o >= 0) { p.array[o] = kind; p.array[o + 2] = d; } }
  #screws(show, dt, warm) { // a build tightens every screw on the rails, one jerk per beat
    const p = this.P.screw; p.begin(); this.screwTurn += dt * (this.build * 5.5 * Math.exp(-show.beatPhase * 3) + this.fever * 9); for (let i = 0; i < 14; i++) { const s = i & 1 ? 1 : -1, d = 12.6 - (i >> 1) * 2.1; this.#gem(p, s * (BOARD.half + .245), .195 - this.build * .02, d, -2, .92, 0, 0, 0, i * .11); const o = (p.n - 1) * p.stride; p.array[o + 7] = i * 1.3 + this.screwTurn * s; } p.commit(warm);
  }
  #talons(vw, now, dt, warm) {
    const p = this.P.talon, steal = this.stealAge = (this.stealAge ?? 9) + dt, on = Math.max(vw.clone || 0, steal < 1.1 ? 1 : 0); this.talonMix = damp(this.talonMix ?? 0, on, 7, dt); p.begin();
    if (this.talonMix > .01) for (let k = 0; k < 5; k++) { this.talonY[k] = damp(this.talonY[k], 1, 9, dt); const sweep = steal < 1.1 ? Math.sin(Math.min(1, steal) * Math.PI) * 4.5 : 0, idle = Math.sin(now * 2.1 + k * 1.1) * .06, x = this.laneX[k] * (.98 - .04 * Math.abs(k - 2)); this.#gem(p, x, .17 + this.talonY[k] * .30 + idle - (1 - this.talonMix) * 1.2, -.20 + sweep - (1 - this.talonMix) * 1.4, k, 1.05, clamp(1 - this.talonY[k] * 1.1), 0, 1 - this.talonMix, k * .3); const o = (p.n - 1) * p.stride; p.array[o + 5] = 1.05; p.array[o + 7] = (2 - k) * .07; }
    p.commit(warm);
  }
  /** Things that keep happening while a state lasts. */
  #ambient(st, now, dt) {
    const fx = this.fx, U = this.P, every = settings.v.reduceFlashing ? 1.1 : .32; for (let k = 0; k < 5; k++) if (this.burn[k] > .5 && rnd() < dt * 42) { const c = this.laneColor[k]; fx.sparks(2, this.laneX[k], .1, 0, c.r * 1.3 + .4, c.g * 1.3 + .35, c.b * 1.3 + .25, .75); }
    if (this.whammy > .15 && rnd() < dt * 26) for (let k = 0; k < 5; k++) if (this.burn[k] > .5) { const c = this.laneColor[k]; fx.bolt(this.laneX[k], .1, 0, this.laneX[k] + span(-.5, .5), .1, span(1.5, 4), .16, c.r + .2, c.g + .2, c.b + .2, .05, .7, .3); }
    if (st.starActive && now > this.nextArc) { this.nextArc = now + every * span(.4, 1.5); const s = rnd() < .5 ? -1 : 1, d = span(0, 12); fx.bolt(s * 2.8, .22, d, s * 2.8, .22, d + span(2, 6), span(.12, .3), .56, 1, .05, .08, .45, .35); fx.embers(2, s * 2.75, .2, span(0, 8), .6, 1.1, .05, .8); }
    if (this.powers.has('chainlightning') && rnd() < dt * 9) { const s = rnd() < .5 ? -1 : 1, d = span(0, 11); fx.bolt(s * 2.7, .2, d, s * 2.7, .2, d + span(2, 5), .16, .30, .62, 1.2, .07, .6, .3); }
    if (this.fever > .1 && rnd() < dt * 60 * this.fever) { const s = rnd() < .5 ? -1 : 1, m = this.flameMid; fx.embers(1, s * 2.8, .3, span(-.5, 10), m.r + .3, m.g + .2, m.b + .1, 1.2); }
    if (this.quake > .1 && rnd() < dt * 26) fx.particle(4, span(-2.6, 2.6), .05, span(0, 14), span(-.4, .4), span(1, 3), 0, .5, .35, .3, .24, span(.015, .04), 12, .6);
    if (U && this.powers.has('whammybomb') && rnd() < dt * 40) { const d = (st.view?.fuse || 0) * L; for (const s of SIDES) fx.sparks(1, s * 2.55, .12, d, 1.7, 1, .4, .6); }
    if (this.powers.has('ampfire') && rnd() < dt * 26) fx.embers(1, span(-2.7, 2.7), .1, span(0, 9), 1.5, .55, .1, 1.3);
  }
  dispose() { this.detach(); this.raid.dispose(); for (const p of this.pools) { p.dispose(); p.mesh.material.dispose(); } this.group.removeFromParent(); }
}
const SIDES = [-1, 1], SHIELD = powerFx('ironStreak');
const extraLight = (show) => 1 + .35 * Math.sin((show.beat || 0) * Math.PI * .5);
