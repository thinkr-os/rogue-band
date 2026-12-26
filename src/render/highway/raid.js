import * as THREE from 'three/webgpu';
import { clamp, damp } from '../../core/math.js';
import { NS } from '../../core/types.js';
import { settings } from '../../core/settings.js';
import { Pool } from './state.js';
import { geometries } from './parts.js';
import { sheet } from './geometry.js';
import { hexRGB, span } from './effects.js';
import { BOARD } from './layout.js';
import { foeMaterial, markMaterial, stripMaterial } from './raid-fx.js';
import { INTENT, REWARD, ROOM, RUNE_RGB, iconCell, shapeCell } from './raid-art.js';

const L = BOARD.length, EDGE = BOARD.half - .16, { PENDING, HOLDING, MISSED } = NS;
/** Colours are second to shape everywhere: every threat keeps a silhouette of its own. */
const RED = [.95, .035, .018], HOT = [1, .07, .015], GOLD = [1, .56, .07], AMBER = [1, .30, .015], PALE = [.95, .88, .74], COLD = [.40, .44, .50], STEEL = [.72, .74, .78], CURSED = [.42, .14, .95], BRASS = [.88, .52, .12], CARD = [.80, .73, .58], BLACK = [.012, .010, .012], WARM = [1, .80, .42], WOOD = [.42, .27, .14], CELL = {};
for (const n of ['talon', 'scythe', 'fence', 'hand', 'fangs', 'jaws', 'key', 'bracket', 'shackle', 'padlock', 'arch', 'tag', 'scroll', 'disc', 'hook', 'plank', 'ghost', 'halo']) CELL[n] = shapeCell(n);
const RUNES = Object.fromEntries(Object.entries(RUNE_RGB).map(([k, v]) => [k, hexRGB(v)])), SIGN = { door: 'arch', ware: 'tag', deal: 'scroll' }, paint = new Map();
/** Paint from the dungeon, some of it nearly black: lifted until it reads against a dark venue. */
const tone = (hex) => { let c = paint.get(hex); if (!c) { c = hexRGB(hex); const m = Math.max(...c, .001); if (m < .5) c = c.map(v => v * Math.min(6, .5 / m)); paint.set(hex, c); } return c; };
/** The picture on a door, a ware or a deal. */
const picture = (kind, o) => iconCell(o.sign ? ROOM[o.sign.type] || 'question' : o.icon || (kind === 'deal' ? 'contract' : REWARD[o.kind] || 'bag'));
const FOE = (f) => iconCell(f.icon?.startsWith('hero') && iconCell(f.icon) === iconCell('question') ? 'crown' : f.icon || 'mask');
const numbers = Array.from({ length: 1000 }, (_, i) => String(i)), digits = (n) => numbers[clamp(Math.round(n), 0, 999)];

/**
 * What a raid and a training session add to the neck. Read from `session.raid` (src/dungeon/raid) and from `session.chart.ghosts / riffs` (src/training).
 * Additive: it owns its draw calls, moves no note, and while neither is there it is one test a frame.
 *   notes   claws and their kin, vault shackles, drops, signs behind door, ware and deal gems
 *   lanes   chains, limelight, wire on a live fret, planks on a boarded one, chevrons on a fret that plays itself, runes under the frets
 *   far end foes: health, shield, next move and how soon
 *   lessons outlines of notes that are only shown, nothing at all in rounds by ear, a thin ring under the notes a riff is about
 */
