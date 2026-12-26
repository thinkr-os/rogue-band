import { DRUM_LANES, KICK } from '../../drums/lanes.js';
/**
 * A drum kit on the keyboard, for playing and testing without a camera. Left to right like the highway: D snare, F hi-hat, J tom, K crash, L floor tom,
 * with the row above as a second stick for rolls, and the space bar as the kick. Shift makes it an accent.
 */
export const DRUM_KEYS = { KeyD: 0, KeyE: 0, KeyF: 1, KeyR: 1, KeyJ: 2, KeyU: 2, KeyK: 3, KeyI: 3, KeyL: 4, KeyO: 4, Space: KICK };
const LEFT = new Set(['KeyD', 'KeyE', 'KeyF', 'KeyR']), OTHER = { Enter: 'star', NumpadEnter: 'star', Backslash: 'power', Backspace: 'power' };
const label = (c) => c.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
/**
 * Pure: KeyboardEvent.code in, InputEvent out. Hook for the input module: while a drum song runs, ask press() for every key that goes down (repeats
 * already removed) before the guitar map sees it, and send what it returns.
 */
export class DrumKeys {
  /** kick, kick2: extra codes for the feet (settings drumKickKey, and a second one with drumDouble). */
  constructor({ player = 0, kick = 'Space', kick2 = '', map = DRUM_KEYS } = {}) {
    this.player = player; this.map = new Map(Object.entries(map).filter(([, l]) => l >= 0 && l <= KICK)); if (kick && kick !== 'Space') this.map.delete('Space'); for (const k of [kick, kick2]) if (k) this.map.set(k, KICK);
  }
  owns(code) { return this.map.has(code) || code in OTHER; }
  /** time: performance.now() ms of the key press. Returns null for keys that are not ours. */
  press(code, time, { shift = false } = {}) {
    const lane = this.map.get(code), { player } = this; if (lane === undefined) return OTHER[code] ? { type: OTHER[code], player, time } : null;
    return { type: 'hit', player, time, lane, velocity: shift ? 1 : .75, limb: lane === KICK ? 'kick' : LEFT.has(code) ? 'L' : 'R', conf: 1, source: 'keys' };
  }
  /** {snare:['D','E'], ...} for help screens. */
  get labels() { const o = Object.fromEntries(DRUM_LANES.map(l => [l.id, []])); for (const [c, l] of this.map) o[DRUM_LANES[l].id].push(label(c)); return o; }
}
