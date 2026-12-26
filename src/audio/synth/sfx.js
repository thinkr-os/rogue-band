import { Mix, db, eq, hp, loudness, peak, rng, SR } from './kit.js';
import { PLAY } from './sfx-play.js';
import { POWERFX } from './sfx-powers.js';
import { MENUFX } from './sfx-menu.js';
import { CROWDFX } from './crowd.js';
export const RECIPES = { ...PLAY, ...POWERFX, ...MENUFX, ...CROWDFX };
/** Names other modules may use for the same sound. Keys are folded: lower case, letters and digits only. */
const ALIAS = {
  multup: 'multiplier', mult: 'multiplier', multdown: 'multiplierLost', multiplierup: 'multiplier', multiplierdown: 'multiplierLost', streakbreak: 'streakLost', streakbroken: 'streakLost', perfecthit: 'perfect', sparkle: 'perfect',
  sustainend: 'release', sustainrelease: 'release', sustainbreak: 'sustainDrop', sustaindropped: 'sustainDrop', rolltick: 'roll', roll: 'roll', countin: 'sticks', count: 'sticks', stick: 'sticks', phrasemiss: 'phraseLost',
  staron: 'starOn', deploy: 'starOn', villainyon: 'starOn', villainyoff: 'starOff', villainyready: 'starReady', starend: 'starOff', win: 'youRock', rock: 'youRock', fc: 'fullCombo', lose: 'fail', failed: 'fail',
  menumove: 'move', nav: 'move', tick: 'move', scroll: 'move', select: 'confirm', ok: 'confirm', accept: 'confirm', menuconfirm: 'confirm', stamp: 'confirm', menuback: 'back', cancel: 'back', close: 'back', menuerror: 'error', deny: 'error', denied: 'error', locked: 'error', menuslam: 'slam', impact: 'slam', poster: 'slam',
  play: 'start', begin: 'start', go: 'start', rip: 'tear', paper: 'page', open: 'page', switch: 'toggle', check: 'toggle', slide: 'slider', key: 'type', money: 'cash', coin: 'loot', coins: 'cash', purchase: 'buy', achievement: 'unlock', reward: 'unlock', toast: 'notify', siren: 'heat', takeover: 'boss', fever: 'fever', lowrock: 'danger', heartbeat: 'danger', star: 'starEarned', counter: 'shakeoff', countered: 'shakeoff', sabotageoff: 'shakeoff', wobble: 'whammySlam', pileon: 'difficultyup',
};
const fold = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const INDEX = new Map(Object.keys(RECIPES).map(k => [fold(k), k]));
/** 'power:timeHeist', 'time-heist' and 'Time Heist' all find the same recipe. Unknown powers get a generic hit rather than silence. */
export function resolveSfx(name) {
  const [head, ...rest] = String(name).split(':'), f = fold(rest.length ? rest.join('') : head), group = rest.length ? fold(head) : '';
  const hit = INDEX.get(f) ?? INDEX.get(fold(ALIAS[f] || '')); if (hit) return hit;
  return group === 'power' ? 'loot' : group === 'sabotage' ? 'sabotage' : null;
}
/** Loudness as heard on ordinary speakers: sub counts for little, presence for more. */
const felt = (x) => loudness(eq(hp(Float32Array.from(x), 110, .6), 3000, 3, .7));
/** Render every variation of one sound, levelled. Mono results come back with L === R so they can be spatialised as points. */
export function renderSfx(name) {
  const [n, target, make] = RECIPES[name], out = [];
  for (let i = 0; i < n; i++) {
    let m = make(rng(name + i), i); if (!(m instanceof Mix)) { const s = new Mix(m.length / SR); s.add(m); m = s; }
    m.each(x => hp(x, 26, .7)); const l = Math.max(felt(m.L), felt(m.R)), p = Math.max(peak(m.L), peak(m.R)), g = Math.min(db(target) / (l || 1), .97 / (p || 1)); for (const x of [m.L, m.R]) for (let j = 0; j < x.length; j++) x[j] *= g;
    let end = m.n; while (end > 480 && Math.abs(m.L[end - 1]) < 2e-4 && Math.abs(m.R[end - 1]) < 2e-4) end--; const k = Math.min(960, end >> 1); const L = m.L.slice(0, end), R = m.R.slice(0, end); for (let j = 0; j < k; j++) { L[end - 1 - j] *= j / k; R[end - 1 - j] *= j / k; }
    out.push([L, R]);
  }
  return out;
}
export const SFX_NAMES = Object.keys(RECIPES);
