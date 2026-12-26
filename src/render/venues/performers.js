const CHEST = 3; // joint index in the shared skeleton (characters/build/rig.js); every joint binds unrotated, so a rest point can be pushed through it
const ROLES = ['lead', 'bass', 'singer', 'drums'];
/**
 * Where the band really is. Finds createBand()'s group inside the venue (nobody has to introduce them), matches each figure to the mark
 * it was placed on and reads the chest out of its skeleton. at(role, out) returns null while that performer cannot be found.
 */
export class Performers {
  constructor(group, anchors) { this.group = group; this.anchors = anchors; this.figs = null; this.wait = 0; }
  #find() {
    const band = this.group.children.find(c => c.name === 'band'); if (!band) return; const figs = {};
    for (const role of ROLES) { const a = this.anchors[role].position; let best = .6; for (const g of band.children) { if (!g.isGroup) continue; const mesh = g.children.find(c => c.isSkinnedMesh && c.skeleton?.boneMatrices?.length > CHEST * 16 + 15), d = Math.hypot(g.position.x - a.x, g.position.z - a.z); if (mesh && d < best) { best = d; figs[role] = { g, m: mesh.skeleton.next || mesh.skeleton.boneMatrices }; } } }
    if (figs.lead) { this.figs = figs; this.band = band; }
  }
  at(role, out) {
    if (this.figs && this.band.parent !== this.group) this.figs = null; if (!this.figs) { if (this.wait-- > 0) return null; this.wait = 20; this.#find(); } const f = this.figs?.[role]; if (!f) return null;
    const m = f.m, o = CHEST * 16, y = 1.42; out.set(m[o + 4] * y + m[o + 12], m[o + 5] * y + m[o + 13], m[o + 6] * y + m[o + 14]); if (!(Math.abs(out.x) + Math.abs(out.y) + Math.abs(out.z) < 60)) return null; // NaN fails this too
    f.g.updateWorldMatrix(true, false); return out.applyMatrix4(f.g.matrixWorld);
  }
}
