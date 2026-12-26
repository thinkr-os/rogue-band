// Reads the Rocketbox motion capture (test/out/drums/sim/assets/moves/*.fbx, real people) into moves.bin/moves.json: 17 joints at 60 per second, metres, player's frame, for drumsim/mocap.py. node tools/drums/sim/render/moves.mjs
import fs from 'node:fs';
globalThis.window = globalThis; globalThis.document = { createElementNS: () => ({ style: {}, addEventListener() { }, removeEventListener() { } }) }; console.warn = () => { };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js'), THREE = await import('three'), V = THREE.Vector3;
const dir = 'test/out/drums/sim/assets/moves/', BONES = ['L_UpperArm', 'R_UpperArm', 'L_Forearm', 'R_Forearm', 'L_Hand', 'R_Hand', 'L_Finger1', 'R_Finger1', 'L_Finger3', 'R_Finger3', 'L_Thigh', 'R_Thigh', 'L_Calf', 'R_Calf', 'L_Foot', 'R_Foot', 'L_Toe0', 'R_Toe0', 'Neck', 'Head'], out = [], meta = [];
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.fbx')).sort()) {
  const b = fs.readFileSync(dir + f), g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''), a = g.animations[0]; const p = {}; g.traverse(o => { const n = o.name.replace(/^Bip01[_ ]?/, ''); if (!p[n]) p[n] = o; });
  const miss = BONES.filter(n => !p[n]); if (!a || miss.length) { console.log(f, 'skipped', a ? miss.join(' ') : 'no animation'); continue; }
  const m = new THREE.AnimationMixer(g); m.clipAction(a).play(); const n = Math.floor(a.duration * 60), D = new Float32Array(n * (BONES.length + 1) * 3), v = new V(), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) { m.setTime(i / 60); g.updateMatrixWorld(true); BONES.forEach((k, j) => { v.setFromMatrixPosition(p[k].matrixWorld); D.set([v.x / 100, v.y / 100, v.z / 100], (i * (BONES.length + 1) + j) * 3); }); p.Head.getWorldQuaternion(q); const e = new V(1, 0, 0).applyQuaternion(q), h = new V(0, 1, 0).applyQuaternion(q); const j = (i * (BONES.length + 1) + BONES.length) * 3; D[j] = h.x; D[j + 1] = h.y; D[j + 2] = h.z; if (i === 0) meta.push({ name: f.slice(0, -4), n, headX: e.toArray(), headY: h.toArray() }); }
  out.push(Buffer.from(D.buffer)); console.log(f, n, 'frames', a.duration.toFixed(1), 's hip', D[30].toFixed(2), D[31].toFixed(2), D[32].toFixed(2), 'head', D[57].toFixed(2), D[58].toFixed(2), D[59].toFixed(2));
}
fs.writeFileSync(dir + 'moves.bin', Buffer.concat(out)); fs.writeFileSync(dir + 'moves.json', JSON.stringify({ bones: BONES, fps: 60, clips: meta }));
