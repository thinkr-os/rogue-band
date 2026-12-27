// The band on its marks: sculpts whoever is on tonight, hands out instruments and runs the show from ShowState.
import * as THREE from 'three/webgpu';
import { characterData, Figure } from './figure.js';
import { figureMaterial, loadDetail, stageEnv } from './material.js';
import { buildGuitar } from './guitar/build.js';
import { Kit } from './kit/kit.js';
import { buildMic } from './kit/mic.js';
import { Performer } from './anim/performer.js';
import { Drummer } from './anim/drummer.js';
import { STYLES } from './anim/styles.js';
import { JI } from './build/rig.js';
import { onStage, VILLAINS } from './roster.js';
import { placesFor } from './places.js';
import { changed } from './wardrobe/index.js';
const FIELDS = ['dt', 'time', 'songTime', 'playing', 'beat', 'beatIndex', 'beatPhase', 'bar', 'beatInBar', 'bpm', 'onBeat', 'onBar', 'bass', 'mid', 'high', 'rms', 'energy', 'section', 'sectionIndex', 'star', 'starMeter', 'rock', 'streak', 'mult', 'crowd', 'drop', 'build', 'events', 'chart', 'sessions'];
const r01 = (n) => { const s = Math.sin(n * 91.3 + 47.1) * 43758.5453; return s - Math.floor(s); };
/** Where each of them likes to stand, relative to their mark. Kept clear of pedalboards, monitors and each other. */
const MARKS = { lead: [[0, 0], [0, .15], [-1.35, .35], [1.25, .30], [-.55, .70], [0, -.35]], bass: [[0, 0], [.45, .25], [-.45, .30], [.1, -.35]], singer: [[0, 0], [-.55, .15], [.60, .20], [.15, -.40]] };

const ROLES = ['lead', 'bass', 'singer', 'drums'], tierOf = (t) => typeof t === 'string' ? t : t?.name || 'high', dataOf = (S, tier) => Promise.all(ROLES.map(r => characterData(S.cast[r], tier, S.on[r])));
/** Starts sculpting whoever this look puts on stage, in the background. createBand() finds them finished, or waits for the rest. */
export function sculptBand(look, tier = 'high') { dataOf(onStage(look), tierOf(tier)).catch(() => { }); loadDetail(); }
/**
 * createBand({ engine, materials, anchors, look:{villain, guitar, pose, cast:{lead, bass, singer, drums}, wear:{<villain id>: {body, head, extra, dye, pattern}}} })
 *   everybody on stage wears what is in `wear`, also those the machine plays; `cast` names people who brought themselves, as an id or with clothes of their own: {who, wear} (see lineup)
 * Resolves when every figure is sculpted and skinned; nothing is built later. band.update(show) once per frame.
 */
