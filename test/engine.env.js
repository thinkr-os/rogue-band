// Stand-in for the atmosphere module: a gradient sky as a dome colour and as a roughness-aware scene.environmentNode.
import * as THREE from 'three/webgpu';
import { Fn, vec3, float, mix, smoothstep, dot, pow, nodeObject } from 'three/tsl';
const SUN = new THREE.Vector3(26, 15, 6).normalize();
export const sky = Fn(([d]) => { const u = d.y, c = mix(vec3(.55, .62, .75), vec3(.12, .25, .6), smoothstep(0, .7, u)).toVar(); c.assign(mix(vec3(.12, .11, .1), c, smoothstep(-.06, .02, u))); return c.add(vec3(1.4, .8, .4).mul(pow(dot(d, vec3(SUN.x, SUN.y, SUN.z)).max(0), 24))); });
class StubEnv extends THREE.TempNode {
  static get type() { return 'StubEnv'; }
  constructor() { super('vec3'); this.updateBeforeType = 'none'; }
  setup(builder) { const { getUV, getTextureLevel } = builder.context; const dir = getUV ? getUV(this) : vec3(0, 1, 0), r = getTextureLevel ? getTextureLevel(this) : float(1); return mix(sky(dir), mix(vec3(.12, .11, .1), vec3(.35, .45, .7), dir.y.mul(.5).add(.5)), smoothstep(.2, .9, r)); }
}
export const makeEnv = () => nodeObject(new StubEnv());
