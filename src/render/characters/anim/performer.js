// A band member on their feet: chooses grooves and moves from the music, looks at things, then plays the part with both hands.
import * as THREE from 'three/webgpu';
import { JI } from '../build/rig.js';
import { guitarParts } from '../guitar/build.js';
import { Pose, GROOVES, MOVES, HAND, cl, ss, mix, dip, env, swing } from './pose.js';
import { Solver, Feet, XA, YA, SIDE } from './solver.js';
import { Part } from './part.js';
import { Strap } from './strap.js';
import { Spring, qpair, qid, qcp, qmul, qrot, qaxis, qeuler, qslerp, vset, vcp, vadd, vsub, vmad, vlerp, vnorm } from './quat.js';
const { sin, cos, PI, max, min, abs, exp, floor, atan2, hypot } = Math, FIN = ['in', 'mi', 'ri', 'pi'], vec = () => [0, 0, 0];
const Q0 = qid(), Q1 = qid(), V0 = vec(), V1 = vec(), V2 = vec(), V3 = vec(), HX = vec(), HY = vec(), PL = vec(), TP = vec(), X0 = vec(), Y0 = vec(), G0 = vec(), P2 = vec(), PX = [1, 0, 0], PZ = [0, 0, 1];
/** Which grooves a section wants. */
const MOOD = { intro: { nod: .7, sway: .5 }, verse: { nod: .75, sway: .35, stomp: .2 }, chorus: { bang: .55, sway: .45, stomp: .3 }, build: { crouch: .6, bounce: .35 }, drop: { bang: .9, bounce: .4 }, breakdown: { sway: .85, soar: .3 }, solo: { soar: .55, rock: .4, crouch: .25 }, outro: { sway: .7, nod: .5 } };
/** Moves that take the picking hand off the strings: only when the music leaves room. */
const WAVES = { windmill: 1, point: 1, horns: 1, fist: 1, clapup: 1 }, QUIET = { breakdown: .35, intro: .4, build: .15 }, SILENT = { solo: 1, intro: 1 };
const r01 = (n) => { const s = sin(n * 127.1 + 311.7) * 43758.5453; return s - floor(s); };

