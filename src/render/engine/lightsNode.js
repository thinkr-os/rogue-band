import { Lighting, LightsNode, NodeUtils } from 'three/webgpu';
import { LightRig } from './rig.js';
/** Routes the venue scene's lights through the rig. Area lights, projectors and secondary directionals keep three's own nodes. */
class StageLightsNode extends LightsNode {
  static get type() { return 'StageLightsNode'; }
  constructor(rig) { super(); this.rig = rig; this.builtin = []; }
  customCacheKey() { return NodeUtils.hash(this.rig.version, super.customCacheKey()); }
  setLights(lights) {
    const b = this.builtin; b.length = 0;
    for (const l of lights) if (!LightRig.managed(l) && !l.isAmbientLight && !l.isHemisphereLight && !l.isDirectionalLight) b.push(l);
    return super.setLights(lights);
  }
  getBuiltinLights() { return this.builtin; }
  get hasLights() { return true; }
  setupLights(builder, lightNodes) {
    const r = builder.context.reflectedLight; r.directDiffuse.toStack(); r.directSpecular.toStack(); builder.context.irradiance.toStack();
    super.setupLights(builder, lightNodes); this.rig.shade(builder, this);
  }
}
export class StageLighting extends Lighting {
  constructor(rig, isVenue) { super(); this.rig = rig; this.isVenue = isVenue; this.node = new StageLightsNode(rig); }
  getNode(scene) { return this.isVenue(scene) ? this.node : super.getNode(scene); }
}
