import { Fn, If, Loop, texture, int, float, vec2, vec4, uv, uniform, renderGroup, interleavedGradientNoise, screenCoordinate } from 'three/tsl';
import { Pass, target } from '../common.js';
/** Optional camera/object motion blur (off by default). While off it costs nothing: `node` simply points at the resolved frame. */
export class MotionBlur {
  constructor(src, W, H, resolved) {
    const { U, gbuffer: g } = src; this.W = W; this.H = H; this.shutter = uniform(.4).setGroup(renderGroup); this.node = texture(resolved.value); this.input = resolved; this.target = null;
    this.pass = new Pass('motion blur', Fn(() => {
      const p = uv().toVar(), v = g.velocityT.load(g.texel(p)).xy.mul(vec2(.5, -.5)).mul(this.shutter).toVar(), l = v.mul(U.outSize).length().toVar(), c = resolved.sample(p).level(0).toVar(), j = interleavedGradientNoise(screenCoordinate.xy).sub(.5); v.mulAssign(float(48).div(l.max(48)));
      If(l.greaterThan(1.5), () => { Loop({ start: int(0), end: int(6), type: 'int', condition: '<', name: 'i' }, ({ i }) => { c.addAssign(resolved.sample(p.add(v.mul(float(i).add(j).add(.5).div(6).sub(.5)))).level(0)); }); c.divAssign(7); });
      return vec4(c.rgb, 1);
    })());
  }
  render(r, on, current) { if (!on) { if (this.target) { this.target.dispose(); this.target = null; } this.node.value = current; return; } this.target ||= target('motion blur', this.W, this.H); this.pass.render(r, this.target); this.node.value = this.target.texture; }
  resize(W, H) { this.W = W; this.H = H; this.target?.setSize(W, H); }
  dispose() { this.target?.dispose(); this.pass.dispose(); }
}
