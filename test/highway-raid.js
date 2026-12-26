// The raid on the neck, for real: launch() from src/dungeon/run on a demo song, a Rival with helpRaidBot at the frets, the real highway over a plain stage.
// ?song=demo-debt-collector&diff=hard&node=gig|elite|boss&hero=&seed=&act=&heat=&skill=&choose=   the dungeon as the game would build it
// &foes=bouncer,critic   the same few foes in every room   &hazard=livewire   the first seed that has this hazard   &lesson   ghosts, rounds by ear and focus notes instead of a raid
// &board=&gems=&flames=&cb&lefty&calm&bg=stage|bright|black   T.hunt(kind, lead) plays on until such a mark is `lead` seconds from the frets
import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, vec4, float, uniform, sin, abs, mix, smoothstep, exp, fract, floor, acesFilmicToneMapping, sRGBTransferOETF } from 'three/tsl';
import { settings } from '../src/core/settings.js';
import { ShowState } from '../src/core/show.js';
import { NS } from '../src/core/types.js';
import { GameSession, Rival } from '../src/game/index.js';
import { Overlay } from '../src/render/engine/overlay.js';
import { createHighway, highwayLayout } from '../src/render/highway/index.js';
import { demoChart } from '../src/library/demo/index.js';
import { Raid, buildDungeon, helpRaidBot } from '../src/dungeon/raid/index.js';
import { launch } from '../src/dungeon/run/launch.js';
import { dungeonOf } from '../src/dungeon/run/cast.js';
import { buildFrom, makeRune } from '../src/dungeon/armoury/index.js';
import { RiffChart } from '../src/training/sound/chart.js';