export class RaidView {
  constructor(board, assets) {
    const B = board.shade, quad = geometries().quad, mark = markMaterial(B, assets.raid), P = this.P = {
      strip: new Pool('raid-strip', sheet(1, 24), 3, 32, stripMaterial(B), 7.4), decal: new Pool('raid-decal', quad, 3, 160, mark, 7.6), foe: new Pool('raid-foe', quad, 4, 12, foeMaterial(B, assets.raid), 6.5),
      mark: new Pool('raid-mark', quad, 3, 288, mark, 23.5), text: new Pool('raid-text', quad, 4, 64, board.P.text.mesh.material, 30.5),
    };
    this.b = board; this.pools = Object.values(P); this.group = new THREE.Group(); this.group.name = 'raid'; this.group.matrixAutoUpdate = false; for (const p of this.pools) this.group.add(p.mesh);
    this.live = false; this.raid = null; this.off = []; this.slots = Array.from({ length: 12 }, () => ({ uid: -1, x: 0, y: 0, a: 0, hp: 1, hurt: 0, size: 0, set: false, seen: 0 }));
    this.oldT = new Float64Array(256); this.oldM = new Uint8Array(256); this.nowT = new Float64Array(256); this.nowM = new Uint8Array(256); this.focusT = new Float64Array(256); this.focusM = new Uint8Array(256); this.actId = new Float64Array(24); this.actAt = new Float64Array(24); this.hideA = new Float64Array(8); this.hideB = new Float64Array(8);
    this.rev = { no: -1, d0: 0, d1: 0, left: 0, o: 0 }; this.chain = [0, 0, 0, 0, 0]; this.pulse = [0, 0, 0, 0, 0]; this.hasRune = [0, 0, 0, 0, 0]; this.own = [0, 0, 0, 0, 0]; this.drops = Array.from({ length: 4 }, () => ({ run: null, x: 0, d: 0, tx: 0, td: 0, k: 1, seen: -1 })); this.reset();
  }
  reset() {
    this.oldN = this.nowN = this.oldAt = 0; this.morph = 9; this.focusN = this.focusI = 0; this.actId.fill(-1); this.actI = 0; this.hidden = 0; this.chain.fill(0); this.pulse.fill(0); this.own.fill(0); this.lit = 0; this.litLane = -1; this.nextLane = -1; this.nextT = 0; this.wire = this.nailed = 0; this.wireLane = this.nailLane = -1; this.frameNo = 0;
    for (const s of this.slots) { s.uid = -1; s.a = 0; s.set = false; } for (const d of this.drops) { d.run = null; d.seen = -1; }
  }

