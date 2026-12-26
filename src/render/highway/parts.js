import { Pool, RingPool } from './state.js';
import * as G from './geometry.js';
import { BOARD } from './layout.js';
import { solidMaterial } from './solids.js';
import { barMaterial, boardMaterial, poolMaterial, railMaterial, stringMaterial, tailMaterial } from './surface.js';
import { boltMaterial, flameMaterial, iconMaterial, particleMaterial, railFireMaterial, ringMaterial, smokeMaterial, strikeMaterial, textMaterial } from './fx.js';
import { overlayMaterial } from './overlays.js';

let geo = null;
/** Meshes are shared by every board. */
export function geometries() {
  if (geo) return geo; const dome = (x) => { const a = x * Math.PI / 2 * .96; return [Math.cos(a) ** .8, Math.sin(a), Math.cos(a) + .15]; };
  const bridge = new G.MeshBuilder(); G.loft(bridge, G.rounded([[2.62, .56], [2.62, -.56], [-2.62, -.56], [-2.62, .56]], .06, 2), [{ y: 0 }, { y: .028, zone: G.ZONE.METAL }, { y: .045, in: .025, zone: G.ZONE.METAL }], { cap: G.ZONE.CAP });
  return geo = {
    board: G.sheet(8, 84), rails: G.rails(BOARD.half, .34, -BOARD.behind, BOARD.length, 84), bar: G.sheet(6, 6), string: G.sheet(2, 96), quad: G.sheet(1, 1), flame: G.sheet(1, 1), strip: G.sheet(1, 26), tail: G.sheet(8, 44, { profile: dome }), smoke: G.sheet(4, 30), overlay: G.sheet(6, 56), bridge: bridge.build(),
    strum: G.strumGem(), hopo: G.hopoGem(), tap: G.tapGem(), shell: G.starShell(), cage: G.lootCage(), open: G.openBar(), roll: G.rollGem(), link: G.chordLink(), housing: G.fretHousing(), plunger: G.fretPlunger(), screw: G.screw(), talon: G.talon(),
  };
}
/** Every draw call of one board, in paint order. Everything is instanced and exists from the start, so nothing is created mid-song. */
export function createParts(B, assets, tex) {
  const g = geometries(), icons = assets.icons, solid = (n, o) => solidMaterial(B, n, { icons, ...o }), P = {}, add = (name, geometry, vec4s, cap, material, order, Type = Pool) => (P[name] = new Type(name, geometry, vec4s, cap, material, order));
  add('board', g.board, 1, 1, boardMaterial(B, tex), 0); add('overlay', g.overlay, 1, 3, overlayMaterial(B), 1); add('bar', g.bar, 1, 96, barMaterial(B), 2); add('string', g.string, 1, 5, stringMaterial(B), 3);
  add('rail', g.rails, 1, 1, railMaterial(B), 4); add('screw', g.screw, 3, 14, solid('screw', { noteFade: false }), 5);
  add('icon0', g.quad, 3, 4, iconMaterial(B, icons), 6); add('banner', g.quad, 4, 64, textMaterial(B, assets.glyphs.texture), 7);
  add('pool', g.quad, 2, 320, poolMaterial(B), 8); add('tail', g.tail, 3, 72, tailMaterial(B), 9);
  add('bridge', g.bridge, 3, 1, solid('bridge', { noteFade: false }), 10); add('strike', g.quad, 1, 1, strikeMaterial(B), 11);
  add('housing', g.housing, 3, 5, solid('housing', { noteFade: false }), 12); add('plunger', g.plunger, 3, 5, solid('plunger', { noteFade: false }), 13);
  add('link', g.link, 3, 96, solid('link'), 14); add('open', g.open, 3, 48, solid('open'), 15); add('strum', g.strum, 3, 320, solid('strum'), 16); add('hopo', g.hopo, 3, 256, solid('hopo'), 17); add('tap', g.tap, 3, 256, solid('tap'), 18); add('roll', g.roll, 3, 48, solid('roll'), 19); add('shell', g.shell, 3, 160, solid('shell'), 20); add('cage', g.cage, 3, 64, solid('cage'), 21);
  add('icon', g.quad, 3, 64, iconMaterial(B, icons), 22); add('smoke', g.smoke, 1, 3, smokeMaterial(B), 23); add('talon', g.talon, 3, 5, solid('talon', { noteFade: false }), 24);
  add('ring', g.quad, 3, 64, ringMaterial(B), 25, RingPool); add('railfire', g.flame, 1, 40, railFireMaterial(B), 26); add('flame', g.flame, 1, 5, flameMaterial(B), 27); add('bolt', g.strip, 4, 64, boltMaterial(B), 28, RingPool); add('particle', g.quad, 4, 1536, particleMaterial(B), 29, RingPool);
  add('text', g.quad, 4, 48, textMaterial(B, assets.glyphs.texture), 30);
  return P;
}