const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d, T = window.T = { ready: false, errs: [], cpu: [], NS };
addEventListener('error', e => T.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => T.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';
const DIFF = q.get('diff') || 'hard', RUNES = ['ember', 'frost', 'blood', 'gold', 'void'], items = () => q.has('norunes') ? [] : RUNES.map((id, lane) => makeRune(id, 'uncommon', lane));

/** A raid as the game makes one, or one with the foes that were asked for. */
function makeRaid(session, chart) {
  const seed = num('seed', 1), node = q.get('node') || 'gig', act = num('act', 1), heat = num('heat', 0), hero = q.get('hero') || (node === 'boss' ? 'wade' : null), foes = q.get('foes')?.split(','), hazard = q.get('hazard');
  const spec = { difficulty: DIFF, seed, act, heat, node, hero, cast: [], cover: 60, coverMax: 60, swag: 40, alarm: 0, deals: [], spentDeals: [], items: items(), luck: 0, open: [], shop: [], raidBoons: [], boons: [], terms: [], perks: [], track: 'guitar' };
  if (!foes && !hazard) return launch({ run: null, request: { raid: spec, songId: chart.songId, difficulty: DIFF }, session, chart });
  let d = buildDungeon({ chart, difficulty: DIFF, seed, act, heat, node, hero });
  if (hazard) for (let s = 1; s < 400; s++) { const x = buildDungeon({ chart, difficulty: DIFF, seed: s, act, heat, node, hero }); if (x.rooms.some(r => r.hazard?.id === hazard)) { d = x; d.seedUsed = s; break; } }
  if (foes) for (const r of d.rooms) if (r.type !== 'getaway') { r.foes = [...foes]; r.type = 'corridor'; r.boss = r.hazard = r.wares = r.deal = r.lock = r.doors = undefined; }
  const raid = new Raid({ session, dungeon: d, run: { cover: 60, coverMax: 60, swag: 40, difficulty: DIFF, build: buildFrom(items(), { difficulty: DIFF }) } }); session.raid = raid; return raid;
}
/** A lesson as the player module writes it: listen, play with focus notes, play by ear. */
function makeLesson() {
  const c = new RiffChart(), f = [], trainer = { on: (t, fn) => { f.push(fn); return () => { }; } }, b = .5, riff = { bpm: 120, notes: [[0, 1], [1, 2, 1], [2.5, 4], [3, 2], [4, 6, 1.5], [6, 8], [6.5, 4], [7, 2], [7.5, 1], [8, 16], [9, 8, 1], [10.5, 3], [11, 0], [12, 4], [13, 2], [14, 1]].map(([t, lanes, dur = 0]) => ({ t: t * b, dur: dur * b, lanes, kind: 0 })) };
  let t = 0; const ev = []; const add = (kind, hidden = false, listen = false) => { const id = 7, notes = riff.notes.map(n => ({ ...n, t: t + n.t })); c.add({ id, kind, name: 'Riff', t0: t, t1: t + 8, beats: 16, beatsPerBar: 4, bpm: 120, level: 1, hidden }, listen ? [] : notes, listen ? notes : []); if (kind === 'play' || kind === 'listen') ev.push({ t, end: t + 8, riff, bpm: 120, phase: kind, hidden, focus: [2, 4, 8, 10] }); t += 8; };
  c.add({ id: 1, kind: 'count', name: 'Count-in', t0: 0, t1: 2, beats: 4, beatsPerBar: 4, bpm: 120 }); t = 2; add('listen', false, true); add('play'); add('listen', false, true); add('play', true); add('play'); return { chart: c, trainer, tick: (t) => { while (ev.length && ev[0].t <= t) { const e = ev.shift(); for (const fn of f) fn(e); } } };
}

(async () => {
  for (const [k, p] of [['noteSpeed', 'speed'], ['highwayTilt', 'tilt'], ['highwayCurve', 'curve'], ['cameraShake', 'shake']]) if (q.has(p)) settings.v[k] = +q.get(p);
  for (const [k, p] of [['colorblind', 'cb'], ['leftyFlip', 'lefty'], ['reduceFlashing', 'calm']]) if (q.has(p)) settings.v[k] = true;
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: q.has('webgl') }); renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement); await renderer.init(); renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const overlay = new Overlay({ overlaySamples: 4 }, innerWidth, innerHeight), engine = { renderer, overlay, on: () => () => { } }, tb = performance.now(), hw = T.hw = await createHighway({ engine, playerCount: 1 }); T.buildMs = performance.now() - tb;
  const uT = uniform(0), uE = uniform(1), asp = uniform(innerWidth / innerHeight), bright = q.get('bg') === 'bright' ? 1 : q.get('bg') === 'black' ? -1 : 0;
  const venue = Fn(() => {
    const p = vec2(uv().x, uv().y.oneMinus()).toVar(), x = p.x.sub(.5).mul(asp).toVar(), c = mix(vec3(.030, .012, .016), vec3(.004, .004, .009), p.y).toVar();
    for (let i = 0; i < 7; i++) { const sx = (i - 3) * .42, a = sin(uT.mul(.5 + i * .07).add(i * 1.7)).mul(.5), dy = p.y.oneMinus().toVar(), w = dy.mul(.10).add(.012), bx = float(sx).add(dy.mul(a)), k = exp(x.sub(bx).div(w).pow2().negate()).mul(dy.mul(.8).add(.35)).mul(exp(dy.mul(-1.1))); c.addAssign(vec3(i % 2 ? 1 : .9, i % 3 ? .16 : .36, i % 2 ? .06 : .12).mul(k).mul(uE.mul(.55).add(.25))); }
    c.addAssign(vec3(.20, .11, .07).mul(smoothstep(.30, .34, p.y)).mul(smoothstep(.34, .40, p.y).oneMinus()).mul(uE)); c.addAssign(vec3(.9, .42, .16).mul(exp(abs(p.y.sub(.335)).mul(-60))).mul(.35));
    const h = fract(sin(floor(x.mul(26)).mul(91.7)).mul(43758.5)), top = float(.16).add(h.mul(.05)); c.mulAssign(smoothstep(top.sub(.01), top.add(.01), p.y).mul(.94).add(.06)); if (bright > 0) c.assign(mix(vec3(.55, .50, .42), vec3(.30, .52, .85), p.y).mul(1.1)); if (bright < 0) c.assign(vec3(0)); return c;
  });
  const mat = new THREE.NodeMaterial(); mat.depthTest = mat.depthWrite = false; mat.fragmentNode = Fn(() => { const f = uv(), o = overlay.node.sample(f).level(0).toVar(), h = o.rgb.max(0).add(overlay.bloom.node.sample(f).level(0).rgb.mul(.35)), out = acesFilmicToneMapping(venue(), float(1)).toVar(); out.assign(out.mul(o.a.clamp().oneMinus()).add(acesFilmicToneMapping(h, float(1)))); return vec4(sRGBTransferOETF(out.clamp()), 1); })(); const quad = new THREE.QuadMesh(mat);

  const lesson = q.has('lesson') ? makeLesson() : null, chart = lesson ? lesson.chart : demoChart(q.get('song') || 'demo-debt-collector'), session = T.session = new GameSession({ chart, difficulty: DIFF, seed: num('seed', 1), loot: 'off', assist: { noFail: true } });
  hw.attach(0, session, { look: { board: q.get('board') || undefined, gems: q.get('gems') || undefined, flames: q.get('flames') || undefined }, trainer: lesson?.trainer }); const board = T.board = hw.boards[0];
  const raid = T.raid = lesson || q.has('noraid') ? null : makeRaid(session, chart), rival = new Rival({ session, skill: num('skill', .9), seed: 1 }); if (raid) helpRaidBot(rival, raid, { choose: q.get('choose') || 'sensible' }); T.events = []; raid?.on('*', (e, type) => { T.events.push([+(+e.t || 0).toFixed(2), type || e.type]); });
  const show = T.show = new ShowState(); show.setChart(chart); let t = -1.2; T.now = () => t; T.dist = (n) => (n.t - t);
  const sim = (dt, visual) => {
    t += dt; lesson?.tick(t); if (raid && q.has('foes')) for (const f of raid.foes) f.hp = f.max; rival.update(t); session.update(t); raid?.update(t); const beat = (t * chart.tempo.bpm / 60) % 1, k = Math.exp(-(beat < 0 ? beat + 1 : beat) * 5); show.sessions = [session]; show.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .45, high: .3, rms: .5 + k * .3 }, session, events: session.drainEvents() }); raid?.drainEvents?.();
    if (visual) { const a = performance.now(); hw.update(show, t, null); T.cpu.push(performance.now() - a); if (T.cpu.length > 40000) T.cpu.splice(0, 20000); }
  };
  T.render = () => { uT.value = t; uE.value = .3 + show.energy; renderer.setRenderTarget(null); overlay.render(renderer); renderer.setRenderTarget(null); quad.render(renderer); };
  T.step = (dt = 1 / 60, draw = true) => { sim(dt, true); if (draw) T.render(); };
  T.run = (s, visual = true) => { for (let k = Math.round(s * 60); k > 0; k--) sim(1 / 60, visual); T.render(); return t; };
  T.goto = (to, vis = 2.5) => { while (t < to - vis) sim(1 / 60, false); while (t < to - 1e-6) sim(Math.min(1 / 60, to - t), true); T.render(); return t; };
  const what = { heavy: g => g.heavy, hold: g => g.hold, roll: g => g.roll, lane: g => g.lane !== undefined && !g.room, wire: g => g.lane !== undefined && g.room, key: g => g.key !== undefined, steal: g => g.steal, review: g => g.review, bite: g => g.bite, room: g => g.room && g.lane === undefined, claws: g => g.kind === 'claws' && !g.bite && !g.room && g.lane === undefined && g.threat, door: g => g.door !== undefined, ware: g => g.ware !== undefined, deal: g => g.deal !== undefined, lock: g => g.lock, drop: g => g.drop !== undefined };
  /** Plays on until a pending note with this mark is `lead` seconds away, the last stretch drawn. */
  T.hunt = (kind, lead = 1.2, skip = .3) => {
    const f = typeof kind === 'function' ? kind : what[kind] || (g => g.kind === kind), end = chart.duration - 3, from = t + skip; while (t < end) { const N = session.notes; for (let i = session.front; i < N.length && N[i].t < t + lead + 1.1; i++) { const n = N[i]; if (n.tag && !n.leader && n.state === NS.PENDING && n.t > from + lead && f(n.tag)) { const at = n.t - lead; while (t < at - 1 / 60) sim(1 / 60, true); if (!n.tag || n.state !== NS.PENDING || !f(n.tag)) break; T.render(); return { t: +t.toFixed(2), tag: Object.keys(n.tag), kind: n.tag.kind }; } } if (raid?.busted) return { busted: t }; sim(1 / 60, false); } return null;
  };
  T.until = (fn, max = 200, vis = true) => { const f = typeof fn === 'string' ? new Function('st', 'raid', 'T', 'return ' + fn) : fn, end = Math.min(chart.duration - 1, t + max); while (t < end) { if (f(raid?.state, raid, T)) { for (let i = 0; i < 24; i++) sim(1 / 60, true); T.render(); return +t.toFixed(2); } sim(1 / 60, vis); } return null; };
  /** Plays on with every frame drawn, and counts the pipelines the device had to make on the way. */
  T.play = async (s) => { const dev = renderer.backend.device; let made = []; if (dev && !dev.spied) { dev.spied = 1; for (const k of ['createRenderPipeline', 'createRenderPipelineAsync']) { const f = dev[k].bind(dev); dev[k] = (d) => { T.made?.push(d.label || k); return f(d); }; } } T.made = made; T.cpu.length = 0; const a = t; for (let k = 0; k < s * 60 && t < chart.duration - 2; k++) { T.step(1 / 60, k % 3 === 0); if (k % 24 === 0) await new Promise(r => requestAnimationFrame(r)); } const c = [...T.cpu].sort((x, y) => x - y); T.made = null; return { from: +a.toFixed(1), to: +t.toFixed(1), pipelines: made, frames: c.length, cpuMeanUs: +(c.reduce((x, y) => x + y, 0) / c.length * 1000).toFixed(1), cpuMedianUs: Math.round(c[c.length >> 1] * 1000), p95Us: Math.round(c[c.length * .95 | 0] * 1000) }; };
  T.state = () => ({ t: +t.toFixed(2), errs: T.errs, room: raid?.state.room?.type, cover: raid?.state.cover, foes: raid?.state.foes?.length, marks: board.raid.P.mark.n, strips: board.raid.P.strip.n, foeN: board.raid.P.foe.n, buildMs: Math.round(T.buildMs) }); T.layout = highwayLayout; T.renderer = renderer; T.settings = settings;
  for (let i = 0; i < 4; i++) { sim(1 / 60, true); T.render(); } T.ready = true;
})().catch(e => { T.errs.push('SETUP ' + e.stack); console.error(e); });
