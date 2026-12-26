// How loud and which version: the pure half of the kit, shared by the game and the tests. Loudness in dB as in voices.js level().
import { CRASH, FLOOR, HAT, KICK, SNARE, TOM } from '../lanes.js';
import { LAYERS, VARIANTS } from './voices.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
/** The kit against the song: a firm snare (velocity .8) is this much louder than the song around it. The song's own drums are in there too, so it takes some. */
export const OVER = -1;
/** Pads against each other, as a mixer would set them. */
export const BALANCE = { [SNARE]: 0, [HAT]: -8, [TOM]: -1, [CRASH]: -4, [FLOOR]: -1, [KICK]: .5 };
/** The song steps back this much while somebody drums along, or every hit would push the finished record into the limiter. */
export const ROOM = -2.5;
/** Without a song: soundcheck, menus. */
export const REST = -21, LOUDEST = -8, QUIETEST = -30, DUD = -13;
/** Softer hits are softer, but a camera's guess of the force must never make a hit vanish. */
export const force = (v) => -13 * (1 - clamp(v)) ** 1.2 + 1.9;
/** settings.drumSound .7 is the level this was mixed at; 1 is 6 dB more, 0 is silence. */
export const volumeDb = (x) => x <= 0 ? -Infinity : 40 * Math.log10(clamp(x) / .7);
/** A sound that comes late sits further back, so it reads as the room and not as a second drummer. ms = how late. */
export const lateDb = (ms) => -7 * clamp((ms - 45) / 120);
export const lateTone = (ms) => 18000 * (3800 / 18000) ** clamp((ms - 45) / 120);
export const hitDb = (lane, velocity, song, volume = .7, late = 0) => clamp(song, QUIETEST, LOUDEST) + OVER + BALANCE[lane] + force(velocity) + volumeDb(volume) + lateDb(late);
export const toGain = (db) => 10 ** (db / 20);

/** How loud the song is right now: up quickly, down slowly, so a break does not leave the drummer shouting and a drop does not bury them. */
export class Follower {
  constructor() { this.db = REST; this.quiet = 9; }
  push(db, dt) {
    if (!(db > -56)) { this.quiet += dt; if (this.quiet > 2.5) this.db += (REST - this.db) * (1 - Math.exp(-dt / .8)); return this.db; }
    const fresh = this.quiet > 2.5; this.quiet = 0; if (fresh) this.db = Math.max(QUIETEST, Math.min(LOUDEST, db)); this.db += (db - this.db) * (1 - Math.exp(-dt / (db > this.db ? .35 : 2.2))); return this.db;
  }
}
/** Picks a recording for every strike: the layer for its force, a version that was not just played, and a trace of pitch and level nobody hears as such. */
export class RoundRobin {
  constructor(rand = Math.random) { this.r = rand; this.seen = {}; }
  /** has(lane, layer, i): is it rendered yet? */
  pick(lane, velocity, has = () => true) {
    const steps = LAYERS[lane], v = velocity + (this.r() - .5) * .08; let layer = 0; for (let i = 1; i < steps.length; i++) if (Math.abs(steps[i] - v) < Math.abs(steps[layer] - v)) layer = i;
    const n = VARIANTS[lane], past = this.seen[lane] ||= []; let i = Math.floor(this.r() * n); for (let k = 0; k < n && past.includes(layer * 16 + i); k++) i = (i + 1) % n;
    if (!has(lane, layer, i)) { let best = 99; for (let l = 0; l < steps.length; l++) for (let j = 0; j < n; j++) if (has(lane, l, j)) { const c = Math.abs(l - layer) * 4 + (past.includes(l * 16 + j) ? 3 : 0) + j * .1; if (c < best) { best = c; layer = l; i = j; } } if (best === 99) return null; }
    past.push(layer * 16 + i); if (past.length > Math.min(3, n - 1)) past.shift(); const brass = lane === HAT || lane === CRASH;
    return { layer, i, rate: 1 + (this.r() - .5) * (brass ? .05 : .024), db: (this.r() - .5) * 1.4 };
  }
}
