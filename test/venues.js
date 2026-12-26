// Venue test page. ?v=foundry&dress=<id>&shot=<shot id>&u=.5&t=30 (frozen) &sim=6 &mode=play|menu|encore|fail|intro|outro &star &crowd=0 &hud &free &tier &rf (reduce flashing)
// Without t it plays live. window.V = venue. window.T = {go(t), pin(id,u), next()}
import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView, velocity, metalness, roughness, vec2, vec4, diffuseColor, packNormalToRGB, unpackRGBToNormal, sample, uniform } from 'three/tsl';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { harness } from './lib/harness.js';

import { stage, hud } from './venues-stage.js';

harness(async (h) => {
  const { q, scene, renderer, camera } = h; camera.near = .05; camera.far = 2500; renderer.shadowMap.type = THREE.PCFShadowMap; const frame = await stage(h, null); h.onFrame((_, dt) => frame(dt));
  // pipeline: same G-buffer idea as the harness, but transparent effects leave the attachments alone
  const M = mrt({ output, normal: packNormalToRGB(normalView), diffuseColor, velocity, metalrough: vec2(metalness, roughness) }), add = new THREE.BlendMode(THREE.CustomBlending); add.blendSrc = THREE.ZeroFactor; add.blendDst = THREE.OneFactor;
  const sp = pass(scene, camera); sp.setMRT(M); for (const k of ['normal', 'diffuseColor', 'metalrough']) sp.getTexture(k).type = THREE.UnsignedByteType; sp.getTexture('velocity').format = THREE.RGFormat; sp.getTexture('metalrough').format = THREE.RGFormat;
  scene.traverse(o => { const m = o.material; if (m?.transparent && m.mrtNode) for (const k of ['normal', 'diffuseColor', 'velocity', 'metalrough']) m.mrtNode.setBlendMode?.(k, add); });
  const col = sp.getTextureNode('output'), dep = sp.getTextureNode('depth'), nt = sp.getTextureNode('normal'), dif = sp.getTextureNode('diffuseColor'), mr = sp.getTextureNode('metalrough'), nrm = sample(uv => unpackRGBToNormal(nt.sample(uv))); let o = col;
  if (q.get('gi') === 'ssgi') { const g = ssgi(col, dep, nrm, camera); g.sliceCount.value = 1; g.stepCount.value = 8; g.giIntensity.value = 2; o = vec4(col.rgb.mul(g.getAONode().r).add(dif.rgb.mul(g.getGINode().rgb)), 1); const s = ssr(col, dep, nrm, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: true, camera }); o = vec4(o.rgb.add(s.rgb.mul(.5)), 1); }
  o = traa(o, dep, sp.getTextureNode('velocity'), camera); const flash = uniform(0); o = o.add(bloom(o, .28, .55, .9)); o = vec4(o.rgb.mul(flash.mul(2).add(1)), 1); const pp = new THREE.RenderPipeline(renderer); pp.outputNode = o;
  h.render = () => { flash.value = V.lightShow.flashOut || 0; pp.render(); if (window.H.frames % 30 === 1) window.H.info = { draws: renderer.info.render.drawCalls, tris: renderer.info.render.triangles }; };
  if (q.has('hud')) hud();
}, { raw: true, lights: false });

