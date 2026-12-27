import * as THREE from 'three/webgpu';
import { color } from 'three/tsl';
import * as R from './props/structure.js';
import * as B from './props/backline.js';
import * as S from './props/shoreside.js';
import { bayland, step } from './props/bayland.js';
import { DECK, deck, backline, hangRig } from './stageset.js';
import { bez, line } from './shots.js';
import { textBanner } from './signage.js';
import { desk } from './foundry.js';
import { rng } from '../../core/rng.js';
/**
 * GEORGE'S LOOKOUT. St. Alban's, Newfoundland: a patch of grass above Bay d'Espoir with a timber rail, one heavy bench and a black plaque. The town
 * lies across the water with its white church and its wharf, wooded hills all round. The stage stands inside the rail with its back to the view.
 */
export const meta = { id: 'lookout', name: 'George\'s Lookout', blurb: 'One bench, one rail, the whole town listening.', capacity: 420, stage: { w: 13, d: 8.6 }, lead: [0, 2.6, -2], exposure: 1, haze: .0018, indoor: false };
const SEA = -17, RAIL = [[-34, -1.5], [-23, -8.8], [-13.5, -11.6], [8.6, -11.6], [15.6, -6.2], [27, 5.5], [34, 14]], BENCH = [-14.2, -7.7, Math.PI + .1], SIGN = [-9.7, -11.66];
/** The lip of the bank: a nose of land that falls away on three sides, the coast running on to the left where the road goes down. */
const lip = (x) => -13.6 + .5 * Math.sin(x * .4) + 34 * step(10, 58, x) + 21 * step(-16, -52, x) - 60 * step(-60, -190, x);
const profile = (d, x, z) => { const roll = (.09 * Math.sin(x * .31 + 1) * Math.sin(z * .27) + .05 * Math.sin(x * .8 + z * .5)) * step(12, 24, Math.hypot(x, z - 5)), back = 16 * step(34, 130, z), s = Math.max(0, -d); return d >= 0 ? roll + back : Math.max(SEA - 6, roll + back * step(-20, 0, d) - .75 * s * step(0, 3.5, s) - .8 * Math.sin(s * .35 + x * .2) * step(2, 8, s) * step(34, 20, s)); };

