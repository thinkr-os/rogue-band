import * as THREE from 'three/webgpu';
import { buffer, int, sharedUniformGroup } from 'three/tsl';

/**
 * Every live value a board's shaders read sits in ONE small uniform buffer, written once per frame.
 * Slots are vec4s; see the names for what x,y,z,w mean.
 */
const NAMES = [
  'PROJ',     // sx, sy, ox, oy
  'CAM',      // camera height, camera distance to the strike line, depth A, depth B
  'WARP',     // horizon drop, length, buck pitch, buck height
  'SHAKE',    // x, y, roll, jelly amplitude
  'WAVE',     // slam front position, amplitude, width, jelly phase
  'TIME',     // fx clock, art scroll (board units), beat phase, bar phase
  'SONG',     // board speed, beat pulse, bass, energy
  'STAR',     // villainy mix, wave front position, pulse, meter
  'RAIL',     // rail energy rgb, intensity
  'MULT',     // multiplier level 0..1, streak heat, pop, miss flinch
  'TENSION',  // build, drop, fever, reduceFlashing (0|1)
  'ENVA',     // left stage light rgb, strength
  'ENVB',     // right stage light rgb, strength
  'LOOK',     // art brightness, colour-blind symbols, note fade start, lane beam strength
  'MOD',      // notes hidden after this distance, notes hidden before this distance, inlay glow, dead board
  'OPEN',     // open-note rgb, unused
  'LANE0', 'LANE1', 'LANE2', 'LANE3', 'LANE4', // pressed, flash, string vibration, x offset
  'HOT0', 'HOT1', 'HOT2', 'HOT3', 'HOT4',      // sustain burn, flame age, flame power, dead string
  'COL0', 'COL1', 'COL2', 'COL3', 'COL4',      // lane rgb, unused
  'POW0', 'POW1', 'POW2',                      // power pattern id, mix, age, seed
  'POWC0', 'POWC1', 'POWC2',                   // power rgb, param
  'FIRE',     // rail fire amount, blackout amount, mist amount, magnet amount
  'METAL',    // plating rgb, roughness
  'CAPC',     // stud rgb, lacquer gloss
  'GEMK',     // inner glow, wear scar amount, fuse 0..1, ringing 0..1
  'FLA', 'FLB', 'FLC', // flame core rgb + lane tint, mid rgb + smoke, edge rgb + height
  'GLOWC',    // inlay light rgb, board gloss
];
export const S = Object.fromEntries(NAMES.map((n, i) => [n, i]));

export class BoardState {
  constructor() {
    this.data = new Float32Array(NAMES.length * 4);
    this.group = sharedUniformGroup('gvBoard', 0);
    this.node = buffer(this.data, 'vec4', NAMES.length).setGroup(this.group).setName('gvBoardState');
  }
  /** Node for a fixed slot. */
  at(slot) { return this.node.element(int(slot)); }
  /** Node for slot + dynamic index (e.g. lane). */
  pick(slot, index) { return this.node.element(int(index).add(slot)); }
  set(slot, x, y, z, w) { const d = this.data, i = slot * 4; d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = w; }
  put(slot, k, v) { this.data[slot * 4 + k] = v; }
  get(slot, k) { return this.data[slot * 4 + k]; }
  color(slot, c, w) { this.set(slot, c.r, c.g, c.b, w); }
  flush() { this.group.needsUpdate = true; }
}

/** Instanced draw with a CPU-side Float32Array that is rewritten (or appended to) and uploaded as one range. Never allocates after construction. */
export class Pool {
  /** vec4 instance attributes are named i0, i1, ... By convention i0.z is always the distance d, so an all-far instance is clipped away. */
  constructor(name, geometry, vec4s, capacity, material, order) {
    const g = this.geometry = new THREE.InstancedBufferGeometry(); g.index = geometry.index; for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
    this.stride = vec4s * 4; this.cap = capacity; this.array = new Float32Array(capacity * this.stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.array, this.stride, 1).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < vec4s; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    this.range = { start: 0, count: 0 }; this.n = 0; g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, material); this.mesh.name = 'hw:' + name; this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.matrixAutoUpdate = false;
    this.park(0);
  }
  park(i) { const o = i * this.stride; this.array.fill(0, o, o + this.stride); this.array[o + 2] = 1e4; }
  begin() { this.n = 0; }
  /** Offset of a fresh instance in `array`, or -1 when full. */
  next() { return this.n < this.cap ? this.n++ * this.stride : -1; }
  /** Upload instances 0..n. `warm` keeps one clipped instance alive so the pipeline exists before it is needed. */
  commit(warm = false) {
    let n = this.n; if (n === 0 && warm) { this.park(0); n = 1; }
    this.geometry.instanceCount = n; if (n) this.touch(0, n);
  }
  touch(first, count) {
    const r = this.range, u = this.buffer.updateRanges, s = first * this.stride, e = s + count * this.stride;
    if (u.length) { const e0 = Math.max(r.start + r.count, e); r.start = Math.min(r.start, s); r.count = e0 - r.start; }
    else { r.start = s; r.count = e - s; u.push(r); }
    this.buffer.needsUpdate = true;
  }
  dispose() { this.geometry.dispose(); }
}

/** Ring buffer of fire-and-forget effects animated entirely on the GPU from their birth time. Costs nothing while idle. */
export class RingPool extends Pool {
  constructor(name, geometry, vec4s, capacity, material, order) { super(name, geometry, vec4s, capacity, material, order); for (let i = 0; i < capacity; i++) this.park(i); this.head = 0; this.aliveUntil = -1; this.dirtyLo = capacity; this.dirtyHi = -1; }
  spawn(now, life) { const i = this.head; this.head = (i + 1) % this.cap; if (i < this.dirtyLo) this.dirtyLo = i; if (i > this.dirtyHi) this.dirtyHi = i; if (now + life > this.aliveUntil) this.aliveUntil = now + life; return i * this.stride; }
  flush(now, warm) {
    if (this.dirtyHi >= 0) { this.touch(this.dirtyLo, this.dirtyHi - this.dirtyLo + 1); this.dirtyLo = this.cap; this.dirtyHi = -1; }
    this.geometry.instanceCount = now < this.aliveUntil || warm ? this.cap : 0;
  }
  clear() { for (let i = 0; i < this.cap; i++) this.park(i); this.dirtyLo = 0; this.dirtyHi = this.cap - 1; this.aliveUntil = -1; }
}