  // ---------- comings and goings
  attach(session, trainer) {
    this.detach(); const c = session.chart; this.lesson = c?.ghosts && c?.riffs ? c : null; this.live = !!(this.lesson || session.raid); this.group.visible = true;
    if (this.lesson && trainer?.on) { const f = trainer.on('riff', e => this.#riff(e)); if (f) this.off.push(f); }
  }
  detach() { for (const f of this.off.splice(0)) f?.(); this.offRaid?.(); this.offRaid = null; this.raid = this.lesson = null; this.live = false; this.reset(); for (const p of this.pools) p.geometry.instanceCount = 0; }
  #follow(r) { this.offRaid?.(); this.raid = r; this.offRaid = r?.on?.('*', (e, type) => this.#event(type || e.type, e)) || null; }
  /** Notes were replaced. In a raid that happens all the time, mostly to say that a note now has a claw: only what looks different from the last frame may move. */
  relaid() { if (this.morph >= .35) { const T = this.oldT, M = this.oldM; this.oldT = this.nowT; this.oldM = this.nowM; this.nowT = T; this.nowM = M; this.oldN = this.nowN; this.nowN = 0; this.morph = 0; } }
  /** The notes a riff was written for, for this round and every later one of the same riff. */
  #riff(e) {
    const n = e.riff?.notes, F = e.focus, rounds = this.lesson?.riffs; if (!n || !F?.length || !rounds) return; const k = e.riff.bpm && e.bpm ? e.riff.bpm / e.bpm : 1; let at = rounds.length - 1; while (at > 0 && rounds[at].t > e.t + .01) at--;
    this.focusN = this.focusI = 0; for (let i = at, id = rounds[at]?.id; i < rounds.length && rounds[i].id === id; i++) { const r = rounds[i]; if (r.kind !== 'play' || r.hidden) continue; for (const j of F) if (n[j] && this.focusN < 256) { this.focusT[this.focusN] = r.t + n[j].t * k; this.focusM[this.focusN++] = n[j].lanes; } }
  }
  #slot(uid) { for (const s of this.slots) if (s.uid === uid) return s; return null; }
  #hurt(uid, k) { const s = this.#slot(uid); if (s && k > s.hurt) s.hurt = k; }
  #event(type, e) {
    const b = this.b, fx = b.fx, soft = settings.v.reduceFlashing ? .45 : 1, X = b.laneX, at = (m) => { let x = 0, n = 0; for (let k = 0; k < 5; k++) if (m >> k & 1) { x += X[k]; n++; } return n ? x / n : 0; };
    switch (type) {
      case 'foeHurt': if (e.n > 0) this.#hurt(e.uid, (e.crit ? 1 : .55) * soft); break;
      case 'shieldBroken': case 'crit': this.#hurt(e.uid, soft); break;
      case 'reaction': { this.#hurt(e.foe, soft); const s = at(e.lanes) < 0 ? -1 : 1; fx.bolt(s * (BOARD.half + .1), .1, -.4, s * (BOARD.half + .1), .1, 14, .22, .95, .62, .22, .07, .3, .2); break; }
      case 'threatParried': { const x = at(e.note?.mask ?? 0), big = e.heavy ? 1 : 0; fx.ring(big ? 1 : 0, x, .02, 0, .4, 1.5 + big * 1.6, .34 + big * .14, PALE[0] * 1.1 * soft, PALE[1] * soft, PALE[2] * soft, 1); fx.shards(6 + big * 14, x, .25, .05, .75, .68, .55, 1.05 + big * .4); break; }
      case 'threatLanded': {
        const x = at(e.note?.mask ?? 0); if (e.spared || e.dmg === 0) { fx.ring(0, x, .02, 0, .4, 1.6, .4, .30, .34, .42, 1); break; }
        b.flinch = Math.max(b.flinch, soft); b.dropV -= 1.6; fx.ring(1, x, .02, 0, .5, 3.4, .5, 1.3 * soft, .07 * soft, .03 * soft, 1.1); fx.smoke(5, x, .1, 0, .16, .02, .015, .34, .35); fx.shards(12, x, .15, 0, .55, .03, .02, 1.3); break;
      }
      case 'laneLock': { const x = X[e.lane]; for (let i = 0; i < 9; i++) fx.sparks(2, x, .06, i * 1.4, .9, .86, .78, .55); fx.ring(1, x, .02, 0, .3, 1.5, .4, .8 * soft, .78 * soft, .72 * soft, 1); break; }
      case 'laneFree': { const x = X[e.lane], c = b.laneColor[e.lane]; for (let i = 0; i < 12; i++) fx.shards(2, x, .08, i * 1.1, .30, .29, .28, .9); fx.ring(2, x, .02, 0, .3, 2, .45, c.r * soft, c.g * soft, c.b * soft, 1); break; }
      case 'limelightNext': this.nextLane = e.lane; this.nextT = this.raid?.grid?.timeAt(e.beat) ?? 0; break;
      case 'limelight': this.litLane = e.lane; this.lit = Math.max(this.lit, .6); this.nextLane = -1; break;
      case 'vaultOpen': for (let i = 0; i < 40; i++) fx.particle(3, span(-2.2, 2.2), .2, span(-.2, 4), span(-2, 2), span(4, 9), span(-.5, 2), span(.8, 1.4), 1.05, .68, .20, .06, 13, .5); fx.ring(2, 0, 0, .4, .5, 5.5, .6, GOLD[0] * soft, GOLD[1] * soft, GOLD[2] * soft, 1.4); break;
      case 'vaultLost': fx.smoke(10, 0, .1, .4, .10, .09, .08, .4, 2); break;
      case 'doorChosen': case 'ware': case 'shrine': { const x = X[e.lane ?? e.ware?.lane] ?? 0; if (e.chosen || e.bought || e.deal) fx.ring(2, x, 0, 0, .4, 3.2, .5, CARD[0] * soft, CARD[1] * soft, CARD[2] * soft, 1.2); break; }
      case 'lastChance': b.flinch = 1; b.pitchV += .22 * settings.v.cameraShake; b.dropV -= 3.4 * settings.v.cameraShake; for (let i = 0; i < 5; i++) fx.ring(1, 0, .02, i * 2.4, .6, 7.5, .8 + i * .14, 1.1 * soft, .95 * soft, .72 * soft, 1.5); fx.dust(1.2); break;
    }
  }

  // ---------- asked by the board for every note it is about to draw
  /** Notes that must not be drawn: choices nobody took, and rounds to be played by ear. */
  hides(m) { if (m.gem && (m.passed || m.state === MISSED)) return true; for (let i = 0; i < this.hidden; i++) if (m.t >= this.hideA[i] && m.t < this.hideB[i]) return true; return false; }
  /** A note that was moved to another fret slides there instead of jumping. Notes arrive far to near. */
  slide(m) {
    const n = this.nowN, mask = m.mask; if (n < 256 && !m.leader) { this.nowT[n] = m.t; this.nowM[n] = mask; this.nowN = n + 1; } if (this.morph >= .35 || !mask || mask & (mask - 1)) return 0;
    const T = this.oldT; let i = this.oldAt; while (i < this.oldN && T[i] > m.t + .002) i++; this.oldAt = i; if (i >= this.oldN || T[i] < m.t - .002) return 0; const was = this.oldM[i]; if (!was || was === mask || was & (was - 1)) return 0;
    const k = (1 - this.morph / .35) ** 3, X = this.b.laneX; return (X[31 - Math.clz32(was)] - X[31 - Math.clz32(mask)]) * k;
  }
  /** First thing in a frame, before the board looks at its notes. */
  begin(r, t, speed, dt) {
    if (r !== this.raid) this.#follow(r); this.live = !!(r || this.lesson); this.frameNo++; this.nowN = 0; this.oldAt = 0; this.morph += dt; this.hidden = 0;
    const R = this.lesson?.riffs; if (R) for (let i = R.length - 1; i >= 0 && R[i].end > t - 3; i--) if (R[i].hidden && R[i].kind === 'play' && this.hidden < 8 && R[i].t < t + L / speed + 1) { this.hideA[this.hidden] = R[i].t - .004; this.hideB[this.hidden++] = R[i].end - .004; }
  }

  // ---------- writing instances
  #put(p, x, y, d, cell, w, h, mode, c, a, gain = 1, bone = 0) { const o = p.next(); if (o < 0) return; const A = p.array; A[o] = x; A[o + 1] = y; A[o + 2] = d; A[o + 3] = cell; A[o + 4] = w; A[o + 5] = h; A[o + 6] = mode; A[o + 7] = bone; A[o + 8] = c[0] * gain; A[o + 9] = c[1] * gain; A[o + 10] = c[2] * gain; A[o + 11] = a; }
  #mark(x, y, d, cell, w, h, c, a = 1) { this.#put(this.P.mark, x, y, d, cell, w, h, 0, c, a); }
  /** Something with a point: its upper half is bare bone, so it stands out by brightness and not by colour alone. */
  #claw(x, y, d, cell, w, h, c, a) { this.#put(this.P.mark, x, y, d, cell, w, h, 0, c, a, 1, c === COLD ? 0 : .85); }
  #strip(style, x, d0, d1, w, c, a, y = .02) { if (d1 - d0 < .02 || a < .01 || d0 > L) return; const p = this.P.strip, o = p.next(); if (o < 0) return; const A = p.array; A[o] = x; A[o + 1] = style; A[o + 2] = d0; A[o + 3] = Math.min(d1, L + .2); A[o + 4] = c[0]; A[o + 5] = c[1]; A[o + 6] = c[2]; A[o + 7] = a; A[o + 8] = w; A[o + 9] = y; }
  #text(s, x, y, d, size, c, a = 1) { this.b.letters.line(this.P.text, s, x, y, d, size, 1, c[0], c[1], c[2], a, 0, 0, 0); }
  /** Attacks written into notes that are already on the neck snap in a size too big; the ones that ride in with their notes are simply there. */
  #pop(id, d, now) { const I = this.actId; for (let i = 0; i < 24; i++) if (I[i] === id) return 1 + .7 * Math.exp((this.actAt[i] - now) * 13); const i = this.actI = (this.actI + 1) % 24; I[i] = id; this.actAt[i] = d > L * .86 ? -9 : now; return this.actAt[i] < 0 ? 1 : 1.7; }

  // ---------- per frame, after the board has drawn its notes
  /** lo..hi: the notes of session.notes the board went through this frame. */
  frame(lo, hi, t, speed, dt, now, warm) {
    const P = this.P, r = this.raid, st = r?.state; for (const p of this.pools) p.begin(); this.group.visible = this.live || warm;
    if (this.live) { if (r) { this.#lanes(r, st, t, speed, dt); this.#foes(r, st, dt); } if (this.lesson) this.#lesson(t, speed); if (r) this.#notes(r, lo, hi, t, speed, dt, now); }
    P.strip.commit(warm); P.decal.commit(warm); P.foe.commit(warm); P.mark.commit(warm); P.text.commit(warm);
  }

  #notes(r, lo, hi, t, speed, dt, now) {
    const notes = this.b.session.notes, X = this.b.laneX; for (let i = Math.min(hi, notes.length) - 1; i >= lo; i--) {
      const m = notes[i], g = m.tag; if (!g || m.leader) continue; const held = m.state === HOLDING; if (m.state !== PENDING && !held) continue; const d = held ? 0 : (m.t - t) * speed; if (d < -1.2 || d > L) continue;
      let a = 9, z = -9; const mask = m.mask; for (let k = 0; k < 5; k++) if (mask >> k & 1) { if (X[k] < a) a = X[k]; if (X[k] > z) z = X[k]; } if (a > z) { a = -1.9; z = 1.9; }
      const far = 1 + .42 * clamp((d - 2.5) / 8), out = clamp(1 + (d + .2) * 1.4), mid = (a + z) / 2;
      if (g.gem) { if (!m.passed && !held && !g.choice?.over) this.#sign(g, mid, d, far, out); continue; }
      if (g.lock && !mask) { for (const e of SIDES) this.#mark(e * 2.02, .02, d + .06, CELL.shackle, .40, .60 * far, BRASS, out); continue; }   // an open note is the whole neck wide: one at either end, so what comes next stays in sight
      if (g.lock) { this.#mark(mid, .02, d + .06, CELL.shackle, (z - a) / 2 + .66, .60 * far, BRASS, out); continue; }
      if (g.drop !== undefined) { if (!held) this.#drop(g, mid, d, far); continue; }
      if (g.threat !== undefined) this.#threat(r, m, g, a, z, mid, d, held, t, speed, now, far, out);
    }
    const ease = 1 - Math.exp(-dt * 16), v = this.rev;
    for (const s of this.drops) if (s.run && s.seen === this.frameNo) { s.x += (s.tx - s.x) * ease; s.d = s.td - s.d > 6 ? s.td : s.d + (s.td - s.d) * Math.min(1, ease + .12); const q = .29 * s.k, a = clamp(s.d * 1.2); this.#mark(s.x, .58, s.d, CELL.disc, q, q, BLACK, a * .92); this.#mark(s.x, .58 + .22 * q, s.d, iconCell(s.run.item?.icon || REWARD[s.run.item?.kind] || 'bag'), .78 * q, .78 * q, GOLD, a); }
    if (v.no === this.frameNo) { for (const s of SIDES) this.#strip(6, s * EDGE, v.d0, v.d1 + .5, .055, PALE, v.o * .9, .03); this.#mark(-EDGE + .22, .02, v.d0, CELL.bracket, .24, .46, PALE, v.o); this.#mark(EDGE - .22, .02, v.d0, CELL.bracket, -.24, .46, PALE, v.o); this.#text(digits(v.left), -EDGE + .30, .48, v.d0, .27, v.left ? PALE : RED, v.o); }
  }
  /** One picture per run of notes, hopping along on the next one to hit. Notes arrive far to near, so the last word is the nearest. */
  #drop(g, x, d, far) { let s = null; for (const q of this.drops) if (q.run === g.run) s = q; if (!s) { for (const q of this.drops) if (!s || q.seen < s.seen) s = q; s.run = g.run; s.x = x; s.d = d; s.seen = this.frameNo; } else if (s.seen < this.frameNo - 1) { s.x = x; s.d = d; } s.tx = x; s.td = d; s.k = far; s.seen = this.frameNo; }
  #threat(r, m, g, a, z, mid, d, held, t, speed, now, far, out) {
    const act = g.act, safe = m.t < (r.mercy ?? -1), pop = act ? this.#pop(act.id, d, now) : 1, k = far * pop, half = (z - a) / 2, relic = act?.name === 'Claws Out' || act?.name === 'Ghost Writer', c = safe ? COLD : relic ? CURSED : g.steal ? GOLD : g.room || g.threat === 0 ? AMBER : RED, o = safe ? out * .55 : out; let badge = null;
    if (g.steal) { this.#mark(a - .50, 0, d, CELL.hand, .34 * k, .46 * k, c, o); this.#mark(z + .50, 0, d, CELL.hand, -.34 * k, .46 * k, c, o); }
    else if (g.heavy) { this.#claw(mid + .10, -.02, d + .05, CELL.scythe, half + .68 * k, .70 * k, safe ? COLD : HOT, o); }
    else if (g.review) { this.#mark(a - .56, .0, d, CELL.bracket, .17 * k, .36 * k, safe ? COLD : PALE, o); this.#mark(z + .56, .0, d, CELL.bracket, -.17 * k, .36 * k, safe ? COLD : PALE, o); this.#review(act, d, o); return; }
    else if (g.lane !== undefined) { this.#mark(this.b.laneX[g.lane] ?? mid, .0, d + .22, CELL.fence, .56 * k, .58 * k, c, o); }
    else if (g.room || g.threat === 0) { this.#mark(mid, .0, d + .22, CELL.jaws, half + .72 * k, .50 * k, c, o); }
    else {
      const w = .27 * k, h = .50 * k; if (g.bite) this.#claw(mid, .40 * k, d, CELL.fangs, half + .62 * k, .46 * k, c, o); else { this.#claw(a - .44 - (k - 1) * .2, .0, d, CELL.talon, w, h, c, o); this.#claw(z + .44 + (k - 1) * .2, .0, d, CELL.talon, -w, h, c, o); }
      if (g.key !== undefined) this.#mark(mid, .62 * k, d, CELL.key, .27 * k, .40 * k, safe ? COLD : STEEL, o);
      else if (g.roll) this.#text(digits(Math.max(0, g.roll - (g.done || 0))), mid, 1.0 * k, d, .42 * k, safe ? COLD : PALE, o);
      else if (g.bite) badge = null; else if (relic) badge = 'star'; else if (g.kind !== 'claws' && !g.hold && INTENT[g.kind]) badge = INTENT[g.kind];
      if (badge) { this.#mark(mid, .50 * k, d, CELL.disc, .30 * k, .30 * k, BLACK, o); this.#mark(mid, .565 * k, d, iconCell(badge), .235 * k, .235 * k, safe ? COLD : PALE, o); }
    }
    if ((g.hold || g.roll) && m.holdEnd > t) { const end = (m.holdEnd - t) * speed, x = g.roll ? .62 : 0; for (let l = 0, X = this.b.laneX; l < 5; l++) if (m.mask >> l & 1 && !x) this.#strip(5, X[l], Math.max(d, 0), Math.min(end, L), .52, c, o, .035); if (g.hold && end < L) this.#claw(z + .10, .0, end, CELL.hook, .34 * far, .52 * far, c, o); }
    if (g.roll && held) this.b.rollAge = 9;   // the count on the claw runs down; the neck's own counter would run up next to it
  }
  /** Reviewed notes share one verdict: a frame around the passage with the number of mistakes it still forgives. */
  #review(act, d, o) { const v = this.rev; if (v.no !== this.frameNo) { v.no = this.frameNo; v.d1 = d; } v.d0 = Math.max(-1.2, d - .35); v.o = o; v.left = Math.max(0, (act?.allow || 0) - (act?.missed || 0)); }
  #sign(g, x, d, far, out) {
    const c = g.choice; if (!c) return; const q = c.options[g[c.kind]], s = q?.sign; if (!q) return; let gap = 4; for (const o of c.options) if (o !== q && Math.abs(o.lane - q.lane) < gap) gap = Math.abs(o.lane - q.lane);
    const w = Math.min(.92, gap * .47) * Math.min(1.12, far), h = w * 1.02, y = .10, D = d + .30, pic = picture(c.kind, q); this.#mark(x, y, D, CELL[SIGN[c.kind]] ?? CELL.arch, w, h, CARD, out); const danger = clamp(s?.danger ?? 0, 0, 3) | 0, low = danger || q.price > 0;
    this.#put(this.P.mark, x, y + h * (low ? .64 : .40), D, pic, w * .60, w * .60, 0, BLACK, out, 1, -1); for (let i = 0; i < danger; i++) this.#mark(x + (i - (danger - 1) / 2) * w * .50, y + h * .10, D, iconCell('skull'), w * .25, w * .25, RED, out);
    if (s?.reward && REWARD[s.reward]) { this.#mark(x + w * .78, y + h * 1.42, D, CELL.disc, w * .36, w * .36, BLACK, out); this.#mark(x + w * .78, y + h * 1.42 + w * .08, D, iconCell(REWARD[s.reward]), w * .28, w * .28, GOLD, out); }
    if (q.price > 0) this.#text(digits(q.price), x, y + h * .34, D, w * .34, q.price > (this.raid.state.swag ?? 0) ? RED : GOLD, out);
  }

  #lanes(r, st, t, speed, dt) {
    const X = this.b.laneX, z = st.room?.hazard, runes = r.build?.runes;
    if (st.foes) for (const f of st.foes) { const it = f.intent; if (!it || it.lane === undefined || it.lane < 0 || f.gone) continue; if (it.kind === 'lock' && !st.lanes[it.lane]) { const d0 = (r.grid.timeAt(it.beat) - t) * speed; if (d0 > -.5) this.#strip(0, X[it.lane], d0, L, .46, STEEL, .92); } else if (it.kind === 'lane') this.#strip(2, X[it.lane], Math.max(-1.2, (r.grid.timeAt(it.beat) - t) * speed), (r.grid.timeAt(it.until ?? it.beat + 4) - t) * speed, .5, RED, .9); }
    for (let k = 0; k < 5; k++) {
      const l = st.lanes?.[k], x = X[k]; this.chain[k] = damp(this.chain[k], l ? 1 : 0, l ? 30 : 9, dt); this.pulse[k] = Math.max(0, this.pulse[k] - dt * 3.2); if (this.b.hitAge[k] < dt * 1.5) this.pulse[k] = 1; this.own[k] = damp(this.own[k], st.activeLanes >> k & 1, 8, dt);
      this.#strip(0, x, -1.9, L, .46, STEEL, this.chain[k] * .96); if (this.own[k] > .02) this.#strip(4, x, -.4, L, .44, PALE, this.own[k] * .30);
      if (l) { let keys = l.keys; for (const f of r.foes) if (f.uid === l.uid && f.act?.kind === 'lock') keys = f.act.keys; this.#mark(x, .02, -.90, CELL.padlock, .34, .37, STEEL, 1); this.#text(digits(keys), x, .27, -.90, .17, GOLD); }
      const id = runes?.[k]; if (id && !l) { const c = RUNES[id] || PALE, off = r.build.wiring?.muted?.(id) ? .28 : 1, p = this.pulse[k]; this.#put(this.P.decal, x, .025, -1.02, iconCell(RUNE_ICON[id] || id), .21 + p * .08, .25 + p * .09, 1, c, off * (.58 + .42 * p), .60 + p * .8); }
    }
    const lit = st.lit ?? -1; this.lit = damp(this.lit, lit >= 0 ? 1 : 0, 9, dt); if (lit >= 0) this.litLane = lit; const next = this.nextLane, dn = next >= 0 ? (this.nextT - t) * speed : L; if (next >= 0 && dn < -4) this.nextLane = -1;
    if (this.lit > .02 && this.litLane >= 0) this.#strip(1, X[this.litLane], -1.9, lit === next ? L : clamp(dn, 0, L), .48, WARM, this.lit); if (next >= 0 && next !== lit) this.#strip(1, X[next], Math.max(-1.9, dn), L, .48, WARM, .85);
    const live = z?.id === 'livewire', shut = z?.id === 'boarded'; if (live) this.wireLane = z.lane; if (shut) this.nailLane = z.lane; this.wire = damp(this.wire, live ? 1 : 0, 6, dt); this.nailed = damp(this.nailed, shut ? 1 : 0, 6, dt);
    if (this.wire > .02) this.#strip(2, X[this.wireLane], -1.6, L, .5, AMBER, this.wire * .85); if (this.nailed > .02) { this.#strip(3, X[this.nailLane], -1.9, L, .47, WOOD, this.nailed); this.#mark(X[this.nailLane], .06, -.22, CELL.plank, .50, .30, WOOD, this.nailed); }
  }

  /** The same few foes the HUD names, without a word: who, how much is left of them, what they are about to do and how soon. */
  #foes(r, st, dt) {
    const foes = st.foes, b = this.b, p = this.P.foe; if (!foes || b.rival) return; let total = 0, n = 0; for (const f of foes) if (!f.gone && n++ < 8) total += f.boss ? 1.5 : 1; const sky = clamp((b.view.topY - .09) / (.172 * b.view.scale), .5, 1), gap = Math.min(2.4, 9 / Math.max(1, total)), fit = Math.min(1, gap / 2.3); let run = -total / 2; n = 0;
    for (const f of foes) {
      let s = this.#slot(f.uid); if (!s) { if (f.gone || n > 7) continue; for (const q of this.slots) if (q.uid < 0) { s = q; break; } if (!s) continue; s.uid = f.uid; s.a = 0; s.hp = 1; s.hurt = 0; s.set = false; } s.seen = this.frameNo; if (f.gone) { s.gone = true; continue; } n++; const w = f.boss ? 1.5 : 1, x = (run + w / 2) * gap; run += w; if (!s.set) { s.x = x; s.set = true; } s.gone = false;
      s.x = damp(s.x, x, 8, dt); s.a = damp(s.a, 1, 8, dt); s.hp = damp(s.hp, clamp(f.hp / Math.max(1, f.max)), 12, dt); s.hurt = Math.max(0, s.hurt - dt * 4); const it = f.intent, q = f.status, c = tone(f.color || '#8a8078'); s.size = (f.boss ? 1.25 : f.elite ? 1.08 : .98) * sky * fit; s.y = (f.boss ? 1.78 : 1.62) * sky; const pic = it && INTENT[it.kind]; s.icon = FOE(f); s.c = c;
      this.#medal(p, s, f.shield > 0 ? clamp(f.shield / Math.max(1, f.shieldMax || f.shield)) : 0, pic ? iconCell(pic) : -1, it ? clamp(1 - (it.inBeats ?? 8) / 8, .04, 1) : 0, f.uid === st.target && total > 1 ? 1 : 0, q ? q.burn ? 1 : q.frozen || q.frost ? 2 : q.rot ? 3 : 0 : 0);
    }
    for (const s of this.slots) if (s.uid >= 0 && (s.seen !== this.frameNo || s.gone)) { s.a = damp(s.a, 0, 7, dt); s.hurt = 0; s.hp = damp(s.hp, 0, 12, dt); if (s.a < .02 || !s.c) { s.uid = -1; s.set = false; } else this.#medal(p, s, 0, -1, 0, 0, 0); }
  }
  #medal(p, s, shield, intent, soon, aim, status) { const o = p.next(); if (o < 0) return; const a = p.array; a[o] = s.x; a[o + 1] = s.y - (1 - s.a) * .5; a[o + 2] = L; a[o + 3] = s.size * (.8 + .2 * s.a); a[o + 4] = s.hp; a[o + 5] = shield; a[o + 6] = s.icon; a[o + 7] = intent; a[o + 8] = s.c[0]; a[o + 9] = s.c[1]; a[o + 10] = s.c[2]; a[o + 11] = s.hurt; a[o + 12] = soon; a[o + 13] = aim; a[o + 14] = s.a; a[o + 15] = status; }

  /** Notes the band plays for you are outlines on the wood: no body, nothing to aim at, gone at the frets. Below them the notes a riff is about. */
  #lesson(t, speed) {
    const G = this.lesson.ghosts, X = this.b.laneX, C = this.b.laneColor, tMax = t + L / speed; let i = 0, j = G.length; while (i < j) { const k = (i + j) >> 1; if (G[k].t < t - 5) i = k + 1; else j = k; }
    for (; i < G.length && G[i].t <= tMax; i++) {
      const g = G[i], d = (g.t - t) * speed, end = d + (g.dur > .02 ? g.dur * speed : 0); if (end < -.3) continue; const a = .80 * clamp((d + .3) / .6), c = this.tint ||= [0, 0, 0];
      for (let k = 0; k < 5; k++) { if (g.lanes ? !(g.lanes >> k & 1) : k) continue; const q = g.lanes ? C[k] : this.b.open; c[0] = q.r * .55 + .16; c[1] = q.g * .55 + .15; c[2] = q.b * .55 + .14; const x = g.lanes ? X[k] : 0; if (end > d) this.#strip(7, x, Math.max(0, d), end, g.lanes ? .16 : 1.1, c, .62 * clamp(end * 2), .03); if (a > .01) this.#put(this.P.decal, x, .03, d, CELL.ghost, g.lanes ? .46 : 2.45, g.lanes ? .52 : .34, 1, c, a); }
    }
    while (this.focusI < this.focusN && this.focusT[this.focusI] < t - .1) this.focusI++;
    for (let f = this.focusI; f < this.focusN && this.focusT[f] <= tMax; f++) { const d = (this.focusT[f] - t) * speed, a = .62 * clamp((d + .4) / .8), m = this.focusM[f]; if (m) for (let k = 0; k < 5; k++) { if (m >> k & 1) this.#put(this.P.decal, X[k], .03, d, CELL.halo, .66, .74, 1, PALE, a); } else this.#put(this.P.decal, 0, .03, d, CELL.halo, 2.6, .5, 1, PALE, a); }
  }
  dispose() { this.detach(); for (const p of this.pools) { p.dispose(); if (p !== this.P.text) p.mesh.material.dispose(); } }
}
const SIDES = [-1, 1], RUNE_ICON = { ember: 'flame', volt: 'bolt', frost: 'flake', rot: 'maggot', blood: 'fangs', gold: 'coin', echo: 'rings', void: 'hole' };