export function build(k, ctx) {
  const { rig, dress, atmosphere: atm, group } = ctx, D = DECK, { w, d } = meta.stage;
  // ---------------------------------------------------------------- the bay from above
  const floor = (x, z) => 1 - step(.8, 1.14, Math.max(Math.abs(x) / 11.5, Math.abs(z - 9.5) / 10.5)), seat = (x, z) => 1 - step(1.1, 2.6, Math.hypot(x - BENCH[0], (z - BENCH[1] + .7) * .8)), path = (x, z) => 1 - step(.7, 1.8, Math.abs(x + 12.6 - Math.sin(z * .3) * .8) + (z > 5 || z < -7 ? 9 : 0)), worn = (x, z) => Math.max(floor(x, z) * .8, seat(x, z), path(x, z) * .8, .75 * (1 - step(.8, 2, Math.hypot(x - SIGN[0], z - SIGN[1] - 1)))), built = (x, z) => (Math.abs(x) < 8 && z > -9.8 && z < 1.5) || (Math.abs(x - BENCH[0]) < 1.3 && Math.abs(z - BENCH[1]) < .9);
  /** Metres beyond the rail, seen from the stage: weeds stand outside it. */
  const fence = (x, z) => { let best = 9, side = 1; for (let i = 0; i + 1 < RAIL.length; i++) { const [a, b] = RAIL[i], [c, e] = RAIL[i + 1], L = (c - a) ** 2 + (e - b) ** 2, t = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (e - b)) / L)), d = Math.hypot(x - a - (c - a) * t, z - b - (e - b) * t); if (d < best) { best = d; side = (c - a) * (z - b) - (e - b) * (x - a) < 0 ? 1 : -1; } } return best * side; };
  // the town across the water, laid out first so that its trees grow between the houses
  const r = rng(31), list = [], shore = (x) => -470 + 240 * .33 * Math.sqrt(Math.max(0, 1 - ((x + 290) / 240) ** 2)), walls = [[.68, .67, .64], [.68, .67, .64], [.66, .65, .6], [.55, .53, .47], [.4, .43, .45], [.2, .27, .36], [.42, .12, .09], [.5, .42, .22], [.24, .33, .25]], roofs = [[.06, .06, .065], [.1, .085, .075], [.17, .06, .045], [.13, .14, .15]];
  for (let i = 0, t = 0; i < [55, 85, 120, 140][k.lod] && t < 2000; t++) { const x = r.range(-470, -72), z = shore(x) - 12 - r() ** 1.5 * 66; if (list.some(q => Math.hypot(q.x - x, q.z - z) < 13)) continue; const back = shore(x) - z; list.push({ x, y: SEA + 1.6 + back * .13, z, ry: r.pick([0, Math.PI / 2]) + r.range(-.25, .25), w: r.range(8, 13), d: r.range(6.5, 8.6), h: r.pick([2.9, 3.1, 3.3, 5.3]), kind: 'house', wall: r.pick(walls), roof: r.pick(roofs) }); i++; }
  list.push({ x: -158, y: SEA + 6.5, z: shore(-158) - 34, ry: -1.15, w: 27, d: 12.5, h: 7.6, kind: 'church', wall: [.72, .72, .7], roof: [.1, .1, .11] }, { x: -92, y: SEA + 2, z: shore(-92) - 4, ry: .1, w: 34, d: 14, h: 6.5, kind: 'shed', wall: [.66, .67, .66], roof: [.3, .31, .32] });
  for (const [x, z, ry, W, c, f] of [[-58, -23, .5, 11, [.47, .43, .36], [.1, .085, .075]], [-74, -38, .3, 9.5, [.2, .3, .42], [.13, .14, .15]], [-92, -24, .8, 10, [.62, .61, .58], [.06, .06, .065]], [-108, -48, .4, 10, [.42, .12, .09], [.1, .1, .11]]]) list.push({ x, y: profile(z - lip(x), x, z) + .5, z, ry, w: W, d: 7.5, h: 3, kind: 'house', wall: c, roof: f });
  const land = bayland(k, ctx, {
    sea: SEA, line: lip, profile, worn, area: [-170, -78, 130, 140], reflect: ['wharf', 'town'],
    grass: { bounds: [-60, -38, 60, 60], tall: .3, density: 760, flowers: .35, mask: (x, z) => built(x, z) ? 0 : (1 - .9 * worn(x, z)) * (z < lip(x) + 1.4 ? 1 : .42 + .4 * step(12, 26, Math.hypot(x, z - 6))) },
    woods: [{ at: [-120, 30, 110, 125], n: 230, leaf: .35, size: 9, free: (x, z) => z > 33 || Math.abs(x) > 40, seed: 5 }, { at: [-150, -70, -40, 22], n: 150, leaf: .6, size: 6.5, seed: 6, free: (x, z) => z < lip(x) - 9 || x < -60 }, { at: [-20, -34, 60, 8], n: 26, leaf: 1, size: 3.2, seed: 8, free: (x, z) => { const q = z - lip(x); return q < -7 && q > -20; } }],
    weeds: [{ at: [-34, -19, 34, 14], n: 2100, size: .82, grass: .62, bush: .035, seed: 12, free: (x, z) => { const q = z - lip(x); return q < 1.6 && q > -7 && fence(x, z) > .3; } }],
    islands: [{ x: 128, z: -400, r: 82, h: 15, trees: 1500, seed: 5, size: 10, squash: .42, far: true }, { x: -290, z: -470, r: 240, h: 13, trees: 620, seed: 21, size: 7.5, leaf: .45, squash: .33, far: true, free: (x, z) => !list.some(q => Math.hypot(q.x - x, q.z - z) < (q.kind === 'church' ? 26 : 8.5) || (Math.abs(q.x - x) < 6 && z > q.z && z < q.z + 16)) }],
    hills: [{ from: [520, -460], to: [820, 460], h: 70, depth: 320, seed: 31, trees: 1500 }, { from: [170, -330], to: [760, -900], h: 78, depth: 420, seed: 6, trees: 6500 }, { from: [-900, -40], to: [-440, -270], h: 62, depth: 330, seed: 3, trees: 5200 }, { from: [-1300, -930], to: [500, -1120], h: 66, depth: 560, seed: 11, trees: 9500 }, { from: [80, -1500], to: [1900, -1250], h: 105, depth: 700, seed: 17, trees: 6000 }, { from: [-3300, -1900], to: [900, -3300], h: 190, depth: 1600, seed: 23 }]
  }), gy = land.height;
  const put = (x, z, ry, fn) => k.at(x, gy(x, z), z, ry, fn);
  // ---------------------------------------------------------------- the town across the water, the road down to it
  const houses = S.town(k, list); group.add(houses.mesh); k.chunk('wharf', { cast: false }); k.at(-84, SEA + 2.4, shore(-84) + 6, -.3, () => S.wharf(k, 120, -2.4)); k.chunk('road', { cast: false }); for (const [x, z] of [[-36, 8], [-52, -4], [-70, -14], [-90, -16], [-112, -30]]) put(x, z, .7, () => S.pole(k));
  // ---------------------------------------------------------------- rail, bench, plaque
  k.chunk('rail', { gi: true }); S.lookoutRail(k, RAIL, gy); k.chunk('bench', { gi: true }); put(...BENCH, () => S.lookoutBench(k)); k.at(SIGN[0], gy(...SIGN) + .34, SIGN[1] + .22, .12, () => S.lookoutSign(k)); k.box('pallet', .12, 1.25, .1, SIGN[0], gy(...SIGN) - .1, SIGN[1] + .15, { c: .01, ry: .12 });
  // ---------------------------------------------------------------- stage: two goalposts of truss, nothing behind the band but the bay
  deck(k, w, d); k.chunk('stage', { gi: true }); k.box('cloth_black', w - .02, D - .08, .02, 0, .02, -.01, { c: .003 }); for (const s of [-1, 1]) { k.box('cloth_black', .02, D - .08, d, s * (w / 2 - .01), .02, -d / 2, { c: .003 }); k.at(s * (w / 2 + .5), 0, -d + 2.2, s * Math.PI / 2, () => R.stairs(k, D, 1.1, { mat: 'galv' })); } backline(k, { w, d, amps: 'pair', kit: ctx.drumKit, emblem: ctx.emblem, monitors: 4, cases: false });
  const X = 7.2, T = { front: { y: 7.1, z: .9, len: 14.2 }, mid: { y: 6.7, z: -4.1, len: 13.6 }, back: { y: 6.5, z: -7.9, len: 13.6 } }; k.chunk('towers'); for (const s of [-1, 1]) for (const t of [T.front, T.back]) { const x = s * X; k.box('steel_dark', 1.1, .1, 1.1, x, 0, t.z, { c: .02 }); R.trussRun(k, [x, .1, t.z], [x, t.y + .2, t.z], .34); k.box('concrete', .7, .5, .7, x + s * .95, 0, t.z, { c: .05 }); k.bar('steel_bare', [x + s * .95, .5, t.z], [x, 4.6, t.z], .007, 5); }
  k.chunk('truss'); for (const t of [T.front, T.back]) R.trussRun(k, [-X, t.y, t.z], [X, t.y, t.z], .34); for (const s of [-1, 1]) R.trussRun(k, [s * X, T.back.y, T.back.z], [s * X, T.front.y, T.front.z], .3); R.trussRun(k, [-X, T.mid.y + .05, T.mid.z], [X, T.mid.y + .05, T.mid.z], .3); for (const s of [-1, 1]) { k.chunk('towers', { gi: true }); k.at(s * 8.3, .02, 1.7, -s * .16, () => B.paStack(k, { subs: 2, tops: 2 })); }
  // ---------------------------------------------------------------- crew: desk, generator, barrier, lamps on poles
  k.chunk('foh', { gi: true }); k.at(0, .03, 2.7, 0, () => R.barrier(k, 17, 1)); put(0, 22, 0, () => { R.scaffold(k, 3.4, 2.6, .35, { lifts: 1, boards: [1], rails: false, diag: false }); k.at(0, .44, -.3, Math.PI, () => desk(k)); for (const s of [-1, 1]) for (const z of [-1.4, 1.4]) k.bar('alu', [s * 1.8, 0, z], [s * 1.8, 2.75, z], .03, 7); k.add(k.mats.get('tarp', { side: THREE.DoubleSide }), S.cloth(4, 3.4, (u, v) => 2.78 + .3 * Math.sin(v * Math.PI) - .05 * Math.sin(u * 9))); });
  for (const s of [-1, 1]) put(s * 3.2, 23, 0, () => { k.box('steel_dark', .9, .08, .9, 0, 0, 0, { c: .02 }); R.trussRun(k, [0, .08, 0], [0, 5.1, 0], .3); });
  put(11.4, -8.6, -.5, () => R.generator(k)); put(-9.1, -3.2, .2, () => { B.roadCase(k, 1.2, .8, .6, { wheels: true, label: true }); k.at(.05, .9, 0, .1, () => B.roadCase(k, 1.1, .5, .55, { mat: 'case_red' })); }); const bulb = k.mats.glow('bulbs', color(0xffb050).mul(6), 0xffb050, 6), posts = [[-13, 7], [-13.4, 18], [13.4, 18], [13, 7]].map(([x, z]) => [x, gy(x, z), z]); k.chunk('camp'); for (const [x, y, z] of posts) k.cyl('pallet', .075, 4.7, x, y - .3, z, { seg: 9, r2: .055 }); R.festoon(k, [[-X, 6.8, .9], ...posts.map(([x, y, z]) => [x, y + 4.3, z]), [X, 6.8, .9]], bulb, { sag: .3, step: k.lod > 1 ? .75 : 1.4 });
  if (dress.banners > .1) textBanner(k, ctx, { p: [0, T.front.y + .32, T.front.z + .2], w: 4.8, h: .85, text: dress.banner || 'GO ROGUE' });
  // ---------------------------------------------------------------- rig
  hangRig(k, rig, { w, ...T, low: k.lod < 1, floorZ: -7.8, sideX: 6.8, spots: 8, mids: 6, blinders: 4, follow: [3.2, 5.55, 23] }); for (const s of [-1, 1]) { rig.add('batten', 'bar', [s * 6.98, 4.3, 1.2], [s * 6.9, 4, 30], { vertical: true, len: 1.8, priority: 1 }); rig.addLaser('laser', [s * 5.6, T.back.y - .3, T.back.z + .2], [0, 3.4, 22]); }
  // ---------------------------------------------------------------- light that belongs to the place
  const L = [], lamps = [...(ctx.native ? posts : posts.slice(0, 2)).map(([x, y, z]) => [x, y + 3.9, z, 0xffa850, 14, 13]), [BENCH[0], 3.1, BENCH[1] + 1, 0xffb060, 7, 8]].map(([x, y, z, c, i, reach]) => { const l = new THREE.PointLight(c, i, reach, 1.8); l.position.set(x, y, z); l.name = 'bulbs'; Object.assign(l.userData, { base: i, radius: .25, priority: 1.2, gi: .4 }); L.push(l); return l; });
  if (atm?.mode === 'outdoor' && k.lod) atm.addPlants?.([[-15.8, -13.6, 1.1], [-6, -14.4, .9], [3.6, -14.2, 1.1], [11.8, -11.8, 1], [18.4, -5.6, 1.3], [-24.5, -10.8, 1.5], [23.6, -.4, 1.2]].map(([x, z, size], i) => ({ type: 'bush', x, y: gy(x, z) - .1, z, size, seed: i + 3, bloom: .12 })));
  return {
    lights: L, flames: [], sparks: [], hemi: atm ? null : [0x8fb0e0, 0x40381c, 1.2], motes: { box: [18, 8, 18], glow: .4 }, land,
    pyro: { flame: [-5.8, -3.4, 3.4, 5.8].map(x => ({ p: [x, D + .02, -8.1] })), co2: [-5, -2.6, 2.6, 5].map(x => ({ p: [x, D, -.35], dir: [-Math.sign(x) * .06, 1, .1] })), fountain: [[-5.9, -1.6], [5.9, -1.6], [-2, -8], [2, -8]].map(([x, z]) => ({ p: [x, D, z] })), confetti: [-6.5, 6.5].map(x => ({ p: [x, D + .4, .6], dir: [-Math.sign(x) * .3, 1, .7] })) },
    dispose() { land.dispose(); },
    update() { land.update(); const n = atm ? THREE.MathUtils.clamp(1 - (atm.state?.sunDir?.[1] ?? 0) * 6, .02, 1) : .8; houses.night.value = n ** 3; for (const l of lamps) l.intensity = l.userData.base * n * n; }
  };
}
export const camera = { w: 13, depth: 8.6, deck: DECK, ceil: 7.8, foh: [0, 4.2, 18.5], extra: [
  { id: 'lkt_town', kind: 'wide', gear: 'crane', position: line([8.6, 6.2, 19], [5.4, 7, 17]), subject: [-7, 2.4, -14], frame: [-.02, .1], fov: 50, aperture: 11, weight: 1.5, sections: ['intro', 'chorus', 'drop', 'outro', 'breakdown'] },
  { id: 'lkt_bench', kind: 'dolly', gear: 'dolly', position: line([-10.6, 1.85, -4.4], [-10.9, 1.8, -5]), subject: [-12.3, 1.25, -12], frame: [0, .04], fov: 52, aperture: 11, weight: .9, sections: ['intro', 'breakdown', 'verse'] },
  { id: 'lkt_plaque', kind: 'dolly', gear: 'dolly', position: line([-15.6, 1.75, -10.4], [-14.6, 1.8, -10.7]), subject: [-3, 2.5, -4], frame: [0, .1], fov: 46, aperture: 8, weight: .8, sections: ['verse', 'build', 'solo'] },
  { id: 'lkt_drone', kind: 'crane', gear: 'drone', position: bez([24, 13, 22], [8, 16, 27], [-13, 12, 24]), subject: [-3, 0, -16], frame: [0, .16], fov: 48, aperture: 11, weight: 1.1, sections: ['intro', 'chorus', 'drop', 'outro'] },
  { id: 'lkt_people', kind: 'behind', gear: 'steadi', position: line([-4, DECK + 2.1, -7.2], [-2.9, DECK + 1.9, -6]), subject: [1, 1.6, 14], frame: [0, .2], fov: 52, aperture: 4, weight: .8, sections: ['chorus', 'drop', 'outro'] }
], outro: [[.5, 2.6, 4], [1, 8, 17], [3, 17, 36]], menu: null };
export const intro = [[-10.4, 2.1, -3.4], [-16, 6.5, 8], [-7, 5.4, 21]], introLook = [-13.4, -1.2, -24], introFov = 56;
export const acoustics = { size: .3, wet: .09, damping: .75, outdoor: true, rt60: .5, predelay: .12, early: .08, description: 'open air on a hill: hardly a room, one slap back from across the bay' };
export const crowdAreas = [{ min: new THREE.Vector3(-9.6, 0, 3.6), max: new THREE.Vector3(9.6, 0, 19), rows: 14, facing: Math.PI }];
export const giBounds = new THREE.Box3(new THREE.Vector3(-17, -.5, -13), new THREE.Vector3(17, 9, 18));
