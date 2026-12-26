// Bench for the singing lane: the real VocalSession and highways, made-up songs and singers, the engine's own overlay (MSAA, bloom, tone map) over a fake venue.
// ?song=show|rap|scripts|nowords|duet|long &t= &singers=1..3 &skill=.9 &boards=0..3 &bg=stage|bright|black &calm &diff=medium &size=1 &speed=1 &ready (Villainy loaded)
// &run (real time) &webgl &engine=high (the whole engine with a plain lit room)
import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, vec4, float, uniform, sin, abs, mix, smoothstep, exp, acesFilmicToneMapping, sRGBTransferOETF } from 'three/tsl';
import { settings } from '../src/core/settings.js';
import { ShowState } from '../src/core/show.js';
import { GameSession, Rival } from '../src/game/index.js';
import { VocalSession } from '../src/game/vocals/index.js';
import { Overlay } from '../src/render/engine/overlay.js';
import { createEngine } from '../src/render/engine/index.js';
import { createHighway } from '../src/render/highway/index.js';
import { bandLayout, createVocalLane } from '../src/render/vocals/index.js';
import { loadFonts } from '../src/ui/art/fonts.js';
import { fakeChart } from './lib/fakeChart.js';
import { Singer, makeSong } from './vocal-lane-song.mjs';

