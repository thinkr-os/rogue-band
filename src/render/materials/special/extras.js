import { Vector3, NearestFilter, LinearFilter } from 'three/webgpu';
import { Fn, vec2, vec3, float, uniform, uv, positionGeometry, positionWorld, varying, attribute, mix, smoothstep, step, materialReference } from 'three/tsl';
import { linear } from '../color.js';
import { decalNodes, decalNormal } from '../decalNodes.js';
/**
 * Add-ons that rewrite part of a surface variant. `build` runs once per variant and may use the packs gv13..gv15,
 * `fill` runs per material. Add-ons never change how many pipelines a look needs: colours and amounts are uniforms.
 */
const V = /* glsl */`
vec3 artTex(tex2D tE, vec2 u, vec2 dx, vec2 dy) { vec4 t = TEXG(tE, u, dx, dy); return mix(vec3(1.0), t.xyz / max(t.w, 0.01), t.w); }
// Leaf blade in uv 0..1, midrib along v. x: vein, y: blade tone
vec2 leafVeins(vec2 u) { float x = abs(u.x - 0.5) * 2.0; float mid = 1.0 - ss(0.015, 0.05, x); float s = fract(u.y * 9.0 - x * 2.6); float side = (1.0 - ss(0.03, 0.12, abs(s - 0.5))) * (1.0 - x) * 0.7; vec2 c = vor1(u * vec2(34.0, 40.0), vec2(64.0), 3.0, 1.0); return vec2(max(mid, side), c.y * 0.35 + 0.65); }
`;
const pixel = () => positionWorld.dFdx().length().max(positionWorld.dFdy().length());
const cellUv = ctx => ctx.out.uv.div(ctx.g[1].xy);
const tilted = (ctx, t) => { const T = ctx.tangentWorld, N = ctx.out.normalWorld, B = N.cross(T); return ctx.toView(N.add(T.mul(t.x)).add(B.mul(t.y))).normalize(); };

