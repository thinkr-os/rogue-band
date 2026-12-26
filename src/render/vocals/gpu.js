import * as THREE from 'three/webgpu';
import { attribute, buffer, float, int, sharedUniformGroup } from 'three/tsl';

/** Buckets of the short history left of the now-line, and how many seconds each one holds. 1.4 s is more than any screen shows. */
export const HIST = 64, BUCKET = 1 / 45;
const NAMES = [
  'VIEW',    // width in screen heights, now-line x, one pixel, clock
  'SCROLL',  // now on the scrolling axis, speed, now inside the newest bucket 0..1, newest bucket
  'PITCH',   // middle of the pitch area, half its height, tube radius, how much of the lane is awake 0..1
  'FADE',    // left 0..1 at, left 1 at, right 1 at, right 0 at
  'PANEL',   // lane bottom, bottom of the words, ground opacity, song progress 0..1
  'LOOK',    // villainy running, villainy ready, calm 0|1, slow pulse
  'NEXT',    // line a, its opacity, line b, its opacity
  'WAIT',    // time left before singing starts 0..1, opacity, spare, spare
  'COL0', 'COL1', 'COL2',    // singer rgb, spare
  'DEEP0', 'DEEP1', 'DEEP2', // the same as a dark glass, spare
  'SING0', 'SING1', 'SING2', // height of the voice, opacity, loudness, in tune 0..1
  'AIM0', 'AIM1', 'AIM2',    // which way to go -1..1, phrase share 0..1, verdict glow 0..1, the share that makes a good line
  'BONE', 'VENOM', 'INK',
];
export const S = Object.fromEntries(NAMES.map((n, i) => [n, i])), H0 = NAMES.length, SLOTS = H0 + HIST * 3;

/** Everything that changes from frame to frame: one uniform buffer, written once. H0 + singer × HIST + bucket = [height, opacity of the trail, how well that voice's tube was sung, by whom]. */
export class LaneState {
  constructor() { this.data = new Float32Array(SLOTS * 4); this.group = sharedUniformGroup('rbVocal', 0); this.node = buffer(this.data, 'vec4', SLOTS).setGroup(this.group).setName('rbVocalState'); }
  at(slot) { return this.node.element(int(slot)); }
  pick(slot, i) { return this.node.element(int(float(i).add(.5)).add(slot)); }
  set(slot, x, y, z, w) { const d = this.data, i = slot * 4; d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = w; }
  flush() { this.group.needsUpdate = true; }
}

const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
export const corner = () => attribute('position', 'vec3'), inst = (i) => attribute('i' + i, 'vec4');
/** Instanced quads whose data is rewritten a few times a second, when the visible part of the song has moved on. Never allocates after construction, always draws at least one empty quad so its pipeline exists. */
export class Quads {
  constructor(name, vec4s, capacity, material, order) {
    const g = this.geometry = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); this.stride = vec4s * 4; this.cap = capacity; this.array = new Float32Array(capacity * this.stride);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.array, this.stride, 1).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < vec4s; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    this.range = { start: 0, count: 0 }; this.n = 0; const m = this.mesh = new THREE.Mesh(g, material); m.name = 'vox:' + name; m.frustumCulled = false; m.renderOrder = order; m.matrixAutoUpdate = false; this.begin(); this.commit();
  }
  begin() { this.n = 0; }
  /** Offset of a fresh, zeroed instance in `array`, or -1 when full. */
  next() { if (this.n >= this.cap) return -1; const o = this.n++ * this.stride; this.array.fill(0, o, o + this.stride); return o; }
  commit() { if (!this.n) this.next(); this.geometry.instanceCount = this.n; const r = this.range, u = this.buffer.updateRanges; r.start = 0; r.count = this.n * this.stride; if (!u.length) u.push(r); this.buffer.needsUpdate = true; }
  dispose() { this.geometry.dispose(); }
}
/** Flat, unlit, premultiplied: rgb adds, alpha covers. */
export function flat(name, vertex, fragment) {
  const m = new THREE.NodeMaterial(); m.name = 'vox:' + name; m.lights = false; m.fog = false; m.toneMapped = false; m.transparent = true; m.forceSinglePass = true; m.depthWrite = m.depthTest = false; m.side = THREE.DoubleSide; m.vertexNode = vertex; m.fragmentNode = fragment;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; return m;
}
/** Points of all pitch curves, one float each, read with load(). */
export function curveTexture(points) { const w = 1024, h = Math.max(1, Math.ceil(points.length / w)), d = new Float32Array(w * h); d.set(points); const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 4; t.name = 'vocal curves'; t.needsUpdate = true; return t; }
