/**
 * Materials of figures that have left, kept for the next one. Every Figure makes a material of its own, and the first draw of a new material costs three some 15 ms of shader
 * writing, although the shader comes out the same. When the new figure's node graph is the same as a kept one's in everything but its uniforms, the new mesh is given the kept
 * material and hands its uniform values over. What cannot be proved to be the same is not reused; that figure only takes those 15 ms.
 */
import { Node } from 'three/webgpu';
const SKIP = new Set(['id', 'uuid', 'version', 'parents', 'stackTrace', 'global', 'name']), KEEP = 14;
const open = (o) => Object.keys(o).filter(k => !SKIP.has(k) && k[0] !== '_'), mark = () => new Node().id;
/** Pairs of nodes that hold a value of their own: [new, kept]. False as soon as anything else differs. */
export function sameGraph(a, b, pairs, seen = new Map()) {
  if (a === b) return true; if (typeof a === 'function' && typeof b === 'function') return a.toString() === b.toString(); // what a function has closed over cannot be seen: see `hidden`
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || a.constructor !== b.constructor) return false; if (seen.has(a)) return seen.get(a) === b; seen.set(a, b);
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sameGraph(a[i], b[i], pairs, seen)) return false; return true; }
  if (a.isNode) { const own = Array.isArray(a.array) ? 'array' : a.isUniformNode ? 'value' : null, keys = open(a); if (keys.length !== open(b).length) return false; if (own) { if (own === 'array' && a.array?.length !== b.array?.length || own === 'value' && a.value?.constructor !== b.value?.constructor) return false; if (a.value?.isTexture && a.value !== b.value) return false; pairs.push([a, b, own]); }
    for (const k of keys) { if (own && (k === 'value' || k === 'array') || own === 'array' && k.startsWith('buffer')) continue; /* the buffer's shape is worked out from elementType and length */ if (!sameGraph(a[k], b[k], pairs, seen)) return false; } return true; }
  if (a.isTexture || a.isObject3D || a.isBufferAttribute || a instanceof Map || a instanceof Set || a instanceof WeakMap) return false; if (a.toArray) return sameGraph(a.toArray(), b.toArray(), pairs, seen);
  const p = Object.getPrototypeOf(a); if (p !== Object.prototype && p !== null) { const k = Object.keys(a); if (k.length !== Object.keys(b).length) return false; } for (const k of Object.keys(a)) if (!sameGraph(a[k], b[k], pairs, seen)) return false; return true;
}
const MATERIAL = /^(uuid|id|version|name|userData|_.*)$/;
export function sameMaterial(a, b, pairs) { if (a.constructor !== b.constructor) return false; const seen = new Map(), own = o => Object.keys(o).filter(k => !MATERIAL.test(k)), K = own(a); if (K.length !== own(b).length) return false; /* a drawn one has more private fields */ for (const k of K) if (a[k] !== b[k] && !sameGraph(a[k], b[k], pairs, seen)) return false; return true; }

export class Suits {
  constructor(renderer) {
    this.list = []; this.made = 0; this.reused = 0; this.building = new Map(); const d = this.debug = renderer.debug, was = this.was = d.onNodeBuilderCreated; d.onNodeBuilderCreated = (nb, ro) => { was?.(nb, ro); const s = this.building.get(ro.material); if (s) s.builder = nb; };
  }
  /** Marks the moment before a Figure is made: nodes with a higher number are its own. */
  begin() { this.from = mark(); }
  /** Gives the new figure a kept material if there is one it can wear. */
  put(part) {
    const { fig, want } = part, kind = `${want.who}|${want.wear.pattern}`, till = mark(); for (const s of this.list) { if (s.kind !== kind || s.hidden) continue; const pairs = []; if (!sameMaterial(fig.material, s.material, pairs)) continue; if (!this.#open(s, pairs)) continue; fig.mesh.material = s.material; part.suit = s; part.pairs = pairs; s.at = ++this.made; this.reused++; return; }
    const s = part.suit = { kind, material: fig.material, from: this.from, till, at: ++this.made, anchor: null, builder: null, hidden: false }; part.pairs = []; this.list.push(s); this.building.set(s.material, s); fig.material = { dispose() { } }; // from here on it belongs to the cupboard
  }
  /** Is every uniform of the kept figure that its shader reads among the ones we can feed? One inside a closure would keep the old figure's value. */
  #open(s, pairs) {
    if (s.clear === undefined) { if (!s.builder) return false; const fed = new Set(pairs.map(p => p[1])), U = s.builder.uniforms, all = [...(U?.vertex || []), ...(U?.fragment || [])].map(u => u.node); s.clear = U !== undefined && all.every(n => !(n?.id > s.from && n.id < s.till) || fed.has(n)); s.hidden = !s.clear; s.builder = null; this.building.delete(s.material); } return s.clear;
  }
  /** Whoever is on show tells the kept material what their own uniforms say. */
  feed(part) { for (const [a, b, k] of part.pairs) b[k] = a[k]; }
  /** Somebody leaves. The first mesh a material was drawn with stays behind without its body, or the renderer would throw the shader away with it. @returns true when the mesh is kept */
  take(part) {
    const s = part.suit; if (!s || s.anchor) return false; s.anchor = part.fig.mesh; if (this.list.length > KEEP) { const old = this.list.filter(x => x !== s && x.anchor).sort((a, b) => a.at - b.at)[0]; if (old && !this.worn?.(old)) this.#burn(old); } return true;
  }
  #burn(s) { this.list.splice(this.list.indexOf(s), 1); this.building.delete(s.material); s.anchor?.dispatchEvent({ type: 'dispose' }); s.material.dispose(); }
  dispose() { while (this.list.length) this.#burn(this.list[0]); this.debug.onNodeBuilderCreated = this.was; }
}
/** An anchor keeps its place in the renderer, but none of the megabytes of whoever wore it. */
export function hollow(mesh) { const g = mesh.geometry; for (const k in g.attributes) g.attributes[k].array = new g.attributes[k].array.constructor(0); if (g.index) g.index.array = new g.index.array.constructor(0); }
