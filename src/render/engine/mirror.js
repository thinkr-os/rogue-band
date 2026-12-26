import * as THREE from 'three/webgpu';
import { texture, uniform, renderGroup, positionWorld, vec2, vec4, float } from 'three/tsl';
import { target } from './common.js';
/**
 * Planar reflections for water, polished floors and mirrors. The scene is drawn once more from below the plane at reduced size.
 *   const m = engine.mirrors.add({ point: [0, 0, 0], normal: [0, 1, 0], size: .5 });
 *   material.emissiveNode = m.sample(distortion).mul(fresnel);  material.userData.noReflections = true;
 */
const _p = new THREE.Plane(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Vector4(), _c = new THREE.Vector4();
export class Mirrors {
  constructor(engine) { this.engine = engine; this.list = []; }
  add({ point = [0, 0, 0], normal = [0, 1, 0], size = .5, hide = [], every = 1 } = {}) {
    const e = this.engine, m = { point: new THREE.Vector3(...point), normal: new THREE.Vector3(...normal).normalize(), size, hide, every, venue: null, visible: true, tick: 0, cam: new THREE.PerspectiveCamera(), matrix: uniform(new THREE.Matrix4()).setGroup(renderGroup) }; m.cam.matrixAutoUpdate = false; m.target = target('mirror', Math.max(8, e.W * size | 0), Math.max(8, e.H * size | 0), { depth: true }); m.target.texture.generateMipmaps = true; m.target.texture.minFilter = THREE.LinearMipmapLinearFilter; m.node = texture(m.target.texture);
    /** Reflected radiance at this fragment. offset: uv ripple (vec2 node), blur: mip level. */
    m.sample = (offset = vec2(0), blur = float(0)) => { const c = m.matrix.mul(vec4(positionWorld, 1)); return m.node.sample(c.xy.div(c.w).add(offset).clamp(.001, .999)).level(blur).rgb; };
    m.remove = () => { m.target.dispose(); this.list = this.list.filter(x => x !== m); }; this.list.push(m); return m;
  }
  /** all: draw every mirror whatever its turn and side, so its pipelines exist. */
  render(all = false) {
    const e = this.engine, r = e.renderer, s = e.scene, C = e.camera; for (const m of this.list) {
      if (!all && (!m.visible || m.tick++ % m.every)) continue; _p.setFromNormalAndCoplanarPoint(m.normal, m.point); _v.setFromMatrixPosition(C.matrixWorld); if (!all && _p.distanceToPoint(_v) <= 0) continue;
      const w = Math.max(8, e.W * m.size | 0), h = Math.max(8, e.H * m.size | 0); if (m.target.width !== w || m.target.height !== h) m.target.setSize(w, h);
      // mirror the camera pose, keep right-handedness by reflecting the up vector instead of the winding
      const cam = m.cam, pos = _v.addScaledVector(m.normal, -2 * _p.distanceToPoint(_v)); C.getWorldDirection(_t).reflect(m.normal); cam.position.copy(pos); cam.up.set(0, 1, 0).applyQuaternion(C.quaternion).reflect(m.normal); cam.lookAt(_t.add(pos)); cam.updateMatrix(); cam.updateMatrixWorld(true); cam.near = C.near; cam.far = C.far; cam.projectionMatrix.copy(C.projectionMatrix); cam.coordinateSystem = C.coordinateSystem;
      m.matrix.value.set(.5, 0, 0, .5, 0, -.5, 0, .5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // oblique near plane so nothing under the surface shows up
      _p.applyMatrix4(cam.matrixWorldInverse); _c.set(_p.normal.x, _p.normal.y, _p.normal.z, _p.constant); const P = cam.projectionMatrix.elements, gl = r.coordinateSystem === THREE.WebGLCoordinateSystem; _q.set((Math.sign(_c.x) + P[8]) / P[0], (Math.sign(_c.y) + P[9]) / P[5], -1, 1 / cam.far); _c.multiplyScalar((gl ? 2 : 1) / _c.dot(_q)); P[2] = _c.x; P[6] = _c.y; P[10] = gl ? _c.z + 1 : _c.z; P[14] = _c.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const shown = m.hide.map(o => [o, o.visible]); for (const o of m.hide) o.visible = false; r.setMRT(null); r.setRenderTarget(m.target); r.render(s, cam); for (const [o, v] of shown) o.visible = v;
    }
  }
  clear() { for (const m of [...this.list]) m.remove(); }
  dispose() { this.clear(); }
}
