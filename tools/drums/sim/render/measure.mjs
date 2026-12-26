// Measures the Rocketbox characters (test/out/drums/sim/assets/people/*) into people.json: limb lengths in metres for drumsim.Player(body=...). node tools/drums/sim/render/measure.mjs
import fs from 'node:fs';
globalThis.window = globalThis; globalThis.document = { createElementNS: () => ({ style: {}, addEventListener() { }, removeEventListener() { } }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js'), THREE = await import('three');
const dir = 'test/out/drums/sim/assets/people/', out = {}; console.warn = () => { };
for (const n of fs.readdirSync(dir).sort()) {
  if (!fs.existsSync(dir + n + '/ok.json')) continue;
  const b = fs.readFileSync(dir + n + '/model.fbx'), g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); g.updateMatrixWorld(true);
  const p = {}, V = THREE.Vector3; let mesh; g.traverse(o => { if (o.isBone) p[o.name.replace('Bip01_', '')] = new V().setFromMatrixPosition(o.matrixWorld); if (o.isSkinnedMesh) mesh = o; });
  if (!p.L_UpperArm || !p.L_Finger1 || !mesh) { console.log(n, 'odd skeleton', Object.keys(p).length); continue; }
  const pos = mesh.geometry.attributes.position, v = new V(); let top = 0, nose = new V(0, 0, -1e9), lowest = 1e9, f0 = 1e9, f1 = -1e9; const hd = p.Head;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix); if (v.y > top) top = v.y; if (v.y < lowest) lowest = v.y; if (Math.abs(v.x) < 1.2 && v.y > hd.y + 2 && v.y < hd.y + 11 && v.z > nose.z) nose.copy(v); if (v.y < 9 && v.x > 3) { f0 = Math.min(f0, v.z); f1 = Math.max(f1, v.z); } }
  const d = (a, b) => p[a].distanceTo(p[b]) / 100, sh = p.L_UpperArm.clone().add(p.R_UpperArm).multiplyScalar(.5), hip = p.L_Thigh.clone().add(p.R_Thigh).multiplyScalar(.5), kz = p.L_Toe0.clone().sub(p.L_Foot); kz.y = 0;
  out[n] = { H: top / 100, sw: d('L_UpperArm', 'R_UpperArm'), hip: d('L_Thigh', 'R_Thigh') / 2, torso: sh.distanceTo(hip) / 100, upper: d('L_UpperArm', 'L_Forearm'), fore: d('L_Forearm', 'L_Hand'), hand: d('L_Hand', 'L_Finger1'), thigh: d('L_Thigh', 'L_Calf'), shank: d('L_Calf', 'L_Foot'), ankle: (p.L_Foot.y - lowest) / 100, foot: kz.length() / 42, neck: (p.Neck.y - sh.y) / 100, noseup: (nose.y - p.Neck.y) / 100, nosefwd: (nose.z - p.Neck.z) / 100, female: /Female/.test(n) };
  console.log(n.padEnd(20), Object.entries(out[n]).map(([k, x]) => k + ' ' + (+x).toFixed(3)).join('  '), 'shoe', ((f1 - f0) / 100).toFixed(2), 'tris', pos.count / 3 | 0, Object.keys(p).length);
}
fs.writeFileSync(dir + 'people.json', JSON.stringify(out));
