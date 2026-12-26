import { ZONE as Z, MeshBuilder, ellipse, loft, octagon, rounded } from '../geometry.js';

/**
 * Meshes of the drum neck, in the board space of ../geometry.js: 1 unit = one lane, y up, z towards the player.
 * Two families that differ in outline: drums are fat barrels with a flat head, cymbals are thin discs on a tilt, with a bell in the middle.
 */
export const PAD = { a: .44, b: .33 };        // half width and half depth of a pad: inside the lane, inside the Villainy crown and the loot cage
export const KICK = { half: 2.5, depth: .15 }; // the bar runs from rail to rail

/** Leans a finished mesh towards the player: far edge up. Heights stay above the wood. */
function lean(B, slope) {
  for (let i = 0; i < B.pos.length; i += 3) { B.pos[i + 1] += (PAD.b - B.pos[i + 2]) * slope; const y = B.nor[i + 1], z = B.nor[i + 2]; B.nor[i + 2] = z + y * slope; const l = Math.hypot(B.nor[i], B.nor[i + 1], B.nor[i + 2]) || 1; for (let k = 0; k < 3; k++) B.nor[i + k] /= l; }
  return B;
}
export function drumPad() {
  const B = new MeshBuilder();
  loft(B, ellipse(PAD.a, PAD.b, 30), [{ y: 0 }, { y: .045, zone: Z.METAL }, { y: .06, in: .03, zone: Z.METAL }, { y: .185, in: .03, zone: Z.BODY }, { y: .19, in: .002, zone: Z.METAL }, { y: .235, in: .002, zone: Z.METAL }, { y: .25, in: .025, zone: Z.METAL }, { y: .232, in: .05, zone: Z.WELL }], { cap: Z.CAP });
  return B.build();
}
export function cymbalPad() {
  const B = new MeshBuilder();
  loft(B, ellipse(PAD.a + .03, PAD.b + .01, 34), [{ y: 0 }, { y: .03, zone: Z.METAL }, { y: .045, in: .03, zone: Z.METAL }, { y: .085, s: [.42, .42], zone: Z.BODY }, { y: .15, s: [.30, .30], zone: Z.GLOW }, { y: .175, s: [.16, .16], zone: Z.GLOW }], { cap: Z.GLOW });
  return lean(B, .42).build();
}
/** The white-hot collar of an accent: wider than any pad, so an accent is a bigger shape and not only a brighter one. */
export function accentCollar() {
  const B = new MeshBuilder(), O = ellipse(.565, .45, 30), I = ellipse(PAD.a + .035, PAD.b + .025, 30);
  loft(B, O, [{ y: 0 }, { y: .05, zone: Z.METAL }, { y: .11, in: .035, zone: Z.GLOW }, { y: .10, o: I, zone: Z.GLOW }, { y: 0, o: I, zone: Z.WELL }], { chunks: 10, seed: 4 });
  return B.build();
}
/** The kick: a low bar across the whole neck, below the pads, with a stud at either end that shows beside them. */
export function kickBar() {
  const B = new MeshBuilder(), h = KICK.half, d = KICK.depth;
  loft(B, rounded([[h, d], [-h, d], [-h, -d], [h, -d]].reverse(), .05, 2), [{ y: 0 }, { y: .045, zone: Z.METAL }, { y: .06, in: .03, zone: Z.WELL }, { y: .085, in: .032, zone: Z.BODY }, { y: .105, in: .055, zone: Z.BODY }], { cap: Z.CAP, chunks: 20 });
  for (const s of [-1, 1]) loft(B, octagon(.095, d + .06, .05), [{ y: 0 }, { y: .13, zone: Z.METAL }, { y: .165, in: .03, zone: Z.METAL }], { cap: Z.GLOW, at: [s * (h - .02), 0, 0], chunks: 3, seed: 5 + s });
  return B.build();
}
// ---------- strike line: the same footprint as the guitar's frets, but round
export function rim() {
  const B = new MeshBuilder();
  loft(B, ellipse(.492, .40, 32), [{ y: 0 }, { y: .10, zone: Z.METAL }, { y: .165, in: .03, zone: Z.METAL }, { y: .165, in: .055, zone: Z.METAL }, { y: .150, in: .065, zone: Z.GLOW }, { y: .150, in: .095, zone: Z.GLOW }, { y: .02, in: .115, zone: Z.WELL }], { cap: Z.WELL });
  return B.build();
}
export function skin() {
  const B = new MeshBuilder();
  loft(B, ellipse(.365, .275, 28), [{ y: 0 }, { y: .10, zone: Z.METAL }, { y: .13, in: .02, zone: Z.BODY }, { y: .165, in: .075, zone: Z.BODY }, { y: .14, s: [.62, .55], zone: Z.CAP }], { cap: Z.CAP });
  return B.build();
}
let made = null;
export const drumGeometries = () => made ??= { drum: drumPad(), cymbal: cymbalPad(), collar: accentCollar(), kick: kickBar(), rim: rim(), skin: skin() };
