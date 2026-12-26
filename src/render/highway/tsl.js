import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, cos, dot, exp, float, floor, fract, max, min, mix, normalize, pow, reflect, saturate, sin, smoothstep, step, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { S } from './state.js';

/** 1 below a, 0 above b (WGSL rejects a reversed smoothstep). */
export const fall = (a, b, x) => smoothstep(a, b, x).oneMinus();

/**
 * Shared shader vocabulary for one board.
 * Geometry is authored in board space: x across, y up, z towards the player, so distance ahead is d = -z.
 */
export function createShade(state, noiseTex) {
  const at = (s) => state.at(s), pick = (s, i) => state.pick(s, i);
  const inst = (i) => attribute('i' + i, 'vec4');
  const aux = attribute('aux', 'vec4');

  /** Horizon curve, slam wave, buck, quake and whammy wobble. Notes, strings, board and rails all ride the same surface. */
  const warp = (p) => {
    const w = at(S.WARP), k = at(S.SHAKE), wave = at(S.WAVE), d = p.z.negate();
    const t = max(d, 0).div(w.y), e = d.sub(wave.x).div(wave.z);
    const jelly = k.w.mul(smoothstep(0, 5, d));
    const y = p.y.sub(w.x.mul(t).mul(t)).add(w.z.mul(d)).add(w.w).add(wave.y.mul(exp(e.mul(e).negate()))).add(k.y).add(k.z.mul(p.x)).add(jelly.mul(.35).mul(sin(d.mul(.9).add(wave.w.mul(1.3)))));
    const x = p.x.add(k.x).add(jelly.mul(sin(d.mul(.7).sub(wave.w))));
    return vec3(x, y, p.z);
  };
  const project = (q) => { const P = at(S.PROJ), C = at(S.CAM), Z = C.y.sub(q.z); return vec4(P.x.mul(q.x).add(P.z.mul(Z)), P.y.mul(q.y.sub(C.x)).add(P.w.mul(Z)), C.z.mul(Z).add(C.w), Z); };
  const place = (p) => project(warp(p));
  /** Camera-facing quad around a board-space centre. offset in board units. */
  const billboard = (centre, off) => { const q = warp(centre).toVar(); return project(vec3(q.x.add(off.x), q.y.add(off.y), q.z)); };
  const eye = () => vec3(0, at(S.CAM).x, at(S.CAM).y);

  /** Far fade 1..0. Boards that float free of the screen's bottom edge (the rival's) also dissolve at the near end. */
  const fade = (d) => fall(at(S.LOOK).z, at(S.WARP).y, d).mul(mix(1, smoothstep(-2.0, -.95, d), at(S.GEMK).y));
  const noise = (uv) => texture(noiseTex, uv);

  /** A hand-placed studio: overhead bone softbox, a low strip that slides along flat tops as notes approach, and the two stage lights. */
  const studio = (R, rough) => {
    const A = at(S.ENVA), B = at(S.ENVB), r = float(rough), y = R.y, fwd = R.z.negate();
    const base = mix(vec3(.012, .011, .013), vec3(.17, .16, .155), smoothstep(-.25, 1, y));
    const soft = smoothstep(float(.86).sub(r.mul(.7)), float(.93).add(r.mul(.1)), y).mul(float(2.5).sub(r.mul(1.5)));
    const s = y.sub(.40).div(r.mul(.42).add(.055)), strip = exp(s.mul(s).negate()).mul(smoothstep(-.1, .5, fwd)).mul(float(1.55).sub(r.mul(.75)));
    const lo = float(.80).sub(r.mul(.6)), hi = float(.95).add(r.mul(.1));
    const left = smoothstep(lo, hi, R.x.negate().add(y.mul(.25))), right = smoothstep(lo, hi, R.x.add(y.mul(.25)));
    const glow = fall(0, .35, abs(y.sub(.1))).mul(smoothstep(0, .9, fwd)).mul(.35);
    return base.add(vec3(1, .95, .86).mul(soft.add(strip))).add(A.xyz.mul(A.w).mul(left.mul(2.2).add(glow.mul(saturate(R.x.negate().mul(.7).add(.5)))))).add(B.xyz.mul(B.w).mul(right.mul(2.2).add(glow.mul(saturate(R.x.mul(.7).add(.5))))));
  };
  const fresnel = (NV, f0 = .04) => float(f0).add(float(1 - f0).mul(pow(saturate(float(1).sub(NV)), 5)));

  /** Cheap procedural flame colour: t = heat 0..1 */
  const fire = (t) => vec3(1.9, .62, .10).mul(smoothstep(.05, .6, t)).add(vec3(1.1, 1.2, .55).mul(smoothstep(.45, .95, t))).add(vec3(.35, .02, 0).mul(smoothstep(0, .2, t)));

  return { state, at, pick, inst, aux, warp, project, place, billboard, eye, fade, noise, studio, fresnel, fire, S };
}

/** Bare NodeMaterial writing premultiplied-ready output. blend: 'solid' | 'alpha' | 'add' | 'premul' */
export function makeMaterial(name, { vertex, fragment, blend = 'alpha', depthWrite = blend === 'solid', depthTest = true, side = THREE.FrontSide, offset = 0 }) {
  const m = new THREE.NodeMaterial(); m.name = 'hw:' + name; m.lights = false; m.fog = false; m.toneMapped = false; m.transparent = true; m.side = side; m.forceSinglePass = true;
  m.depthWrite = depthWrite; m.depthTest = depthTest; m.vertexNode = vertex; m.fragmentNode = fragment;
  if (offset) { m.polygonOffset = true; m.polygonOffsetFactor = offset; m.polygonOffsetUnits = offset * 4; }
  if (blend === 'add') { // light only: leaves the overlay's alpha alone so glows add over the venue instead of darkening it
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
  } else if (blend === 'premul') { // rgb is added, a occludes
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  } else m.blending = THREE.NormalBlending;
  return m;
}
export const v = (node, name) => varying(node, name);
export { abs, attribute, clamp, cos, dot, exp, float, floor, fract, max, min, mix, normalize, pow, reflect, saturate, sin, smoothstep, step, texture, varying, vec2, vec3, vec4 };
