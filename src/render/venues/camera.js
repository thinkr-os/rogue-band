import { MathUtils, Quaternion, Vector3, CatmullRomCurve3, Euler } from 'three/webgpu';
import { rng, hash } from '../../core/rng.js';
import { bisect, clamp, damp, lerp, smoothstep } from '../../core/math.js';
import { settings } from '../../core/settings.js';
import { highwayLayout } from '../highway/layout.js';
const S = Math.sin, _w = new Vector3(), _v = new Vector3(), _c = new Vector3(), _s = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), _e = new Euler();
const noise = (t, k) => (S(t * 1.13 + k * 7.1) + .6 * S(t * 2.31 + k * 3.7) + .35 * S(t * 4.77 + k * 11.3) + .18 * S(t * 9.1 + k * 5.9)) / 2.13;
/** Support gear: angular and positional wobble, how it moves. rad, m. */
const GEAR = { tripod: [.0006, .001, .5], crane: [.0012, .006, .45], dolly: [.0014, .004, .7], steadi: [.0042, .014, .8], hand: [.0095, .02, 1.15], drone: [.0022, .02, .4] };
/** Chest to the top of a tall hat, m. */
const HEADROOM = .56;
/** Seconds a shot lives, by section kind. */
const PACE = { intro: [7, 11], verse: [6.5, 10], chorus: [4.2, 7], build: [7, 16], drop: [2.6, 4.6], breakdown: [9, 14], solo: [4.5, 7.5], outro: [8, 12] };

/**
 * Orientation that puts world point `s` at normalised screen position (nx, ny) with a level horizon. This is how an operator frames: the
 * highway owns the lower middle, so subjects live on the upper thirds.
 */
export function frame(c, s, nx, ny, fov, aspect, out) {
  const th = Math.tan(fov * MathUtils.DEG2RAD / 2), x = nx * th * aspect, y = ny * th, l = Math.hypot(x, y, 1), vx = x / l, vy = y / l, vz = -1 / l; _v.copy(s).sub(c).normalize();
  const pitch = Math.asin(clamp(_v.y / Math.hypot(vy, vz), -1, 1)) - Math.atan2(vy, -vz), wz = vy * Math.sin(pitch) + vz * Math.cos(pitch); return out.setFromEuler(_e.set(clamp(pitch, -1.5, 1.5), Math.atan2(_v.x, _v.z) - Math.atan2(vx, wz), 0, 'YXZ'));
}
/**
 * Directs the venue camera. Shots are data (see shots.js); this class chooses them like a live vision mixer: cuts land on bar lines and
 * section changes, pace follows energy, dense passages are left alone, no two similar angles back to back.
 *
 * setMode('menu' | 'intro' | 'play' | 'fail' | 'outro' | 'free'). 'fail' stays on whatever was on air and lets the head sag. 'free' leaves the camera to someone else.
 */
