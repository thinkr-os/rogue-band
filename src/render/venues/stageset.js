import { Vector3 } from 'three/webgpu';
import { chamferBox, cyl, rounded, spline, chain, sphere } from './geo.js';
import * as B from './props/backline.js';
import * as R from './props/structure.js';
import { color } from 'three/tsl';
export const DECK = 1.2, RISER = .5;
/** Band positions shared by all venues; x scales with the stage. */
export function anchorsFor(w) { const s = Math.min(1.15, w / 14), a = (x, y, z, r = 0) => ({ position: new Vector3(x, y, z), rotationY: r }); return { lead: a(0, DECK, -2), bass: a(3.1 * s, DECK, -3, -.12), drums: a(0, DECK + RISER, -6), singer: a(-2.9 * s, DECK, -2.3, .12) }; }

/** Ply-topped staging: individual sheets with tiny height errors and gaps, screw heads, taped seams, an edge strip and marks from last night. */
export function deck(k, w, d, { h = DECK, mat = 'deck_black', edge = true, seams = true } = {}) {
  const nx = Math.round(w / 2.44), nz = Math.round(d / 1.22), sx = w / nx, sz = d / nz; k.chunk('stage', { gi: true });
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.box(mat, sx - .004, .04, sz - .004, -w / 2 + (i + .5) * sx, h - .04 - k.r() * .0015, -(j + .5) * sz, { c: .003 });
  k.chunk('stagebits'); if (seams) for (let i = 0; i < 9; i++) { const x = -w / 2 + (1 + Math.floor(k.r() * (nx - 1))) * sx, z = -(k.r() * d * .8) - .4; k.box('gaffer', .05, .0012, .6 + k.r() * 1.4, x, h, z, { c: .0003, ry: (k.r() - .5) * .02 }); }
  if (edge) { k.box('gaffer_white', w - .1, .0012, .03, 0, h, -.06, { c: .0003 }); k.box('alu', w + .02, .05, .025, 0, h - .05, .004, { c: .006 }); }
  k.box('steel_dark', w - .3, .1, .08, 0, h - .16, -.12, { c: .01 }); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j += 2) k.bar('steel_dark', [-w / 2 + .1 + i * (w - .2) / nx, 0, -.1 - j * (d - .2) / nz], [-w / 2 + .1 + i * (w - .2) / nx, h - .05, -.1 - j * (d - .2) / nz], .024, 8);
}

/**
 * Everything the crew loaded in. w,d stage size. amps: 'wall' (stacks across the back) | 'pair'. Leaves the anchors clear.
 */
