import * as THREE from 'three/webgpu';
import { settings } from '../../core/settings.js';
import { Kit } from './kit.js';
import { createMats } from './mats.js';
import { Rig } from './rig.js';
import { LightShow } from './lightshow.js';
import { CameraDirector } from './camera.js';
import { Performers } from './performers.js';
import { standardShots } from './shots.js';
import { anchorsFor } from './stageset.js';
import { clearGeoCache, healGeometry } from './geo.js';
import { createWall } from './fx/wall.js';
import { createShafts } from './fx/beams.js';
import { createFlames, createBursts, createConfetti, createMotes } from './fx/particles.js';
import { createFall } from './fx/fall.js';
import { fxTime, fxWind } from './fx/common.js';
import { DRESSINGS, resolveDressing } from './dressing.js';
import * as foundry from './foundry.js';
import * as cathedral from './cathedral.js';
import * as coast from './coast.js';
import * as cabin from './cabin.js';
import * as lookout from './lookout.js';
const SETS = { foundry, cathedral, coast, cabin, lookout }, WX = ['clear', 'overcast', 'rain', 'storm', 'snow', 'fog'];
const nameOf = (t) => typeof t === 'string' ? t : t?.name || 'high';
/** Catalogue for menus and career, keyed by id: {id, name, blurb, capacity, indoor, variants: [{id, name, blurb, …}]} */
export const VENUES = Object.fromEntries(Object.values(SETS).map(s => [s.meta.id, { ...s.meta, variants: DRESSINGS.filter(d => d.venue === s.meta.id) }]));
export { DRESSINGS, SETS, fxWind };

/**
 * Builds a complete venue. Synchronous (0.3-0.8 s); compile afterwards with engine.compile().
 * opts: engine, materials (shared library), atmosphere, tier, dressing (id from DRESSINGS or an object), drumKit (default false: createBand brings its own), seed.
 * Sky, sea and weather are configured and attached here; the caller only has to keep calling atmosphere.update(show).
 */