export class CameraDirector {
  constructor({ camera, venue, engine = null, seed = 1, cast = null }) { this.cast = cast; if (venue?.lightShow) venue.lightShow.cast = cast; /* the lamps look at the same people */ this.drift = new Vector3(); this.camera = camera; this.venue = venue; this.engine = engine; this.r = rng(seed); this.mode = 'menu'; this.shot = null; this.t = 0; this.bars = 4; this.barAt = 0; this.recent = []; this.focus = 8; this.fv = 0; this.aperture = 4; this.punch = 0; this.boards = 'solo'; this.keep = { boards: undefined, traps: [] }; this.track = {}; this.cuts = 0; this.hold = 0; this.pos = new Vector3(); this.quat = new Quaternion(); this.fov = 40; this.time = 0; this.side = 1; this.onCut = null; this.subj = new Vector3(); this.modeT = 0; }
  /** Follow a live point instead of the static anchor: name -> Vector3 | Object3D | () => Vector3. */
  follow(name, src) { if (src) this.track[name] = src; else delete this.track[name]; }
  /** Which note boards are on screen: 'solo' | 'duo' | 'battle' | null (none). Subjects are framed clear of them. */
  setBoards(mode) { this.boards = mode; }
  setMode(mode, { duration } = {}) { this.mode = mode; this.modeT = 0; this.sag = 0; this.modeDur = duration; if (mode === 'intro') { this.introFrom = null; this.next = this.#shots().find(s => s.opener) || this.#shots()[0]; this.#buildIntro(); } if (mode === 'menu') this.#cut(null, true); if (mode === 'outro') this.#cut(this.#shots().find(s => s.kind === 'outro'), true); if (mode === 'play' && this.shot && this.fromIntro) { this.fromIntro = false; } }
  #shots() { return this.venue.shots; }
  subject(name, out) { const src = this.track[name]; if (Array.isArray(name)) return out.set(...name); if (src) { const p = typeof src === 'function' ? src() : src; if (p?.isVector3) return out.copy(p); if (p?.isObject3D) return out.setFromMatrixPosition(p.matrixWorld); } if (this.cast?.at(name, out)) return out; const a = this.venue.anchors[name] || this.venue.anchors.lead; return out.copy(a.position).add(_s.set(0, name === 'drums' ? 1.05 : 1.42, 0)); }

  /** How far a performer has strayed from the mark the shot was planned around: the operator walks along. */
  #walk(s, dt) { const a = this.venue.anchors[s.subject], d = _w.set(0, 0, 0); if (a && s.gear !== 'crane') { d.set(clamp(this.subj.x - a.position.x, -1.7, 1.7) * .9, 0, clamp(this.subj.z - a.position.z, -.8, .9) * .9); } if (dt === undefined) this.drift.copy(d); else this.drift.lerp(d, 1 - Math.exp(-dt * 1.6)); return this.drift; }
  #density(show) { // notes per second just ahead, relative to the song's own busiest stretch
    const ch = show.chart; if (!ch?.tracks?.guitar) return 0; if (this.dChart !== ch) { this.dChart = ch; const n = ch.tracks.guitar.hard || ch.tracks.guitar.medium || Object.values(ch.tracks.guitar)[0] || []; this.nt = n.map(x => x.t); let m = 1; for (let i = 0; i + 1 < this.nt.length; i += 8) m = Math.max(m, bisect(this.nt, this.nt[i] + 3) - i); this.dMax = m; } return clamp((bisect(this.nt, show.songTime + 3) - bisect(this.nt, show.songTime)) / this.dMax);
  }
  #choose(show, force) {
    const kind = this.mode === 'menu' ? 'menu' : show.section?.kind || (show.energy > .75 ? 'chorus' : show.energy < .3 ? 'breakdown' : 'verse'), all = this.#shots(); let pool = [], tot = 0;
    for (const s of all) {
      if (this.mode === 'menu' ? s.kind !== 'menu' : s.kind === 'menu' || s.kind === 'outro') continue; let w = s.weight ?? 1; if (s.sections) w *= s.sections.includes(kind) ? 2.2 : .12; if (force && kind === 'drop') w *= s.kind === 'wide' || s.kind === 'crowd' || s.kind === 'crane' ? 5 : .15; if (show.star && s.subject === 'lead') w *= 3; const age = this.recent.lastIndexOf(s.id); if (age >= 0) w *= [.45, .25, .1, .02, .001][Math.max(0, age - this.recent.length + 5)] ?? .5;
      if (this.shot && s !== this.shot && w > .001) { // a cut must change size or angle or it reads as a mistake
        const a = this.shot.position(.5), b = s.position(0); const same = this.shot.subject === s.subject, d1 = Math.atan2(a[0], a[2] + 3), d2 = Math.atan2(b[0], b[2] + 3), da = Math.abs(d1 - d2), zoom = Math.abs(Math.log(this.shot.fov / s.fov)); if (same && da < .5 && zoom < .35) w *= .08; if (this.shot.kind === s.kind) w *= .3; } tot += w; pool.push([s, w]);
    }
    let x = this.r() * tot; for (const [s, w] of pool) { x -= w; if (x <= 0) return s; } return pool.at(-1)?.[0] || all[0];
  }
  #cut(shot, silent) {
    this.shot = shot || (this.lastShow ? this.#choose(this.lastShow) : this.#shots().find(s => s.kind === 'menu') || this.#shots()[0]); this.t = 0; this.recent.push(this.shot.id); if (this.recent.length > 5) this.recent.shift(); this.seed = this.r() * 100; this.cuts++; this.ease = 0; const p = this.shot.position(0); this.pos.set(...p); this.subject(this.shot.subject, this.subj); this.pos.add(this.#walk(this.shot)); const d = this.pos.distanceTo(this.subj); this.focus = this.shot.rack ? this.shot.rack : d; this.fv = 0; this.justCut = true; this.engine?.cut?.(); if (!silent || this.onCut) this.onCut?.(this.shot);
  }
  #plan(show) { const k = this.mode === 'menu' ? [16, 22] : PACE[show.section?.kind] || PACE.verse, bar = 60 / (show.bpm || 120) * 4, sec = this.shot.hold || lerp(k[0], k[1], this.r()); this.bars = Math.max(1, Math.round(sec / bar)); this.dur = this.bars * bar; this.barAt = show.bar; }
  #buildIntro() { const n = this.next, p = n.position(0), way = (this.venue.intro || [[0, 8, 26], [0, 5, 14]]).map(w => new Vector3(...w)); this.path = new CatmullRomCurve3([...way, new Vector3(...p)], false, 'centripetal'); this.path.getLength(); }