export function backline(k, { w, d, amps = 'wall', kit = true, monitors = 4, cases = true, seedTidy = .5, emblem = null, riserW = 2.8 }) {
  const D = DECK, A = anchorsFor(w), s = Math.min(1.15, w / 14); k.chunk('gear', { gi: false });
  k.at(0, D, A.drums.position.z - .05, 0, () => { k.chunk('gear', { gi: true }); B.riser(k, riserW, 2.5, RISER, { skirt: true }); k.chunk('gear'); if (kit) k.at(0, RISER, .35, 0, () => B.drumKit(k, { emblem })); k.at(-riserW / 2 + .35, RISER, -.9, .5, () => B.roadCase(k, .5, .4, .4, { lid: .35 })); B.bottle(k, 1.05, -.75, RISER); B.bottle(k, .95, -.85, RISER); k.at(1.2, RISER, .2, -.4, () => B.setlist(k, 0, 0)); });
  const zb = Math.max(-d + 1.5, A.drums.position.z - .9), stackX = amps === 'wall' ? [2.35, 3.2, 4.05] : [2.6, 3.5]; stackX.forEach((x, i) => { k.at(x * s, D, zb + .1 + i * .06, -.06 - i * .05, () => i === 2 ? B.bassRig(k) : B.fullStack(k, { on: i === 0 })); k.at(-x * s, D, zb + .1 + i * .06, .06 + i * .05, () => i === 2 && amps === 'wall' ? B.halfStack(k, {}) : B.fullStack(k, { on: i !== 1, jewel: 0xff7a10 })); });
  // front line
  for (let i = 0; i < monitors; i++) { const x = (i - (monitors - 1) / 2) * w * .235; k.at(x, D, -.62 - (i % 2) * .08, (x > 0 ? 1 : -1) * -.1 * Math.abs(x) / 2, () => B.wedge(k)); }
  k.at(A.singer.position.x - 1.05, D, A.singer.position.z + .3, .3, () => B.micStand(k, { h: 1.52, mic: kit })); // the singer took the microphone off it
  k.at(A.bass.position.x - 1.0, D, A.bass.position.z + .85, .9, () => B.micStand(k, { h: 1.15, boom: .7, angle: .75, round: false }));
  k.at(A.lead.position.x + .55, D, A.lead.position.z + .75, -.15, () => B.pedalboard(k)); k.at(A.bass.position.x + .3, D, A.bass.position.z + .85, .2, () => B.pedalboard(k, .45, .28));
  B.setlist(k, A.lead.position.x - .55, A.lead.position.z + .95, .1, D); B.setlist(k, A.singer.position.x + .35, A.singer.position.z + 1.0, -.15, D); B.setlist(k, A.bass.position.x - .1, A.bass.position.z + 1.3, .3, D);
  for (const [x, z, f] of [[1.7, -4.7], [1.8, -4.62], [-1.75, -4.8], [-1.4, -.95, true], [2.2, -.8], [-3.9, -3.3], [4.3 * s, -3.8]]) B.bottle(k, x, z, D, !!f); for (const n of ['lead', 'bass', 'singer']) k.at(0, D, 0, 0, () => B.gaffCross(k, A[n].position.x, A[n].position.z + .06, k.r() * .4, n === 'lead' ? 'gaffer_white' : 'gaffer'));
  // signal chain on the floor
  k.at(-1.9, D, -4.4, .2, () => B.stageBox(k)); k.at(2.0, D, -4.15, -.3, () => B.stageBox(k, 6)); const fc = (a, b, o) => B.floorCable(k, a, b, { y: D, ...o });
  fc([.55, -1.35], [stackX[0] * s, zb + .4], { wander: .5, loops: 2 }); fc([A.bass.position.x + .3, -2.2], [stackX.at(-1) * s, zb + .4], { wander: .4, loops: 1 }); fc([A.singer.position.x, A.singer.position.z + .45], [-1.9, -4.3], { wander: .5, r: .0042 }); fc([-1.9, -4.5], [-w / 2 + .3, -5.6], { r: .013, wander: .35 }); fc([2, -4.2], [w / 2 - .3, -5.2], { r: .013, wander: .4 }); fc([-w / 2 + .4, -1.1], [w / 2 - .4, -.95], { r: .008, wander: .1 }); for (let i = 0; i < monitors; i++) { const x = (i - (monitors - 1) / 2) * w * .235; fc([x, -.9], [x + (k.r() - .5), -1.05], { r: .006, wander: .1 }); }
  fc([-1.9, -4.35], [-.9, -5.1], { wander: .2, loops: 1 }); fc([1.3, -4.9], [2, -4.1], { wander: .3 }); if (k.lod > 1) for (let i = 0; i < 6; i++) fc([(k.r() - .5) * 3, -4.6 - k.r() * .4], [(k.r() - .5) * w * .7, -7.6 - k.r() * .6], { wander: .3, r: .004 + k.r() * .004 });
  if (cases) for (const sd of [-1, 1]) { // wings
    const X = sd * (w / 2 - .55); k.at(X, D, -d + 1.1, sd * .08, () => { B.roadCase(k, .8, .75, .6, { wheels: true, label: true }); k.at(.04, .88, 0, .06, () => B.roadCase(k, .72, .45, .55, { mat: sd > 0 ? 'case_red' : 'laminate', label: true })); }); k.at(X - sd * .1, D, -d + 2.1, sd * -.2, () => B.roadCase(k, .6, .9, .6, { wheels: true })); k.at(X, D, -d + 3.2, -sd * 1.57, () => ampRack(k)); k.at(X - sd * .95, D, -d + .8, sd * .5, () => R.crate(k, .5, .4, .4));
  }
  return A;
}
/** 19-inch rack of wireless receivers and power, lit by its own LEDs. */
export function ampRack(k) { k.box('laminate', .56, 1.05, .5, 0, 0, 0, { c: .008 }); k.box('steel_dark', .48, .96, .01, 0, .045, .25, { c: .002 }); for (let i = 0; i < 9; i++) { const y = .08 + i * .1; k.box('plastic', .46, .085, .015, 0, y, .252, { c: .003 }); const g = k.mats.glow('rack' + (i % 3), color([0x30a0ff, 0xff3010, 0xffa020][i % 3]).mul(5), [0x30a0ff, 0xff3010, 0xffa020][i % 3], 5); for (let j = 0; j < 4; j++) k.box(g, .012, .006, .003, -.18 + j * .03, y + .05, .267, { c: .0005 }); k.box(g, .07, .025, .002, .1, y + .035, .267, { c: .0005 }); for (const x of [-.215, .215]) k.add('steel_bare', cyl(.004, .003, 6, { c: 0 }), x, y + .04, .26, Math.PI / 2); } }

