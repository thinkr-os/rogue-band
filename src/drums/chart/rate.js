import { KICK } from '../lanes.js';
import { checkPlayable, DIST } from './hands.js';
import { DIFFS } from './arrange.js';
/** 0..10, how hard a drum part really is: strikes per hand, way between pads, foot, and how often limbs do different things. The hardest passages count most. */
export function rateDrums(notes, difficulty = 'expert') {
  if (!notes || notes.length < 4) return 0; const { hands } = checkPlayable(notes, difficulty), w = [], lane = [-1, -1], at = [-9, -9]; for (const m of hands) m.hands.forEach((h, i) => { if (h < 0) return; const l = m.lanes[i], dt = m.t - at[h]; let v = 1; if (lane[h] >= 0 && lane[h] !== l && dt < 1.2) v += .22 * DIST[lane[h]][l]; if (dt < .32) v += (.32 - dt) * 3; lane[h] = l; at[h] = m.t; w.push([m.t, v]); });
  let k0 = -9; const hs = new Set(hands.map(m => m.t)); for (const n of notes) if (n.lanes === 1 << KICK) { let v = .85; if (!hs.has(n.t)) v += .3; if (n.t - k0 < .4) v += .4; k0 = n.t; w.push([n.t, v]); } w.sort((a, b) => a[0] - b[0]);
  const win = []; let a = 0, s = 0; for (let i = 0; i < w.length; i++) { s += w[i][1]; while (w[i][0] - w[a][0] > 4) s -= w[a++][1]; win.push(s / 4); } win.sort((x, y) => x - y); const q = (p) => win[Math.min(win.length - 1, Math.floor(p * win.length))], R = .5 * q(.92) + .15 * q(.99) + .35 * q(.5); return Math.round(100 * (1 - Math.exp(-Math.pow(R / 6.2, 1.2)))) / 10;
}
export const rateAll = (tracks) => Object.fromEntries(DIFFS.map(d => [d, rateDrums(tracks[d], d)]));
