// Highway test bench. Drives the real GameSession with a Rival and the engine's own Overlay over a fake venue.
// ?chart=kinds|fake|stress&diff=&t=&skill=&mode=solo|duo|battle&speed=&tilt=&curve=&board=&gems=&flames=&cb&lefty&calm&bg=stage|bright|black
// &act=2:star;3:power:headsman;4:sab:blackout;5:sab1:quake   &run (real time)   &webgl   &from= (seconds simulated with visuals before t)
import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, vec4, float, uniform, sin, abs, mix, smoothstep, exp, fract, floor, max, texture, acesFilmicToneMapping, sRGBTransferOETF } from 'three/tsl';
import { settings } from '../src/core/settings.js';
import { ShowState } from '../src/core/show.js';
import { rng } from '../src/core/rng.js';
import { GameSession, Rival, Battle, POWERS } from '../src/game/index.js';
import { Overlay } from '../src/render/engine/overlay.js';
import { createEngine } from '../src/render/engine/index.js';
import { createHighway } from '../src/render/highway/index.js';
import { fakeChart } from './lib/fakeChart.js';

const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d, T = window.T = { ready: false, errs: [], frames: 0 };
addEventListener('error', e => T.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => T.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';

function build(kind) {
  const c = fakeChart({ duration: kind === 'stress' ? 90 : 64 }); if (kind === 'fake') return c;
  const b = .5, n = [], add = (at, lanes, k = 0, dur = 0) => n.push({ t: +(at * b).toFixed(4), dur: dur * b, lanes, kind: k });
  if (kind === 'kinds') {
    let t = 4; for (let i = 0; i < 5; i++) add(t++, 1 << i);                                  // 4..8 strums
    [1, 2, 4, 8, 16, 8, 4, 2].forEach((l, i) => add(t + i * .5, l, i ? 1 : 0)); t += 4;          // 9..13 hopo run
    [1, 4, 2, 8, 4, 16, 8, 2].forEach((l, i) => add(t + i * .5, l, 2)); t += 4;                  // 13..17 taps
    add(t, 3); add(t + 1, 6); add(t + 2, 5); add(t + 3, 0); add(t + 3.5, 0, 1); t += 5;          // 17..22 chords, open
    add(t, 1, 0, 2); add(t + 3, 6, 0, 2); add(t + 6, 24, 0, 1.5); t += 8.5;                      // 22..30 sustains
    add(t, 2, 3, 3); t += 4; add(t, 9, 3, 2); t += 3;                                            // rolls
    add(t, 21); add(t + 1, 7); add(t + 1.5, 14); add(t + 2, 28); t += 3;
    for (let k = 0; t < 122; k++) { for (let i = 0; i < 4; i++) add(t + i * .5, 1 << ((i + k) % 5), i % 2); add(t + 2, 3 << (k % 4), 0, k % 3 ? 0 : 1); t += 3.5; }
    c.phrases = [6.5, 14, 24, 36, 48].map(s => ({ t: s, end: s + 2.5 }));
  } else {
    const r = rng(5); let t = 4; while (t < 174) { const p = r(); if (p < .05) { add(t, 0, r() < .5 ? 1 : 0); t += .5; } else if (p < .10) { add(t, 1 << r.int(0, 4), 3, 1.5); t += 2; } else if (p < .2) { add(t, 3 << r.int(0, 3), 0, 1.5); t += 2; } else if (p < .5) { add(t, (1 << r.int(0, 4)) | (1 << r.int(0, 4)), 0); t += .5; } else { for (let i = 0, l = r.int(0, 4); i < 6; i++) { add(t + i / 6 * 1.5, 1 << l, i ? (p > .8 ? 2 : 1) : 0); l = (l + r.int(1, 3)) % 5; } t += 1.5; } }
    c.phrases = Array.from({ length: 14 }, (_, i) => ({ t: 5 + i * 6, end: 7.5 + i * 6 }));
  }
  for (const d of ['beginner', 'easy', 'medium', 'hard', 'expert']) c.tracks.guitar[d] = c.tracks.bass[d] = n.map(x => ({ ...x })); return c;
}

(async () => {
  for (const [k, p] of [['noteSpeed', 'speed'], ['highwayTilt', 'tilt'], ['highwayCurve', 'curve'], ['cameraShake', 'shake']]) if (q.has(p)) settings.v[k] = +q.get(p);
  for (const [k, p] of [['colorblind', 'cb'], ['leftyFlip', 'lefty'], ['reduceFlashing', 'calm']]) if (q.has(p)) settings.v[k] = true;
  const real = q.has('engine') ? await createEngine({ parent: document.body, tier: q.get('engine') || 'high', webgl: q.has('webgl') }) : null; T.engine = real;
  const renderer = real ? real.renderer : new THREE.WebGPURenderer({ antialias: false, forceWebGL: q.has('webgl') }); if (!real) { renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement); await renderer.init(); }
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const overlay = real ? real.overlay : new Overlay({ overlaySamples: 4 }, innerWidth, innerHeight), engine = real || { renderer, overlay, on: () => () => { } }, chart = build(q.get('chart') || 'kinds'), mode = q.get('mode') || 'solo';
  const tb = performance.now(), hw = T.hw = await createHighway({ engine, playerCount: 2 }); T.buildMs = performance.now() - tb;
  if (real) { // a plain lit room is enough of a venue here
    const room = new THREE.Group(), box = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardNodeMaterial({ color: c, roughness: .6 })); m.position.set(x, y, z); m.receiveShadow = m.castShadow = true; room.add(m); };
    box(30, .2, 24, 0, -.1, 0, 0x3a3432); box(30, 9, .3, 0, 4, -9, 0x57504a); box(12, 1, 6, 0, .5, -4, 0x4a2f22); box(1, 2, .5, -2, 2, -3, 0x991111); box(1, 2, .5, 2, 2, -3, 0x2244aa);
    for (const [x, c] of [[-5, 0xff5030], [5, 0x4a80ff], [0, 0xffd0a0]]) { const l = new THREE.SpotLight(c, 900, 40, .5, .6, 2); l.position.set(x, 8, 5); l.target.position.set(0, 1, -3); room.add(l, l.target); }
    real.setVenue({ group: room }); const tc = performance.now(); await real.compile(); T.compileMs = performance.now() - tc; T.compiledAt = performance.now();
  }

  // fake venue: enough light, contrast and movement to judge the board against
  const uT = uniform(0), uE = uniform(1), uB = uniform(0), asp = uniform(innerWidth / innerHeight), bright = q.get('bg') === 'bright' ? 1 : q.get('bg') === 'black' ? -1 : 0;
  const venue = Fn(() => {
    const p = vec2(uv().x, uv().y.oneMinus()).toVar(), x = p.x.sub(.5).mul(asp).toVar(), c = mix(vec3(.030, .012, .016), vec3(.004, .004, .009), p.y).toVar();
    for (let i = 0; i < 7; i++) { const sx = (i - 3) * .42, a = sin(uT.mul(.5 + i * .07).add(i * 1.7)).mul(.5), dy = p.y.oneMinus().toVar(), w = dy.mul(.10).add(.012), bx = float(sx).add(dy.mul(a)), k = exp(x.sub(bx).div(w).pow2().negate()).mul(dy.mul(.8).add(.35)).mul(exp(dy.mul(-1.1))); c.addAssign(vec3(i % 2 ? 1 : .9, i % 3 ? .16 : .36, i % 2 ? .06 : .12).mul(k).mul(uE.mul(.55).add(.25))); }
    const stage = smoothstep(.30, .34, p.y).mul(smoothstep(.40, .34, p.y)); c.addAssign(vec3(.20, .11, .07).mul(stage).mul(uE)); c.addAssign(vec3(.9, .42, .16).mul(exp(abs(p.y.sub(.335)).mul(-60))).mul(.35));
    const h = fract(sin(floor(x.mul(26)).mul(91.7)).mul(43758.5)), top = float(.16).add(h.mul(.05)).add(sin(uT.mul(6.28).add(h.mul(9))).mul(.006)); c.mulAssign(smoothstep(top.sub(.01), top.add(.01), p.y).mul(.94).add(.06));
    if (bright > 0) c.assign(mix(vec3(.55, .50, .42), vec3(.30, .52, .85), p.y).mul(1.1)); if (bright < 0) c.assign(vec3(0)); return c;
  });
  const mat = new THREE.NodeMaterial(); mat.depthTest = mat.depthWrite = false; mat.fragmentNode = Fn(() => {
    const flip = uv(), o = overlay.node.sample(flip).level(0).toVar(), h = o.rgb.max(0).add(overlay.bloom.node.sample(flip).level(0).rgb.mul(.35)), out = acesFilmicToneMapping(venue(), float(1)).toVar();
    out.assign(out.mul(o.a.clamp().oneMinus()).add(acesFilmicToneMapping(h, float(1)))); return vec4(sRGBTransferOETF(out.clamp()), 1);
  })(); const quad = new THREE.QuadMesh(mat);

  const show = T.show = new ShowState(); show.setChart(chart); const diff = q.get('diff') || 'expert', skill = num('skill', 1), draw = { v: 0 };
  let sessions, rivals = [], battle = null; const look = { board: q.get('board') || undefined, gems: q.get('gems') || undefined, flames: q.get('flames') || undefined };
  if (mode === 'battle') { battle = Battle.create({ chart, players: [{ difficulty: diff, rival: { skill, personality: 'showboat' } }, { difficulty: diff, rival: { skill: num('skill2', .7), personality: 'steady' } }], seed: 3 }); sessions = battle.sessions; }
  else { const count = mode === 'duo' ? 2 : 1; sessions = Array.from({ length: count }, (_, i) => new GameSession({ chart, difficulty: diff, seed: 3 + i, player: i, assist: { noFail: !q.has('fail') }, loot: 'solo' })); rivals = sessions.map((s, i) => new Rival({ session: s, skill: i ? num('skill2', .8) : skill, personality: 'showboat', seed: i + 1 })); }
  T.sessions = sessions; sessions.forEach((s, i) => hw.attach(i, s, { slot: i, count: sessions.length, rival: mode === 'battle' && i === 1, look: i && mode !== 'solo' ? { ...look, board: q.get('board2') || look.board } : look }));
  const acts = (q.get('act') || '').split(';').filter(Boolean).map(a => { const [t, k, id] = a.split(':'); return { t: +t, k, id }; }).sort((a, b) => a.t - b.t); let ai = 0;
  const act = (a) => { const s = sessions[/1$/.test(a.k) ? 1 : 0] || sessions[0]; switch (a.k.replace(/1$/, '')) { case 'star': s.villainy.gain?.(1, s.now); s.input({ type: 'star', player: s.player }, s.now); break; case 'power': s.state.powers[0] = null; s.bank(a.id); s.usePower(0); break; case 'sab': s.sabotage(a.id, { lane: a.lane ?? 1 }); break; case 'streak': s.state.streak = +a.id; s.refreshMult(s.now); break; case 'fail': s.goDown(s.now); break; case 'unknown': s.emit('sabotage', { id: 'mysteryThing', lane: 0, dur: 6 }, s.now); s.state.active.push({ id: 'mysteryThing', bad: true, remaining: 6, total: 6, until: s.now + 6, lane: 0 }); break; } }; T.act = (k, id, lane) => act({ k, id, lane });
  let t = num('start', -1.2); const cpu = T.cpu = [];
  const sim = (dt, visual) => {
    t += dt; T.t = t; if (battle) battle.update(t); else for (let i = 0; i < sessions.length; i++) { rivals[i].update(t); sessions[i].update(t); }
    while (ai < acts.length && acts[ai].t <= t) act(acts[ai++]);
    const beat = (t * chart.tempo.bpm / 60) % 1, k = Math.exp(-(beat < 0 ? beat + 1 : beat) * 5); show.sessions = sessions; show.update({ dt, songTime: t, playing: true, bands: { bass: k, mid: .45, high: .3, rms: .5 + k * .3 }, session: sessions[0], events: evs(sessions) }); draw.v = t;
    if (visual) { const a = performance.now(); hw.update(show, t, null); cpu.push(performance.now() - a); if (cpu.length > 20000) cpu.shift(); }
  };
  const list = []; const evs = (ss) => { list.length = 0; for (const s of ss) for (const e of s.drainEvents()) if (s.player === 0) list.push(e); return list; };
  const timer = new THREE.GPUTimer(renderer), gpu = T.gpu = []; let busy = false;
  T.render = () => { if (real) { real.render(show); T.frames++; return; } uT.value = t; uE.value = .3 + show.energy; uB.value = show.bass; const tm = !busy && q.has('run'); if (tm) { busy = true; timer.begin(); } renderer.setRenderTarget(null); overlay.render(renderer); if (tm) timer.end().then(v => { busy = false; if (v && T.frames > 60) gpu.push(v.delta); }); renderer.setRenderTarget(null); quad.render(renderer); T.frames++; };
  T.step = (dt = 1 / 60, draw = true) => { sim(dt, true); if (draw) T.render(); };
  T.goto = (to, vis = num('from', 4)) => { while (t < to - vis) sim(1 / 60, false); while (t < to - 1e-6) sim(Math.min(1 / 60, to - t), true); T.render(); };
  T.jump = (to) => { for (const s of sessions) s.seek(to); show.seek(to); t = to; }; T.only = (at, k, id, after = .9, lane) => { T.jump(at - .5); T.goto(at, 9); act({ k, id, lane }); T.goto(at + after, 9); };
  T.state = () => ({ t, score: sessions[0].state.score, streak: sessions[0].state.streak, hits: sessions[0].state.hits, misses: sessions[0].state.misses, active: sessions[0].state.active.map(a => a.id), powers: sessions[0].state.powers.map(p => p?.id), notes: hw.stats.notes, errs: T.errs });
  T.settings = settings; T.POWERS = POWERS;
  for (let i = 0; i < 4; i++) { sim(1 / 60, true); T.render(); }
  T.firstMs = performance.now() - tb;
  if (q.has('t')) T.goto(num('t', 0));
  if (q.has('run')) { let last = performance.now(); const speed = num('rate', 1); T.frameMs = []; renderer.setAnimationLoop(() => { const n = performance.now(), dt = Math.min(.1, (n - last) / 1000); T.frameMs.push(n - last); last = n; T.step(dt * speed); }); }
  T.ready = true;
})().catch(e => { T.errs.push('SETUP ' + e.stack); console.error(e); });
