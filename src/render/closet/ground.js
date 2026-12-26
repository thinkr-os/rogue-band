// What stands behind and under whoever tries something on: a dark printed poster with a pale moon behind the figure, and a round of floor that takes the shadow.
import * as THREE from 'three/webgpu';
import { Fn, uniform, screenCoordinate, vec2, vec3, vec4, float, positionGeometry, smoothstep, mix, sin, cos, atan, fract, abs, uv, length, max, floor, time } from 'three/tsl';
const INK = vec3(.0062, .0054, .0068), PAPER = vec3(.205, .168, .128), BLOOD = vec3(.060, .0075, .0062);
/** Everything on screen is placed in pixels of the canvas: `at` middle of the figure's rectangle, `size` half its height. */
export function createGround() {
  const at = uniform(new THREE.Vector2(800, 400)), size = uniform(400), coming = uniform(0), feet = uniform(new THREE.Vector2(800, 700)), u = { at, size, coming, feet };
  const back = new THREE.NodeMaterial(); back.name = 'closet ground'; back.depthTest = back.depthWrite = false; back.fog = back.lights = false; back.vertexNode = vec4(positionGeometry.xy.mul(2), 0, 1);
  back.fragmentNode = Fn(() => {
    const p = screenCoordinate.xy.sub(at).div(size).toVar(), d = length(p.sub(vec2(0, -.08))).toVar(), a = atan(p.y.add(.08), p.x);
    const cell = 1 / 58, q = vec2(p.x.add(p.y), p.y.sub(p.x)).mul(.7071).div(cell), dot = length(fract(q).sub(.5)); // the dots a cheap press makes of a grey, at 45 degrees
    const print = (v) => smoothstep(.07, -.07, dot.sub(v.clamp(0, 1).sqrt().mul(.62)));
    const ray = smoothstep(-.10, .10, sin(a.mul(16).add(.4))).mul(smoothstep(2.9, .7, d)).mul(.62), moon = smoothstep(.845, .835, d), rim = smoothstep(.018, .0, abs(d.sub(.875)));
    const c = mix(INK, BLOOD, print(ray).mul(.75)).toVar(); c.assign(mix(c, PAPER.mul(mix(float(1), float(.42), smoothstep(.1, .84, d))), moon)); c.assign(mix(c, PAPER.mul(.16), print(smoothstep(.25, 1.25, d.add(p.y.mul(.25))).mul(.85)).mul(moon))); c.assign(mix(c, PAPER.mul(.55), rim.mul(.8)));
    c.assign(mix(c, INK, smoothstep(-.1, 1.0, p.y).mul(.55))); return vec4(c.mul(smoothstep(3.4, .9, length(p.mul(vec2(.8, 1))))), 1); // calmer towards the edges, where the words are
  })();
  const g = new THREE.PlaneGeometry(1, 1), sky = new THREE.Mesh(g, back); sky.frustumCulled = false; sky.renderOrder = -10; sky.name = 'closet ground';
  const fm = new THREE.MeshLambertNodeMaterial({ transparent: true, depthWrite: false }); fm.name = 'closet floor'; const r = length(uv().sub(.5)).mul(2); fm.colorNode = vec3(.017, .0135, .012); /* no shine: it would outshine the boots */ fm.opacityNode = smoothstep(1, .86, r).mul(.96);
  const floorMesh = new THREE.Mesh(new THREE.CircleGeometry(1.05, 64), fm); floorMesh.rotation.x = -Math.PI / 2; floorMesh.receiveShadow = true; floorMesh.renderOrder = -5; floorMesh.name = 'closet floor';
  // Three printed dots that swell one after the other while the needle is still going.
  const sm = new THREE.NodeMaterial(); sm.name = 'closet sign'; sm.transparent = true; sm.depthTest = sm.depthWrite = false; sm.fog = sm.lights = false; sm.vertexNode = vec4(positionGeometry.xy.mul(2), 0, 1);
  sm.fragmentNode = Fn(() => { const s = size.mul(.030), p = screenCoordinate.xy.sub(feet).div(s).toVar(), i = floor(p.x.add(1.5)).clamp(0, 2), q = vec2(p.x.sub(i.sub(1)), p.y), k = sin(time.mul(5.2).sub(i.mul(.9))).mul(.5).add(.5); const on = smoothstep(.03, -.03, length(q).sub(k.mul(.19).add(.10))); return vec4(vec3(.62, .40, .13), on.mul(coming)); })();
  const sign = new THREE.Mesh(g, sm); sign.frustumCulled = false; sign.renderOrder = 50; sign.name = 'closet sign'; sign.visible = false;
  // Below the hole there are words: whoever is seen close up goes into the dark there.
  const vm = new THREE.NodeMaterial(); vm.name = 'closet veil'; vm.transparent = true; vm.depthTest = vm.depthWrite = false; vm.fog = vm.lights = false; vm.vertexNode = vec4(positionGeometry.xy.mul(2), 0, 1); vm.fragmentNode = vec4(INK.mul(.45), smoothstep(.03, .30, screenCoordinate.y.sub(feet.y).div(size)).mul(.97));
  const veil = new THREE.Mesh(g, vm); veil.frustumCulled = false; veil.renderOrder = 40; veil.name = 'closet veil';
  return { u, meshes: [sky, floorMesh, veil, sign], floor: floorMesh, sign, dispose() { g.dispose(); floorMesh.geometry.dispose(); back.dispose(); fm.dispose(); vm.dispose(); sm.dispose(); } };
}