export const EXTRAS = {
  // Two depths of aluminium flake under tinted lacquer. gv13: flake size, tilt, colour spread
  flake: {
    id: 'flake',
    build(ctx) {
      ctx.lib.add(V); const f = ctx.lib.fn('flakes', ctx.webgl), { g, nodes } = ctx, p = cellUv(ctx), px = pixel().toVar(), a = f(p, px, g[13].x, g[13].y).toVar(), b = f(p.mul(1.37).add(.37), px.mul(1.37), g[13].x, g[13].y).toVar();
      const pick = a.z.greaterThan(b.z).select(a, b).toVar(), k = pick.w, base = nodes.colorNode.rgb;
      nodes.colorNode = base.mul(mix(float(1), pick.z.mul(1.5).add(.28), k)).mul(mix(vec3(1), vec3(pick.z, a.x.mul(2).add(.5), b.y.mul(2).add(.5)).mul(.6).add(.7), k.mul(g[13].z)));
      nodes.normalNode = tilted(ctx, pick.xy); nodes.roughnessNode = mix(g[12].w.add(.16), g[12].w.mul(.8), k); nodes.metalnessNode = g[2].z.mul(ctx.out.wet.mul(.3).oneMinus());
    },
    fill(m, p) { m.gv13.set(p.flake ?? .0011, p.flakeTilt ?? .30, p.flakeSpread ?? .35, 0); m.gv2.z = p.metal; },
  },
  // Three-colour sunburst. Distance to the edge comes from an `edge` vertex attribute (1 at the rim) or the bounding box of the mesh
  burst: {
    id: 'burst',
    build(ctx) {
      const { g, nodes } = ctx, half = uniform(new Vector3(1, 1, 1)).onObjectUpdate(({ object }, self) => { const G = object.geometry; if (!G.boundingBox) G.computeBoundingBox(); G.boundingBox.getSize(self.value).multiplyScalar(.5); return self.value; }), mid = uniform(new Vector3()).onObjectUpdate(({ object }, self) => { const G = object.geometry; if (!G.boundingBox) G.computeBoundingBox(); return G.boundingBox.getCenter(self.value); });
      const rim = Fn((_, b) => {
        if (b.geometry?.hasAttribute('edge')) return varying(attribute('edge', 'float'));
        const q = varying(positionGeometry).sub(mid).div(half.max(1e-4)).abs(), thin = half.x.lessThan(half.y).and(half.x.lessThan(half.z)).select(vec3(0, 1, 1), half.y.lessThan(half.z).select(vec3(1, 0, 1), vec3(1, 1, 0))), a = q.mul(thin).toVar();
        return a.mul(a).mul(a).x.add(a.y.pow(3)).add(a.z.pow(3)).max(1e-5).pow(1 / 3);
      })().toVar();
      const d = rim.add(ctx.out.height.sub(.5).mul(.05)); const col = mix(mix(g[13].rgb, g[14].rgb, smoothstep(.34, .74, d)), g[15].rgb, smoothstep(.68, .97, d));
      nodes.colorNode = nodes.colorNode.rgb.mul(col);
    },
    fill(m, p, o) { const b = o.burst || p.burst; m.gv13.set(...linear(b[0]), 0); m.gv14.set(...linear(b[1]), 0); m.gv15.set(...linear(b[2]), 0); },
  },
  // Snow: a few crystals per pixel face the light
  sparkle: {
    id: 'sparkle',
    build(ctx) {
      const f = ctx.lib.fn('flakes', ctx.webgl), { nodes } = ctx, a = f(cellUv(ctx), pixel(), float(.0032), float(1.1)).toVar(), on = a.z.greaterThan(.86).select(a.w, 0).toVar();
      nodes.normalNode = tilted(ctx, a.xy.mul(on)); nodes.roughnessNode = mix(nodes.roughnessNode, float(.16), on);
    },
  },
  // Printed cloth or board: artwork multiplies the surface. gv13: metres per artwork and offset. (three gives a nearest/nearest texture no sampler, hence the filter)
  print: {
    id: 'print',
    build(ctx) { ctx.lib.add(V); const f = ctx.lib.fn('artTex', ctx.webgl), u = uv().mul(ctx.g[11].xy).sub(ctx.g[13].zw).div(ctx.g[13].xy), t = u.toVar(); ctx.nodes.colorNode = ctx.nodes.colorNode.rgb.mul(f(materialReference('texE', 'texture'), t, t.dFdx(), t.dFdy())); },
    fill(m, p, o, lib) { const s = o.artSize || [1, 1], at = o.artOffset || [0, 0]; m.gv13.set(s[0], s[1], at[0], at[1]); m.texE = o.art?.isTexture ? o.art : o.art ? lib.art(o.art) : lib.white; if (m.texE.minFilter === NearestFilter && m.texE.magFilter === NearestFilter) m.texE.minFilter = LinearFilter; if (o.artAverage) m.color.multiply(m.color.clone().setRGB(...linear(o.artAverage))); },
  },
  // Paint, paper and stains lying on a world-projected wall: evaluates the wall itself, so mortar joints and relief run through the mark. Used by decals.batch({ on })
  paint: {
    id: 'paint',
    build(ctx) {
      const { nodes, out } = ctx, { cov, hgt, look, color } = decalNodes(k => materialReference(k, 'texture')), g = out.height, flat = step(look.y, .1), k = cov.a.mul(look.z).mul(mix(smoothstep(.10, .46, g.add(cov.a.mul(.18))).mul(.5).add(.5), float(1), flat)).toVar(), hard = mix(k, smoothstep(.3, .7, k), flat).toVar(), wet = out.wet;
      nodes.maskNode = cov.a.mul(look.z).greaterThan(.012); nodes.colorNode = mix(nodes.colorNode.rgb, color.mul(mix(g.mul(.35).add(.72), float(1), flat)).mul(wet.mul(-.3).add(1)), hard); nodes.roughnessNode = mix(nodes.roughnessNode, mix(hgt.x, float(.15), wet.mul(.6)), hard.mul(.85)); nodes.metalnessNode = nodes.metalnessNode.mul(hard.oneMinus());
      nodes.normalNode = mix(nodes.normalNode, decalNormal(hgt, look), hard.mul(mix(float(.25), float(.62), flat))).normalize(); nodes.aoNode = mix(nodes.aoNode, float(1), hard.mul(flat).mul(.7));
    },
  },
  leaf: {
    id: 'leaf',
    build(ctx) { ctx.lib.add(V); const v = ctx.lib.fn('leafVeins', ctx.webgl)(uv()).toVar(), n = ctx.nodes; n.colorNode = n.colorNode.rgb.mul(v.y).mul(mix(vec3(1), vec3(1.5, 1.45, 1.1), v.x)); n.roughnessNode = n.roughnessNode.sub(.08); },
  },
};
