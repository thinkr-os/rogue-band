import * as THREE from 'three/webgpu';
import { color } from 'three/tsl';
import * as R from './props/structure.js';
import * as B from './props/backline.js';
import * as S from './props/shoreside.js';
import { bayland, step } from './props/bayland.js';
import { DECK, deck, backline, hangRig } from './stageset.js';
import { fxTime } from './fx/common.js';
import { bez, line } from './shots.js';
import { textBanner } from './signage.js';
import { desk } from './foundry.js';
/**
 * THE CABIN. Bay d'Espoir, Newfoundland, at last light: a cabin on the shingle, a fire in a washing machine drum, the long dock out to a wooded
 * island, a second one behind it, low hills all round. A 14 × 9 m stage of planks between them, open at the back, because the bay is the backdrop.
 */
export const meta = { id: 'cabin', name: 'The Cabin', blurb: 'Bring your own chair. The fire is already lit.', capacity: 260, stage: { w: 14, d: 9 }, lead: [0, 2.6, -2], exposure: 1, haze: .0022, indoor: false };
const SEA = -1.15, FIRE = [-10.9, 2.2], HOUSE = [-18.4, -4.2, .62], DOCK = [11.4, -11, -.5], LEN = 36;
/** The shoreline: straight behind the stage, running on to the left, a point to the right. */
const shoreline = (x) => -15.2 + 1.1 * Math.sin(x * .21) + .5 * Math.sin(x * .53 + 1) - 9 * step(-34, -74, x) + 25 * step(24, 62, x);
const profile = (d, x, z) => { const beach = SEA - .9 + (.9 - SEA) * step(-6, 6.5, d); return d < -6 ? Math.max(-7, SEA - .9 + (d + 6) * .16) : beach + .05 * Math.sin(x * .9 + z * .4) * step(6, 12, d) * step(17, 26, Math.hypot(x, z - 4)) + 9 * step(30, 100, z) + 7 * step(30, 90, Math.abs(x)) * step(4, 40, d); };
/** Distance from a point to the segment a-b. */
const away = (x, z, [ax, az], [bx, bz]) => { const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))); return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t); };

