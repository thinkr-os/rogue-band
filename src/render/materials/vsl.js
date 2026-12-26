// VSL: one small GLSL-like dialect that is emitted as WGSL (WebGPU) or GLSL ES 3 (WebGL2 fallback).
// Texture synthesis and the surface shader are long procedural programs; this keeps a single source for both backends.
// Rules: one declaration per statement, braces on every if/for, no ternaries, no overloads, no writes to parameters,
// no multi-component swizzle writes, vector min/max/clamp/step need same-typed arguments.
// Textures: parameter `tex2D t`, read with TEXG(t, uv, dx, dy) (gradients) or TEXL(t, uv, lod); TEXS(t) is its size.
import { wgslFn, glslFn, wgsl, glsl, texture as tslTexture, sampler as tslSampler } from 'three/tsl';

const T = { float: 'f32', int: 'i32', uint: 'u32', bool: 'bool', vec2: 'vec2f', vec3: 'vec3f', vec4: 'vec4f', ivec2: 'vec2i', ivec3: 'vec3i', uvec2: 'vec2u', uvec3: 'vec3u', mat2: 'mat2x2f', mat3: 'mat3x3f', mat4: 'mat4x4f' };
const TN = Object.keys(T).join('|');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

/** Split a call's argument text at top-level commas. */
function args(src, open) {
  let depth = 0, start = open + 1; const out = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '(') depth++; else if (c === ')') { if (--depth === 0) { out.push(src.slice(start, i)); return { out, end: i + 1 }; } }
    else if (c === ',' && depth === 1) { out.push(src.slice(start, i)); start = i + 1; }
  }
  throw new Error('VSL: unbalanced call');
}
function macro(src, name, fn) {
  let i; const re = new RegExp('\\b' + name + '\\s*\\(');
  while ((i = src.search(re)) >= 0) { const open = src.indexOf('(', i), a = args(src, open); src = src.slice(0, i) + fn(a.out.map(s => s.trim())) + src.slice(a.end); }
  return src;
}
export function toWGSL(src) {
  src = macro(src, 'TEXG', ([t, uv, dx, dy]) => `textureSampleGrad(@@${t}, ${t}_s, ${uv}, ${dx}, ${dy})`);
  src = macro(src, 'TEXL', ([t, uv, l]) => `textureSampleLevel(@@${t}, ${t}_s, ${uv}, ${l})`);
  src = macro(src, 'TEXS', ([t]) => `vec2f(textureDimensions(@@${t}))`);
  // a texture handed on to another function takes its sampler along
  for (const t of new Set([...src.matchAll(/\btex2D\s+(\w+)/g)].map(m => m[1]))) src = src.replace(new RegExp(`(?<=[(,]\\s*)${t}(?=\\s*[,)])`, 'g'), `${t}, ${t}_s`);
  src = src.replaceAll('@@', '');
  src = src.replace(new RegExp(`\\b(${TN})\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*\\{`, 'g'), (_, r, n, a) => {
    const ps = a.trim() ? a.split(',').map(p => { const [ty, nm] = p.trim().split(/\s+/); return ty === 'tex2D' ? `${nm}: texture_2d<f32>, ${nm}_s: sampler` : `${nm}: ${T[ty]}`; }).join(', ') : '';
    return `fn ${n}(${ps}) -> ${T[r]} {`;
  });
  src = src.replace(/for\s*\(\s*int\s+(\w+)\s*=/g, 'for (var $1: i32 =');
  src = src.replace(new RegExp(`(?<=^\\s*|[;{}]\\s*)const\\s+(${TN})\\s+(\\w+)\\s*=`, 'gm'), (_, t, n) => `const ${n}: ${T[t]} =`);
  src = src.replace(new RegExp(`(?<=^\\s*|[;{}]\\s*)(${TN})\\s+(\\w+)\\s*(=|;)`, 'gm'), (_, t, n, e) => `var ${n}: ${T[t]} ${e}`);
  return src.replace(new RegExp(`\\b(${TN})\\b(?=\\s*\\()`, 'g'), (_, t) => T[t]);
}
export function toGLSL(src) {
  src = macro(src, 'TEXG', ([t, uv, dx, dy]) => `textureGrad(${t}, ${uv}, ${dx}, ${dy})`);
  src = macro(src, 'TEXL', ([t, uv, l]) => `textureLod(${t}, ${uv}, ${l})`);
  src = macro(src, 'TEXS', ([t]) => `vec2(textureSize(${t}, 0))`);
  return src.replace(/\btex2D\b/g, 'sampler2D').replace(/\batan2\b/g, 'atan').replace(/\bdpdx\b/g, 'dFdx').replace(/\bdpdy\b/g, 'dFdy');
}

/** A module of VSL functions and constants. Only what a program reaches is emitted. */
export class VSL {
  #defs = new Map(); #nodes = { wgsl: new Map(), glsl: new Map() }; #fns = { wgsl: new Map(), glsl: new Map() };
  constructor(...sources) { for (const s of sources) this.add(s); }
  add(source) {
    const src = strip(source); let i = 0;
    const head = new RegExp(`\\b(?:const\\s+(?:${TN})\\s+(\\w+)\\s*=[^;]*;|(?:${TN})\\s+(\\w+)\\s*\\([^)]*\\)\\s*\\{)`, 'g');
    for (;;) {
      head.lastIndex = i; const m = head.exec(src); if (!m) break;
      const name = m[1] || m[2]; let end = m.index + m[0].length;
      if (m[2]) { let d = 1; while (d > 0) { const c = src[end++]; if (c === '{') d++; else if (c === '}') d--; else if (c === undefined) throw new Error('VSL: unbalanced ' + name); } }
      this.#defs.set(name, { name, src: src.slice(m.index, end), deps: null }); i = end;
    }
    return this;
  }
  has(name) { return this.#defs.has(name); }
  #deps(d) { return d.deps ??= [...new Set(d.src.match(/\b[A-Za-z_]\w*\b/g))].filter(w => w !== d.name && this.#defs.has(w)); }
  #node(name, lang) {
    const cache = this.#nodes[lang]; let n = cache.get(name); if (n) return n;
    const d = this.#defs.get(name), inc = this.#deps(d).map(x => this.#node(x, lang));
    n = lang === 'wgsl' ? wgsl(toWGSL(d.src), inc) : glsl(toGLSL(d.src), inc); cache.set(name, n); return n;
  }
  /** Callable TSL function for `name`. Pass arguments positionally; a tex2D argument takes a texture or texture node. */
  fn(name, isWebGL = false) {
    const lang = isWebGL ? 'glsl' : 'wgsl', cache = this.#fns[lang]; let f = cache.get(name); if (f) return f;
    const d = this.#defs.get(name); if (!d) throw new Error('VSL: no function ' + name);
    const inc = this.#deps(d).map(x => this.#node(x, lang)), params = d.src.slice(d.src.indexOf('(') + 1, d.src.indexOf(')')).split(',').map(s => s.trim()).filter(Boolean);
    const isTex = params.map(p => p.startsWith('tex2D'));
    const raw = isWebGL ? glslFn(toGLSL(d.src), inc) : wgslFn(toWGSL(d.src), inc);
    f = (...a) => raw(...a.flatMap((v, i) => { if (!isTex[i]) return [v]; const t = v.isTexture ? tslTexture(v) : v; return isWebGL ? [t] : [t, tslSampler(t)]; }));
    cache.set(name, f); return f;
  }
  source(name, lang = 'wgsl', seen = new Set()) { if (seen.has(name)) return ''; seen.add(name); const d = this.#defs.get(name); return this.#deps(d).map(x => this.source(x, lang, seen)).join('') + (lang === 'wgsl' ? toWGSL : toGLSL)(d.src) + '\n'; }
}

const s2l = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
export const hexLin = h => { const n = parseInt(h.replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => s2l(v / 255)); };
/** '#rrggbb' (sRGB) as a linear vec3 literal for VSL source. */
export const C = h => `vec3(${hexLin(h).map(v => v.toFixed(4)).join(', ')})`;