const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d, T = window.T = { ready: false, errs: [], frames: 0 };
addEventListener('error', e => T.errs.push(String(e.error?.stack || e.message))); addEventListener('unhandledrejection', e => T.errs.push(String(e.reason?.stack || e.reason)));
document.documentElement.style.cssText = document.body.style.cssText = 'margin:0;height:100%;background:#000;overflow:hidden';
(async () => {
  settings.v.reduceFlashing = q.has('calm'); settings.v.vocalTextSize = num('size', 1); settings.v.vocalSpeed = num('speed', 1); settings.v.colorblind = q.has('cb'); await loadFonts();
  const real = q.has('engine') ? await createEngine({ parent: document.body, tier: q.get('engine') || 'high', webgl: q.has('webgl') }) : null; T.engine = real;
  const renderer = real ? real.renderer : new THREE.WebGPURenderer({ antialias: false, forceWebGL: q.has('webgl') }); if (!real) { renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement); await renderer.init(); } renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; T.gl = !!renderer.backend.isWebGLBackend;
  const overlay = real ? real.overlay : new Overlay({ overlaySamples: 4 }, innerWidth, innerHeight), engine = real || { renderer, overlay, on: () => () => { } }, boards = num('boards', 0), hw = boards ? T.hw = await createHighway({ engine, playerCount: boards }) : null, tb = performance.now(), lane = T.lane = createVocalLane({ engine, layout: { boards } }); T.createMs = performance.now() - tb;
  if (real) { const room = new THREE.Group(), box = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardNodeMaterial({ color: c, roughness: .6 })); m.position.set(x, y, z); room.add(m); }; box(30, .2, 24, 0, -.1, 0, 0x3a3432); box(30, 9, .3, 0, 4, -9, 0x57504a); box(12, 1, 6, 0, .5, -4, 0x4a2f22); for (const [x, c] of [[-5, 0xff5030], [5, 0x4a80ff]]) { const l = new THREE.SpotLight(c, 900, 40, .5, .6, 2); l.position.set(x, 8, 5); l.target.position.set(0, 1, -3); room.add(l, l.target); } real.setVenue({ group: room }); await real.compile(); }

  const asp = uniform(innerWidth / innerHeight), uT = uniform(0), bright = uniform({ bright: 1, black: -1 }[q.get('bg')] || 0); T.bg = (k) => { bright.value = { bright: 1, black: -1, stage: 0 }[k]; };
  const mat = new THREE.NodeMaterial(); mat.depthTest = mat.depthWrite = false; mat.fragmentNode = Fn(() => {
    const p = vec2(uv().x, uv().y.oneMinus()).toVar(), x = p.x.sub(.5).mul(asp).toVar(), c = mix(vec3(.030, .012, .016), vec3(.004, .004, .009), p.y).toVar();
    for (let i = 0; i < 7; i++) { const a = sin(uT.mul(.5 + i * .07).add(i * 1.7)).mul(.5), dy = p.y.oneMinus().toVar(), w = dy.mul(.10).add(.012), k = exp(x.sub(float((i - 3) * .42).add(dy.mul(a))).div(w).pow2().negate()).mul(dy.mul(.8).add(.35)).mul(exp(dy.mul(-1.1))); c.addAssign(vec3(i % 2 ? 1 : .9, i % 3 ? .16 : .36, i % 2 ? .06 : .12).mul(k).mul(.6)); }
    c.addAssign(vec3(.20, .11, .07).mul(smoothstep(.50, .56, p.y)).mul(smoothstep(.62, .75, p.y).oneMinus())); c.assign(mix(c, mix(vec3(.55, .50, .42), vec3(.30, .52, .85), p.y).mul(1.6), bright.clamp(0, 1)).mul(bright.add(1).clamp(0, 1)));
    const f = uv(), o = overlay.node.sample(f).level(0).toVar(), h = o.rgb.max(0).add(overlay.bloom.node.sample(f).level(0).rgb.mul(.35)), out = acesFilmicToneMapping(c, float(1)).toVar(); out.assign(out.mul(o.a.clamp().oneMinus()).add(acesFilmicToneMapping(h, float(1)))); return vec4(sRGBTransferOETF(out.clamp()), 1);
  })(); const quad = new THREE.QuadMesh(mat);

  const show = T.show = new ShowState(), n = num('singers', 1), diff = q.get('diff') || 'medium', names = (q.get('names') || (n > 1 || boards ? 'Mara,Jo,Björn-Åke' : '')).split(','); let chart, sessions, singers, instr = [], rivals = [], t = -1.2;
  T.load = (kind) => {
    chart = T.chart = makeSong(kind); show.setChart(chart); t = -1.2; sessions = T.sessions = Array.from({ length: n }, (_, i) => new VocalSession({ chart, difficulty: diff, seed: i + 1, player: boards + i, assist: { noFail: true } })); singers = T.singers = sessions.map((s, i) => new Singer(chart, { voice: q.has('unison') ? 0 : i, skill: num('skill' + i, num('skill', .9)), octave: i === 1 ? -1 : 0, seed: i + 3 }));
    const a = performance.now(); lane.attach(sessions, { boards, names }); T.attachMs = performance.now() - a; T.log = []; sessions.forEach((s, i) => s.on('verdict', e => T.log.push([i, e.verdict, +e.pct.toFixed(2)])));
    if (hw) { const g = fakeChart({ duration: chart.duration }); instr = Array.from({ length: boards }, (_, i) => new GameSession({ chart: g, difficulty: ['hard', 'medium', 'medium'][i], seed: i + 4, player: i, assist: { noFail: true }, loot: 'off' })); rivals = instr.map((s, i) => new Rival({ session: s, skill: .95, seed: i })); instr.forEach((s, i) => hw.attach(i, s, { look: i ? { board: ['', 'lacquer', 'steel'][i] } : {} })); const place = () => { const L = bandLayout({ aspect: innerWidth / innerHeight, boards, upper: lane.needs.upper, words: lane.needs.words, textSize: settings.v.vocalTextSize }); hw.boards.forEach((b, i) => { if (L.boards[i]) b.frame(L.boards[i]); }); }; T.place = place; }
  };
  const cpu = T.cpu = [], timer = new THREE.GPUTimer(renderer), gpu = T.gpu = []; let busy = false; T.gpuOff = []; T.drawOn = []; T.drawOff = [];
  const sim = (dt, visual) => {
    t += dt; T.t = t; sessions.forEach((s, i) => { singers[i].run(t, (f, at) => s.frame(f, at)); s.update(t); s.drainEvents(); if (q.has('ready')) { s.state.starReady = true; } }); instr.forEach((s, i) => { rivals[i].update(t); s.update(t); s.drainEvents(); });
    show.update({ dt, songTime: t, playing: true, bands: { bass: .4, mid: .4, high: .3, rms: .5 }, session: sessions[0], events: [] }); if (visual) { if (hw) { hw.update(show, t, null); T.place(); } const a = performance.now(); lane.update(show, t); cpu.push(performance.now() - a); if (cpu.length > 20000) cpu.shift(); }
  };
  T.render = () => { if (real) { real.render(show); T.frames++; return; } uT.value = t; const tm = !busy && q.has('run'); if (tm) { busy = true; timer.begin(); } const on = lane.group.visible, a = performance.now(); overlay.render(renderer); (on ? T.drawOn : T.drawOff).push(performance.now() - a); if (tm) timer.end().then(v => { busy = false; if (v && T.frames > 60) (on ? gpu : T.gpuOff).push(v.delta); }); renderer.setRenderTarget(null); quad.render(renderer); T.frames++; };
  T.newTimer = () => new THREE.GPUTimer(renderer); T.drawOverlay = () => { overlay.render(renderer); renderer.setRenderTarget(null); };
  T.goto = (to, vis = 2) => { if (to < t) T.seek(to - 3); while (t < to - vis) sim(1 / 60, false); while (t < to - 1e-6) sim(Math.min(1 / 60, to - t), true); T.render(); };
  T.seek = (to) => { t = to; sessions.forEach((s, i) => { s.seek(to); singers[i].seek(to); }); show.seek(to); }; T.settings = settings; T.renderer = renderer; T.boards = (b) => lane.attach(sessions, { boards: b, names });
  T.load(q.get('song') || 'show'); for (let i = 0; i < 3; i++) { sim(1 / 60, true); T.render(); } if (q.has('t')) T.goto(num('t', 0));
  addEventListener('resize', () => { if (real) return; renderer.setSize(innerWidth, innerHeight); overlay.resize(innerWidth, innerHeight); asp.value = innerWidth / innerHeight; });
  if (q.has('run')) { let last = performance.now(); T.frameMs = []; renderer.setAnimationLoop(() => { const a = performance.now(), dt = Math.min(.1, (a - last) / 1000); T.frameMs.push(a - last); last = a; if (T.hold) return; sim(dt, true); if (T.blink && (T.frames & 63) === 0) T.hide = !T.hide; lane.group.visible = !T.hide; T.render(); }); }
  // ---- what the player's eye gets, measured on the finished picture: contrast (WCAG) of every word, tube, bubble and pointer against the ground around it
  const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), W = () => innerWidth, H = () => innerHeight; let c2 = null, g2 = null;
  const grab = () => { T.render(); c2 ??= document.createElement('canvas'); c2.width = W(); c2.height = H(); g2 = c2.getContext('2d', { willReadFrequently: true }); g2.drawImage(renderer.domElement, 0, 0); return g2.getImageData(0, 0, W(), H()).data; };
  const lums = (px, x0, y0, x1, y1) => { const o = []; x0 = Math.max(0, Math.round(x0)); x1 = Math.min(W() - 1, Math.round(x1)); y0 = Math.max(0, Math.round(y0)); y1 = Math.min(H() - 1, Math.round(y1)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = (y * W() + x) * 4; o.push(.2126 * LIN[px[i]] + .7152 * LIN[px[i + 1]] + .0722 * LIN[px[i + 2]]); } return o.sort((a, b) => a - b); }, at = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0, ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  T.probe = () => {
    const px = grab(), h = H(), P = lane.P, L = lane.layout, d = lane.st.data, sx = d[4], out = { ahead: [], live: [], past: [], next: [], still: [], bubble: [], tube: [], tubeSung: [], pointer: [], ground: [] }, now = L.now, F = L.fade, push = (k, v) => { if (Number.isFinite(v)) out[k].push(+v.toFixed(2)); };
    const t = P.text; for (let i = 0; i < t.n; i++) { const o = i * t.stride, A = t.array, mode = A[o + 10], roll = mode === 0 || mode === 3, x = (A[o] + (roll ? now - sx : 0)), w = A[o + 2], y = A[o + 1], hh = A[o + 3]; if (roll && (x < F[1] || x + w > F[2])) continue; if (mode === 3 || (mode === 1 && Math.abs(A[o + 12] - d[24]) > .5) || A[o + 13] < .7) continue; const v = lums(px, x * h, (y + hh * .28) * h, (x + w) * h, (y + hh * .72) * h), k = ratio(at(v, .97), at(v, .12)), a = A[o + 8], b = A[o + 9]; push(mode === 1 ? 'next' : mode === 2 ? 'still' : A[o + 14] > .5 ? 'bubble' : a > 1e5 ? 'still' : a > sx ? 'ahead' : b < sx ? 'past' : 'live', k); }
    const u = P.tube, S = lane.curves.value.image; for (let i = 0; i < u.n; i++) { const o = i * u.stride, A = u.array; if (A[o + 7] > .5) continue; for (const q of [.25, .5, .75]) { const k = Math.round((A[o + 5] - 1) * q), x = A[o] + k * A[o + 6] - sx + now, y = L.pitch.mid - S.data[A[o + 4] + k]; if (x < F[1] || x > F[2] || Math.abs(x - now) < .03) continue; const body = at(lums(px, x * h - 1, (y - L.r * .5) * h, x * h + 1, (y + L.r * .5) * h), .5), above = at(lums(px, x * h - 1, (y - L.r * 2.2) * h, x * h + 1, (y - L.r * 1.7) * h), .5), below = at(lums(px, x * h - 1, (y + L.r * 1.7) * h, x * h + 1, (y + L.r * 2.2) * h), .5); push(x > now ? 'tube' : 'tubeSung', ratio(body, Math.min(above, below))); } }
    for (let i = 0; i < n; i++) { const y = L.pitch.mid - lane.y[i]; if (lane.op[i] < .6) continue; const v = lums(px, (now - L.r * 1.4) * h, (y - L.r * 1.4) * h, (now + L.r * 1.4) * h, (y + L.r * 1.4) * h); push('pointer', ratio(at(v, .9), at(v, .1))); }
    out.ground.push(+at(lums(px, F[1] * h, (L.pitch.y + .002) * h, F[2] * h, (L.pitch.y + .006) * h), .5).toFixed(4)); const s = {}; for (const k in out) { const a = out[k].sort((x, y) => x - y); if (a.length) s[k] = k === 'ground' ? a[0] : { n: a.length, min: a[0], mid: a[a.length >> 1] }; } return s;
  };
  T.ready = true;
})().catch(e => { T.errs.push('SETUP ' + e.stack); console.error(e); });