export function createVenue(id, { engine = null, materials = null, atmosphere = null, tier = engine?.tier || 'high', dressing = null, drumKit = false, seed = 7, camera = engine?.camera, native = !!engine?.rig, scene = engine?.scene } = {}) {
  const t0 = performance.now(), set = SETS[id]; if (!set) throw new Error(`unknown venue "${id}"`); tier = nameOf(tier); const dress = resolveDressing(id, dressing), indoor = set.meta.indoor, group = new THREE.Group(); group.name = 'venue:' + id;
  if (indoor) { const h = settings.get('timeOfDay'), w = settings.get('weather'); if (h !== 'auto' && h !== null && Number.isFinite(+h)) dress.time = +h; if (WX.includes(w)) dress.weather = w; }
  const mats = createMats(materials, tier), kit = new Kit({ mats, tier, seed }), haze = dress.haze ?? set.meta.haze ?? .012, rig = new Rig({ kit, tier, native, haze }), wall = createWall(), scale = { low: .35, medium: .6, high: .85, ultra: 1 }[tier] ?? 1; wall.average = { color: new THREE.Color(0, 0, 0), gain: 2.4 };
  if (atmosphere) { atmosphere.setWeather(dress.weather, { transition: 0 }); if (dress.sweep && !indoor) atmosphere.setCycle(dress.time, dress.sweep); else atmosphere.setTime(dress.time); atmosphere.solveNow?.(); }
  const offs = [], ctx = { group, rig, wall, dress, tier, native, atmosphere, drumKit, fx: {}, detail: scale, engine, onBolt: (fn) => { const off = atmosphere?.on?.('lightning', fn); if (off) offs.push(off); } }, anchors = anchorsFor(set.meta.stage.w), live = set.build(kit, ctx); rig.build(); kit.finish(group); group.add(rig.group); clearGeoCache();
  group.traverse(o => { if (o.isMesh && o.userData.gi) healGeometry(o.geometry); const ge = o.isMesh && (/ledwall/.test(o.material?.name) ? wall.average.color : o.material?.userData.giEmissive); if (ge) o.userData.giEmissive = ge; });
  // ---- lights of the building + fallback ambient
  for (const l of live.lights || []) { group.add(l); if (l.target) group.add(l.target); } let house = null; if (live.hemi) { const [sky, gnd, base] = live.hemi; house = new THREE.HemisphereLight(sky, gnd, native ? base * .4 : base); house.userData.base = house.intensity; group.add(house); }
  // ---- effects
  const fx = ctx.fx, py = live.pyro || {}, add = (o) => { if (o) group.add(o.mesh); return o; }; if (live.flames?.length) fx.flames = add(createFlames(live.flames)); for (const k of ['flame', 'co2', 'fountain']) if (py[k]) fx[k] = add(createBursts(k, py[k], { scale })); if (live.sparks?.length) fx.spark = add(createBursts('spark', live.sparks, { scale })); if (py.confetti) fx.confetti = add(createConfetti({ cannons: py.confetti, count: Math.round(3000 * scale), floor: 0 })); if (tier !== 'low') fx.motes = add(createMotes({ count: Math.round(1100 * scale), ...(live.motes || {}) })); if (live.shafts?.list.length && tier !== 'low' && !(native && live.shafts.engine)) { fx.shafts = add(createShafts(live.shafts.list, { color: live.shafts.color, steps: tier === 'ultra' ? 7 : 5 })); fx.shafts.level.value = live.shafts.level ?? 1; }
  const wx = dress.weather, falling = wx === 'snow' ? 'snow' : wx === 'rain' || wx === 'storm' ? 'rain' : null; if (indoor && falling && live.falls?.length) { const area = live.falls.reduce((a, h) => a + h.r * h.r, 0); fx.fall = add(createFall({ holes: live.falls, kind: falling, count: Math.round(Math.min(falling === 'snow' ? 2600 : 1500, area * (falling === 'snow' ? 150 : 55)) * scale) })); }
  const bursts = Object.values(fx).filter(f => f?.rest);
  // ---- sky into the scene, then teach the weather where the roofs are
  if (atmosphere?.attach) { if (indoor && atmosphere.keyLight) { atmosphere.keyLight.visible = false; atmosphere.keyLight.castShadow = false; } atmosphere.attach(group, { scene: scene || group }); if (!indoor && tier !== 'low') atmosphere.bakeShelter?.(group, { min: [-34, -24], max: [34, 44] }); }
  // ---- direction
  const shots = standardShots({ ...set.camera }, anchors), show = new LightShow({ rig, fx, wall, venueId: id, lead: [anchors.lead.position.x, anchors.lead.position.y + 1.45, anchors.lead.position.z], stage: set.meta.stage, engine, house, outdoor: !indoor });
  let mode = '', lastT = 0; const mark = show.c.lead.clone(), eye = new THREE.Vector3(), cast = new Performers(group, anchors); const _t = new THREE.Color();
  const venue = {
    id, name: set.meta.name, meta: set.meta, dressing: dress, group, anchors, crowdAreas: set.crowdAreas, shots, intro: set.intro, introLook: set.introLook, introFov: set.introFov, acoustics: { ...set.acoustics, ...dress.acoustics }, giBounds: set.giBounds, indoor, exposure: set.meta.exposure ?? 1,
    lights: [...rig.lights, ...(live.lights || []), ...(house ? [house] : [])], rig, lightShow: show, fx, wall, stats: null, live, get mode() { return mode; },
    /** false: something else owns the camera. */
    autoCamera: true,
    /** true: menu, intro, play, fail and bows follow ShowState. setMode() switches it off. */
    autoMode: true,
    /** 'menu' | 'intro' | 'play' | 'encore' | 'fail' | 'outro'. Drives lighting and camera together. */
    setMode(m, o = {}) { venue.autoMode = false; go(m, o); },
    update(s) { const dt = Math.min(s.dt || 0, .1); if (venue.autoMode) follow(s); const [p, q] = s.sessions || []; venue.director.setBoards(q ? (q.noFail && !p.noFail ? 'battle' : 'duo') : 'solo'); if (cast.at('lead', eye)) show.c.lead.lerp(eye, 1 - Math.exp(-dt * 4)); else show.c.lead.copy(mark); rig.eye = camera?.position || null; // a human on the follow-spot, a little behind
      fxTime.value += dt; show.update(s); live.update?.(s, dt, show); for (const f of bursts) f.rest(); if (fx.fall) { const P = show.c.P; fx.fall.tint.value.setRGB(.5, .6, .85).multiplyScalar(.45).add(_t.copy(P.a).multiplyScalar(.9 * show.level * (1 - show.blackout))); } if (venue.autoCamera) venue.director.update(s); if (engine?.post) engine.post.flash = show.flashOut * .05; },
    dispose() { if (venue.gone) return; venue.gone = true; for (const f of offs) f(); group.removeFromParent(); rig.dispose(); wall.dispose(); for (const f of Object.values(fx)) f?.dispose?.(); if (engine?.post) engine.post.flash = 0; live.dispose?.(); const sky = atmosphere?.group; group.traverse(o => { for (let p = o; p; p = p.parent) if (p === sky) return; if (o.isMesh) { o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); } if (o.isLight) o.dispose?.(); }); mats.dispose(); }
  };
  function go(m, o = {}) { if (m === mode && m !== 'intro') return; const was = mode; mode = m; show.setMode(m === 'intro' ? 'play' : m); const d = venue.director; if (m === 'encore') { if (was === 'menu') d.setMode('play'); } else if (m === 'play' && was === 'intro') { if (d.mode !== 'intro') d.setMode('play'); } else d.setMode(m === 'fail' && d.mode === 'menu' ? 'play' : m, o); }
  /** The app only has to feed ShowState: no chart = menu, lead-in = fly-in, 'fail' and 'win' events end the show. A pause holds everything. */
  function follow(s) {
    const t = s.songTime; for (const e of s.events) if (e.type === 'fail' && !e.player) go('fail'); else if (e.type === 'win') go('outro', { duration: 9 });
    if (!s.chart) { if (mode !== 'menu') go('menu'); } else if (s.playing) { const again = t < lastT - 2; if (t < -.4 && (mode !== 'intro' || again) && (mode !== 'play' || again)) go('intro', { duration: Math.max(1.2, -t - .05) }); else if (t >= 0 && (mode === 'menu' || mode === 'intro' || again)) go('play'); lastT = t; }
  }
  venue.director = new CameraDirector({ camera, venue, engine, seed, cast });
  // ---- bookkeeping the engine and the tests use
  let tris = 0, draws = 0; group.traverse(o => { if (o.isMesh) { draws++; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; tris += n * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry && Number.isFinite(g.instanceCount) ? g.instanceCount : 1); } }); venue.stats = { draws, triangles: Math.round(tris), lights: venue.lights.length, fixtures: rig.fixtures.length + rig.laserHeads.length, buildMs: Math.round(performance.now() - t0), missing: [...mats.missing] };
  if (engine?.post) engine.post.haze = haze; go('menu'); return venue;
}
