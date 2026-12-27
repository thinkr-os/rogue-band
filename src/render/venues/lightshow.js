import { Color, Vector3 } from 'three/webgpu';
import { rng, hash } from '../../core/rng.js';
import { bisect, clamp, damp, smoothstep } from '../../core/math.js';
import { settings } from '../../core/settings.js';
import { PALETTES, VILLAINY, ENCORE, MENU, WHITE, WARM } from './palettes.js';
import { LOOKS, BY_KIND } from './looks.js';
import { anchorsFor } from './stageset.js';
import { fxTime } from './fx/common.js';
import { WALL } from './fx/wall.js';
/** The spot operator never leaves the lead alone: least level by kind of look. */
const FOLLOW = { verse: .2, chorus: .4, drop: .4, build: .22, breakdown: .16, solo: .6, outro: .3, bows: .5 }, CHIN = .12; // CHIN: the front lamps look at the throat, so the face is in the middle of the light
const _c = new Color(), _v = new Vector3(), sat = (c) => 1 - Math.min(c.r, c.g, c.b) / Math.max(c.r, c.g, c.b, 1e-4);
/**
 * The lighting designer. Before a song it programs a cue list from the chart (one palette, one look per section, choruses always return to
 * the same look and grow, verses alternate). During the song it runs the cues on the beat grid, sees drops coming (blackout on the last
 * beat, slam on the one), and overrides everything for Villainy, failure and encores.
 */
export class LightShow {
  constructor({ rig, fx = {}, wall = null, venueId = 'foundry', lead = [0, 2.5, -2], stage = { w: 14, d: 9 }, engine = null, house = null, outdoor = false }) {
    this.rig = rig; this.fx = fx; this.wall = wall; this.venueId = venueId; this.engine = engine; this.stage = stage; this.house = house; this.mode = 'menu'; this.plan = []; this.palette = PALETTES[0]; this.look = LOOKS.menu; this.lookId = 'menu';
    this.level = 1; this.blackout = 0; this.flashOut = 0; this.starAge = 9; this.failAge = -1; this.after = 9; this.sectionAt = 0; this.cool = {}; this.wasDrop = 0; this.lowRock = 0; this.power = 1; this.key = new Color(); this.wallSwap = 0; this.finale = false;
    // console state handed to looks; one object, reused
    const L = this, dir = _v; const c = this.c = {
      b: 0, t: 0, phase: 0, beatInBar: 0, bar: 0, kick: 0, mid: 0, high: 0, bass: 0, build: 0, after: 9, prog: 0, into: 0, breath: 0, flash: 1, calm: false, starAge: 9, P: this.palette, rgb: { a: [1, 0, 0], b: [1, 1, 1], c: [1, 1, 1], w: [.86, .93, 1] }, lead: new Vector3(...lead),
      each(g, fn) { const a = rig.groups[g]; if (a) for (const f of a) { f.touched = L.tick; fn(f); } },
      set(f, dim, col, o) { f.want = dim < 0 ? 0 : dim; f.col = f.col || new Color(); f.col.copy(col); f.snap = !!o?.snap; if (o?.zoom !== undefined) f.zoomTo = o.zoom; f.gobo = o?.gobo || 0; f.spin = o?.spin || 0; return this; },
      aim(f, az, el) { const ce = Math.cos(el); f.dir.set(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce); return this; },
      point(f, p, spread = 0, up = 0) { dir.copy(p); dir.x += f.u * spread * 4; dir.y += up; f.dir.copy(dir).sub(f.lensPos).normalize(); return this; },
      toStage(f, k = .75) { if (f.t.moving) { dir.set(f.p.x * k, 1.2, clamp(f.p.z + 1.5, -L.stage.d + 2, -1)); f.dir.copy(dir).sub(f.lensPos).normalize(); } return this; },
      mix: (a, b, k) => _c.copy(a).lerp(b, k), pump: (k) => 1 - k + k * c.kick,
      strobe: (hz) => c.calm ? .25 : (Math.sin(c.t * hz * 6.2832) > .2 ? 1 : 0),
      laser(on, col, fan = .5, roll = 0, tilt = 0) { for (const h of rig.laserHeads) { h.want = on; h.color.copy(col); h.fanTo = fan; h.roll = roll * (h.p.x < 0 ? -1 : 1); h.tilt = tilt; } }
    };
    if (outdoor) rig.front = 1.7;
    // where the players stand; the lamps that belong to a player follow them once the director has found the band
    const A = anchorsFor(stage.w); this.cast = null; c.mark = { lead: c.lead }; for (const k of ['bass', 'singer', 'drums']) c.mark[k] = A[k].position.clone().setY(A[k].position.y + (k === 'drums' ? 1.05 : 1.42)); this.face = {}; for (const f of rig.groups.key || []) f.track = this.face[f.role] ||= c.mark[f.role].clone();
    this.tick = 0;
  }
  #marks(dt) { const { mark } = this.c, k = 1 - Math.exp(-dt * 5); for (const r in mark) { if (r !== 'lead' && this.cast?.at(r, _v)) mark[r].lerp(_v, k); const f = this.face[r]; if (f) { f.copy(mark[r]); f.y += CHIN; } } }
  setMode(mode) { if (this.mode === mode) return; this.mode = mode; if (mode === 'fail') this.failAge = 0; else this.failAge = -1; if (mode === 'encore') this.cool = {}; this.power = mode === 'fail' ? this.power : 1; }