export function build(k, ctx) {
  const { rig, dress, atmosphere: atm, group } = ctx, D = DECK, { w, d } = meta.stage, night = () => atm ? THREE.MathUtils.clamp(1 - (atm.state?.sunDir?.[1] ?? 0) * 6, .05, 1) : .8;
  // ---------------------------------------------------------------- the bay
  const floor = (x, z) => 1 - step(.82, 1.12, Math.max(Math.abs(x) / 11, Math.abs(z - 9) / 10)), worn = (x, z) => Math.max(floor(x, z), 1 - step(2.2, 4.4, Math.hypot(x - FIRE[0], z - FIRE[1])), 1 - step(.7, 1.9, away(x, z, [8, 0], [DOCK[0], DOCK[1]])), 1 - step(.6, 1.7, away(x, z, [-15, .8], [-8, 7])));
  const built = (x, z) => (Math.abs(x) < 8.6 && z > -10.4 && z < 1.6) || Math.hypot(x - HOUSE[0], z - HOUSE[1]) < 7 || Math.hypot(x - FIRE[0], z - FIRE[1]) < 2.2, open = (x, z) => !built(x, z) && !(Math.abs(x) < 24 && z < 31) && Math.hypot(x - HOUSE[0], z - HOUSE[1]) > 9;
  const land = bayland(k, ctx, {
    sea: SEA, line: shoreline, profile, worn, area: [-120, -72, 120, 120], reflect: ['shore', 'house', 'boat'],
    grass: { bounds: [-60, -40, 60, 60], mask: (x, z) => built(x, z) ? 0 : step(5.6, 8.4, z - shoreline(x)) * (1 - .97 * worn(x, z)) * (.55 + .45 * step(10, 22, Math.hypot(x, z))) },
    woods: [{ at: [-95, 26, 95, 100], n: 230, leaf: .3, size: 9, free: open, seed: 5 }, { at: [24, -14, 80, 30], n: 90, leaf: .55, size: 7.5, free: open, seed: 6 }, { at: [-80, -48, -26, 30], n: 120, leaf: .28, size: 8.5, free: (x, z) => open(x, z) && z - shoreline(x) > 8, seed: 7 }],
    weeds: [{ at: [-48, -30, 60, 24], n: 1500, size: .85, grass: .8, bush: .03, seed: 12, free: (x, z) => { const q = z - shoreline(x); return q > 5.4 && q < 9.5 + 3 * Math.sin(x * .7) && !built(x, z) && !(Math.abs(x) < 13 && z > -9) && worn(x, z) < .3; } }],
    islands: [{ x: 41, z: -86, r: 14.5, h: 3, trees: 95, seed: 3, size: 9.5, squash: .62, leaf: .3 }, { x: 116, z: -168, r: 25, h: 4, trees: 420, seed: 9, size: 8, leaf: .4, squash: .5, far: true }, { x: -118, z: -128, r: 16, h: 1.5, trees: 16, seed: 14, size: 5, squash: .4, far: true }],
    hills: [{ from: [420, -260], to: [560, 420], h: 48, depth: 240, seed: 31, trees: 1800 }, { from: [-520, 340], to: [-440, -420], h: 44, depth: 240, seed: 37, trees: 1400 }, { from: [210, -190], to: [720, -330], h: 46, depth: 230, seed: 6, trees: 6000 }, { from: [-760, -520], to: [-30, -820], h: 58, depth: 330, seed: 3, trees: 6000 }, { from: [-60, -1000], to: [900, -900], h: 62, depth: 420, seed: 11, trees: 6500 }, { from: [-1700, -900], to: [-500, -1500], h: 120, depth: 800, seed: 17 }, { from: [-3600, -2300], to: [700, -3300], h: 210, depth: 1500, seed: 23 }, { from: [900, -3300], to: [4200, -2000], h: 200, depth: 1500, seed: 29 }]
  }), gy = land.height, put = (x, z, ry, fn) => k.at(x, gy(x, z), z, ry, fn);
  // ---------------------------------------------------------------- cabin, dock, boat
  const bulb = k.mats.glow('bulbs', color(0xffb050).mul(7), 0xffb050, 7);
  k.chunk('house', { gi: true }); put(...HOUSE.slice(0, 2), HOUSE[2], () => { S.cabinHouse(k); k.at(2.6, .55, 4.15, -.3, () => S.chair(k, 0x2f5a4c)); k.at(-3.1, .55, 4.1, .25, () => S.chair(k)); }); k.chunk('shore'); k.at(DOCK[0], .06, DOCK[1], DOCK[2], () => S.dock(k, LEN, { drop: -SEA, bulb })); const berth = new THREE.Vector3(2.35, 0, -LEN + 2.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), DOCK[2]);
  k.chunk('boat'); k.at(DOCK[0] + berth.x, SEA + .02, DOCK[1] + berth.z, DOCK[2] + .06, () => S.boat(k)); k.chunk('shore'); for (let i = 0; i < [14, 26, 46, 60][k.lod]; i++) { const x = -30 + k.r() * 62, z = shoreline(x) + .5 + k.r() * 5; k.add('rock', S.stone(i), x, gy(x, z) + .02, z, 0, k.r() * 6, 0, .1 + k.r() ** 3 * .62); }
  k.chunk('shore', { cast: false }); for (let i = 0; i < [250, 900, 2600, 3400][k.lod]; i++) { const x = -28 + k.r() * 66, z = shoreline(x) - .6 + k.r() ** 1.3 * 6.2, q = .018 + k.r() ** 4 * .1; k.inst('pebble' + i % 4, () => S.pebble(i % 4), i % 3 ? 'rock' : 'limestone', x, gy(x, z) + q * .2, z, k.r() - .5, k.r() * 6, k.r() - .5, [q * (1 + k.r() * .7), q * .6, q]); }
  // firewood under a lean-to, driftwood
  put(-12.6, -7.4, .5, () => { for (let r = 0; r < 5; r++) for (let i = 0; i < 9 - r; i++) k.add('pallet', S.billet(), (i - (8 - r) / 2) * .19, .1 + r * .165, 0, Math.PI / 2, 0, 0); });
  // ---------------------------------------------------------------- the fire
  k.chunk('fire', { gi: true }); let fire = null; put(FIRE[0], FIRE[1], .2, () => { fire = S.firepit(k); }); const fy = gy(...FIRE); k.chunk('camp'); for (const [a, r, kind] of [[2.5, 2.7, 0], [3.4, 2.6, 1], [4.3, 2.7, 2], [1.35, 2.75, 1]]) put(FIRE[0] + Math.sin(a) * r, FIRE[1] + Math.cos(a) * r, a + Math.PI, () => kind === 1 ? S.logSeat(k) : S.chair(k, kind ? 0x2f5a4c : 0x8d3a2a));
  // ---------------------------------------------------------------- stage of planks, two goalposts of truss, no roof
  deck(k, w, d, { mat: k.mats.get('pallet', { color: 0x8a7660 }), seams: false }); k.chunk('stage', { gi: true }); const skirt = k.mats.get('pallet', { color: 0x6f6354 }); for (let i = 0; i < 5; i++) { k.box(skirt, w - .02, .2, .03, 0, .06 + i * .215, .01, { c: .005 }); for (const s of [-1, 1]) k.box(skirt, .03, .2, d, s * (w / 2 - .01), .06 + i * .215, -d / 2, { c: .005 }); }
  for (const s of [-1, 1]) k.at(s * (w / 2 + .5), 0, -d + 2.2, s * Math.PI / 2, () => R.stairs(k, D, 1.1, { mat: k.mats.get('pallet', { color: 0x8a7660 }) })); backline(k, { w, d, amps: 'pair', kit: ctx.drumKit, emblem: ctx.emblem, monitors: 4, cases: false });
  const T = { front: { y: 6.9, z: .9, len: 15.4 }, mid: { y: 6.5, z: -4.2, len: 14.6 }, back: { y: 6.3, z: -8.3, len: 14.6 } }; k.chunk('towers'); for (const s of [-1, 1]) for (const t of [T.front, T.back]) { const x = s * 7.75; k.box('steel_dark', 1.1, .1, 1.1, x, 0, t.z, { c: .02 }); R.trussRun(k, [x, .1, t.z], [x, t.y + .2, t.z], .34); k.box('concrete', .7, .5, .7, x + s * .95, 0, t.z, { c: .05 }); k.bar('steel_bare', [x + s * .95, .5, t.z], [x, 4.6, t.z], .007, 5); }
  k.chunk('truss'); for (const t of [T.front, T.back]) R.trussRun(k, [-7.75, t.y, t.z], [7.75, t.y, t.z], .34); for (const s of [-1, 1]) R.trussRun(k, [s * 7.75, T.back.y, T.back.z], [s * 7.75, T.front.y, T.front.z], .3); R.trussRun(k, [-7.75, T.mid.y + .05, T.mid.z], [7.75, T.mid.y + .05, T.mid.z], .3);
  for (const s of [-1, 1]) { k.chunk('towers', { gi: true }); k.at(s * 8.6, .02, 1.7, -s * .16, () => B.paStack(k, { subs: 2, tops: 2 })); }
  // ---------------------------------------------------------------- lamps on a line: cabin, poles, stage
  const posts = [[-12.4, 9.6], [-11.6, 18.4], [12, 7], [12.4, 17.6]].map(([x, z]) => [x, gy(x, z), z]); k.chunk('camp'); for (const [x, y, z] of posts) k.cyl('pallet', .075, 4.7, x, y - .3, z, { seg: 9, r2: .055 }); const top = ([x, y, z]) => [x, y + 4.3, z], P = posts.map(top), eave = [-14.9, 3.4, -1.6];
  // down both sides only: a line over the crowd hangs right across the player's view of the band
  for (const run of [[[-7.75, 6.6, .9], P[0], P[1]], [[7.75, 6.6, .9], P[2], P[3]], [eave, P[0]]]) R.festoon(k, run, bulb, { sag: .32, step: k.lod > 1 ? .75 : 1.4 });
  // sound desk under a tarp, picnic table, coolers
  put(0, 20.2, 0, () => { R.scaffold(k, 3.4, 2.6, .35, { lifts: 1, boards: [1], rails: false, diag: false }); k.at(0, .44, -.3, Math.PI, () => desk(k)); for (const s of [-1, 1]) for (const z of [-1.4, 1.4]) k.bar('alu', [s * 1.8, 0, z], [s * 1.8, 2.7 + (z < 0 ? .25 : 0), z], .03, 7); k.add(k.mats.get('tarp', { side: THREE.DoubleSide }), sheet(4, 3.4)); });
  for (const s of [-1, 1]) put(s * 3.2, 21.2, 0, () => { k.box('steel_dark', .9, .08, .9, 0, 0, 0, { c: .02 }); R.trussRun(k, [0, .08, 0], [0, 5.1, 0], .3); });
  put(13.6, 3.4, -.5, () => { const m = k.mats.get('pallet', { color: 0x8a7660 }); for (let i = 0; i < 5; i++) k.box(m, 1.9, .04, .14, 0, .72, (i - 2) * .155, { c: .005 }); for (const s of [-1, 1]) { k.box(m, 1.9, .04, .26, 0, .43, s * .74, { c: .005 }); k.box(m, .06, .08, 1.7, s * .7, .36, 0); for (const z of [-1, 1]) k.bar(m, [s * .7, 0, z * .62], [s * .7, .73, z * .2], .04, 6); } for (let i = 0; i < 5; i++) B.bottle(k, -.6 + i * .27, (k.r() - .5) * .4, .76); }); put(14.8, 1.6, .7, () => { k.box('case_red', .7, .4, .42, 0, 0, 0, { c: .04 }); k.box('plastic_white', .72, .08, .44, 0, .4, 0, { c: .03 }); });
  put(9.6, -7.6, -.4, () => R.generator(k)); put(-9.6, -6.4, .3, () => { B.roadCase(k, 1.2, .8, .6, { wheels: true, label: true }); k.at(.05, .9, 0, .1, () => B.roadCase(k, 1.1, .5, .55, { mat: 'case_red' })); });
  if (dress.banners > .1) textBanner(k, ctx, { p: [0, T.front.y + .32, T.front.z + .2], w: 4.8, h: .85, text: dress.banner || 'GO ROGUE' });
  // ---------------------------------------------------------------- rig
  hangRig(k, rig, { w, ...T, low: k.lod < 1, floorZ: -8.2, sideX: 7.3, spots: 8, mids: 6, blinders: 4, follow: [3.2, 5.55, 21.2] }); for (const s of [-1, 1]) { rig.add('batten', 'bar', [s * 7.52, 4.2, 1.2], [s * 7.4, 4, 30], { vertical: true, len: 1.8, priority: 1 }); rig.add('par', 'arch', [s * 9.8, .25, -10.6], [s * 13, 6, -34], { priority: 2, beam: .3, cd: 6 }); rig.addLaser('laser', [s * 6, T.back.y - .3, T.back.z + .2], [0, 3.4, 22]); }
  // ---------------------------------------------------------------- light that belongs to the place
  const L = [], point = (x, y, z, c, i, r, name, u = {}) => { const l = new THREE.PointLight(c, i, r, 1.8); l.position.set(x, y, z); l.name = name; Object.assign(l.userData, { base: i, radius: .25, priority: 1.5, gi: .5, ...u }); L.push(l); return l; };
  const glow = point(FIRE[0], fy + 2.0, FIRE[1], 0xff7a26, 40, 21, 'fire', { priority: 5, radius: .35, gi: .8 }), porch = point(-15.6, 2.6, -.3, 0xffb060, 20, 13, 'porch', { priority: 3 }), lamps = [porch, ...(ctx.native ? [[-12.2, 4, 9.8], [12, 4, 7.4], [-11.6, 4, 18], [12.2, 4, 17.4]].map(([x, y, z]) => point(x, y + gy(x, z) - .1, z, 0xffa850, 13, 13, 'bulbs')) : []), ...[-8, -20, -32].map(z => point(DOCK[0] - Math.sin(DOCK[2]) * -z, 1.9, DOCK[1] + z, 0xffa850, 9, 11, 'dock', { priority: 1.2 }))];
  const sparks = atm?.addEmbers?.({ at: [FIRE[0], fy + 1.0, FIRE[1]], radius: .3, height: 5.5, count: [40, 80, 150, 200][k.lod] }); if (atm?.mode === 'outdoor' && k.lod) atm.addPlants?.([[-23.4, 1.6, 1.3], [-13.6, -8.6, .9], [16.4, -7.4, 1.2], [18.6, -5, 1.5], [15.6, 9.6, 1.1], [-16.6, 11.4, 1.4]].map(([x, z, size], i) => ({ type: 'bush', x, y: gy(x, z) - .05, z, size, seed: i + 3, bloom: .1 })));
  return {
    lights: L, flames: [0, 2.1, 4.2].map((a, i) => ({ p: [FIRE[0] + Math.cos(a) * .13, fy + .86, FIRE[1] + Math.sin(a) * .13], h: 1.15 - i * .22, w: .46 - i * .07, k: 2.6, big: true })), sparks: [], hemi: atm ? null : [0x8fb0e0, 0x40381c, 1.2], motes: { box: [18, 7, 18], glow: .5 }, land,
    pyro: { flame: [-6.2, -3.6, 3.6, 6.2].map(x => ({ p: [x, D + .02, -8.5] })), co2: [-5.4, -2.8, 2.8, 5.4].map(x => ({ p: [x, D, -.35], dir: [-Math.sign(x) * .06, 1, .1] })), fountain: [[-6.4, -1.6], [6.4, -1.6], [-2, -8.4], [2, -8.4]].map(([x, z]) => ({ p: [x, D, z] })), confetti: [-7, 7].map(x => ({ p: [x, D + .4, .6], dir: [-Math.sign(x) * .3, 1, .7] })) },
    dispose() { land.dispose(); },
    update(show) { land.update(); const t = fxTime.value, n = night(), lick = .84 + .1 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + .06 * Math.sin(t * 17.7), heat = 1 + .3 * show.bass + .5 * show.drop; glow.intensity = glow.userData.base * lick * heat * (.35 + .65 * n); fire.level.value = lick * heat; if (sparks?.level) sparks.level.value = Math.min(1, .35 + .4 * show.energy + .5 * show.drop); for (const l of lamps) l.intensity = l.userData.base * n * n; }
  };
}
/** Tarp over the desk, pitched towards the crowd and sagging between its poles. */
const sheet = (w, d) => S.cloth(w, d, (u, v) => 2.72 + .25 * v - .16 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI));
export const camera = { w: 14, depth: 9, deck: DECK, ceil: 7.6, foh: [0, 4.1, 17], extra: [
  { id: 'cab_bay', kind: 'wide', gear: 'crane', position: line([-9.5, 5.6, 21], [-6, 6.4, 19]), subject: [2, 2.6, -14], frame: [.02, .12], fov: 50, aperture: 11, weight: 1.5, sections: ['intro', 'chorus', 'drop', 'outro', 'breakdown'] },
  { id: 'cab_fire', kind: 'low', gear: 'dolly', position: line([-14.3, 1.7, 3.1], [-14, 1.65, 2.5]), subject: [-3.6, 1.9, -.9], frame: [0, .1], fov: 46, aperture: 8, weight: 1.3, sections: ['intro', 'verse', 'breakdown', 'build'] },
  { id: 'cab_dock', kind: 'behind', gear: 'steadi', position: line([28.2, 1.9, -41.6], [24.6, 1.75, -35]), subject: [5, 2.6, -8], frame: [0, .08], fov: 38, aperture: 8, weight: .9, sections: ['verse', 'solo', 'breakdown', 'outro'] },
  { id: 'cab_drone', kind: 'crane', gear: 'drone', position: bez([-25, 12, 22], [-8, 15, 27], [11, 11, 24]), subject: [2, 1, -14], frame: [0, .16], fov: 48, aperture: 11, weight: 1.1, sections: ['intro', 'chorus', 'drop', 'outro'] },
  { id: 'cab_people', kind: 'behind', gear: 'steadi', position: line([-4.2, DECK + 2.1, -7.4], [-3, DECK + 1.9, -6.2]), subject: [-3, 1.7, 13], frame: [0, .2], fov: 52, aperture: 4, weight: .8, sections: ['chorus', 'drop', 'outro'] }
], outro: [[.5, 2.6, 4], [-1, 8, 17], [-3, 17, 36]], menu: null };
export const intro = [[19.5, 3.4, -7.5], [19, 8, 9], [9, 5.2, 21]], introLook = [20, -.5, -44], introFov = 56;
export const acoustics = { size: .3, wet: .1, damping: .75, outdoor: true, rt60: .55, predelay: .11, early: .1, description: 'open air: water in front of the hills, one long slap off the island' };
export const crowdAreas = [{ min: new THREE.Vector3(-8.2, 0, 3), max: new THREE.Vector3(10.2, 0, 17), rows: 13, facing: Math.PI }];
export const giBounds = new THREE.Box3(new THREE.Vector3(-22, -1.2, -12), new THREE.Vector3(15, 9, 17));
