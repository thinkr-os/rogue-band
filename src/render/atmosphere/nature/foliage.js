// Light through leaves. A standard surface in front, and behind it the warm green glow of a leaf held against the sun.
import * as THREE from 'three/webgpu';
import { cameraViewMatrix, diffuseColor, dot, float, frontFacing, max, normalView, positionViewDirection, pow, select, vec3 } from 'three/tsl';

class FoliageLight extends THREE.PhysicalLightingModel {
  constructor(through, wrap) { super(); this.through = through; this.wrap = wrap; }
  direct({ lightDirection, lightColor, reflectedLight }, builder) {
    const nl = dot(normalView, lightDirection).toVar(), w = this.wrap, soft = max(nl.add(w).div((1 + w) * (1 + w)), 0).sub(max(nl, 0)).max(0);
    // light entering the far side: a diffuse part, and a lobe that flares when you look toward the lamp
    const back = max(nl.negate(), 0).mul(.55).add(.12), flare = pow(max(dot(positionViewDirection.negate(), lightDirection), 0), 5).mul(1.5);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb.mul(soft).add(this.through.mul(back.add(flare)))).div(Math.PI));
    super.direct({ lightDirection, lightColor, reflectedLight }, builder);
  }
}

/** Two-sided leaf or blade. `through` is the colour of transmitted light. Give it a world normal; it turns toward the viewer by itself. */
export class FoliageMaterial extends THREE.MeshStandardNodeMaterial {
  static get type() { return 'FoliageMaterial'; }
  constructor({ name, color, through, normal, roughness = float(.6), ao = null, position = null, wrap = .45, flip = true } = {}) {
    super(); this.name = name || 'Foliage'; this.side = THREE.DoubleSide; this.isMeshSSSNodeMaterial = true; this.throughNode = vec3(through); this.wrap = wrap;   // the flag makes the light rig keep shadowed light for faces turned away
    this.colorNode = color; this.roughnessNode = roughness; this.metalnessNode = float(0); if (ao) this.aoNode = ao; if (position) this.positionNode = position; this.userData.noReflections = true; this.userData.noGI = true;
    if (normal) this.normalNode = (flip ? vec3(normal).mul(select(frontFacing, 1, -1)) : vec3(normal)).transformNormalByViewMatrix(cameraViewMatrix);
  }
  setupLightingModel() { return new FoliageLight(this.throughNode, this.wrap); }
}