/** Standard touring rig on three trusses. Positions are truss centre lines; returns nothing, fills rig groups. */
export function hangRig(k, rig, { w, front, mid, back, lead = [0, 2.7, -2], sideX = w / 2 + .5, floorZ = -7.7, low = false, blinders = 4, barsOn = 'riser', side = true, spots = 10, mids = 6, follow = [3.4, front.y + .2, front.z + 9] }) {
  const D = DECK, n = low ? .6 : 1, N = (x) => Math.max(2, Math.round(x * n / 2) * 2), sp = (i, m, span) => (m > 1 ? (i / (m - 1) - .5) : 0) * span;
  const S = N(spots), M = N(mids), hy = .32; // clamp drop below truss centre
  for (let i = 0; i < S; i++) rig.add('spot', 'back', [sp(i, S, back.len * .92), back.y - hy, back.z], [sp(i, S, w), 0, 8], { priority: 5 - Math.abs(sp(i, S, 2)), hero: 1.2, shadow: i === (S >> 1) - 2 || i === (S >> 1) + 1 }); for (let i = 0; i < M; i++) rig.add('spot', 'mid', [sp(i, M, mid.len * .86), mid.y - hy, mid.z], [sp(i, M, w * .8), D, -3], { priority: 4, shadow: i === (M >> 1), hero: 1.6 });
  for (let i = 0; i < 4; i++) rig.add('wash', 'wash', [sp(i, 4, back.len * .7), mid.y - hy, mid.z + .02 + (i % 3 ? 0 : -.0)], [sp(i, 4, w * .7), D, -4.2], { priority: 6, beam: .35 }); 
  for (let i = 0; i < 4; i++) rig.add('key', 'key', [sp(i, 4, front.len * .72), front.y - .42, front.z + .1], [[lead[0] - 2.4, D + 1.2, -2.6], [lead[0] - .2, D + 1.35, -2.0], [lead[0] + .2, D + 1.35, -2.0], [lead[0] + 2.7, D + 1.2, -3]][i], { priority: 9, shadow: i === 1 || i === 2, hero: 3, beam: .25 });
  for (const x of [-.55, .55]) rig.add('par', 'foot', [lead[0] + x, D + .115, -.24], [lead[0], D + 1.45, -2.05], { priority: 8, cd: .075, beam: .12, hero: 2, gi: .3, yoke: false, zoom: .8 }); // under the brim of any hat
  for (let i = 0; i < blinders; i++) rig.add('blinder', 'blind', [sp(i, blinders, front.len * .9), front.y - .55, front.z - .1], [sp(i, blinders, w * 1.4), 1.5, 14], { priority: i === 1 || i === 2 ? 3 : 1, gi: .4 }); for (let i = 0; i < 4; i++) rig.add('strobe', 'strobe', [sp(i, 4, back.len * .8), back.y - .5, back.z + .3], [sp(i, 4, w), D + 1, 4], { priority: i === 1 || i === 2 ? 2 : -1, gi: .5 });
  if (side) for (const s of [-1, 1]) for (const [j, y] of [[0, D + 1.0], [1, D + 2.4]]) rig.add(j ? 'wash' : 'par', 'side', [s * sideX, y, -3.2 - j * .9], [-s * .5, D + 1.1, -2.6], { mount: 'side', mountQ: undefined, priority: 3 - j, beam: .3 });
  const Fl = N(6); for (let i = 0; i < Fl; i++) rig.add('spot', 'floor', [sp(i, Fl, w * .86), D + .12, floorZ], [sp(i, Fl, w), 8, 0], { mount: 'floor', priority: 2.5 });
  for (const x of [-1, 1]) rig.add('follow', 'follow', [x * follow[0], follow[1], follow[2]], lead, { priority: x > 0 ? 7 : -1, hero: 4, shadow: false, light: x > 0, beam: .5 });
  if (barsOn === 'riser') { for (const x of [-.7, .7]) rig.add('batten', 'bar', [x, D + .27, A_Z + 1.27], [x, D + .27, 20], { len: 1.25, priority: 1.5 }); }
}
const A_Z = -6.05;
export { rounded, spline, chain, sphere, chamferBox };
