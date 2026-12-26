import * as THREE from 'three/webgpu';
import { texture, uv, vec2, float, mix, smoothstep, fract, floor, color } from 'three/tsl';
import { noise2D } from './noise.js';
import { MATERIAL_NAMES, ALIASES } from '../materials/index.js';
/**
 * Material access for the venues. Asks the shared PBR library first (names translated through ALIAS) and falls back to compact
 * local versions, so a venue always builds. `color` on every material is the average albedo: VXGI reads it on the CPU.
 */
const F = { // [albedo hex, roughness, metalness, pattern, amount]
  brick: [0x5f3628, .88, 0, 'brick', .4], brick_soot: [0x38241d, .9, 0, 'brick', .5], plaster: [0x8f887a, .92, 0, 'blotch', .3], concrete: [0x6e6b66, .85, 0, 'blotch', .35], concrete_floor: [0x4b4947, .7, 0, 'puddle', .45],
  steel_rust: [0x6b3a22, .82, .35, 'rust', .55], steel_paint: [0x2f4a44, .55, .2, 'rust', .35], steel_bare: [0x7d7b78, .42, 1, 'blotch', .25], steel_dark: [0x2a2a2c, .5, .8, 'blotch', .3], corrugated: [0x6d5a4c, .62, .6, 'rust', .5], galv: [0x9a9c9e, .45, .9, 'blotch', .2],
  alu: [0xc4c6ca, .34, 1, 'blotch', .12], chrome: [0xdadbdd, .12, 1, 'plain', 0], brass: [0xb8863c, .32, 1, 'blotch', .2], iron: [0x1c1b1b, .6, .6, 'blotch', .3], lead: [0x63666a, .55, .8, 'blotch', .25], organ_pipe: [0xb9b2a2, .3, .95, 'blotch', .22],
  deck_black: [0x17171a, .55, 0, 'scuff', .5], ply: [0x8a6a44, .7, 0, 'wood', .35], pallet: [0x7a6148, .85, 0, 'wood', .45], oak: [0x3a2415, .5, 0, 'wood', .4], oak_dark: [0x1f130c, .45, 0, 'wood', .4],
  tolex: [0x121213, .62, 0, 'fine', .3], grille: [0x1f1c19, .9, 0, 'weave', .4], laminate: [0x141416, .5, 0, 'scuff', .3], case_red: [0x5a1512, .5, 0, 'scuff', .3], rubber: [0x101011, .8, 0, 'plain', 0], plastic: [0x19191b, .42, 0, 'fine', .2], plastic_white: [0xc9c6bd, .45, 0, 'plain', 0], gaffer: [0x232325, .75, 0, 'fine', .2], gaffer_white: [0xb8b4a8, .8, 0, 'fine', .2],
  velvet: [0x4a0c10, .95, 0, 'cloth', .3], cloth_black: [0x0e0d0f, .95, 0, 'cloth', .3], carpet: [0x571218, .97, 0, 'cloth', .4], tarp: [0x26343c, .6, 0, 'cloth', .3], canvas: [0xb9b09b, .85, 0, 'cloth', .2], paper: [0xc8c0aa, .9, 0, 'blotch', .15], rope: [0x8b7350, .95, 0, 'fine', .3],
  limestone: [0xa39880, .82, 0, 'ashlar', .3], limestone_dark: [0x5e574b, .86, 0, 'ashlar', .35], limestone_carved: [0xa89d86, .8, 0, 'blotch', .3], marble_floor: [0x8d877d, .22, 0, 'checker', .5], marble_black: [0x1a1a1c, .18, 0, 'blotch', .3], wax: [0xd8c9a3, .45, 0, 'plain', 0],
  pvc_red: [0xa3160f, .38, 0, 'plain', 0], pvc_black: [0x121114, .35, 0, 'plain', 0], pvc_bone: [0xd6cbb2, .42, 0, 'plain', 0], dirt: [0x4a3c2c, .95, 0, 'blotch', .4], grass: [0x3c4a22, .95, 0, 'blotch', .4], rock: [0x6c665c, .92, 0, 'blotch', .45], tent: [0xd5d0c4, .7, 0, 'cloth', .12], slag: [0x26211f, .85, .1, 'blotch', .5], glass_dirty: [0x2a3330, .3, 0, 'blotch', .3], chalk: [0xd8d2c4, .95, 0, 'blotch', .4]
};
/** Our name -> library name(s) where the library's own alias is not what we want. */
export const ALIAS = { steel_paint: ['steel_painted', { wear: .35 }], steel_rust: 'steel_rusted' };
const KNOWN = new Set([...MATERIAL_NAMES, ...Object.keys(ALIASES)]);
export function createMats(lib, tier) {
  const cache = new Map(), missing = new Set(), own = [];
  function local(name, opts) {
    const [hex, r, m, pat, amt] = F[name] || F.concrete, c = new THREE.Color(opts.color ?? hex), mat = new THREE.MeshStandardNodeMaterial({ color: c, roughness: opts.roughness ?? r, metalness: opts.metalness ?? m }); mat.name = 'venue.' + name;
    if (pat !== 'plain' && tier !== 'low') {
      const T = noise2D(), U = uv(), n1 = texture(T, U.mul(.23)), n2 = texture(T, U.mul(1.9).add(.37)), base = color(c); let col = base.mul(n1.r.mul(n2.b).mul(4).sub(1).mul(amt).add(1).max(.15)), rough = float(r).add(n2.g.sub(.5).mul(.25)).add(n1.b.sub(.5).mul(.2));
      if (pat === 'brick') { const p = vec2(U.x.div(.225), U.y.div(.075)), row = floor(p.y), f = fract(vec2(p.x.add(row.mod(2).mul(.5)), p.y)), id = floor(vec2(p.x.add(row.mod(2).mul(.5)), p.y)), mortar = smoothstep(.0, .05, f.x).mul(smoothstep(1, .95, f.x)).mul(smoothstep(.0, .13, f.y)).mul(smoothstep(1, .87, f.y)), tone = texture(T, id.mul(vec2(.137, .219))).g; col = mix(color(0x4b443c), col.mul(tone.mul(1.3).add(.4)), mortar); rough = mix(float(.95), rough, mortar); }
      else if (pat === 'rust') { const k = smoothstep(.42, .62, n1.g.add(n2.r.mul(.35)).sub(.12)); col = mix(col, color(0x5a2c14).mul(n2.b.add(.45)), k.mul(amt * 1.5)); rough = mix(rough, float(.92), k); mat.metalnessNode = mix(float(m), float(0), k); }
      else if (pat === 'puddle') { const k = smoothstep(.5, .6, n1.r.mul(.6).add(texture(T, U.mul(.061)).g.mul(.55))); col = mix(col, col.mul(.35), k); rough = mix(rough, float(.05), k); }
      else if (pat === 'ashlar') { const p = vec2(U.x.div(.9), U.y.div(.42)), row = floor(p.y), f = fract(vec2(p.x.add(row.mod(2).mul(.5)), p.y)), id = floor(vec2(p.x.add(row.mod(2).mul(.5)), p.y)), j = smoothstep(.0, .012, f.x).mul(smoothstep(1, .988, f.x)).mul(smoothstep(.0, .025, f.y)).mul(smoothstep(1, .975, f.y)); col = col.mul(texture(T, id.mul(vec2(.137, .219))).g.mul(.5).add(.75)).mul(mix(float(.55), float(1), j)); }
      else if (pat === 'checker') { const p = U.div(.6), k = floor(p.x).add(floor(p.y)).mod(2), f = fract(p), j = smoothstep(.0, .01, f.x).mul(smoothstep(.0, .01, f.y)); col = mix(color(0x15151a), color(0xb8b0a0), k).mul(n1.g.mul(.6).add(.65)).mul(j.mul(.6).add(.4)); rough = float(r).add(n2.r.sub(.5).mul(.22)); }
      else if (pat === 'wood') { const g = texture(T, U.mul(vec2(.35, 5))).r; col = col.mul(g.mul(amt * 2).add(1 - amt)); }
      else if (pat === 'weave') col = col.mul(fract(U.x.mul(260)).sub(.5).abs().add(fract(U.y.mul(260)).sub(.5).abs()).mul(.9).add(.5));
      mat.colorNode = col; mat.roughnessNode = rough.clamp(.04, 1);
    }
    own.push(mat); return mat;
  }
  const known = (n) => { for (let i = 0; i < 4 && ALIASES[n]; i++) n = Array.isArray(ALIASES[n]) ? ALIASES[n][0] : ALIASES[n]; return MATERIAL_NAMES.includes(n); };
  /** opts: {color, roughness, metalness, side} */
  function get(name, opts = {}) {
    const key = name + JSON.stringify(opts); let m = cache.get(key); if (m) return m;
    const a = ALIAS[name] || name; if (lib) { const [n, o] = Array.isArray(a) ? a : [a, {}]; if (KNOWN.has(n) && known(n)) try { m = lib.get(n, { ...o, ...opts }); } catch (e) { console.warn('venue material', name, '->', n, e.message); } }
    if (!m) { missing.add(name); m = local(name, opts); }
    if (opts.side && m.side !== opts.side) { m = m.clone(); m.side = opts.side; own.push(m); }
    cache.set(key, m); return m;
  }
  /** Self-lit surface; hdr is linear radiance. */
  function glow(key, node, avg = 0xffffff, k = 1) { const id = 'glow:' + key; let m = cache.get(id); if (m) return m; m = new THREE.MeshStandardNodeMaterial({ color: 0x050505, roughness: .4 }); m.name = 'venue.' + id; m.emissive = new THREE.Color(avg); m.emissiveIntensity = k; m.emissiveNode = node; own.push(m); cache.set(id, m); return m; }
  return { get, glow, missing, own, dispose() { for (const m of own) m.dispose(); } };
}