export class Performer {
  /** role: 'lead' | 'bass' | 'singer'. S = style (see styles.js). marks: [[x, z], ...] places to walk to. */
  constructor(fig, role, S, { guitar = null, strapMaterial = null, marks = [[0, 0]], seed = 1, front = .9 } = {}) {
    this.fig = fig; this.role = role; this.S = S; this.seed = seed; this.marks = marks; this.front = front; this.solver = new Solver(fig); this.solver.S = S; this.feet = new Feet(fig.body, S); this.feet.place(new Pose()); this.P = new Pose(); this.part = new Part(role === 'bass' ? 'bass' : 'guitar'); this.w = {}; this.grooves = Object.keys(GROOVES); for (const k of this.grooves) this.w[k] = k === 'nod' ? .6 : 0;
    this.ends = { mode: 'play', t: 0 }; this.busyUntil = -1e9; this.fsh = new Spring(2.6, .42); this.gsp = new Spring(2.4, .5); this.time = seed * 7.3; this.done = new Set(); this.miss = []; this.lastBar = -1; this.guitar = guitar; this.gq = qid(); this.gp = [0, 0, 0]; this.gs = 1; this.mouth = 0; this.half = 1; this.swag = this.star = 0;
    const g = S.gaze || {}; this.gy = new Spring(g.f || 1.8, g.z || .8); this.gx = new Spring(g.f || 1.8, g.z || .8); this.look = { yaw: 0, pitch: 0, from: 0, to: -1e9, mate: -1 }; this.peek = this.ty = this.tx = 0; this.glare = 0; this.mates = []; this.shut = -9; // eyes: where they rest, for how long, and what tears them away
    this.sings = 1; this.belt = 0; this.fingersL = [0, 0, 0, 0, 0, 0]; this.fingersR = [0, 0, 0, 0, 0, 0]; this.pz = this.stretch = 0; this.calm = S.moves.filter(m => !WAVES[m]); if (!this.calm.length) this.calm = ['leanback', 'whip'];
    this.c = { spb: .5, S, air: .5, jump: .3, hip: this.solver.hipY, kneel: .085 + this.solver.b.limb.legL.la * .93, lie: .16, reach: fig.body.prop.leg / .94, dir: 1, style: 0, spin: 0, busy: false };
    const free = role === 'singer' ? 'L' : 'R'; this.c.h = free; this.c.hs = free === 'L' ? 'sl' : 'sR';
    if (guitar) {
      this.hold = guitar.userData.hold; this.gs = S.gscale || (this.hold.bass ? 1.04 : 1.12); guitar.scale.setScalar(this.gs); fig.group.add(guitar); const X = fig.data.extra, z = this.hold.bass ? .030 : .026; this.gz = max(X.front, .10) + z * this.gs + .012; this.strap = new Strap(this.solver, this.hold, strapMaterial); fig.group.add(this.strap.mesh); this.toG = (o, p) => { vset(V3, p[0] * this.gs, p[1] * this.gs, p[2] * this.gs); qrot(o, this.gq, V3); return vadd(o, o, this.gp); };
      const O = guitarParts(guitar.userData.id).O, st = max(1, Math.ceil(O.length / 56)), L = []; for (let i = 0; i < O.length; i += st) L.push(O[i][0] * this.gs, O[i][1] * this.gs); this.clear = { q: this.gq, p: this.gp, outline: Float64Array.from(L), front: .021 * this.gs + (S.sleeve || .040) };
    }
    this.main = role === 'lead'; this.hs = fig.body.prop.hand;
  }
  /** 'play' | 'win' | 'lose' | 'idle'. pose = victory move id. */
  setMode(mode, pose) { if (this.ends.mode === mode) return; this.ends = { mode, pose, t: 0, beat: null }; }
  start(name, beat, o = {}) { const m = MOVES[name]; if (!m) return; this.move = { name, m, b0: beat, dir: r01(beat + this.seed) > .5 ? 1 : -1, style: floor(r01(beat * 1.7 + this.seed) * 3), travelled: 0, ...o }; this.busyUntil = beat + (m.loop ? 0 : m.D); }
  #plan(show) { // look ahead along the chart so that landings meet the drop
    const c = show.chart, spb = 60 / show.bpm, b = show.beat, S = this.S; this.spb = spb; if (this.ends.mode !== 'play' || show.playing === false) return;
    if (c?.cues) for (const q of c.cues) { if (q.type !== 'drop' && q.type !== 'hit' || (q.strength ?? 1) < .5) continue; const left = (q.t - show.songTime) / spb; if (left < .4 || left > 2.1 || this.done.has(q)) continue; const r = r01(q.t + this.seed), front = this.feet.root[1] < this.front - .55, big = q.type === 'drop' && (this.role === 'lead' || r > (this.role === 'bass' ? .55 : .7)), name = big ? (S.slide && front && r < S.slide && this.guitar ? 'slide' : 'jump') : this.role === 'singer' ? 'fist' : 'stompkick', m = MOVES[name]; if (left > m.land + .05) continue; this.done.add(q); if (!this.move || !this.move.m.loop) this.start(name, b + left - m.land, big ? { style: S.jump ?? undefined } : undefined); return; }
    if (this.move && b < this.busyUntil) return; const kind = show.section?.kind || 'verse', bar = floor(b / 4);
    if (bar !== this.lastBar && b - bar * 4 < .5) {
      this.lastBar = bar; const e = show.energy, r = r01(bar * 3.17 + this.seed * 13), p = (S.showman || .5) * (.15 + .75 * e) * (QUIET[kind] ?? 1) * (1 + .3 * this.swag) + (this.proud ? 1 : 0); this.proud = false;
      if (show.build < .5 && r < p) {
        const L = kind === 'solo' ? S.solo : S.moves; let pick = L[floor(r01(bar * 9.1 + this.seed) * L.length)], at = b - (b - bar * 4); if (WAVES[pick] && this.guitar && this.part.strokes(show.songTime, MOVES[pick].D * spb * .75) > (pick === 'windmill' ? 5 : 1)) pick = this.calm[floor(r01(bar * 5.3 + this.seed) * this.calm.length)]; // busy hands: show off with the rest of the body
        if (pick !== this.lastMove || r > p * .5) { this.lastMove = pick; this.start(pick, at); }
      } else if (bar % 4 === floor(this.seed) % 4 && kind !== 'build') { const m = this.marks[floor(r01(bar * 1.9 + this.seed * 3) * this.marks.length)]; this.feet.goal[0] = m[0]; this.feet.goal[1] = m[1]; }
    }
  }
  #react(show) {
    const b = show.beat, now = this.time; for (const e of show.events) { if ((e.player || 0) !== (this.part.player || 0)) continue;
      if (e.type === 'starOn' && this.ends.mode === 'play') { if (this.main || this.role === 'singer' || r01(b) > .5) { this.c.busy = this.part.strokes(show.songTime + 2 * this.spb, 3 * this.spb) > 2; this.start('villainy', b + (this.main ? 0 : .5)); } }
      else if (e.type === 'streak' && this.main && e.n >= 25) this.proud = true;
      else if (e.type === 'miss' && this.main && this.ends.mode === 'play') { this.miss.push(now); while (now - this.miss[0] >= 2.2) this.miss.shift(); if (this.miss.length >= 5 && now - (this.fell || -9) > 6) { this.fell = now; this.start('stumble', b); this.feet.jolt(0, -.26); } else if (now - (this.fl || -9) > .7) { this.fl = now; this.fld = r01(b) > .5 ? 1 : -1; this.fsh.v += .9; } }
      else if (e.type === 'fail') this.setMode('lose'); else if (e.type === 'powerOn' && this.main && b > this.busyUntil) this.start('fist', b); }
    const c = show.chart; if (c !== this.chart) { this.chart = c; this.done.clear(); this.setMode('play'); this.move = null; this.busyUntil = -1e9; this.lastBar = -1; this.look.to = -1e9; this.proud = false; }
  }
  /** Head and eyes rest on something for a while, then go somewhere else: the crowd, the own hand on the neck, somebody in the band. */
  #gaze(P, show, b, dt, kind) {
    const L = this.look, S = this.S, g = S.gaze || {}, part = this.part; if (b >= L.to || b < L.from - 1) {
      const r = r01(b * .37 + this.seed * 5), q = r01(b * .71 + this.seed); L.from = b; L.to = b + (kind === 'drop' || kind === 'chorus' ? 3 : 5) * (.7 + .8 * q) * (g.hold || 1); const neck = this.guitar ? (kind === 'solo' ? .60 : .24) * (g.neck ?? 1) : 0, mate = neck + (this.mates.length && show.chart ? .20 * (g.mate ?? 1) : 0); L.mate = -1; const was = L.yaw;
      if (r < neck) { L.yaw = .50; L.pitch = .20; } else if (r < mate) { L.mate = floor(q * this.mates.length * .999); } else { L.yaw = (q - .5) * 1.25; L.pitch = -.02 + .10 * r01(b + 3.1) + (g.pitch || 0); } if (abs(L.yaw - was) > .35 || L.mate >= 0) this.shut = this.time;
    }
    let yaw = L.yaw, pitch = L.pitch, m = this.time < this.glare ? this.mates[0] : L.mate >= 0 ? this.mates[L.mate] : null; if (m) { const G = this.fig.group.position, H = m.fig.group.position; yaw = wrapA(atan2(H.x + (m.feet?.root[0] || 0) - G.x - this.feet.root[0], H.z + (m.feet?.root[1] || 0) - G.z - this.feet.root[1]) - this.fig.group.rotation.y - this.feet.yaw); yaw = cl(yaw, -1.05, 1.05); pitch = .03; }
    if (this.role === 'singer') yaw = cl(yaw, -.80, mix(.26, 1.05, P.R.w)); /* the arm with the microphone does not cross the chest to follow the mouth */ const need = this.guitar && this.ends.mode === 'play' && (this.fl !== undefined && this.time - this.fl < 1 && part.missed > .2 || part.span >= 4 && part.u < 1 && part.next < .5) ? 1 : 0; this.peek += (need - this.peek) * (1 - exp(-dt * (need ? 11 : 4))); const k = this.peek * .8; // a miss or a long way up the neck: a quick look at the hand
    const e = 1 - exp(-dt * 13); this.ty += (mix(yaw, .46, k) - this.ty) * e; this.tx += (mix(pitch, .22, k) - this.tx) * e; const y = this.gy.step(this.ty, dt), x = this.gx.step(this.tx, dt), on = this.ends.mode === 'lose' ? .3 : 1; P.nw += y * on; P.sw += y * .16 * on; P.np += x * on;
  }
  update(show, dt) {
    const { P, S, fig, c } = this; this.time += dt; this.solver.dt = dt; this.spb = 60 / show.bpm; this.#react(show); this.#plan(show); const spb = this.spb, b = show.beat, E = this.ends, act = show.playing !== false || !show.chart, rock = this.main ? show.rock : 1; P.reset();
    // ---- stance and breath
    const br = sin(this.time * 1.55); P.sp += S.hunch + .012 * br; P.sl += .06 * br; P.sR += .06 * br; P.hy -= S.low + .02 * cl(1 - rock * 2.5); P.np += S.headp || 0; if (rock < .3) { const k = (.3 - rock) * 2.2; P.sp += .12 * k; P.np += .16 * k; }
    this.swag += ((this.main ? cl((show.streak || 0) / 60) : .3) - this.swag) * (1 - exp(-dt * .8)); this.star += ((show.star ? 1 : 0) - this.star) * (1 - exp(-dt * 3)); P.width += .06 * this.star; P.np -= .05 * this.swag; P.sp -= .04 * this.swag; // a long streak stands tall
    // ---- grooves: heavy ones count in half notes, and so does everybody when the song is very fast (changed only where both counts agree)
    if (floor(b) % 8 === 0 && b - floor(b) < .1) this.half = show.bpm > 152 || S.half && show.bpm > 96 ? .5 : 1; const B = b * this.half;
    const kind = show.section?.kind || 'verse', M = MOOD[kind] || MOOD.verse, en = (show.chart ? .45 + .65 * show.energy : .75) * (1 + .15 * this.swag + .25 * this.star), f = 1 - exp(-dt * 2.6), quiet = E.mode === 'play' && act ? 1 : .35; for (const k of this.grooves) { let t = (M[k] || 0) * (S.groove[k] ?? 1); if (k === 'crouch' && kind === 'build') t *= .5 + show.build; if (k === 'bounce' && kind === 'build') t *= show.build * 1.6; if (k === 'bang') t = (t + .35 * this.star) * cl(.35 + show.energy * .9, 0, 1.15); this.w[k] += (t * en * quiet - this.w[k]) * f; if (this.w[k] > .01) GROOVES[k](P, k === 'nod' || k === 'bang' || k === 'stomp' ? B : b, this.w[k], S); }
    if (S.loose) { const l = S.loose * en * quiet; P.nr += .16 * l * sin(b * PI * .5 - .9); P.sr += .06 * l * sin(b * PI * .5 - .4); P.np += .05 * l * sin(b * PI - 1.1); }
    if (this.role === 'singer') this.#phrase(P, show, b, dt, kind);
    // ---- moves
    c.spb = spb; c.air = min(.60, max(.42, spb * 1.25)); c.dir = 1; c.style = 0; c.spin = 0; c.jump = min(.52, 9.8 * 1.35 * c.air * c.air / 8) * (S.spring || 1);
    if (this.move) { const m = this.move, u = b - m.b0; if (!m.m.loop && u > m.m.D || u < -4) this.move = null; else if (u > 0) { c.dir = m.dir; c.style = m.style; c.spin = m.spin || 0; m.m.f(P, u, c); if (m.m.root) { const T = m.m.root(u), lim = max(0, min(m.m.travel[1], this.front - this.feet.root[1] + m.travelled * m.m.travel[1])), dz = (T - m.travelled) * lim; m.travelled = T; this.feet.shift(0, dz); } } }
    if (this.fl !== undefined && this.time - this.fl < 1.2) { c.dir = this.fld; MOVES.flinch.f(P, (this.time - this.fl) / .42, c); }
    if (E.mode !== 'play') { if (E.beat === null) { E.beat = b; if (E.mode === 'win') { this.feet.goal[0] = 0; this.feet.goal[1] = this.front * .55; if (E.pose && MOVES[E.pose]) this.start(E.pose, b + 1); } else if (E.mode === 'lose') { this.feet.goal[0] = this.feet.root[0]; this.feet.goal[1] = this.feet.root[1] - .25; } } const u = b - E.beat, done = E.pose && MOVES[E.pose] ? u - 1 - MOVES[E.pose].D + 1 : u; if (E.mode === 'win') { if (done > 0) MOVES.win.f(P, done, c); } else if (E.mode === 'lose') MOVES.lose.f(P, u, c); }
    // ---- walking has weight
    const F = this.feet, wk = F.moving; if (wk > .02) { P.sp += .05 * wk; P.hr += .06 * wk * swing(b, 2); P.sw += .10 * wk * swing(b, 2); P.hy -= .02 * wk * dip(b); } const dx = F.goal[0] - F.root[0], dz = F.goal[1] - F.root[1]; F.goalYaw = cl(hypot(dx, dz) > .25 ? atan2(dx, max(.25, dz + .5)) * .7 : 0, -.9, .9) + (S.turn || 0) + (this.face || 0);
    // ---- springs give the upper body mass
    const kick = this.fsh.step(0, dt); P.sp += .10 * kick; P.np += .16 * kick; const part = this.role === 'singer' ? null : this.part.update(show, dt); if (part) { const a = part.accent * part.stroke; P.sw += .020 * a; P.gw += .012 * a; P.sR += .10 * part.accent; if (part.held > .05) { P.sp -= .06 * part.held; P.ga += .10 * part.held * (S.showman || .5); } }
    this.#gaze(P, show, b, dt, kind);
    F.update(dt, b, spb, P); this.solver.body(P, F); if (this.guitar) this.#play(P, part, b, dt); else this.#sing(P, dt);
    fig.body.ground = 0; fig.body.simulate(dt, this.time, S.wind || .25); fig.body.write(); if (this.strap) this.strap.update(this.toG, this.gq, qrot);
    fig.blink = this.time - this.shut < .11 || r01(floor(this.time * .37 + this.seed)) > .35 && (this.time * .37 + this.seed) % 1 < .035 ? .1 : 1;
  }

  #play(P, part, b, dt) {
    const { solver: V, hold: h, gs, S } = this, B = V.b, hs = this.hs; // ---- the guitar hangs off the torso and lags behind it
    qslerp(Q0, B.w[JI.spine1], B.w[JI.spine2], .6); const gb = P.pump !== 0 || this.swung > 0, sg = this.gsp.step(P.hx * 1.2 + P.sr * .3, dt); qeuler(Q1, -.10 + P.gt + (S.gtilt || 0), -(S.gyaw ?? .20) - P.gw, (S.ga ?? .36) + P.ga + sg * .25); qmul(this.gq, Q0, Q1); const o = B.b[JI.spine1];
    vset(V0, o[0] - (h.bass ? .10 : .055) + P.gx + sg * .05, o[1] + (S.gy ?? .0) + P.gy, this.gz + P.gz); B.point(this.gp, JI.spine1, V0);
    const free = cl(P.gfree), smash = cl(P.gfree - 1); if (free > 0) { qaxis(Q1, 0, 0, 1, -.35 * free * (1 - smash)); qmul(Q0, this.gq, Q1); qcp(this.gq, Q0); }
    if (smash > .01) { // two fists on the neck, body end travelling from behind the head into the floor
      const u = P.pump, th = mix(-.86, 2.45, u), dy = sin(th), dz = cos(th), top = B.b[JI.head][1] + .30; qrot(V1, V.fq, vset(V0, -.02, mix(V.hipY * .62, top, u), mix(.50, .06, u))); vadd(V1, V1, V.root); qrot(V2, V.fq, vset(V0, 0, dy, dz)); vmad(V1, V1, V2, (h.nutX - .16) * gs); vlerp(this.gp, this.gp, V1, smash); qrot(V3, V.fq, vset(V0, 0, dz, -dy)); vset(V2, -V2[0], -V2[1], -V2[2]); qpair(Q1, PX, PZ, V2, V3); qslerp(this.gq, this.gq, Q1, smash); }
    const gp = this.gp, gq = this.gq; this.guitar.position.set(gp[0], gp[1], gp[2]); this.guitar.quaternion.set(gq[0], gq[1], gq[2], gq[3]);
    // ---- fretting hand
    const vib = part.held * sin(this.time * 34) * .0045, fr = part.pos + 1.2, x = h.fret(fr) + vib + (h.fret(fr - 1) - h.fret(fr)) * .5, w = h.hw(min(x, h.nutX)), slide = dt > 0 ? cl(abs(part.pos - this.pz) / dt / 40) : 0, ko = (.024 + .010 * slide) / gs; this.pz = part.pos; const want = part.on[3] * cl(1.2 - part.str[3] / h.nS) * part.press; this.stretch += (want - this.stretch) * (1 - exp(-dt * 14)); const st = this.stretch; vset(HX, -.10, .52, .85); vnorm(HX, HX); vset(HY, .05, -.85, .52); const kx = .088 * hs / gs, z0 = h.boardZ - .010 - .012 * slide;
    vset(V0, x + .004 + .024 * st, -w - ko - HX[1] * kx, z0 - .010 * st - HX[2] * kx); // frets get narrower up the neck, a hand does not: it moves over so the little finger lands too
     this.toG(V1, V0); qrot(XA, this.gq, HX); qrot(YA, this.gq, HY); vnorm(YA, YA); vcp(V2, V1); let wl = P.L.w; if (free > 0 && !P.L.w) { P.arm('L', free, [.20, -.90, .14], [.05, -1, .15], [1, 0, .1], 'relax', .5); wl = P.L.w; }
    if (smash > 0) { this.toG(V0, vset(V3, h.nutX - .10, 0, .012)); vcp(V2, V0); wl = 0; qrot(XA, this.gq, vset(V3, 0, .3, 1)); qrot(YA, this.gq, vset(V3, 0, -1, .3)); }
    this.#limb('L', P.L, wl, V2, qrot(PL, B.w[JI.chest], vset(V3, .45, -.85, -.10)), P); const hL = this.fingersL, A = P.L; for (let i = 0; i < 6; i++) hL[i] = mix(smash > .5 ? HAND.fist[i] : NECK[i], A.h[i], wl); V.fingers('L', hL); B.hands();
    if (wl < .5 && !smash) { // every finger on its own string and fret, just behind the wire; the idle ones hover
      const k = 1 - wl * 2, off = part.flubT < .3 ? sin(PI * part.flubT / .3) : 0; for (let i = 0; i < 4; i++) { const n = part.pos + part.off[i], fx = h.fret(n) + (h.fret(n - 1) - h.fret(n)) * .36 + vib; vset(V0, min(fx, h.nutX - .010), h.sy(part.str[i], fx) + vib * .4, h.strZ(fx) + (.003 + .016 * min(1.4, part.lift[i] + off * .9 + .10 * sin(this.time * 5 + i * 1.9) * part.lift[i])) / gs + .006); this.toG(TP, V0); B.touch('L', FIN[i], TP, k * .97); } vset(V0, x - .012, .002, .003); this.toG(TP, V0); B.touch('L', 'th', TP, k * .9); }
    // ---- picking hand: the pick crosses the strings when the note sounds
    const s = part.pick, amp = .044 * (S.strum || 1), e = cl(s, -1, 1), slip = part.flubT < .4 ? exp(-part.flubT * 9) : 0; vset(V0, h.pickX + (S.pickX || 0) + .012 * e, -part.mid * h.sy(0, h.pickX) + (amp * s + (part.idle ? -.012 : 0) - .022 * slip) / gs, h.strZ(h.pickX) + (.008 + .022 * part.hover + .006 * abs(e) + .018 * slip) / gs); const ang = -.98 + e * .20; vset(HX, cos(ang), sin(ang), -.16 - .05 * abs(e)); vset(HY, .10, .10, 1); vnorm(HX, HX); const L = .104 * hs / gs; vmad(V0, V0, HX, -L); V0[2] += .024 * hs / gs; this.toG(V1, V0); qrot(XA, this.gq, HX); qrot(YA, this.gq, HY); vnorm(YA, YA); let wr = P.R.w; if (free > 0 && !P.R.w) { P.arm('R', free, [.18, -.92, .10], [.05, -1, .12], [1, 0, .1], 'relax', .5); wr = P.R.w; }
    if (smash > 0) { this.toG(V1, vset(V3, h.nutX - .26, 0, .012)); wr = 0; qrot(XA, this.gq, vset(V3, 0, .3, 1)); qrot(YA, this.gq, vset(V3, 0, -1, .3)); } this.#limb('R', P.R, wr, V1, qrot(PL, B.w[JI.chest], vset(V3, -.80, -.10, -.62)), P, wr < .5 && !(smash > 0) ? this.clear : null); const hR = this.fingersR, pk = smash > .5 ? HAND.fist : HAND.pick; for (let i = 0; i < 6; i++) hR[i] = mix(pk[i], P.R.h[i], wr); V.fingers('R', hR); B.hands();
  }
  /** Blend between the instrument target (V, XA, YA) and a free gesture, swinging out rather than through the body. */
  #limb(s, A, w, T, pole, P, clear = null) { const V = this.solver; if (w > .001) { vcp(X0, XA); vcp(Y0, YA); V.gesture(s, A, G0); const k = ss(0, 1, w); vlerp(V2, T, G0, k); const out = sin(PI * k) * .13; qrot(V0, V.fq, vset(V0, SIDE[s] * out * .8, 0, out)); vadd(V2, V2, V0); vlerp(XA, X0, XA, k); vlerp(YA, Y0, YA, k); vnorm(XA, XA); vnorm(YA, YA); V.poleFor(P2, s, A.el); vlerp(pole, pole, P2, k); vcp(T, V2); } V.arm(s, T, XA, YA, pole, clear); }

  /** The line being sung: mouth, breath, mic up or down, and what the free hand makes of it. Follows the written vocals when the song has them. */
  #phrase(P, show, b, dt, kind) {
    const N = show.chart?.vocals?.voices?.[0]?.notes, t = show.songTime, play = this.ends.mode === 'play' && show.playing !== false; let open = 0, sing = 1, long = 0;
    if (N?.length) { let l = 0, r = N.length; while (l < r) { const m = (l + r) >> 1; N[m].t <= t ? l = m + 1 : r = m; } const n = N[l - 1], q = N[l], d = n ? n.dur || .12 : 0, since = n ? t - n.t - d : 9, gap = q ? q.t - t : 9; if (since < 0) { open = (.55 + .45 * exp((n.t - t) * 7)) * (n.kind === 'spoken' ? .7 : 1) * ss(0, .05, -since); long = d > .7 ? ss(.25, .6, t - n.t) : 0; } sing = since < .4 || gap < .7 || since + gap < 2 ? 1 : 0; }
    else { open = (show.chart ? cl((show.mid - .16) * 1.9) * (kind === 'build' ? .7 : 1) : .3 + .3 * dip(b)) * (.55 + .45 * sin(b * PI * 4 + sin(b * PI) * 1.4)); sing = SILENT[kind] && show.chart ? 0 : 1; const u = b % 8; long = kind === 'chorus' && u > 6 ? ss(6, 6.5, u) * (1 - ss(7.6, 8, u)) : 0; }
    if (!play && show.chart) sing = 0; this.sings += (sing - this.sings) * (1 - exp(-dt * (sing ? 9 : 4))); this.mouth += (open * sing - this.mouth) * (1 - exp(-dt * 24)); this.belt += (long * sing - this.belt) * (1 - exp(-dt * 5)); P.jaw += this.mouth;
    const L = this.belt, g = sin((b / 4 + this.seed) * PI), h = cos((b / 4 + this.seed) * PI), e = cl(.3 + show.energy), chop = dip(b, 1.4), w = this.sings; P.sp -= .13 * L; P.np -= .20 * L; P.sR += .15 * L; P.hz += .03 * L; P.np += .05 * w * (1 - L);
    P.arm('L', 1, LA(LT, .42 + .18 * g + .20 * L, mix(-.62, -.28 + .34 * e * (.5 + .5 * sin((b / 4 + this.seed) * PI * .5)) + .12 * chop * e + .45 * L, w), mix(.22, .46 + .12 * h, w)), LA(LX, .35, mix(-.75, .25 + .3 * g + .4 * L, w), mix(.5, .85, w)), LA(LY, mix(.8, .1, w), .9 - .5 * e, -.25 - .3 * g), show.energy > .72 && w > .5 ? 'claw' : 'open', .35);
    if (w < .995) P.arm('R', 1 - w, LA(LT, -.16, -.44 + .03 * chop, .50), LA(LX, -.55, -.10, .83), LA(LY, .81, -.20, .51), 'mic', .35); // mic down, waiting for the next line
  }
  #sing(P, dt) {
    const { solver: V, S } = this, B = V.b, hs = this.hs, L = B.l[JI.jaw], hd = JI.head; qaxis(L, 1, 0, 0, P.jaw * .36); B.fk(JI.jaw);
    const o = B.b[hd]; B.point(V1, hd, vset(V0, o[0] - .012, o[1] + (S.mouthY ?? .035), o[2] + (S.mouthZ ?? .135))); qslerp(Q0, B.w[hd], B.w[JI.chest], .55); qrot(HX, Q0, vset(V0, -.10, -.70, .70)); vnorm(HX, HX); // mic axis, capsule to tail: it hangs from the chest more than from the face
    vmad(V2, V1, HX, .115); const Z = vset(V3, -HX[0], -HX[1], -HX[2]); qrot(XA, Q0, vset(V0, .92, .10, -.20)); let d = XA[0] * Z[0] + XA[1] * Z[1] + XA[2] * Z[2]; vmad(XA, XA, Z, -d); vnorm(XA, XA); vset(YA, XA[1] * Z[2] - XA[2] * Z[1], XA[2] * Z[0] - XA[0] * Z[2], XA[0] * Z[1] - XA[1] * Z[0]); vmad(V2, V2, XA, -.074 * hs); vmad(V2, V2, YA, .030 * hs);
    this.#limb('R', P.R, P.R.w, V2, qrot(PL, V.fq, vset(V0, -.70, -.75, -.15)), P); V.fingers('R', HAND.mic);
    vcp(V2, B.p[JI.handL]); this.#limb('L', P.L, 1, V2, V.poleFor(PL, 'L', P.L.el), P); V.fingers('L', P.L.h); B.hands();
    if (this.micMesh) { const w = B.w[JI.handR]; vset(V0, .074 * hs, -.030 * hs, 0); const H = B.handR; for (let i = 0; i < 3; i++) V1[i] = H.X[i] * V0[0] + H.Y[i] * V0[1]; qrot(V1, w, V1); vadd(V1, V1, B.p[JI.handR]); qrot(V2, w, H.Z); this.micMesh.position.set(V1[0], V1[1], V1[2]); this.micMesh.quaternion.setFromUnitVectors(UP, NZ.set(V2[0], V2[1], V2[2])); }
  }
}
const NECK = [.35, .42, .42, .46, .5, .02], LT = vec(), LX = vec(), LY = vec(), LA = vset, wrapA = a => a > PI ? a - 2 * PI : a < -PI ? a + 2 * PI : a;
const UP = new THREE.Vector3(0, 1, 0), NZ = new THREE.Vector3();
