import { LANE_HEX, LANE_HEX_CB, BRAND } from '../core/palette.js';
/**
 * Drum lanes are positions, left to right, plus the kick. A drum note carries exactly one bit; notes hit together are separate notes with the same t.
 * `color` is an index into LANE_HEX, so guitar and drums share one palette. `home` = where the pad hangs in the air for a right-handed player,
 * in shoulder widths from the point between the shoulders (x to the player's right, y down), for whoever plays: the charts' hands and the robot.
 * `air` = where the camera kit hangs and is drawn. Wider than a real kit: nobody feels a skin in the air, so neighbours have to be a clear arm move apart
 * (simulated players: right pad 96 % of the time instead of 86 %, the tom 71 % instead of 61 %).
 */
export const DRUM_LANES = [
  { id: 'snare', name: 'Snare', color: 1, home: [-.15, 1.15], air: [-.5, 1.25] },
  { id: 'hat', name: 'Hi-hat', color: 2, home: [-.95, .75], air: [-1.5, .5] },
  { id: 'tom', name: 'Tom', color: 3, home: [.25, .55], air: [.5, .2] },
  { id: 'crash', name: 'Crash', color: 4, home: [1.15, .1], air: [1.6, -.25] },
  { id: 'floor', name: 'Floor tom', color: 0, home: [1.1, 1.2], air: [1.5, 1.2] },
  { id: 'kick', name: 'Kick', color: -1, home: null, air: null },
];
export const SNARE = 0, HAT = 1, TOM = 2, CRASH = 3, FLOOR = 4, KICK = 5, HAND_LANES = 5, KICK_BIT = 32;
export const drumHex = (lane, colorblind = false) => lane === KICK ? BRAND.bone : (colorblind ? LANE_HEX_CB : LANE_HEX)[DRUM_LANES[lane].color];
/** Pads in play per difficulty. */
export const DRUM_PADS = { beginner: [0, 1, 5], easy: [0, 1, 3, 5], medium: [0, 1, 3, 4, 5], hard: [0, 1, 2, 3, 4, 5], expert: [0, 1, 2, 3, 4, 5] };