  update(show) {
    const dt = Math.min(show.dt || 0, .1), cam = this.camera; this.lastShow = show; this.time += dt; this.modeT += dt; this.justCut = false; if (this.mode === 'free' || !cam) return; const shake = settings.v.cameraShake ?? 1;
    if (this.mode === 'intro') {
      const T = this.modeDur || 6; if (show.playing && show.songTime > .2) this.modeT = Math.max(this.modeT, T); /* a slow machine must not still be flying in when the notes arrive */ const k = clamp(this.modeT / T), u = k * k * k * (k * (k * 6 - 15) + 10), n = this.next, a = cam.aspect; this.path.getPointAt(clamp(u), this.pos); this.subject('lead', _s); const lookAt = _c.copy(_s); const L = this.venue.introLook; if (L) lookAt.lerp(_v.set(...L), smoothstep(.75, .1, u)); this.fov = lerp(this.venue.introFov || 55, n.fov, smoothstep(.4, 1, u)); frame(this.pos, lookAt, 0, .12, this.fov, a, _q); this.subject(n.subject, _s); frame(this.pos, this.#at(n, _s), ...this.#framing(n), this.fov, a, _q2); this.quat.copy(_q).slerp(_q2, smoothstep(.55, 1, u)); this.focus = this.pos.distanceTo(_s); this.aperture = lerp(8, n.aperture || 4, u);
      if (this.modeT >= T) { this.mode = 'play'; this.#cut(n, true); this.ease = 1.5; this.justCut = false; this.#plan(show); } this.#apply(show, 'crane', shake, dt); return;
    }
    if (!this.shot) this.#cut(null); if (this.planned !== this.cuts) { this.planned = this.cuts; this.#plan(show); }
    // ---- vision mixing
    this.hold = damp(this.hold, this.#density(show) > .82 ? 1 : 0, 2, dt); const dropNow = show.drop > .85 && !(this.pd > .85); this.pd = show.drop; const newSec = show.sectionIndex !== this.si; this.si = show.sectionIndex;
    if (this.mode === 'play') { const long = this.t > 2, due = show.onBar && show.bar - this.barAt >= this.bars; if (dropNow) { this.#cut(this.#choose(show, true)); this.punch = 1; } else if (newSec && long && show.section) this.#cut(this.#choose(show)); else if (due && (this.hold < .5 || this.t > this.dur * 1.9)) this.#cut(this.#choose(show)); }
    else if (this.mode === 'fail') { this.sag = Math.min(1, (this.sag || 0) + dt * .5); }
    else if (this.mode === 'menu' && this.t > (this.shot.hold || 20)) this.#cut(this.#choose(show));
    if (this.planned !== this.cuts) { this.planned = this.cuts; this.#plan(show); }
    // ---- operate the shot
    const s = this.shot, slow = 1 - .55 * this.hold; if (this.ease > 0) { this.ease -= dt; this.t += dt * (1 - clamp(this.ease / 1.5)); } else this.t += dt * slow; const len = this.mode === 'outro' ? this.modeDur || 10 : s.hold && this.mode === 'menu' ? s.hold : Math.max(this.dur, 3); let u = this.t / len; if (u > 1) u = 1 + (1 - Math.exp(1 - u)) * .2; if (this.mode === 'outro') u = smoothstep(0, 1, u) * .6 + u * .4;
    this.pos.set(...s.position(u)); this.subject(s.subject, _s); if (this.justCut) this.subj.copy(_s); else this.subj.lerp(_s, 1 - Math.exp(-dt * 3.2)); this.pos.add(this.#walk(s, this.justCut ? undefined : dt)); this.fov = s.fov2 ? lerp(s.fov, s.fov2, smoothstep(0, 1, u)) : s.fov; frame(this.pos, this.#at(s, this.subj), ...this.#framing(s), this.fov, cam.aspect, this.quat);
    // ---- focus puller: a critically damped hand on the ring, half a beat late after a rack
    const want = this.pos.distanceTo(this.subj), w = s.rack && this.t < .5 ? 0 : s.rack ? 5 : 8; this.fv += (w * w * (want - this.focus) - 2 * w * this.fv) * dt; this.focus = Math.max(.3, this.focus + this.fv * dt); this.aperture = damp(this.aperture, s.aperture || (this.fov < 30 ? 2.2 : this.fov > 50 ? 5.6 : 3.4), this.justCut ? 1e3 : 3, dt); this.punch = damp(this.punch, 0, 3.5, dt);
    this.#apply(show, s.gear || 'dolly', shake, dt);
  }
  #at(s, p) { if (s.at) { _c.copy(p); _c.x += s.at[0]; _c.y += s.at[1]; _c.z += s.at[2]; return _c; } return _c.copy(p); }
  /** Note boards as [centre, half width at the far end, half width at the near end, top] in screen units -1..1. */
  #traps() {
    const a = this.camera.aspect, tilt = settings.v.highwayTilt ?? .5, curve = settings.v.highwayCurve ?? .25, K = this.keep; if (K.boards === this.boards && K.tilt === tilt && K.curve === curve && Math.abs(K.aspect - a) < .0005) return K.traps;
    K.boards = this.boards; K.tilt = tilt; K.curve = curve; K.aspect = a; return K.traps = this.boards ? highwayLayout({ aspect: a, mode: this.boards, tilt, curve }).keepOut.map(([l, r, t, bl, br]) => ({ c0: l + r - 1, h0: r - l, c1: bl + br - 1, h1: br - bl, top: 1 - 2 * t })) : [];
  }
  /** Where the subject goes: the shot's own composition, slid sideways just far enough to stand beside a note board instead of behind it. */
  #framing(s) {
    let [x0, y] = s.frame || [0, .3]; if (this.mode === 'menu' || s.kind === 'outro') return [x0, y]; const feet = y - .16, wide = clamp((this.camera.aspect - 1.6) / .75); let x = x0 * lerp(.86, 1, wide); const p = s.position(.5), t = this.subj, body = Math.min(.12, .17 / (Math.hypot(p[0] - t.x, p[1] - t.y, p[2] - t.z) * Math.tan(s.fov * MathUtils.DEG2RAD / 2) * this.camera.aspect)); const side = Math.abs(x0) > .02 ? Math.sign(x0) : s.position(0)[0] <= 0 ? 1 : -1;
    for (const b of this.#traps()) { if (feet > b.top) continue; const k = (b.top - feet) / (b.top + 1), c = lerp(b.c0, b.c1, k), h = lerp(b.h0, b.h1, k) + .04 + body; if (Math.abs(x - c) < h) x = c + side * h; }
    if (this.venue.anchors[s.subject] && t.y < p[1] + 4) y = Math.min(y, .93 - HEADROOM / (Math.hypot(p[0] - t.x, p[1] - t.y, p[2] - t.z) * Math.tan(s.fov * MathUtils.DEG2RAD / 2))); // the hat stays in the picture
    return [clamp(x, -.6, .6), y];
  }
  #apply(show, gear, k, dt) {
    const [ang, pos, sp] = GEAR[gear] || GEAR.dolly, t = this.time * sp * 1.6 + (this.seed || 0), cam = this.camera, a = ang * k * (1 - .5 * this.hold), boom = this.punch * k * .006 + (gear === 'hand' ? show.bass * .0016 * k : 0); cam.position.copy(this.pos); cam.position.x += noise(t * .8, 1) * pos * k; cam.position.y += noise(t * .8, 2) * pos * k + S(this.time * 71) * boom * .5; cam.position.z += noise(t * .8, 3) * pos * k * .5;
    _q.setFromEuler(_e.set(noise(t, 4) * a + S(this.time * 83) * boom, noise(t, 5) * a + S(this.time * 67) * boom * .8, noise(t * .7, 6) * a * .6 + (this.shot?.roll || 0) + (this.mode === 'fail' ? smoothstep(0, 1, this.sag) * .05 : 0), 'YXZ')); cam.quaternion.copy(this.quat).multiply(_q); const f = this.fov * (1 - this.punch * .035 * k); if (Math.abs(cam.fov - f) > 1e-3) { cam.fov = f; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    const p = this.engine?.post; if (p) { if ('dofFocus' in p) setU(p, 'dofFocus', this.focus); if ('dofAperture' in p) setU(p, 'dofAperture', this.aperture); }
  }
  /** Test hook: hold one shot at progress u. */
  pin(id, u = .5) { const s = this.#shots().find(x => x.id === id); if (!s) return false; this.mode = 'play'; this.shot = s; this.recent = [s.id]; this.dur = 10; this.t = u * 10; this.pinned = true; this.planned = this.cuts; this.subject(s.subject, this.subj); this.bars = 1e6; this.focus = 0; this.fv = 0; this.pos.set(...s.position(u)).add(this.#walk(s)); this.focus = this.pos.distanceTo(this.subj); this.si = this.lastShow?.sectionIndex; return true; }
  setSeed(songId) { this.r = rng(hash(String(songId)) ^ 0xcafe); }
}
const setU = (p, k, v) => { if (p[k]?.isNode) p[k].value = v; else p[k] = v; };