export async function createBand({ engine = null, renderer = engine?.renderer, anchors, look = {}, tier = engine?.tier || 'high', camera = engine?.camera, glow, env } = {}) {
  look = look || {}; tier = tierOf(tier); const t0 = performance.now(); let now = onStage(look); const roles = ROLES;
  const [data] = await Promise.all([dataOf(now, tier), loadDetail()]); env = env === undefined ? stageEnv(renderer) : env; const group = new THREE.Group(); group.name = 'band'; group.userData.noGI = true;
  const shared = figureMaterial({ env, tier }), M = {}, track = {}, sculptMs = performance.now() - t0, places = {}; let kit = null, pose = look.pose;
  /** One of the four on their mark. `from`: whoever stands there now, whose instrument they take over if it is the same one. */
  const place = (role, st, d, from = null) => {
    const i = roles.indexOf(role), id = st.cast[role], a = anchors[role], fig = new Figure(d, { env, tier, glow: glow ?? (engine?.rig ? GLOW : 1), wear: st.on[role] }), style = { ...STYLES[id] }, own = [fig], x = { role, id, fig, own, key: wornKey(st, role) }; fig.group.position.copy(a.position); fig.group.rotation.y = a.rotationY || 0; let p;
    if (role === 'drums') { if (!kit) kit = new Kit({ env, tier, material: shared }); x.carried = kit.group; p = new Drummer(fig, style, kit); }
    else {
      const gid = role === 'singer' ? null : role === 'lead' ? st.guitar : st.cast.bassGuitar, same = from && from.gid === gid, g = !gid ? null : same ? from.p.guitarGroup : buildGuitar(gid, { env, tier }); x.gid = gid; if (g) x.guitar = same ? from.guitar : { dispose: g.userData.dispose };
      const front = Math.max(.35, -.88 - a.position.z), was = same && g ? [g.parent, g.scale.x] : null; p = new Performer(fig, role, style, { guitar: g, strapMaterial: shared, marks: MARKS[role].map(([x, z]) => [x, Math.min(z, front)]), seed: 1.3 + i * 2.17, front }); p.guitarGroup = g; if (g) x.carried = g;
      if (was) { x.scale = g.scale.x; was[0]?.add(g); g.scale.setScalar(was[1]); } // it stays in the old hands until the new ones are ready
      if (role === 'singer') { p.micMesh = buildMic(shared); fig.group.add(p.micMesh); }
    }
    x.p = p; return x;
  };
  const enter = (x) => { const a = anchors[x.role]; places[x.role] = x; M[x.role] = x.p; if (x.carried) { x.fig.group.add(x.carried); if (x.scale) x.carried.scale.setScalar(x.scale); } group.add(x.fig.group); (track[x.role] ||= new THREE.Vector3()).copy(a.position); track[x.role].y += x.role === 'drums' ? 1.1 : 1.6; };
  const meetAll = () => { for (const r of roles) M[r].mates = ['lead', 'singer', 'bass', 'drums'].filter(x => x !== r && x !== 'drums').map(x => M[x]); }; // whom they look at; the lead comes first for everybody else
  const leave = (x, kept) => { x.fig.group.removeFromParent(); forget(x.fig.group); for (const o of x.own) o.dispose(); x.p.strap?.mesh.skeleton.dispose(); if (x.guitar && x.guitar !== kept?.guitar) x.guitar.dispose(); };
  for (const [i, role] of roles.entries()) enter(place(role, now, data[i])); meetAll();
  const view = {}, V0 = new THREE.Vector3(); let calm = .3, run = 0; let mode = 'play', chart, last = -1e9, free = 0, wasFree = false, duet = -1;
  const setMode = (m, p0) => { if (mode === m) return; mode = m; const q = p0 || pose || 'bow'; for (const r of roles) M[r].setMode(m, m === 'win' && r === 'lead' ? q : undefined); };
  /** The song is over but the lights are still on: the chart stands still, the band does not. */
  const clock = (s) => { for (const k of FIELDS) view[k] = s[k]; calm += ((s.energy || 0) - calm) * (1 - Math.exp(-(s.dt || 0) * 5)); view.energy = calm; const own = s.chart && !s.playing && mode !== 'play'; if (own) { if (!wasFree) free = view.beat < 1 ? lastBeat : view.beat; free += s.dt * Math.min(140, Math.max(80, bpm)) / 60; view.beat = free; view.bpm = bpm; view.beatIndex = Math.floor(free); view.beatPhase = free - view.beatIndex; view.beatInBar = ((view.beatIndex % 4) + 4) % 4; view.onBeat = view.beatIndex !== Math.floor(free - s.dt * bpm / 60); view.playing = true; view.section = null; view.energy = .5; } else { lastBeat = view.beat; bpm = view.bpm; } wasFree = own; return view; }; let lastBeat = 0, bpm = 120;
  /** Now and then the guitars find each other across the stage. */
  const meet = (s) => { const L = M.lead, B = M.bass, k = Math.floor(s.beat / 16), solo = s.section?.kind === 'solo', on = mode === 'play' && s.chart && s.energy > .35 && (solo ? k & 1 : r01(k * 1.37 + 5) > .68); if (k !== duet) { duet = k; if (on) { L.feet.goal[0] = 1.05; L.feet.goal[1] = .10; B.feet.goal[0] = -.70; B.feet.goal[1] = .45; } } if (on) { gaze(L, B); gaze(B, L); } const f = on && s.chart ? 1 : 0; L.face = damp(L.face || 0, .62 * f, s.dt); B.face = damp(B.face || 0, -.72 * f, s.dt); }, damp = (a, b, dt) => a + (b - a) * (1 - Math.exp(-dt * 2.2)), gaze = (p, q) => { const i = p.mates.indexOf(q); if (i >= 0) p.look.mate = i; };
  /** A long run of hits thrown away: everybody turns to look at whoever did it. */
  const blame = (s) => { const n = s.streak || 0; if (n < run && run >= 20 && mode === 'play' && s.playing) { const who = M.bass.main ? M.bass : M.drums.player === 0 ? M.drums : M.lead; for (const r of roles) { const p = M[r]; if (p === who) continue; const i = p.mates.indexOf(who); if (i > 0) { p.mates.splice(i, 1); p.mates.unshift(who); } if (i >= 0) { p.glare = p.time + 1.9 + .3 * r01(run + i); p.shut = p.time; } } } run = n; };

  /** Everybody who plays stands at the place of their part and lives through their own hits and misses; the others play the chart. */
  let seat = placesFor(['guitar']); const on = { lead: 'guitar', bass: 'bass' }; let had, seated = 0;
  const seats = (list) => {
    if (list !== had || !list?.length || seated !== list.length) { had = list; seated = list?.length || 0; seat = seated ? placesFor(list.map(p => p.singer ? 'vocals' : p.track)) : placesFor(['guitar']); on.lead = 'guitar'; on.bass = 'bass'; for (const r of ['lead', 'bass']) if (seated && seat[r] !== null) on[r] = list[seat[r]].track; }
    for (const r of ['lead', 'bass']) M[r].part.assign(seat[r], on[r]); M.drums.player = seat.drums; M.bass.main = seat.bass === 0; M.lead.main = !M.bass.main;
  };
  const fallen = (e) => { for (const r of ['lead', 'bass', 'drums']) if (seat[r] === (e.player || 0) && mode === 'play') M[r].setMode(e.type === 'down' ? 'lose' : 'play'); };

  const band = {
    group, performers: M, track, buildMs: 0, get cast() { return now.cast; }, get look() { return { ...look, villain: now.cast.lead, guitar: now.guitar }; }, get key() { return now.key; },
    /** Catalogue id of the victory pose. */
    set pose(id) { pose = id; },
    /**
     * Other clothes, other people or another guitar, with the place and the drum kit left as they are. Only whoever really changes is made again.
     * @returns null when nobody would see a difference, else { groups: what has to be warmed before it is shown (hidden, hanging in the band's group), enter(): takes their places, drop(): never mind }
     */
    async redress(next) {
      const made = [], st = onStage(next); pose = next?.pose; look = next || {}; if (st.key === now.key) return null; const who = roles.filter(r => wornKey(st, r) !== places[r].key), d = await Promise.all(who.map(r => characterData(st.cast[r], tier, st.on[r]))); let gone = false;
      return { *build() { for (const [i, r] of who.entries()) { const x = place(r, st, d[i], places[r]); x.fig.group.visible = false; group.add(x.fig.group); made.push(x); yield x.fig.group; } }, groups: () => made.map(x => x.fig.group),
        enter() { if (gone) return; gone = true; now = st; for (const x of made) { const old = places[x.role]; x.p.time = old.p.time; enter(x); x.fig.group.visible = true; leave(old, x); } meetAll(); had = undefined; if (mode !== 'play') { const m = mode; mode = 'play'; setMode(m); } }, drop() { if (gone) return; gone = true; for (const x of made) leave(x, places[x.role]); } };
    },
    /** Head position (world, live) of 'lead' | 'bass' | 'singer' | 'drums': feed it to the camera director's follow(). */
    head: (role) => track[role],
    /** 'play' | 'win' | 'lose'. Happens by itself on 'win' and 'fail' events and resets with the next song. pose = catalogue id of the victory pose. */
    setMode, celebrate: (pose) => setMode('win', pose), get mode() { return mode; },
    update(show) {
      const s = clock(show), dt = Math.min(show.dt || 0, .1); for (const e of show.events || []) { if (e.type === 'win') setMode('win'); else if (e.type === 'fail' && !e.player) setMode('lose'); else if (e.type === 'down' || e.type === 'revived') fallen(e); }
      if (show.chart !== chart || (show.playing && show.songTime < last - 3)) { chart = show.chart; setMode('play'); for (const r of roles) M[r].setMode('play'); } if (show.playing) last = show.songTime; else if (!show.chart) last = -1e9;
      seats(show.sessions); meet(s); blame(s);
      for (const r of roles) { const p = M[r], f = p.fig; if (dt > 0) p.update(s, dt); f.update(dt, s, s.star ? 1 : 0); }
      const h = (renderer?.domElement?.height || 900) * (engine?.drs?.scale || 1); for (const r of roles) { const f = M[r].fig, b = f.body, q = b.p[JI.head]; f.group.updateWorldMatrix(true, false); track[r].set(q[0], q[1] + .06, q[2]).applyMatrix4(f.group.matrixWorld); if (camera) { const d = Math.max(.3, V0.setFromMatrixPosition(camera.matrixWorld).distanceTo(track[r])); f.lod(h / (2 * Math.tan(camera.fov * Math.PI / 360) * d)); } }
    },
    /** Triangles at full detail and draw calls. */
    stats() { let tris = 0, draws = 0; group.traverse(o => { if (o.isMesh) { draws++; tris += (o.geometry.index?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1); } }); return { tris, draws }; },
    dispose() { group.removeFromParent(); for (const r of roles) leave(places[r]); kit?.dispose(); shared.dispose(); forget(group); }
  }; band.buildMs = performance.now() - t0; band.sculptMs = sculptMs; return band;
}
const GLOW = 1;
/** Everything about one place that somebody could see: who, in what, with which instrument. */
const wornKey = (st, role) => JSON.stringify([st.cast[role], changed(st.cast[role], st.on[role]), role === 'lead' ? st.guitar : role === 'bass' ? st.cast.bassGuitar : 0]);
/** Lets go of what the renderer keeps for the meshes under `root`: shared materials and geometries would hold on to it. */
export function forget(root) { root.traverse(o => { if (o.isMesh) o.dispatchEvent({ type: 'dispose' }); }); }

/** One villain standing and playing on their own, for the menus. group sits at the origin, feet on y = 0. */
export async function createVillain(id, { renderer, tier = 'high', guitar = 'villain', env, glow = 1, wear = null } = {}) {
  const [d] = await Promise.all([characterData(VILLAINS[id] ? id : 'vane', tier, wear), loadDetail()]); env = env === undefined ? stageEnv(renderer) : env; const fig = new Figure(d, { env, tier, glow, wear }), mat = figureMaterial({ env, tier }), g = guitar ? buildGuitar(guitar, { env, tier }) : null, p = new Performer(fig, g ? 'lead' : 'singer', STYLES[d.id], { guitar: g, strapMaterial: mat, seed: 2.4 }); if (!g) fig.group.add(p.micMesh = buildMic(mat));
  let beat = 0; return { group: fig.group, performer: p, figure: fig, update(show) { beat = show.beat; const dt = Math.min(show.dt || 0, .1); if (dt > 0) p.update(show, dt); fig.update(dt, show, show.star ? 1 : 0); }, start: (move) => p.start(move, beat), dispose() { fig.group.removeFromParent(); fig.dispose(); g?.userData.dispose(); mat.dispose(); p.strap?.mesh.skeleton.dispose(); } };
}