  /** Program the song. Deterministic per song, so a restart gives the same show. */
  program(chart) {
    this.chart = chart; this.plan = []; if (!chart) return; const r = rng(hash(String(chart.songId || 'song')) ^ 0x5eed), own = PALETTES.filter(p => p.tags.includes(this.venueId)); this.palette = r.pick(own.length ? own : PALETTES);
    const S = chart.sections || [], pick = {}; for (const k in BY_KIND) pick[k] = r.shuffle(BY_KIND[k]); const n = {}, last = S.map(s => s.kind).lastIndexOf('chorus');
    S.forEach((s, i) => { const k = BY_KIND[s.kind] ? s.kind : 'verse', j = n[k] = (n[k] ?? -1) + 1, L = pick[k]; const id = k === 'chorus' ? L[0] : L[j % L.length]; this.plan.push({ id, swap: k === 'verse' ? j % 2 === 1 : k === 'breakdown' || k === 'solo' ? j % 2 === 0 : false, big: clamp((s.energy ?? .6) * .55 + .5 + (k === 'chorus' ? j * .06 : 0), .6, 1.12), finale: i === last && j > 0, word: r.int(0, 7) }); });
    this.drops = S.filter((s, i) => s.kind === 'drop' && i > 0).map(s => s.t); for (const q of chart.cues || []) if (q.type === 'drop' && !this.drops.some(t => Math.abs(t - q.t) < 1)) this.drops.push(q.t); this.drops.sort((a, b) => a - b); this.breaks = (chart.cues || []).filter(q => q.type === 'break').map(q => q.t);
  }
  /** Which cue would run at time t (used by the camera director too). */
  cueAt(i) { return this.plan[i] || null; }
  #infer(show) { // live mode: no sections, so let energy choose, no more often than every eight bars
    const e = show.energy; if (!this.guess || show.bar - this.guess.bar >= 8 || show.drop > .9) { const k = show.drop > .9 ? 'drop' : e < .3 ? 'breakdown' : e < .58 ? 'verse' : e < .85 ? 'chorus' : 'drop', L = BY_KIND[k]; this.guess = { bar: show.bar, id: L[Math.abs(show.bar >> 3) % L.length], swap: !!((show.bar >> 3) & 1), big: .6 + e * .5, word: Math.abs(show.bar >> 3) % 8 }; } return this.guess;
  }
  #ready(k, s) { const t = fxTime.value; if ((this.cool[k] ?? -1e3) > t - s) return false; this.cool[k] = t; return true; }

  update(show) {
    const c = this.c, rig = this.rig, dt = Math.min(show.dt || 0, .1), chart = show.chart; this.tick++; this.#marks(dt); if (chart !== this.chart) this.program(chart);
    const calm = c.calm = !!settings.v.reduceFlashing; c.flash = calm ? .3 : 1; c.b = show.beat; c.t = show.time; c.phase = show.beatPhase; c.beatInBar = show.beatInBar; c.bar = show.bar; c.kick = Math.exp(-show.beatPhase * (calm ? 2 : 4.5)) * (calm ? .5 : .45 + .55 * clamp(show.bass * 1.3)); c.mid = show.mid; c.high = show.high; c.bass = show.bass; c.build = show.build; c.breath = .5 + .5 * Math.sin(show.time * .7);
    const live = show.playing || this.mode === 'play' || this.mode === 'encore' || this.mode === 'outro', sec = show.section, spb = 60 / (show.bpm || 120);
    // ---- where are we
    let cue = null, id = 'menu'; if (this.mode === 'menu' || !live) id = 'menu'; else if (show.sectionIndex >= 0 && this.plan[show.sectionIndex]) { cue = this.plan[show.sectionIndex]; id = cue.id; } else if (chart && show.songTime < 0) id = 'silhouette'; else { cue = this.#infer(show); id = cue.id; }
    if (sec) { c.into = (show.songTime - sec.t) / spb; c.prog = clamp((show.songTime - sec.t) / Math.max(.1, sec.end - sec.t)); } else { c.into = 99; c.prog = .5; }
    const P0 = this.mode === 'menu' ? MENU : this.mode === 'encore' ? ENCORE : this.palette; let P = P0;
    // ---- drop anticipation
    if (show.drop > .85 && this.wasDrop < .5) { this.after = 0; this.#slam(show); } this.wasDrop = show.drop; this.after += dt; c.after = this.after;
    let dark = 0; if (live && this.drops?.length) { const i = bisect(this.drops, show.songTime) + 1, d = this.drops[i] - show.songTime; if (d > 0 && d < spb && c.into > 2) dark = calm ? smoothstep(spb, 0, d) * .7 : d < spb * .94 ? 1 : 0; }
    if (live && this.breaks?.length) { const i = bisect(this.breaks, show.songTime), d = show.songTime - this.breaks[i]; if (i >= 0 && d < spb * .5) dark = Math.max(dark, calm ? .3 : .85); }
    // ---- overrides
    const star = show.star && live && this.mode !== 'fail'; if (star) { if (!this.starOn) { this.starAge = 0; this.#villainyHit(); } this.starAge += dt; } this.starOn = star; c.starAge = this.starAge;
    if (star) { id = 'villainy'; P = VILLAINY; } if (this.mode === 'outro') id = 'bows'; if (this.mode === 'fail') { id = 'worklight'; this.failAge += dt; }
    if (id !== this.lookId) { this.lookId = id; this.look = LOOKS[id]; this.sectionAt = show.time; this.#enter(show, id, cue); } const look = this.look;
    // ---- palette on the console: verses that swap use the same two gels the other way round
    const swap = cue?.swap && !star; c.P = this.PP ||= { a: new Color(), b: new Color(), c: new Color(), key: new Color(1, .95, .89) }; const k = 1 - Math.exp(-dt * (star || look.release > 12 ? 30 : 5)); c.P.a.lerp(swap ? P.b : P.a, k); c.P.b.lerp(swap ? P.a : P.b, k); c.P.c.lerp(P.c, k); c.P.key.lerp(P.key, k); for (const q of ['a', 'b', 'c']) { const u = c.rgb[q], v = c.P[q]; u[0] = v.r; u[1] = v.g; u[2] = v.b; }
    const deep = this.deep = sat(c.P.c) > sat(c.P.b) ? c.P.c : c.P.b; for (const h of rig.laserHeads) h.want = 0; for (const f of rig.fixtures) f.droop = 0;
    look.run(c); const FL = FOLLOW[look.kind] ?? 0, G = rig.groups; if (FL) for (const f of G.follow || []) if (f.touched !== this.tick || f.want < FL) { c.point(f, c.lead, 0); c.set(f, FL, c.P.key, { zoom: .5 }); f.touched = this.tick; }
    if (G.foot && G.key) { let k = 0; for (const f of G.key) if (f.touched === this.tick) k = Math.max(k, f.want); for (const f of G.foot) { c.set(f, Math.min(.55, .08 + k * .42), WARM); f.touched = this.tick; } }
    // ---- master levels
    const e = star ? 1 : live ? clamp((cue?.big ?? .8) * (.82 + .25 * show.energy), .5, 1.15) : 1; this.level = damp(this.level, e, 3, dt); this.blackout = dark > this.blackout ? (calm ? dark : dark) : damp(this.blackout, dark, calm ? 5 : 40, dt); const master = this.level * (1 - this.blackout * (star ? .5 : 1));
    // ---- a failing player browns out the rig: lamps drop out, heads sag, then the breaker goes
    const weak = live && show.playing && !star && this.mode !== 'fail' ? smoothstep(.34, .08, show.rock) : 0; this.lowRock = damp(this.lowRock, weak, 1.5, dt); if (this.mode === 'fail') this.power = this.failAge < .9 ? (Math.sin(this.failAge * 61) * Math.sin(this.failAge * 23) > -.2 ? 1 - this.failAge * .8 : .1) * (calm ? .5 : 1) : damp(this.power, 0, 2.5, dt);
    for (const f of rig.fixtures) {
      if (f.touched !== this.tick) { f.want = 0; f.snap = false; if (f.g === 'arch') { const hot = look.kind === 'drop' || look.kind === 'chorus'; f.want = (star ? .9 : hot ? .42 + .38 * (((show.beat | 0) + (f.i >> 1)) % 4 === 0 ? c.kick : 0) : .52 + .16 * Math.sin(show.beat * .3927 + f.i * 1.7)) * (id === 'worklight' ? .1 : 1); (f.col ||= new Color()).copy(f.i & 1 ? deep : c.P.a); } if (!f.col) f.col = new Color(1, 1, 1); }
      let w = f.want * (f.g === 'key' ? Math.min(1, master + .05) * (1 - this.blackout * .92) : master), rel = look.release * (f.t.warm ? .8 : 1); if (calm && f.g !== 'key') rel = Math.min(rel, 5);
      if (this.lowRock > .02) { const n = Math.sin(show.time * (17 + f.i * 3.1) + f.i * 9) * Math.sin(show.time * 7.3 + f.i * 5); if (((f.i * 7 + f.g.length * 3) % 10) / 10 < this.lowRock * .6) { w *= n > (calm ? -2 : -.1) ? .55 : .05; f.droop = this.lowRock * .5 * ((f.i * 3) % 4 === 0 ? 1 : 0); } }
      if (this.mode === 'fail') w = this.failAge < 1.2 ? f.failDim * this.power : w * smoothstep(1.4, 2.6, this.failAge); else f.failDim = f.dim;
      f.dim = w > f.dim ? damp(f.dim, w, calm ? 6 : look.release > 5 ? 70 : 6, dt) : damp(f.dim, w, dark || this.blackout > .5 ? 45 : rel, dt); if (f.dim < .0015) f.dim = 0;
      f.color.lerp(f.col, 1 - Math.exp(-dt * (f.snap || look.release > 12 ? 60 : 14))); if (f.zoomTo !== undefined) f.zoom = damp(f.zoom, f.zoomTo, 5, dt); f.gate = f.cells ? master * (this.mode === 'fail' ? this.power : 1) : 1;
    }
    for (const h of rig.laserHeads) { h.on = damp(h.on, h.want * master * (calm ? .4 : 1), 18, dt); h.fan = damp(h.fan, h.fanTo ?? .5, 6, dt); }
    this.#video(show, look, cue, master, star, dt); this.#pyro(show, cue, star); rig.update(dt);
    // ---- house: ambient floor that follows what is lit
    const H = this.house; if (H) { _c.copy(c.P.a).multiplyScalar(.6).addScalar(.1).lerp(WARM, this.look.kind === 'breakdown' ? .2 : .35); H.color.lerp(_c, 1 - Math.exp(-dt * 4)); H.intensity = damp(H.intensity, H.userData.base * (.35 + .65 * master) * (this.mode === 'fail' ? .5 : 1), 6, dt); }
    this.flashOut = damp(this.flashOut, 0, 7, dt);
  }
  #enter(show, id, cue) { const L = LOOKS[id]; if (L.bump && show.playing) { this.rig.groups.blind?.forEach(f => { f.dim = Math.max(f.dim, L.bump * this.c.flash); f.heat = Math.max(f.heat, L.bump * this.c.flash); }); if (cue?.finale && this.#ready('confetti', 60)) this.fx.confetti?.fire(); } this.wallSwap = 1; }
  #slam(show) { const { fx } = this, c = this.c; this.flashOut = c.flash; if (this.#ready('slam', 3)) { fx.co2?.fire(-1, 1, .9, 1); if (this.#ready('flame', 5)) fx.flame?.fire(-1, 1, .5, 1); fx.fountain?.fire(-1, 1, 3.2, 1); } const i = this.drops ? bisect(this.drops, show.songTime + .3) : 0; if ((i === (this.drops?.length ?? 1) - 1 || this.mode === 'encore') && this.#ready('confetti', 60)) fx.confetti?.fire(); }
  #villainyHit() { this.flashOut = this.c.flash; if (this.#ready('flame', 2)) this.fx.flame?.fire(-1, 1, .6, 1.2); this.fx.co2?.fire(-1, .8, .6, .8); }
  #pyro(show, cue, star) {
    const { fx } = this; if (!show.playing) return; const kind = show.section?.kind;
    if (show.onBar && !show.build) { if ((kind === 'drop' || star) && show.bar % 4 === 2 && this.after > 3) { const n = fx.flame?.emitters.length || 0; if (n && this.#ready('flame', 1.2)) fx.flame.fire([show.bar % 8 === 2 ? 0 : n - 1, n >> 1], .9, .35, .85); } if (kind === 'chorus' && cue?.big > .95 && show.bar % 8 === 0) fx.fountain?.fire(-1, .8, 2.2, .8); if (kind === 'drop' && show.bar % 4 === 0 && this.after > 3) fx.co2?.fire(-1, .8, .5, .8); }
    for (const e of show.events) { if (e.type === 'win') { fx.confetti?.fire(); fx.co2?.fire(-1, 1, .8, 1); fx.fountain?.fire(-1, 1, 4, 1); } else if (e.type === 'fail' && !e.player) this.setMode('fail'); else if (e.type === 'streak' && e.n >= 100 && e.n % 100 === 0 && this.#ready('flame', 2)) fx.flame?.fire(-1, .8, .3, .75); else if (e.type === 'fc') fx.confetti?.fire(); }
    if (star) fx.co2?.tint.value.setRGB(.8, 1, .7); else fx.co2?.tint.value.setRGB(1, 1, 1);
  }
  #video(show, look, cue, master, star, dt) {
    const W = this.wall; if (!W) return; const U = W.U, [mode, lvl] = look.wall || [0, 0], c = this.c; let m = mode; if (m === WALL.words && cue) U.word.value = (cue.word + (show.bar >> 1)) % 8; if (this.lowRock > .5) m = WALL.noise;
    if (U.a.value !== m && !(U.mix.value > .5 && U.b.value === m)) { if (U.mix.value > .5) { U.a.value = m; this.mixTo = 0; } else { U.b.value = m; this.mixTo = 1; } } U.mix.value = damp(U.mix.value, this.mixTo ?? 0, look.release > 12 ? 40 : look.release * .7, dt);
    U.c1.value.copy(sat(c.P.a) > .5 ? c.P.a : this.deep); U.c2.value.copy(star ? c.P.c : WHITE).lerp(c.P.b, star ? 0 : .35); U.c3.value.copy(c.P.b); U.t.value += dt * (.6 + show.energy); U.beat.value = show.beat; U.phase.value = show.beatPhase; U.bass.value = show.bass; U.high.value = show.high; U.energy.value = show.energy;
    U.glitch.value = damp(U.glitch.value, Math.max(this.lowRock, this.after < .4 ? 1 : 0, star && this.starAge < .4 ? 1 : 0, this.mode === 'fail' ? 1 : 0), 12, dt); const l = lvl * (.35 + .65 * master) * (1 - this.blackout) * (this.mode === 'fail' ? this.power : 1); U.level.value = l > U.level.value ? damp(U.level.value, l, 25, dt) : damp(U.level.value, l, this.blackout > .3 ? 50 : 8, dt);
    if (W.average) { const k = U.level.value * W.average.gain; W.average.color.copy(c.P.a).multiplyScalar(.22 * k).addScalar(.02 * k); }
  }
}
