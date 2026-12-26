import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView, velocity, metalness, roughness, vec2, vec3, vec4, uniform, diffuseColor, packNormalToRGB, unpackRGBToNormal, sample, screenUV, float, texture, add, blendColor, builtinAOContext } from 'three/tsl';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { vxgi } from 'three/addons/lighting/vxgi/VXGINode.js';
import makeWorker from './w.worker.js?worker';
import wl from './wl.worklet.js?worklet';
const q = new URLSearchParams(location.search);
const R = window.R = { env: {}, gpu: {}, errs: [] };
R.env = { secure: isSecureContext, gpu: !!navigator.gpu, hid: !!navigator.hid, pads: typeof navigator.getGamepads, fsa: typeof showDirectoryPicker, gdm: typeof navigator.mediaDevices?.getDisplayMedia, idb: null, worker: null, worklet: null, opfs: null };
(async () => {
  const w = makeWorker(); w.onmessage = e => R.env.worker = e.data; w.onerror = e => R.env.worker = 'ERR ' + e.message; w.postMessage([1, 2, 3]);
  try { const ac = new AudioContext(); await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([wl], { type: 'text/javascript' }))); const n = new AudioWorkletNode(ac, 'spike'); n.port.onmessage = e => R.env.worklet = e.data; R.env.audio = [ac.sampleRate, ac.baseLatency, ac.outputLatency]; } catch (e) { R.env.worklet = 'ERR ' + e.message; }
  try { const r = indexedDB.open('spike', 1); r.onsuccess = () => R.env.idb = 'ok'; r.onerror = () => R.env.idb = 'ERR ' + r.error; } catch (e) { R.env.idb = 'ERR ' + e.message; }
  try { await navigator.storage.getDirectory(); R.env.opfs = 'ok'; } catch (e) { R.env.opfs = 'ERR ' + e.message; }
})();
(async () => {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: q.has('webgl'), powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
  document.body.append(renderer.domElement); await renderer.init();
  R.backend = renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
  if (R.backend === 'webgpu') { const i = renderer.backend.device.adapterInfo; R.adapter = [i?.vendor, i?.architecture, i?.description].join('|'); }
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 80); cam.position.set(0, 3, 11); cam.lookAt(0, 2, 0);
  const M = (c, r = .6, m = 0) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: r, metalness: m });
  const box = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  box(24, .2, 24, 0, -.1, 0, M(0x333338, .18, .1)); box(24, 9, .2, 0, 4.5, -8, M(0x999999)); box(.2, 9, 24, -9, 4.5, 0, M(0xaa2211)); box(.2, 9, 24, 9, 4.5, 0, M(0x1144aa));
  for (let i = 0; i < 40; i++) box(.7, 1 + i % 4 * .6, .7, (i % 10 - 4.5) * 1.6, .7, -6 + Math.floor(i / 10) * 2.2, M(new THREE.Color().setHSL(i / 40, .5, .5), .5, i % 3 === 0 ? 1 : 0));
  const spots = []; const N = +(q.get('spots') || 6);
  for (let i = 0; i < N; i++) { const s = new THREE.SpotLight(new THREE.Color().setHSL(i / N, .9, .55), 900, 30, .35, .6, 2); s.position.set((i - (N - 1) / 2) * 2.4, 8.5, 1); s.castShadow = i < 6; s.shadow.mapSize.set(1024, 1024); scene.add(s, s.target); spots.push(s); }
  if(!q.has('dark')){const sun=new THREE.DirectionalLight(0xffe0b0,2.2);sun.position.set(6,10,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-14,right:14,top:14,bottom:-14});scene.add(sun);}
  const mode = q.get('gi') || 'ssgi';
  const pp = new (THREE.RenderPipeline || THREE.PostProcessing)(renderer);
  const sp = pass(scene, cam); sp.setMRT(mrt({ output, normal: packNormalToRGB(normalView), diffuseColor, velocity, metalrough: vec2(metalness, roughness) }));
  for (const k of ['normal','diffuseColor','metalrough']) sp.getTexture(k).type = THREE.UnsignedByteType; sp.getTexture('velocity').format = THREE.RGFormat; sp.getTexture('metalrough').format = THREE.RGFormat;
  const col = sp.getTextureNode('output'), dep = sp.getTextureNode('depth'), nrmT = sp.getTextureNode('normal'), vel = sp.getTextureNode('velocity'), dif = sp.getTextureNode('diffuseColor'), mr = sp.getTextureNode('metalrough');
  const nrm = sample(uv => unpackRGBToNormal(nrmT.sample(uv)));
  let c = col;
  try {
    if (mode === 'ssgi') { const g = ssgi(col, dep, nrm, cam); g.sliceCount.value = 2; g.stepCount.value = 8; const gi = g.getGINode ? g.getGINode() : g, ao = g.getAONode ? g.getAONode().r : null; c = ao ? vec4(col.rgb.mul(ao).add(dif.rgb.mul(gi.rgb)), 1) : vec4(col.rgb.mul(g.a).add(dif.rgb.mul(g.rgb)), 1); }
    if (mode === 'vxgi') { const g = vxgi(dep, nrm, scene, cam, 128); const gi = g.getGINode ? g.getGINode() : g, ao = g.getAONode ? g.getAONode().r : null; c = ao ? vec4(col.rgb.mul(ao).add(dif.rgb.mul(gi.rgb)), 1) : vec4(col.rgb.add(dif.rgb.mul(g.rgb)), 1); }
    if (q.has('ssr')) { const s = ssr(col, dep, nrm, { metalnessNode: mr.r, roughnessNode: mr.g, reflectNonMetals: true, camera: cam }); c = vec4(c.rgb.add(s.rgb.mul(.5)), 1); }
    if (!q.has('notaa')) c = traa(c, dep, vel, cam);
    c = c.add(bloom(c, .25, .4, 1));
  } catch (e) { R.errs.push('GRAPH ' + e.stack); }
  pp.outputNode = c;
  const timer = new THREE.GPUTimer(renderer); const gms = []; let busy = false; let n = 0, t0 = 0, last = 0; const cpu = [];
  renderer.setAnimationLoop(t => { const s = performance.now(); spots.forEach((s, i) => s.target.position.set(Math.sin(t / 900 + i) * 5, 0, Math.cos(t / 1100 + i * 2) * 4 - 2)); const tm = !busy; if (tm) { busy = true; timer.begin(); } pp.render(); if (tm) timer.end().then(v => { busy = false; if (v && n > 60) { gms.push(v.delta); const a = [...gms].sort((x, y) => x - y); R.gpuMs = { med: a[a.length >> 1], p95: a[Math.floor(a.length * .95)], n: a.length }; } }); cpu.push(performance.now() - s); n++; if (n === 30) { t0 = performance.now(); cpu.length = 0; } if (n > 30) { R.fps = (n - 30) / (performance.now() - t0) * 1000; R.cpuMs = cpu.reduce((a, b) => a + b, 0) / cpu.length; } R.frames = n; });
})().catch(e => R.errs.push(e.stack));
