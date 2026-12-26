// Renders one job: a clothed person (Rocketbox character) miming drums in a real room (Poly Haven panorama), through a phone camera, into H.264.
// Everything arrives over http from render.mjs, nothing here opens a camera. See ../README.md.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { muxMp4 } from './mp4.js';
const { Vector3: V3, Matrix4: M4, Quaternion: Q4 } = THREE, W = 'http://' + location.host + '/';
const buf = async u => { const r = await fetch(W + u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); };
const FIELDS = { J: 0, handL: 51, handR: 54, rollL: 57, rollR: 58, freeL: 59, freeR: 60, footL: 61, footR: 63, Rp: 65, Rc: 69, Rh: 73, pelvis: 77, top: 80, neck: 83 }, N = 86;
const JI = { shL: 1, shR: 2, elL: 3, elR: 4, wrL: 5, wrR: 6, haL: 7, haR: 8, hiL: 9, hiR: 10, knL: 11, knR: 12, anL: 13, anR: 14, toL: 15, toR: 16 };

let R, cv; const people = new Map(), rooms = new Map();
function renderer(w, h) {
  if (!R) { cv = new OffscreenCanvas(w, h); R = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }); R.autoClear = false; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace; }
  if (cv.width !== w || cv.height !== h) R.setSize(w, h, false); return R;
}
async function tex(u, srgb, o = {}) { const t = new THREE.Texture(await createImageBitmap(new Blob([await buf(u)]), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...o })); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; }

// ---------- people
async function person(name) {
  if (people.has(name)) return people.get(name);
  if (people.size > 5) { const [k, p] = people.entries().next().value; p.mesh.geometry.dispose(); p.mats.forEach(m => { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); }); people.delete(k); }
  const dir = `people/${name}/`, info = JSON.parse(new TextDecoder().decode(await buf(dir + 'ok.json'))), g = new FBXLoader().parse(await buf(dir + 'model.fbx'), ''); g.updateMatrixWorld(true);
  let src; g.traverse(o => { if (o.isSkinnedMesh) src = o; }); const T = {}, headBlob = Object.keys(info.tex).find(f => /^head/.test(f)); await Promise.all(Object.keys(info.tex).map(async f => { T[f.replace(/\.\w+$/, '')] = await tex(dir + f, !/normal/.test(f)); }));
  const mats = [].concat(src.material).map(m => {
    const n = (m.name + ' ' + (m.map?.name || '')).toLowerCase(), k = /opac/.test(n) ? 'opacity' : /head/.test(n) ? 'head' : 'body';
    const o = new THREE.MeshStandardMaterial({ map: T[k] || T.body, roughness: k === 'head' ? .62 : .82, metalness: 0, side: k === 'opacity' ? THREE.DoubleSide : THREE.FrontSide }); if (k === 'body' && T.body_normal) o.normalMap = T.body_normal;
    if (k === 'opacity') { o.alphaTest = .35; o.alphaToCoverage = true; } o.userData.k = k; recolour(o); return o;
  });
  if (headBlob) {   // the colour of this face tells skin from cloth: median chroma of the brighter part of the head texture's middle
    const bm = await createImageBitmap(new Blob([await buf(dir + headBlob)]), { resizeWidth: 128, resizeHeight: 128 }), c = new OffscreenCanvas(128, 128), x = c.getContext('2d'); x.drawImage(bm, 0, 0); const d = x.getImageData(32, 32, 64, 64).data, A = [];
    for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255; A.push([.299 * r + .587 * g + .114 * b, .5 - .169 * r - .331 * g + .5 * b, .5 + .5 * r - .419 * g - .081 * b]); }
    A.sort((a, b) => b[0] - a[0]); const top = A.slice(0, A.length * .5 | 0), med = k => top.map(q => q[k]).sort((a, b) => a - b)[top.length >> 1]; for (const m of mats) m.userData.u.tone.value.set(med(1), med(2));
  }
  src.geometry.computeBoundingSphere(); const mesh = new THREE.SkinnedMesh(src.geometry, Array.isArray(src.material) ? mats : mats[0]); mesh.bind(src.skeleton, src.bindMatrix); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  // rest pose: every bone's place, in metres
  const idx = {}, rest = src.skeleton.bones.map((b, i) => { idx[b.name.replace('Bip01_', '')] = i; return new V3().setFromMatrixPosition(new M4().copy(src.skeleton.boneInverses[i]).invert()); }), parent = src.skeleton.bones.map(b => src.skeleton.bones.indexOf(b.parent)); src.skeleton.update = () => { };
  const order = []; const visit = i => { order.push(i); src.skeleton.bones.forEach((b, j) => parent[j] === i && visit(j)); }; parent.forEach((p, i) => p < 0 && visit(i));
  const p = { name, mesh, mats, sk: src.skeleton, idx, rest, parent, order, U: rest.map(() => new M4()), done: new Uint8Array(rest.length) }; people.set(name, p); return p;
}
/** Clothes get another colour, skin another tone: in the shader, told apart by the hue of the texture. */
function recolour(m) {
  const u = m.userData.u = { hue: { value: 0 }, sat: { value: 1 }, gain: { value: 1 }, skin: { value: new V3(1, 1, 1) }, tint: { value: new V3(1, 1, 1) }, tone: { value: new THREE.Vector2(.42, .60) } };
  m.customProgramCacheKey = () => m.userData.k;      // the text of onBeforeCompile is the same for head and body: without this they share one program and faces are dyed like the clothes
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { cHue: u.hue, cSat: u.sat, cGain: u.gain, cSkin: u.skin, cTint: u.tint, cTone: u.tone });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float cHue,cSat,cGain; uniform vec3 cSkin,cTint; uniform vec2 cTone;').replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 g=sqrt(max(diffuseColor.rgb,0.)); float cb=.5-.169*g.r-.331*g.g+.5*g.b, cr=.5+.5*g.r-.419*g.g-.081*g.b, y=dot(g,vec3(.299,.587,.114));
      vec2 cd=(vec2(cb,cr)-cTone)/vec2(.030,.030); float sk=exp(-dot(cd,cd)*dot(cd,cd)*.5)*smoothstep(.02,.09,y);
      vec3 c=diffuseColor.rgb; float l=dot(c,vec3(.2126,.7152,.0722)); float a=cHue,cs=cos(a),sn=sin(a); vec3 k=vec3(.57735); vec3 h=c*cs+cross(k,c)*sn+k*dot(k,c)*(1.-cs); h=max(mix(vec3(l),h,cSat)*cGain*cTint,0.);
      ${m.userData.k === 'body' ? 'diffuseColor.rgb=mix(h,c*cSkin,sk);' : 'diffuseColor.rgb=mix(c,c*cSkin,' + (m.userData.k === 'head' ? 'sk' : '0.') + ');'} }`);
  };
}

// ---------- posing, in rest-pose world space: every bone's skin matrix is "take the vertex from its rest place, turn, put it there"
const v = () => new V3(), t0 = v(), t1 = v(), qa = new Q4(), mA = new M4(), mB = new M4(), UPV = new V3(0, 1, 0);
const basis = (x, z) => { const X = x.clone().normalize(), Z = z.clone().addScaledVector(X, -z.dot(X)).normalize(), Y = v().crossVectors(Z, X); return new M4().makeBasis(X, Y, Z); };
/** Rotation that carries the frame (x,z) at rest onto the frame (x2,z2). */
const turn = (r, x2, z2) => new M4().multiplyMatrices(basis(x2, z2), r.clone().transpose());
function setBone(p, i, pos, rot, scale, girth, axis) {   // girth: fatter across `axis`
  const m = p.U[i], r = p.rest[i]; m.copy(rot);
  if (girth !== 1) { const a = axis, g = girth, s = 1 - g; mA.set(g + s * a.x * a.x, s * a.x * a.y, s * a.x * a.z, 0, s * a.y * a.x, g + s * a.y * a.y, s * a.y * a.z, 0, s * a.z * a.x, s * a.z * a.y, g + s * a.z * a.z, 0, 0, 0, 0, 1); m.multiply(mA); }
  t0.copy(r).multiplyScalar(-scale); mB.makeScale(scale, scale, scale).setPosition(t0); m.multiply(mB); mA.makeTranslation(pos.x, pos.y, pos.z); m.premultiply(mA); p.done[i] = 1;
}
function prepare(p) {
  if (p.ready) return p.ready; const r = p.rest, i = p.idx, d = (a, b) => v().subVectors(r[i[b]], r[i[a]]), o = p.ready = {};
  for (const s of 'LR') {
    const u = d(s + '_UpperArm', s + '_Forearm'), f = d(s + '_Forearm', s + '_Hand'), hinge = v().crossVectors(u, f).normalize(); o['ua' + s] = basis(u, hinge); o['fa' + s] = basis(f, hinge); o['uax' + s] = u.clone().normalize(); o['fax' + s] = f.clone().normalize();
    const h = d(s + '_Hand', s + '_Finger1').add(d(s + '_Hand', s + '_Finger3')).multiplyScalar(.5), side = d(s + '_Finger4', s + '_Finger1'); o['ha' + s] = basis(h, side); o['side' + s] = side.clone().normalize(); o['cl' + s] = d(s + '_Clavicle', s + '_UpperArm');
    const h1 = d(s + '_Hand', s + '_Finger1'); o['h1' + s] = h1; const th = d(s + '_Thigh', s + '_Calf'), sh = d(s + '_Calf', s + '_Foot'); o['th' + s] = basis(th, new V3(1, 0, 0)); o['ca' + s] = basis(sh, new V3(1, 0, 0)); o['thx' + s] = th.normalize(); o['cax' + s] = sh.normalize(); const ft = d(s + '_Foot', s + '_Toe0'); o['fz' + s] = Math.atan2(ft.x, ft.z); o['ft' + s] = ft; o['palm' + s] = v().crossVectors(h, side).normalize().multiplyScalar(s === 'L' ? 1 : -1);
  }
  return o;
}
const S = new Float32Array(N); const at = (k, o) => o.set(S[k], S[k + 1], S[k + 2]), J = k => new V3(S[k * 3], S[k * 3 + 1], S[k * 3 + 2]), quat = k => new Q4(S[k], S[k + 1], S[k + 2], S[k + 3]);
function sample(job, t) { const x = Math.min(Math.max((t - job.t0) * job.rate, 0), job.n - 1.001), i = x | 0, f = x - i, P = job.pose, a = i * N; for (let k = 0; k < N; k++) S[k] = P[a + k] + (P[a + N + k] - P[a + k]) * f; for (const k of [65, 69, 73]) { let d = 0; for (let j = 0; j < 4; j++) d += P[a + k + j] * P[a + N + k + j]; if (d < 0) for (let j = 0; j < 4; j++) S[k + j] = P[a + k + j] * (1 - f) - P[a + N + k + j] * f; const l = Math.hypot(S[k], S[k + 1], S[k + 2], S[k + 3]); for (let j = 0; j < 4; j++) S[k + j] /= l; } }
function pose(p, job) {
  const o = prepare(p), i = p.idx, r = p.rest, sc = job.scale / 100, G = job.girth, Y = new V3(0, 1, 0); p.done.fill(0);
  const Rp = quat(65), Rc = quat(69), Rh = quat(73), pel = at(77, v()), top = at(80, v()), rotM = q => new M4().makeRotationFromQuaternion(q), off = (a, b, q) => v().subVectors(r[b], r[a]).multiplyScalar(sc).applyQuaternion(q);
  // spine: a chain whose end is pulled onto the shoulders of the motion
  const hipMid = v().addVectors(r[i.L_Thigh], r[i.R_Thigh]).multiplyScalar(.5), shMid = v().addVectors(r[i.L_UpperArm], r[i.R_UpperArm]).multiplyScalar(.5), P = {}, Q = { Pelvis: Rp, Spine: Rp.clone().slerp(Rc, .2), Spine1: Rp.clone().slerp(Rc, .6), Spine2: Rc.clone() };
  P.Pelvis = pel.clone().add(v().subVectors(r[i.Pelvis], hipMid).multiplyScalar(sc).applyQuaternion(Rp)); P.Spine = P.Pelvis.clone().add(off(i.Pelvis, i.Spine, Rp)); P.Spine1 = P.Spine.clone().add(off(i.Spine, i.Spine1, Q.Spine)); P.Spine2 = P.Spine1.clone().add(off(i.Spine1, i.Spine2, Q.Spine1));
  const err = top.clone().sub(v().subVectors(shMid, r[i.Spine2]).multiplyScalar(sc).applyQuaternion(Rc).add(P.Spine2)); P.Spine.addScaledVector(err, .2); P.Spine1.addScaledVector(err, .6); P.Spine2.add(err); if (i.Bip01 !== undefined) setBone(p, i.Bip01, P.Pelvis, rotM(Rp), sc, 1, Y);
  for (const k of ['Pelvis', 'Spine', 'Spine1', 'Spine2']) setBone(p, i[k], P[k], rotM(Q[k]), sc, k === 'Spine2' ? 1 + (G - 1) * .6 : G, Y);
  const Rn = Rc.clone().slerp(Rh, .5), nk = P.Spine2.clone().add(off(i.Spine2, i.Neck, Rc)); setBone(p, i.Neck, nk, rotM(Rn), sc, 1, Y); setBone(p, i.Head, nk.clone().add(off(i.Neck, i.Head, Rn)), rotM(Rh), sc, 1, Y);
  for (const s of 'LR') {
    const q = s === 'L' ? 1 : -1, sh = J(JI['sh' + s]), el = J(JI['el' + s]), wr = J(JI['wr' + s]), cp = P.Spine2.clone().add(off(i.Spine2, i[s + '_Clavicle'], Rc)), cd = o['cl' + s].clone().applyQuaternion(Rc).normalize(), ct = v().subVectors(sh, cp).normalize(); setBone(p, i[s + '_Clavicle'], cp, rotM(new Q4().setFromUnitVectors(cd, ct).multiply(Rc)), sc, 1, Y);
    const ud = v().subVectors(el, sh).normalize(), fd = v().subVectors(wr, el).normalize(), fall = new V3(-1, 0, 0).applyQuaternion(Rc), hinge = v().crossVectors(ud, fd).addScaledVector(fall, .12).normalize(), ga = 1 + (G - 1) * .7;
    setBone(p, i[s + '_UpperArm'], sh, turn(o['ua' + s], ud, hinge), sc, ga, o['uax' + s]);
    const hd = at(FIELDS['hand' + s], v()), roll = S[FIELDS['roll' + s]], pro = hinge.clone().multiplyScalar(q), neu = v().subVectors(sh, wr).addScaledVector(fd, -v().subVectors(sh, wr).dot(fd)).normalize(), side = pro.multiplyScalar(Math.cos(roll)).addScaledVector(neu, Math.sin(roll)).normalize();
    const hz = side.clone().addScaledVector(hd, -side.dot(hd)).normalize(), hr = turn(o['ha' + s], hd, hz);
    // half of the hand's roll already happens along the forearm
    const plain = turn(o['fa' + s], fd, hinge), restSide = o['side' + s].clone().applyMatrix4(plain), a = Math.atan2(v().crossVectors(restSide, hz).dot(fd), restSide.dot(hz)); setBone(p, i[s + '_Forearm'], el, new M4().makeRotationAxis(fd, a * .55).multiply(plain), sc, 1 + (G - 1) * .35, o['fax' + s]);
    setBone(p, i[s + '_Hand'], wr, hr, sc, 1, Y);
    const free = S[FIELDS['free' + s]], grip = job.held === 'none' ? 1.05 : .95, c = grip * (1 - free) + (job.held === 'none' ? .32 : .8) * free;
    for (let f = 0; f < 5; f++) for (let k = 0; k < 3; k++) {
      const b = i[`${s}_Finger${f}${k || ''}`]; if (b === undefined) continue; const pa = p.parent[b], ax = f ? o['side' + s] : o['h1' + s].clone().normalize(), ang = f ? [.95, 1.25, .75][k] * c * (f === 1 ? .82 : 1) : [.25, .35, .4][k] * c, sg = f ? -q : 1;
      const m = new M4().makeRotationAxis(ax, ang * sg * fingerSign(p, o, s)), rp = r[b]; m.setPosition(v().copy(rp).sub(v().copy(rp).applyMatrix4(m))); p.U[b].multiplyMatrices(p.U[pa], m); p.done[b] = 1;
    }
    const hip = J(JI['hi' + s]), kn = J(JI['kn' + s]), an = J(JI['an' + s]), td = v().subVectors(kn, hip).normalize(), sd = v().subVectors(an, kn).normalize(), kh = v().crossVectors(td, sd).add(new V3(Math.cos(S[FIELDS['foot' + s] + 1]), 0, -Math.sin(S[FIELDS['foot' + s] + 1])).multiplyScalar(.2)).normalize();
    setBone(p, i[s + '_Thigh'], hip, turn(o['th' + s], td, kh), sc, 1 + (G - 1) * .8, o['thx' + s]); setBone(p, i[s + '_Calf'], kn, turn(o['ca' + s], sd, kh), sc, 1 + (G - 1) * .5, o['cax' + s]);
    const al = S[FIELDS['foot' + s]], az = S[FIELDS['foot' + s] + 1], fr = new M4().makeRotationY(az).multiply(new M4().makeRotationX(al)).multiply(new M4().makeRotationY(-o['fz' + s])); setBone(p, i[s + '_Foot'], an, fr, sc, 1, Y);
    setBone(p, i[s + '_Toe0'], an.clone().add(o['ft' + s].clone().multiplyScalar(sc).applyMatrix4(fr)), new M4().makeRotationY(az).multiply(new M4().makeRotationX(Math.min(al, 0))).multiply(new M4().makeRotationY(-o['fz' + s])), sc, 1, Y);
  }
  const bm = p.sk.boneMatrices; for (const b of p.order) { if (!p.done[b]) p.U[b].copy(p.U[p.parent[b]] ?? new M4()); p.U[b].toArray(bm, b * 16); } if (p.sk.boneTexture) p.sk.boneTexture.needsUpdate = true; else p.sk.computeBoneTexture();
}
/** Which way round the finger axis closes the fist: towards the palm, measured once on the rest hand. */
function fingerSign(p, o, s) { const k = 'fs' + s; if (o[k]) return o[k]; const i = p.idx, a = p.rest[i[s + '_Finger2']], b = p.rest[i[s + '_Finger22']], d = v().subVectors(b, a), palm = v().crossVectors(o['h1' + s], o['side' + s]).normalize().multiplyScalar(s === 'L' ? 1 : -1); const thumb = v().subVectors(p.rest[i[s + '_Finger02']], p.rest[i[s + '_Hand']]); const pl = palm.dot(thumb) >= 0 ? palm : palm.negate(); const q = s === 'L' ? 1 : -1, e = d.clone().applyAxisAngle(o['side' + s], -q * .3); return o[k] = e.dot(pl) > d.dot(pl) ? 1 : -1; }

// ---------- rooms
async function room(name) {
  if (rooms.has(name)) return rooms.get(name); if (rooms.size > 5) { const [k, x] = rooms.entries().next().value; x.pano.dispose(); x.env.dispose(); rooms.delete(k); }
  const pano = await tex(`rooms/${name}.jpg`, true, { imageOrientation: 'flipY' }); pano.wrapT = THREE.ClampToEdgeWrapping; pano.anisotropy = 8; const l = new HDRLoader().parse(await buf(`rooms/${name}.hdr`)), h = new THREE.DataTexture(l.data, l.width, l.height, THREE.RGBAFormat, l.type); h.minFilter = h.magFilter = THREE.LinearFilter; h.flipY = true; h.mapping = THREE.EquirectangularReflectionMapping; h.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(R), env = pm.fromEquirectangular(h); pm.dispose(); h.dispose(); const x = { pano, env: env.texture }; rooms.set(name, x); return x;
}
const quadGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), quad = new THREE.Mesh(quadGeo), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
const pass = (mat, rt) => { quad.material = mat; R.setRenderTarget(rt); R.render(qs, qc); };
const VS = 'varying vec2 u; void main(){u=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.);}';
const bgMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { pano: { value: null }, r: { value: v() }, up: { value: v() }, f: { value: v() }, pos: { value: v() }, F: { value: 1 }, asp: { value: 1.78 }, rot: { value: 0 }, c: { value: v() }, rad: { value: 5 }, gain: { value: 1 } },
  fragmentShader: `varying vec2 u; uniform sampler2D pano; uniform vec3 r,up,f,pos,c; uniform float F,asp,rot,rad,gain;
  void main(){ vec2 q=(u-.5)*vec2(asp,1.)/F; vec3 d=normalize(f+r*q.x+up*q.y); vec3 o=pos-c; float A=dot(d.xz,d.xz), b=dot(o.xz,d.xz), t=(-b+sqrt(max(b*b-A*(dot(o.xz,o.xz)-rad*rad),0.)))/max(A,1e-5); if(d.y<0.) t=min(t,-pos.y/d.y); else t=min(t,(3.4-pos.y)/max(d.y,1e-5)); vec3 p=normalize(o+d*t);
    float a=atan(p.z,p.x)+rot; vec2 e=vec2(a/6.2831853+.5, asin(clamp(p.y,-1.,1.))/3.14159265+.5); vec2 dx=dFdx(e),dy=dFdy(e); dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5); gl_FragColor=vec4(textureGrad(pano,e,dx,dy).rgb*gain,1.); }` });
const accMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, vertexShader: VS, uniforms: { t: { value: null }, s: { value: 0 }, win: { value: new THREE.Vector4() } }, transparent: true,
  // rolling shutter: the row at height y is open from win.x+roll*(1-y) for win.y seconds; s = this sub-frame's time, win.w = its width
  fragmentShader: `varying vec2 u; uniform sampler2D t; uniform float s; uniform vec4 win; void main(){ float a=win.x+win.z*(1.-u.y), w=clamp((min(s+win.w*.5,a+win.y)-max(s-win.w*.5,a))/win.y,0.,1.); gl_FragColor=vec4(texture2D(t,u).rgb,1.)*w; }` });
const outMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { t: { value: null }, asp: { value: 1.78 }, F: { value: 1 }, k1: { value: 0 }, zoom: { value: 1 }, dz: { value: 1 }, flip: { value: 0 }, wb: { value: new V3(1, 1, 1) }, ex: { value: 1 }, con: { value: .3 }, sat: { value: 1 }, vig: { value: .2 }, noise: { value: .01 }, chroma: { value: .5 }, sharp: { value: .4 }, res: { value: new THREE.Vector2(1280, 720) }, low: { value: new THREE.Vector2(1280, 720) }, seed: { value: 0 }, haze: { value: 0 }, bloomT: { value: null }, dn: { value: 0 } },
  fragmentShader: `varying vec2 u; uniform sampler2D t,bloomT; uniform float asp,F,k1,zoom,dz,flip,ex,con,sat,vig,noise,chroma,sharp,seed,haze,dn; uniform vec3 wb; uniform vec2 res,low;
  float h(vec2 p,float s){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+s*.137); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float gs(vec2 p,float s){ return (h(p,s)+h(p+17.3,s+1.7)+h(p+5.1,s+3.1)+h(p+71.7,s+4.7)-2.)*1.7; }
  vec3 grab(vec2 q){ vec4 a=texture2D(t,q); return a.rgb/max(a.a,1e-4); }
  vec3 tone(vec3 c){ c*=wb*ex; c=c*(1.+c*.12)/(1.+c*.62); c=clamp(c*1.44,0.,1.); vec3 g=pow(c,vec3(1./2.2)); return mix(g,g*g*(3.-2.*g),con); }
  void main(){ vec2 q=u; if(flip>.5)q.x=1.-q.x; vec2 p=(q-.5)*vec2(asp,1.)/dz, d=p; for(int i=0;i<4;i++) d=p/(1.+k1*min(dot(d,d),2.)); q=d/zoom/vec2(asp,1.)+.5;
    vec2 cell=(floor(q*low)+.5)/low; vec2 px=1./low; q=mix(q,cell+(q-cell)*.98,0.); vec3 c=grab(q), b=(grab(q+vec2(px.x,0.))+grab(q-vec2(px.x,0.))+grab(q+vec2(0.,px.y))+grab(q-vec2(0.,px.y)))*.25; float soft=step(low.x,res.x*.99); c=mix(c,mix(c,b,.75),max(soft,dn));
    c=mix(c,texture2D(bloomT,q).rgb,haze); float l=1.-vig*dot(p,p)*1.1; vec3 g=tone(c*l), gb=tone(mix(c,b,1.)*l); g+=(g-gb)*sharp*2.; float y=dot(g,vec3(.299,.587,.114)); g=mix(vec3(y),g,sat);
    vec2 fp=gl_FragCoord.xy; float am=noise*(1.25-y*.9); float n=gs(floor(fp*low/res),seed)*.75+gs(floor(fp*.5),seed+9.)*.65; vec3 cn=vec3(gs(floor(fp*.34),seed+3.),gs(floor(fp*.34),seed+5.),gs(floor(fp*.34),seed+7.)); g+=am*(n+cn*chroma); gl_FragColor=vec4(clamp(g,0.,1.),1.); }` });
const downMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { t: { value: null } }, fragmentShader: `varying vec2 u; uniform sampler2D t; void main(){ vec3 s=vec3(0.); for(int i=-3;i<=3;i++)for(int j=-3;j<=3;j++){ vec4 a=texture2D(t,u+vec2(float(i),float(j))*vec2(.012,.02)); s+=min(a.rgb/max(a.a,1e-4),vec3(6.)); } gl_FragColor=vec4(s/49.,1.); }` });

// ---------- furniture and things in the hands
const std = (c, r = .7) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...c, THREE.SRGBColorSpace), roughness: r });
const cyl = (a, b, r, m) => { const d = v().subVectors(b, a), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 14), m); o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(UPV, d.normalize()); return o; };
function boxy(w, h, d, r, m) { const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2).absarc(-x, y, r, Math.PI / 2, Math.PI).absarc(-x, -y, r, Math.PI, 1.5 * Math.PI).absarc(x, -y, r, 1.5 * Math.PI, 2 * Math.PI); const b = Math.min(r, h * .3), g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelSize: 0, bevelThickness: b, bevelSegments: 3, curveSegments: 5 }); g.translate(0, 0, b); g.rotateX(-Math.PI / 2); return new THREE.Mesh(g, m); }
function seat(j) {
  const g = new THREE.Group(), s = j.seat; if (!s) return g; const h = s.h, a = std(s.color), b = std(s.frame, .45); const put = (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
  if (s.kind === 'stool') { put(new THREE.Mesh(new THREE.CylinderGeometry(.17, .165, .07, 28), a), 0, h - .035, -.02); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + .78; g.add(cyl(new V3(Math.cos(t) * .11, h - .06, Math.sin(t) * .11 - .02), new V3(Math.cos(t) * .2, 0, Math.sin(t) * .2 - .02), .014, b)); } }
  else if (s.kind === 'office') { put(boxy(.48, .08, .46, .1, a), 0, h - .08, -.03); g.add(cyl(new V3(0, h - .08, -.03), new V3(0, .08, -.03), .028, b)); for (let i = 0; i < 5; i++) { const t = i * 1.2566; g.add(cyl(new V3(0, .1, -.03), new V3(Math.cos(t) * .28, .05, Math.sin(t) * .28 - .03), .02, b)); } const k = put(boxy(.44, .06, .52, .08, a), 0, h + .16, -.31); k.rotation.x = Math.PI / 2 - .12; k.position.y = h + .42; g.add(cyl(new V3(0, h - .04, -.22), new V3(0, h + .3, -.31), .02, b)); }
  else if (s.kind === 'chair') { put(boxy(.43, .04, .42, .03, a), 0, h - .04, -.03); for (const x of [-.18, .18]) for (const z of [-.21, .15]) g.add(cyl(new V3(x, h - .02, z), new V3(x * 1.08, 0, z * 1.1), .016, b)); for (const x of [-.18, .18]) g.add(cyl(new V3(x, h - .02, -.21), new V3(x, h + .42, -.29), .015, b)); const k = put(boxy(.40, .03, .22, .03, a), 0, h + .32, -.27); k.rotation.x = Math.PI / 2 - .15; k.position.y = h + .33; }
  else if (s.kind === 'sofa') { put(boxy(1.7, h - .1, .8, .07, a), .25, .06, -.22); put(boxy(1.7, .42, .22, .08, a), .25, h - .06, -.56); put(boxy(.18, .22, .8, .07, a), 1.05, h - .05, -.22); put(boxy(.18, .22, .8, .07, a), -.58, h - .05, -.22); }
  else { put(boxy(1.5, h - .06, 1.9, .06, a), -.2, .03, -.82); }
  g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.rotation.y = s.turn; return g;
}
function blob() { const n = 64, d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 32; d[(y * n + x) * 4 + 3] = 255 * Math.max(0, 1 - r) ** 1.6; } const t = new THREE.DataTexture(d, n, n); t.needsUpdate = true; t.magFilter = THREE.LinearFilter; return t; }
let blobT;

let RT = null;
function targets(w, h, ss) { if (RT && RT.w === w && RT.h === h) return RT; if (RT) [RT.a, RT.b, RT.c].forEach(x => x.dispose()); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; RT = { w, h, a: new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: 4 }), b: new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType }), c: new THREE.WebGLRenderTarget(80, 45, o) }; return RT; }

async function build(job) {
  renderer(job.w, job.h); const [P, K] = await Promise.all([person(job.person), room(job.room.name)]); const s = new THREE.Scene(), L = job.look;
  for (const m of P.mats) { const u = m.userData.u; u.hue.value = L.hue; u.sat.value = L.clothSat; u.gain.value = L.clothGain; u.tint.value.set(...L.tint); u.skin.value.set(...L.skin); }
  s.add(P.mesh); P.mesh.position.set(0, 0, 0); s.environment = K.env; s.environmentIntensity = job.room.k * L.fill; const [px, py, pz] = job.cam.pos, f = new V3(...job.cam.f), rot = job.room.yaw / 360 * 2 * Math.PI - Math.PI - Math.atan2(f.z, f.x); s.environmentRotation.set(0, rot, 0);
  const U = bgMat.uniforms; U.pano.value = K.pano; U.r.value.set(...job.cam.r); U.up.value.set(...job.cam.u); U.f.value.copy(f); U.pos.value.set(px, py, pz); { const rd = Math.hypot(job.cam.aspect, 1) / 2; let z = 1; if (job.cam.k1 < 0) { let r = rd; for (let i = 0; i < 40; i++) r = rd / Math.max(.6, 1 + job.cam.k1 * Math.min(r * r, 2)); z = r / rd * 1.005; } job.zoom = z; outMat.uniforms.zoom.value = z; } U.F.value = job.cam.F / job.zoom; U.asp.value = job.cam.aspect; U.rot.value = rot; { const D = Math.hypot(px, pz), back = Math.min(D, job.room.wall - .5); U.c.value.set(px * back / D, job.room.hc, pz * back / D); U.rad.value = job.room.wall; } U.gain.value = L.back;
  const sd = job.room.sun, dir = new V3(...sd.dir).applyAxisAngle(UPV, rot), sun = new THREE.DirectionalLight(new THREE.Color(...sd.color), sd.power * L.key); if (dir.y < .85) dir.y = .85; dir.normalize(); sun.position.copy(dir).multiplyScalar(5).add(new V3(0, .8, 0)); sun.target.position.set(0, .8, 0); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.6, bottom: -1.6, near: .5, far: 10 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .012; sun.shadow.radius = 9; s.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: L.shadow, transparent: true, depthWrite: false })); floor.receiveShadow = true; s.add(floor); blobT ??= blob();
  const ao = [0, 1, 2].map(k => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobT, color: 0, transparent: true, opacity: .55, depthWrite: false })); m.position.y = .002 + k * .0005; m.renderOrder = 1; s.add(m); return m; }); const big = job.seat ? (job.seat.kind === 'sofa' || job.seat.kind === 'bed' ? 2 : .75) : .8; ao[2].scale.set(big, 1, big);
  s.add(seat(job)); const sticks = []; if (job.held !== 'none') for (const q of 'LR') { const l = job.held === 'sticks' ? .40 : .145, m = new THREE.Mesh(new THREE.CylinderGeometry(job.held === 'sticks' ? .0045 : .004, job.held === 'sticks' ? .0072 : .0045, l, 8), std(job.stickColor, .5)); m.castShadow = true; s.add(m); sticks.push([q, m, l]); }
  const cam = new THREE.PerspectiveCamera(2 * Math.atan(.5 / job.cam.F * job.zoom) * 180 / Math.PI, job.cam.aspect, .05, 40); cam.matrixAutoUpdate = false; const r = new V3(...job.cam.r), up = new V3(...job.cam.u); cam.matrix.makeBasis(r, up, f.clone().negate()).setPosition(px, py, pz); cam.matrixWorldNeedsUpdate = true; cam.updateMatrixWorld(true);
  const O = outMat.uniforms; O.asp.value = job.cam.aspect; O.F.value = job.cam.F; O.k1.value = job.cam.k1; O.flip.value = job.flip ? 1 : 0; O.wb.value.set(...L.wb); O.ex.value = L.ex; O.con.value = L.contrast; O.sat.value = L.sat; O.vig.value = L.vig; O.noise.value = L.noise; O.chroma.value = L.chroma; O.sharp.value = L.sharp; O.res.value.set(job.w, job.h); O.low.value.set(...L.low); O.haze.value = L.haze; O.dn.value = L.denoise;
  return { s, cam, P, ao, sticks, sun };
}
function place(b, job, t) {
  sample(job, t); pose(b.P, job);
  for (const [k, s] of [[0, 'L'], [1, 'R']]) { const a = J(JI['an' + s]), c = J(JI['to' + s]); b.ao[k].position.x = (a.x + c.x) / 2; b.ao[k].position.z = (a.z + c.z) / 2; b.ao[k].scale.set(.34, 1, .34); b.ao[k].material.opacity = .6 * Math.max(0, 1 - a.y * 2.2); } const pe = at(77, v()); b.ao[2].position.x = pe.x; b.ao[2].position.z = pe.z - (job.seat ? .1 : 0); b.ao[2].material.opacity = job.seat ? .5 : .22;
  for (const [s, m, l] of b.sticks) { const q = s === 'L' ? 1 : -1, hd = at(FIELDS['hand' + s], v()), ha = J(JI['ha' + s]), wr = J(JI['wr' + s]), i = b.P.idx, U = b.P.U[i[s + '_Hand']], g = b.P.rest[i[s + '_Finger1']].clone().lerp(b.P.rest[i[s + '_Finger3']], .3).applyMatrix4(U), pl = b.P.ready['palm' + s].clone().transformDirection(U).multiplyScalar(fingerSign(b.P, b.P.ready, s) > 0 ? 1 : 1); const med = v().crossVectors(hd, UPV).multiplyScalar(q).normalize(); const d = hd.clone().addScaledVector(med, .32).addScaledVector(UPV, .10 + hd.y * .6).normalize(); m.quaternion.setFromUnitVectors(UPV, d); m.position.copy(g).addScaledVector(hd, .018).addScaledVector(UPV, -.022).addScaledVector(d, l * .26); }
}
/** Turns a moving camera to where it looks at time t (job.cam.move, written by jobs.py). */
const mvAt = (a, i, k, o) => o.set(a[i * 3] + (a[i * 3 + 3] - a[i * 3]) * k, a[i * 3 + 1] + (a[i * 3 + 4] - a[i * 3 + 1]) * k, a[i * 3 + 2] + (a[i * 3 + 5] - a[i * 3 + 2]) * k).normalize(), mvI = (M, t) => { const x = Math.min(Math.max((t - M.t0) * M.rate, 0), M.zoom.length - 1.001), i = x | 0; return [i, x - i]; };
function aim(b, job, t) { const M = job.cam.move; if (!M) return; const [i, k] = mvI(M, t), U = bgMat.uniforms, f = mvAt(M.f, i, k, U.f.value), r = mvAt(M.r, i, k, U.r.value), u = mvAt(M.u, i, k, U.up.value); b.cam.matrix.makeBasis(r, u, f.clone().negate()).setPosition(...job.cam.pos); b.cam.matrixWorldNeedsUpdate = true; b.cam.updateMatrixWorld(true); }
/** One finished frame on the canvas: the shutter opens at t-exposure/2 for the middle row. n sub-frames. */
function shoot(b, job, t, n, seed) {
  const T = targets(job.w, job.h), e = job.exposure, r = job.rolling, a = t - e / 2 - r / 2, span = e + r; R.setRenderTarget(T.b); R.setClearColor(0, 0); R.clear(); accMat.uniforms.win.value.set(a, e, r, span / n);
  for (let i = 0; i < n; i++) { const tt = a + (i + .5) * span / n; place(b, job, tt); aim(b, job, tt); R.setRenderTarget(T.a); R.clear(); pass(bgMat, T.a); R.render(b.s, b.cam); accMat.uniforms.t.value = T.a.texture; accMat.uniforms.s.value = tt; pass(accMat, T.b); }
  { const M = job.cam.move; let z = 1; if (M) { const [i, k] = mvI(M, t); z = M.zoom[i] + (M.zoom[i + 1] - M.zoom[i]) * k; } outMat.uniforms.dz.value = z; }   // a digital zoom enlarges the finished picture
  downMat.uniforms.t.value = T.b.texture; if (outMat.uniforms.haze.value > 0) pass(downMat, T.c); outMat.uniforms.t.value = T.b.texture; outMat.uniforms.bloomT.value = T.c.texture; outMat.uniforms.seed.value = seed % 977; pass(outMat, null);
}
/** Radians the camera turns in e seconds around t. */
const turned = (c, t, e) => { const M = c.move; if (!M) return 0; const a = mvAt(M.f, ...mvI(M, t - e / 2), v()), b = mvAt(M.f, ...mvI(M, t + e / 2), v()); return a.angleTo(b); };
/** Sub-frames needed so that nothing jumps more than ~5 pixels between two of them. */
function subs(job, t) {
  const e = job.exposure + job.rolling, c = job.cam; let m = 0; sample(job, t - e / 2); const A = S.slice(0, 51); sample(job, t + e / 2); const d = Math.hypot(c.pos[0], c.pos[2]) || 2;
  for (let k = 0; k < 17; k++) m = Math.max(m, Math.hypot(S[k * 3] - A[k * 3], S[k * 3 + 1] - A[k * 3 + 1], S[k * 3 + 2] - A[k * 3 + 2])); const px = m * (job.held === 'sticks' ? 2.2 : 1.2) / d * c.F * job.h + turned(c, t, e) * c.F * job.h; return Math.max(job.rolling > .001 ? 3 : 1, Math.min(14, Math.ceil(px / 5 + (e / job.exposure - 1))));
}
async function loadJob(name) { const j = JSON.parse(new TextDecoder().decode(await buf(`jobs/${name}.json`))); j.pose = new Float32Array(await buf(`jobs/${name}.bin`)); j.n = j.pose.length / N; return j; }

window.still = async (name, times) => { const job = await loadJob(name), b = await build(job), out = []; for (const t of times) { shoot(b, job, t, subs(job, t), t * 100); const bl = await cv.convertToBlob({ type: 'image/jpeg', quality: .9 }), a = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); out.push(btoa(s)); } return out; };
window.film = async name => {
  const T0 = performance.now(), job = await loadJob(name), b = await build(job), chunks = []; let desc = null, fail = null, sub = 0; const enc = new VideoEncoder({ output: (c, m) => { if (m?.decoderConfig?.description) desc = new Uint8Array(m.decoderConfig.description.slice ? m.decoderConfig.description.slice(0) : m.decoderConfig.description); const d = new Uint8Array(c.byteLength); c.copyTo(d); chunks.push({ d, key: c.type === 'key', t: c.timestamp }); }, error: e => { fail = e; } });
  const cfg = { codec: job.h > 720 || job.fps > 31 ? 'avc1.4d0028' : 'avc1.4d001f', width: job.w, height: job.h, bitrate: job.bitrate, bitrateMode: 'variable', framerate: Math.round(job.fps), avc: { format: 'avc' }, latencyMode: job.realtime ? 'realtime' : 'quality' }; let ok = false; for (const hw of ['prefer-hardware', 'no-preference']) { try { if ((await VideoEncoder.isConfigSupported({ ...cfg, hardwareAcceleration: hw })).supported) { enc.configure({ ...cfg, hardwareAcceleration: hw }); ok = hw; break; } } catch { } } if (!ok) throw new Error('no H.264 encoder');
  const T1 = performance.now(); let last = -1; for (let i = 0; i < job.frames.length; i++) { if (fail) throw fail; const [t, shown] = job.frames[i]; if (shown !== last) { const n = subs(job, t); sub += n; shoot(b, job, t, n, i * 7 + 1); last = shown; } const vf = new VideoFrame(cv, { timestamp: Math.round(job.stamps[i] * 1e6) }); enc.encode(vf, { keyFrame: i % 60 === 0 }); vf.close(); if (enc.encodeQueueSize > 8) await new Promise(r => enc.addEventListener('dequeue', r, { once: true })); }
  await enc.flush(); enc.close(); const mp4 = muxMp4(chunks, desc, job.w, job.h, job.fps); const r = await fetch(W + `out/${name}.mp4`, { method: 'POST', body: mp4 }); if (!r.ok) throw new Error('save ' + r.status); b.sun.shadow.map?.dispose(); b.sun.dispose(); b.s.clear(); return { frames: job.frames.length, sub, load: Math.round(T1 - T0), ms: Math.round(performance.now() - T1), bytes: mp4.size, enc: ok };
};
window.ready = true;
