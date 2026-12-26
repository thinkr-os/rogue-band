import * as THREE from 'three/webgpu';
import { texture, velocity, vec4, uv, Fn, Loop, int, ivec2, screenCoordinate, mrt, output } from 'three/tsl';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { Emitter } from '../../core/events.js';
import { settings } from '../../core/settings.js';
import { TIERS, TIER_ORDER, cachedTier, cacheTier, tierFromBenchmark, lazyClock, lazyTier, LAZY, MissedLoad } from './tiers.js';
import { FrameUniforms, GRAIN, Pass, PingPong, target } from './common.js';
import { LightRig } from './rig.js';
import { StageLighting } from './lightsNode.js';
import { RadianceVolume } from './gi/volume.js';
import { ProbeGrid } from './gi/probes.js';
import { GBuffer, Prep } from './post/gbuffer.js';
import { Indirect } from './post/indirect.js';
import { Volumetrics } from './post/volumetrics.js';
import { Composite, HeightFog } from './post/composite.js';
import { TAAU, jitterAt } from './post/taa.js';
import { SceneMips, Exposure, Bloom, DepthOfField } from './post/lens.js';
import { Final } from './post/final.js';
import { MotionBlur } from './post/motionblur.js';
import { Overlay } from './overlay.js';
import { Mirrors } from './mirror.js';
import { Profiler, ScaleController } from './profiler.js';
import { FastPath } from './fastpath.js';
import { Bundles } from './bundles.js';
import { DepthFirst } from './depthfirst.js';
import { Backlog, Pacer } from './pace.js';
import { RefreshMeter, beat, nearRate } from './display.js';
import { LatePipelines } from './latepipes.js';
/**
 * One frame:  lights + shadows > voxel light + probes > G-buffer > half-res indirect + reflections > haze > composite + fog > transparents
 *             > temporal upscale > exposure > bloom, bokeh > final grade > highway overlay on top.
 * Internal targets are allocated at the tier's largest scale and drawn through a viewport, so dynamic resolution costs nothing to change.
 *
 * Two ways to draw. The game calls advance(show, sims) and present(show) at every refresh: the highway is redrawn each time, the stage is built in
 * slices over a few refreshes (pace.js). render(show) does everything at once; same code, same picture. compile() and the tests use it.
 */
/**
 * three does some work "once per frame" (last frame's bones and matrices, time, refresh checks) and tells frames apart by a counter. Stage and
 * front (highway and final picture) run at different rates, so each has its own.
 */
class Clocks {
  constructor(r, fast) { const f = this.f = r._nodes.nodeFrame; this.r = r; this.fast = fast; this.ids = f.frameId; this.on = 'front'; this.lanes = { stage: this.#read(), front: this.#read() }; }
  #read() { const { f } = this; return { frameId: f.frameId, time: f.time, deltaTime: f.deltaTime, lastTime: f.lastTime, tick: this.fast.tick }; }
  to(lane) { if (lane === this.on) return; this.lanes[this.on] = this.#read(); this.on = lane; const { tick, ...rest } = this.lanes[lane]; Object.assign(this.f, rest); this.fast.tick = tick; }
  /** A new frame in the current lane. */
  next() { this.r.updateFrame(); this.f.frameId = this.ids = Math.max(this.ids + 1, this.f.frameId); this.fast.begin(); }
}
/** Next display frame, or 60 ms when the page is hidden and none comes. */
const nextFrame = () => new Promise(f => { const t = setTimeout(() => f(performance.now()), 60); requestAnimationFrame((at) => { clearTimeout(t); f(at); }); });
/** ms a window has to keep its size before the targets follow; until then the last size is stretched. Dragging an edge would rebuild them all at every refresh. */
const SETTLE = 120;
const _dir = new THREE.Vector3(), _pos = new THREE.Vector3(), _j = new THREE.Vector2(), up12 = (x) => Math.max(GRAIN, Math.ceil(x / GRAIN - 1e-6) * GRAIN);
export class Engine extends Emitter {
  /** opts: { parent, tier?, webgl?, benchmark? }. Use createEngine(). */
  static async create(opts = {}) { const e = new Engine(opts); await e.#boot(); return e; }
  constructor({ parent = document.body, tier, webgl = false, benchmark = true } = {}) {
    super(); this.parent = parent; this.opts = { tier, webgl, benchmark }; this.scene = new THREE.Scene(); this.scene.name = 'venue'; this.scene.background = new THREE.Color(0, 0, 0); this.camera = new THREE.PerspectiveCamera(45, 16 / 9, .05, 2000); this.camera.position.set(0, 3, 11); this.camera.lookAt(0, 1.8, 0);
    this.venue = null; this.giBounds = null; this.emitters = []; this.stats = { fps: 0, gpuMs: 0, cpuMs: 0, scale: 1, width: 0, height: 0, lights: 0, shadowMaps: 0, voxels: 0 }; this.lost = false; this.losses = []; this.hz = 60; this.meter = new RefreshMeter();
    /** Live look controls. exposure is a multiplier on top of eye adaptation, dofAperture an f-number (0 = off), flash a colour added on screen. */
    this.post = { exposure: 1, autoExposure: .6, bloom: 1, dofFocus: 8, dofAperture: 0, fog: 1, godray: 1, saturation: 1, tint: new THREE.Color(1, 1, 1), vignette: .18, aberration: .15, grain: .12, flash: new THREE.Color(0, 0, 0), dirt: .5, sharpness: .45, fade: 1, haze: .012 };
    /** Switches for debugging and tests; every one is live. */
    this.debug = { taa: true, gi: true, ao: true, ssr: true, haze: true, bloom: true, dof: true, shadows: true, overlay: true, depthFirst: true, view: '' };
  }
  get backend() { return this.renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2'; }

  async #boot() {
    await this.#createRenderer(this.opts.webgl); await this.#measureDisplay(); const q = this.opts.tier || settings.get('quality');
    let t = TIERS[q] ? q : null; if (this.backend === 'webgl2') t = 'low'; if (!t) t = cachedTier(this.renderer) || (this.opts.benchmark ? await this.#benchmark() : 'high'); this.auto = !TIERS[q];
    this.#build(t);
    settings.on('quality', v => { const n = this.backend === 'webgl2' ? 'low' : TIERS[v] ? v : cachedTier(this.renderer) || 'high'; this.auto = !TIERS[v]; if (n !== this.tier) this.setTier(n); });
    this._ro = new ResizeObserver(() => { this._resizeAt = performance.now() + SETTLE; }); this._ro.observe(this.parent);
  }
  async #createRenderer(webgl) {
    let requiredLimits; if (!webgl && navigator.gpu) try { const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (a) { requiredLimits = {}; for (const k of ['maxSampledTexturesPerShaderStage', 'maxSamplersPerShaderStage', 'maxStorageBuffersPerShaderStage', 'maxStorageTexturesPerShaderStage', 'maxStorageBufferBindingSize', 'maxBufferSize', 'maxColorAttachmentBytesPerSample']) requiredLimits[k] = Math.min(a.limits[k], { maxSampledTexturesPerShaderStage: 48, maxSamplersPerShaderStage: 16, maxStorageBuffersPerShaderStage: 10, maxStorageTexturesPerShaderStage: 8, maxColorAttachmentBytesPerSample: 64 }[k] ?? 2 ** 30); } } catch { }
    const r = this.renderer = new THREE.WebGPURenderer({ antialias: false, alpha: false, forceWebGL: !!webgl, powerPreference: 'high-performance', requiredLimits });
    r.domElement.style.cssText = 'display:block;width:100%;height:100%'; this.parent.append(r.domElement); await r.init();
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.frameAutoUpdate = false; r.setClearColor(0x000000, 1); r.info.autoReset = false;
    r.onDeviceLost = (info) => this.#onLost(info);
    if (!Engine._ltc) { THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init()); Engine._ltc = true; }
    this.lazy = lazyClock(r); this.missed = new MissedLoad(); this.U = new FrameUniforms(); this.rig = new LightRig(r, this.U); this.lighting = r.lighting = new StageLighting(this.rig, s => s === this.scene); this.rig.onLights = (l) => this.gi?.prepare(l); this.profiler = new Profiler(r); this.fast = new FastPath(r); this.bundles = this.rig.shadowRenderer.bundles = new Bundles(r, this.fast); this.drs = new ScaleController(); this.late = new LatePipelines(r);
    this.clocks = new Clocks(r, this.fast); this.pacer = new Pacer(); this.backlog = new Backlog(); this._job = this._done = null; this._gpuSamples = 0; this._gpuGroups = {};
    this.profiler.onSample = (ms) => { // what counts for the frame rate is the busiest refresh, not the whole stage
      const p = this.pacer; if (++this._gpuSamples % 5 === 1) this._gpuGroups = this.profiler.groups(); const g = this._gpuGroups; for (const k in g) p.gpu.set(k, g[k]); const load = this.sliced ? p.peak(g.each || 0) : ms; this.stats.gpuMs = this.sliced ? load : this.profiler.ms; this.stats.stageGpuMs = this.profiler.ms; if (!this.lazy && !settings.get('renderScale') && !this.fixedScale) this.drs.sample(load);
    };
  }

  /** The display's refresh rate, taken while there is nothing to draw: under load the frame rate would only show what the GPU manages. */
  async #measureDisplay() { const a = []; let t = 0; for (let i = 0; i < 24; i++) { const n = await nextFrame(); if (i > 3 && n > t) a.push(n - t); t = n; } if (!document.hidden && a.length > 8) this.meter.hz = this.hz = nearRate(1000 / beat(a)); }

  // ---------- tier ----------
  /** Short fixed GPU load (about 0.2 s, first run only). */
  async #benchmark() {
    const r = this.renderer, t = target('bench', 1720, 720), p = new Pass('bench', Fn(() => { const a = vec4(uv(), 0, 1).toVar(); Loop({ start: int(0), end: int(90), type: 'int', condition: '<' }, () => { a.assign(a.mul(1.0001).add(a.yzxw.sin().mul(.01)).fract()); }); return a; })()), timer = new THREE.GPUTimer(r), out = []; let ms = null;
    try { for (let i = 0; i < 14; i++) { r.updateFrame(); timer.begin(); p.render(r, t); const end = timer.end(); r.backend.timestampQueryPool?.resolveQueries?.(); /* three reads timers back when the next frame begins, and this one waits for the answer first */ const m = await Promise.race([end, new Promise(s => setTimeout(s, 400, null))]); if (m && i > 4) out.push(m.delta); await nextFrame(); } out.sort((a, b) => a - b); ms = out.length > 3 ? out[out.length >> 1] * 4 : null; } catch { }
    t.dispose(); p.dispose(); this.benchMs = ms; if (ms === null) return 'high'; /* no reading (busy machine): assume a decent card, dynamic resolution covers the rest, and measure again next time */ const tier = (this.lazy ? lazyTier : tierFromBenchmark)(ms, settings.get('targetFps') || this.hz); cacheTier(r, tier, ms); return tier;
  }
  /**
   * Switches quality. The picture stands still until the stage that is up has its new pipelines (listeners of 'tier' may rebuild their own assets first).
   * Resolves when it moves again.
   */
  setTier(t) {
    if (this.backend === 'webgl2') t = 'low'; if (!TIERS[t] || t === this.tier) return Promise.resolve(); if (this.#compiling) { this._nextTier = t; return this.#compiling; } this.#teardown(); this.#build(t); this.emit('tier', t); this.#needGI();
    return this.venue && this.compiled ? this.compile().catch(e => { console.error(e); }) : Promise.resolve();
  }

  #outSize() {
    const w = Math.max(16, this.parent.clientWidth || innerWidth), h = Math.max(16, this.parent.clientHeight || innerHeight), cap = { low: 2.4e6, medium: 5.2e6 }[this.tier] || 9e6; let d = Math.min(devicePixelRatio || 1, 2); d *= Math.min(1, Math.sqrt(cap / (w * h * d * d))); return [w, h, d];
  }
  #build(name) {
    const T = this.T = { ...TIERS[name], name }; this.tier = name; const [w, h, d] = this.#outSize(), r = this.renderer; r.setPixelRatio(d); r.setSize(w, h, false); const O = r.getDrawingBufferSize(new THREE.Vector2()); this.W = O.x; this.H = O.y;
    this.IW = up12(this.W * T.maxScale); this.IH = up12(this.H * T.maxScale); const { IW, IH, W, H, U } = this; this.drs.min = T.minScale; this.drs.max = T.maxScale; this.drs.scale = T.scale; const easy = this.lazy && LAZY.scale[this.tier]; if (easy) this.drs.scale = this.drs.max = easy; this.drs.reset(); this._sagged = false; this.frame = 0; this.pendingCut = true;
    this.rig.setTier(T); const gl = this.backend === 'webgl2'; this.fog ??= new HeightFog(); this.overlay ??= new Overlay(T, W, H);
    this.gi = !gl && T.giRes ? new RadianceVolume(r, this.rig, T.giRes) : null; if (this.gi) this.gi.emitters = this.emitters; this.probes = this.gi && T.probes ? new ProbeGrid(r, this.gi, T.probes) : null; this.rig.probes = this.probes;
    const s = this.src = { U, rig: this.rig, volume: this.gi, probes: this.probes };
    if (T.deferred) { s.gbuffer = this.gbuffer = new GBuffer(U, IW, IH); this.rig.gbufferMRT = this.gbuffer.mrt; this.sceneTarget = this.gbuffer.target; }
    else { const t = this.sceneTarget = target('output', IW, IH, { depth: true }); t.depthTexture = new THREE.DepthTexture(IW, IH); t.depthTexture.isRenderTargetTexture = true; s.gbuffer = { forward: true, target: t, depth: texture(t.depthTexture), color: texture(t.texture) }; this.gbuffer = null; this.rig.gbufferMRT = null; }
    this.first = this.lazy || this.backend === 'webgl2' ? null : new DepthFirst(this.sceneTarget);
    this.prep = s.prep = new Prep(U, s.gbuffer, IW, IH); this.rig.prevDepth.setSize(IW >> 1, IH >> 1); this.copyZ = new Pass('depth history', vec4(this.prep.depthT.load(ivec2(screenCoordinate.xy.floor())).r, 0, 0, 1));
    this.haze = T.volumetric ? new Volumetrics(s, T, IW, IH) : null; s.haze = this.haze;
    if (T.deferred) {
      const hist = new PingPong(() => TAAU.history(W, H), texture); this.resolved = hist.node; this.mips = s.mips = new SceneMips(hist.node, W, H); s.history = this.mips.node; this.exposure = s.exposure = new Exposure(U, this.mips.node);
      this.indirect = s.indirect = new Indirect(s, T, IW, IH); this.composite = new Composite(s, T, IW, IH); this.color = this.composite.forward; s.color = this.composite.color; this.taa = new TAAU(s, hist); this.hazeAdd = null;
    } else {
      this.taa = this.indirect = this.composite = null; this.color = this.sceneTarget; this.resolved = s.gbuffer.color; const c = this.resolved; this.mips = s.mips = new SceneMips({ sample: (p) => c.sample(U.iuv(p)) }, W, H); this.exposure = s.exposure = new Exposure(U, this.mips.node);
      this.hazeAdd = new Pass('haze add', Fn(() => vec4(this.haze.upsample(uv(), this.prep.z(uv())).rgb, 0))(), { add: true });
    }
    this.colorMRT = mrt({ output }); this.bloom = new Bloom('bloom', this.mips.node, this.exposure.value, T.bloomLevels, W, H, { threshold: .9, knee: .8, first: 2 }); this.dof = T.dof ? new DepthOfField({ U, prep: this.prep, mips: this.mips.node }, W, H, name === 'ultra' ? 48 : 32) : null; this.motionBlur = T.deferred ? new MotionBlur(s, W, H, this.resolved) : null;
    this.final = new Final({ U, color: this.taa ? this.motionBlur.node : this.resolved, exposure: this.exposure.value, bloom: this.bloom, dof: this.dof, overlay: this.overlay, taa: !!this.taa }); this.mirrors ??= new Mirrors(this);
    this.fogKey = undefined;
  }
  #teardown() {
    this.#cancel(); this.pacer.cpu.clear(); this.pacer.gpu.clear(); this._gpuSamples = 0; this._gpuGroups = {};
    this.bundles.flush();
    for (const k of ['gi', 'probes', 'first', 'gbuffer', 'prep', 'copyZ', 'haze', 'hazeAdd', 'indirect', 'composite', 'taa', 'mips', 'exposure', 'bloom', 'dof', 'motionBlur', 'final']) { this[k]?.dispose(); this[k] = null; } if (!this.T.deferred) this.sceneTarget.dispose(); this.rig.probes = null;
  }

  // ---------- venue ----------
  /** Venue world box for bounce light and the light grid. Called for you from venue.giBounds. */
  registerGI(box) { this.giBounds = box?.isBox3 ? box.clone() : box ? new THREE.Box3(new THREE.Vector3(...(box.min?.toArray?.() || box.min)), new THREE.Vector3(...(box.max?.toArray?.() || box.max))) : null; this.#needGI(); }
  /** Swaps the venue. null removes it; the engine keeps nothing of the old one. compile() afterwards builds bounce light and pipelines. */
  setVenue(v) {
    this.#epoch++; this.#cancel(); if (this.venue?.group) this.scene.remove(this.venue.group); const same = v && v === this.venue; this.venue = v || null; this.rig.lights = []; this.rig.shadowRenderer.casters.clear(); this.bundles.flush(); if (!same) this.giBounds = null; this.#adopt(v); this.pendingCut = true; if (!v) { this.gi && (this.gi.ready = false); return; }
    if (v.group && v.group.parent !== this.scene) this.scene.add(v.group); this.scene.updateMatrixWorld(true); if (v.giBounds) this.registerGI(v.giBounds); this.rig.collect(this.scene); this.#needGI();
  }
  /** Mirrors and light panels may be registered while a venue is still being built: they belong to the next venue that is set, and leave with it. */
  #adopt(v) {
    for (const m of [...this.mirrors.list]) if (m.venue && m.venue !== v) m.remove(); else if (v) m.venue = v;
    for (let i = this.emitters.length; i--;) { const e = this.emitters[i]; if (e.venue && e.venue !== v) this.emitters.splice(i, 1); else if (v) e.venue = v; }
  }
  /** Invisible light panel for bounce light (a screen drawn by a shader, a window): set `.color` (nits) live. matrix places a width x height rectangle. */
  addEmitter(matrix, width, height) { const e = { matrix: matrix.clone(), width, height, color: new THREE.Color(0, 0, 0), venue: null }; this.emitters.push(e); this.#needGI(); return e; }
  #giDirty = false; #giWarm = false; #giJob = null;
  #needGI() { this.#giDirty = true; }
  /** Call after adding or removing lights at run time. */
  refreshLights() { this.rig.collect(this.scene); }
  #environment() { // follow the scene's environment and fog nodes, rebuilding the few passes that evaluate them
    const r = this.renderer, s = this.scene, env = r._nodes?.getEnvironmentNode?.(s) || null, fog = s.fogNode || (s.fog ? r._nodes.getFogNode(s) : null) || null; if (!fog && !s.fogNode) { s.fogNode = this.fog.node; }
    const fogNode = s.fogNode || fog, key = `${env?.id ?? 0}|${fogNode?.id ?? 0}|${this.rig.version}|${this.debug.view}`; this.rig.envIntensity.value = s.environmentIntensity ?? 1; if (key === this.fogKey) return false; this.fogKey = key;
    if (env !== this.rig.environment) { this.rig.environment = env; if (this.gi) { if (this.gi.kLight) this.#needGI(); this.probes?.build(); } if (this.indirect) { this.indirect.dispose(); this.indirect = this.src.indirect = new Indirect(this.src, this.T, this.IW, this.IH); } }
    this.composite?.build(fogNode, this.debug.view); this.haze?.base.material.dispose(); return true; // or the haze goes on reading the cloud shadows of a stage that is gone
  }
  async #buildGI() {
    while (this.#giJob) await this.#giJob; if (!this.#giDirty) return; this.#giDirty = false; this.#giJob = this.#bakeGI(); try { await this.#giJob; } finally { this.#giJob = null; }
  }
  async #bakeGI() {
    const s = this.scene; let box = this.giBounds; if (!box) { box = new THREE.Box3(); s.traverse(o => { if (o.isMesh && !o.material?.userData?.isSky && !o.userData.fx && o.geometry) { const b = new THREE.Box3().setFromObject(o); if (isFinite(b.min.x) && b.getSize(_pos).length() < 400) box.union(b); } }); if (box.isEmpty()) box.set(new THREE.Vector3(-20, -1, -15), new THREE.Vector3(20, 14, 20)); }
    this.rig.setBounds(box); if (this.gi) { await this.gi.build(s, box); this.stats.voxels = this.gi.n; this.#giWarm = true; }
  }
  /** Compiles every pipeline and builds bounce light, with hidden objects included, so nothing hitches later. */
  compile(onProgress) { // a frame asked for in between is not drawn: it would run into half-made targets
    const run = (this.#compiling || Promise.resolve()).catch(() => { }).then(() => this.#compile(onProgress)), mine = run.finally(() => { if (this.#compiling !== mine) return; this.#compiling = null; const t = this._nextTier; this._nextTier = null; if (t) this.setTier(t); }); return this.#compiling = mine;
  }
  #compiling = null; #inside = false; #epoch = 0; // the epoch counts stages: a compile() whose stage was taken away stops
  /** One of compile()'s own frames. */
  #warmFrame() { this.#inside = true; try { this.render(null); } finally { this.#inside = false; } }
  get #held() { return this.lost || (this.#compiling !== null && !this.#inside); }
  async #compile(onProgress) {
    if (this.lost) return; if (this._resizeAt) { this._resizeAt = 0; this.#resizeNow(); } this.#cancel(); const epoch = this.#epoch, stale = () => this.lost || epoch !== this.#epoch, r = this.renderer, s = this.scene; s.updateMatrixWorld(true); this.rig.collect(s); await this.#buildGI(); if (stale()) return; onProgress?.(.3); r.updateFrame(); this.#environment(); await this.#buildGI(); if (stale()) return;
    const hidden = []; for (const root of [s, this.overlay.scene]) root.traverse(o => { if (!o.isLight && (!o.visible || (o.isMesh && o.frustumCulled))) { hidden.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } });
    try {
      this.#sizes(); const au = s.matrixWorldAutoUpdate; s.matrixWorldAutoUpdate = false; const C = this.rig.shadowRenderer; C.casters.clear(); this.rig.update(s, this.camera, 1 / 60); /* once with every caster on its own, so one that starts to move later has its pipeline */ this.rig.shadowsStale(); s.matrixWorldAutoUpdate = au; r.initRenderTarget(this.rig.prevDepth); this.#begin(1 / 60, true); this.#stash();
      if (this.gbuffer) { r.setMRT(this.gbuffer.mrt); r.setRenderTarget(this.gbuffer.target); r.transparent = false; await r.compileAsync(s, this.camera); if (stale()) return; r.setMRT(null); this.#unstash(); r.transparent = true; r.opaque = false; r.setMRT(this.colorMRT); r.setRenderTarget(this.color); await r.compileAsync(s, this.camera); if (stale()) return; r.setMRT(null); }
      else { this.#unstash(); r.setMRT(this.colorMRT); r.setRenderTarget(this.color); await r.compileAsync(s, this.camera); if (stale()) return; r.setMRT(null); }
      r.opaque = r.transparent = true; onProgress?.(.75);
      if (this.overlay.active) { r.setRenderTarget(this.overlay.target); await r.compileAsync(this.overlay.scene, this.overlay.camera); }
      this.U.restore(this.camera); r.setRenderTarget(null); this.warming = true; for (let i = 0; i < 3; i++) { this.#warmFrame(); await nextFrame(); if (stale()) return; } onProgress?.(1);
    } finally { this.warming = false; this.#unstash(); r.setMRT(null); r.setRenderTarget(null); r.opaque = r.transparent = true; for (const [o, v, f] of hidden) { o.visible = v; o.frustumCulled = f; } s.updateMatrixWorld(); this.rig.shadowRenderer.casters.build(s); this.bundles.flush(); this.pendingCut = true; this.compiled = true; this._rush = true; }
  }

  // ---------- frame ----------
  /** Tell the engine the shot changed, so no history survives. Large camera jumps are detected without it. */
  cut() { this.pendingCut = true; }
  resize() { this._resizeAt = 1; }
  /** A new window size waits for the next advance(). Whoever only calls present() has to look. */
  get resizing() { return !!this._resizeAt && performance.now() > this._resizeAt; }
  #resizeNow() {
    this._resizeAt = 0; this._dpr = devicePixelRatio; const [w, h, d] = this.#outSize(), r = this.renderer; r.setPixelRatio(d); r.setSize(w, h, false); const O = r.getDrawingBufferSize(new THREE.Vector2()); if (O.x === this.W && O.y === this.H) return; this.#cancel(); this._rush = true; this.W = O.x; this.H = O.y; this.IW = up12(O.x * this.T.maxScale); this.IH = up12(O.y * this.T.maxScale); const { IW, IH, W, H } = this;
    this.bundles.flush(); this.sceneTarget.setSize(IW, IH); this.first?.setSize(IW, IH); this.prep.resize(IW, IH); this.rig.prevDepth.setSize(IW >> 1, IH >> 1); this.haze?.resize(IW, IH); this.indirect?.resize(IW, IH); this.composite?.resize(IW, IH); this.taa?.resize(W, H); this.mips.resize(W, H); this.bloom.resize(W, H); this.dof?.resize(W, H); this.motionBlur?.resize(W, H); this.overlay.resize(W, H); this.pendingCut = true; this.emit('resize', { width: W, height: H });
  }
  #sizes() { const f = settings.get('renderScale') || this.fixedScale, s = Math.max(this.T.minScale, Math.min(this.T.maxScale, f || this.drs.scale)); this.w = Math.min(this.IW, Math.max(GRAIN * 4, Math.round(this.W * s / GRAIN) * GRAIN)); this.h = Math.min(this.IH, Math.max(GRAIN * 4, Math.round(this.H * s / GRAIN) * GRAIN)); this.stats.scale = s; this.stats.width = this.w; this.stats.height = this.h; }
  #begin(dt, cut) {
    const c = this.camera; if (this.debug.taa && this.taa) jitterAt(this.frame, this.w / this.W, _j); else _j.set(0, 0);
    c.aspect = this.W / this.H; c.updateProjectionMatrix(); if (!c.parent) c.updateMatrixWorld(); this.U.begin(c, this.w, this.h, this.IW, this.IH, this.W, this.H, _j.x, _j.y, dt, cut); velocity.setProjectionMatrix(this.U._p);
  }
  #stash() { const s = this.scene; this._st ||= { env: s.environment, en: s.environmentNode, fog: s.fog, fn: s.fogNode, bg: s.background }; s.environment = s.environmentNode = s.fog = s.fogNode = null; }
  #unstash() { const s = this.scene, t = this._st; if (!t) return; s.environment = t.env; s.environmentNode = t.en; s.fog = t.fog; s.fogNode = t.fn; this._st = null; }
  /** Final picture: read at every refresh. */
  #front() {
    const p = this.post, F = this.final, V = settings.v, calm = V.reduceFlashing ? .25 : 1; F.bloomGain.value = this.debug.bloom ? .1 * p.bloom * (V.bloomStrength ?? 1) : 0; F.saturation.value = p.saturation; F.tint.value.set(p.tint); F.vignette.value = p.vignette; F.aberration.value = p.aberration; F.grain.value = p.grain; F.dirt.value = p.dirt; F.sharpness.value = p.sharpness; F.fade.value = p.fade;
    if (typeof p.flash === 'number') F.flash.value.setScalar(p.flash * calm); else F.flash.value.copy(p.flash).multiplyScalar(calm); F.overlayOn.value = this.debug.overlay && this.overlay.active ? 1 : 0; this.exposure.compensation.value = p.exposure; this.exposure.auto.value = p.autoExposure;
  }
  /** Stage passes: read once per stage picture. */
  #looks() {
    const p = this.post, V = settings.v; if (this.haze) { this.haze.density.value = this.debug.haze ? p.haze : 0; this.haze.beamGain.value = this.haze.sunGain.value = p.godray; } this.fog.gain.value = p.fog; if (this.indirect) { this.indirect.aoOn.value = this.debug.ao ? 1 : 0; this.indirect.ssrOn.value = this.debug.ssr ? 1 : 0; this.indirect.giGain.value = this.debug.gi ? 1 : 0; }
    const on = this.dof && this.debug.dof && p.dofAperture > 0 && (V.dofStrength ?? 1) > 0; this._dof = on && this.dof.set(this.camera.fov, p.dofFocus, p.dofAperture, V.dofStrength ?? 1);
  }
  /** The whole frame at once. */
  render(show) {
    if (this.#held) return; const now = performance.now(); if (this._resizeAt && now > this._resizeAt) this.#resizeNow(); this.#cancel(); this.sliced = false; const j = this.#start(show, []);
    this.#enter(); try { while (j.next !== undefined) this.#slice(j); } catch (e) { this._job = j; this.#cancel(); throw e; } finally { this.#leave(); } this._done = j; this.present(show, { from: now });
  }
  /**
   * The stage's share of one refresh. sims: [{ name, run(show) }] stage updates (venue, band, crowd), run as slices of their own with a show whose dt and
   * events cover the time since their last turn. True when a new stage picture is ready.
   */
  advance(show, sims = []) {
    if (this.#held) return false; const now = this._from = performance.now(), p = this.pacer; if (this._resizeAt && now > this._resizeAt) this.#resizeNow(); this.sliced = true; this.backlog.add(show);
    const j = this._job ||= this.#start(this.backlog.take(show), sims), at = j.at++, all = this._rush || at >= p.k - 1;
    this.#enter(); try { while (j.next !== undefined && (all || (p.plan.get(j.next) ?? 0) <= at)) p.took(...this.#slice(j)); } catch (e) { this.#leave(); this.#cancel(); throw e; } finally { this.#leave(); }
    this.stats.sliceMs = performance.now() - now; if (j.next !== undefined) return false;
    this._job = null; this._done = j; this._rush = false; const iv = 1000 / (settings.get('targetFps') || Math.max(this.hz, 60)); this.stats.stageEvery = p.next(j.order, iv, { gpuFull: this.drs.scale <= this.drs.min + .001 && this.stats.gpuMs > this.drs.base * 1.1, max: Math.max(1, Math.min(4, Math.floor(1000 / iv / 38))) }); return true;
  }
  /**
   * The highway and the final picture on the canvas. Call at every refresh. stamp: the timestamp requestAnimationFrame gave; those lie on the display's
   * own beat, while the time this code gets its turn wanders by milliseconds on a busy machine and would be read as a faster or slower display.
   */
  present(show, { from = this._from, stamp } = {}) {
    if (this.#held) return; const now = performance.now(), at = stamp ?? now, r = this.renderer, P = this.profiler, raw = this._last && at > this._shown ? (at - this._shown) / 1000 : 1 / 60; this._last = now; this._shown = at; this.#pace(raw); this.pacer.shown(raw, 1000 / this.hz);
    this.clocks.next(); this.#front(); P.at = 'each'; if (this.final.overlayOn.value || this.warming) { this.late.on = this.compiled === true && !this.warming; try { this.overlay.render(r); } finally { this.late.on = false; } P.mark('overlay'); } this.final.render(r); P.mark('final'); P.shown(); if (this._done) { P.end(); this._done = null; }
    const S = this.stats, ms = performance.now() - (from ?? now); S.cpuMs = S.cpuMs ? S.cpuMs * .93 + ms * .07 : ms;
  }
  #start(show, sims) { const j = { gen: this.#stage(show, sims), next: undefined, at: 0, order: [] }; this.clocks.to('stage'); this.clocks.next(); this.clocks.to('front'); this.renderer.info.reset(); this.bundles.begin(); this.profiler.begin(); j.next = j.gen.next().value; return j; }
  #slice(j) { const n = j.next, t = performance.now(); this.profiler.at = n; const x = j.gen.next(); j.order.push(n); j.next = x.done ? undefined : x.value; return [n, performance.now() - t]; }
  /** Between slices everything is as if no stage were being drawn: three's counters, the camera's projection, matrix updates. */
  #enter() { this.late.on = this.compiled === true && !this.warming; this.clocks.to('stage'); if (this._frozen) this.scene.matrixWorldAutoUpdate = false; if (this._jitter) { this.camera.projectionMatrix.copy(this.U.proj.value); this.camera.projectionMatrixInverse.copy(this.U.projInv.value); } }
  #leave() { this.late.on = false; this.clocks.to('front'); if (this._frozen) this.scene.matrixWorldAutoUpdate = true; if (this._jitter) this.U.restore(this.camera); }
  #cancel() { const j = this._job; if (!j) return; this._job = null; j.gen.return(); this.profiler.end(true); this.bundles.part = null; this.renderer.autoClear = this.renderer.autoClearDepth = true; if (this._bg || this._st) this.#solidDone(); this.#thaw(); this.pendingCut = true; this._rush = true; }
  #thaw() { if (this._jitter) this.U.restore(this.camera); velocity.setProjectionMatrix(null); this.scene.matrixWorldAutoUpdate = true; this._jitter = this._frozen = false; }
  /** One stage picture. Every yield names the slice that follows and stands where no render state is open and the last finished picture is still whole. */
  *#stage(show, sims) {
    const r = this.renderer, s = this.scene, c = this.camera, P = this.profiler;
    for (const sim of sims) { yield sim.name; const late = this.late.on; this.late.on = false; sim.run(show); this.late.on = late; } /* a stage update that draws into a texture needs the result now */ if (sims.length) P.mark('stage');
    yield 'lights'; const dt = show?.dt ?? Math.min(.1, this._last ? (performance.now() - this._last) / 1000 : 1 / 60); if (this.#environment()) this.pendingCut = true; if (this.#giDirty && !this.#giJob && this.compiled) this.#buildGI();
    this.#sizes(); if (!c.parent) c.updateMatrixWorld(); c.getWorldDirection(_dir); _pos.setFromMatrixPosition(c.matrixWorld);
    const jump = this._cp && (this._cp.distanceTo(_pos) > Math.max(1.2, dt * 45) || this._cd.dot(_dir) < .9 || Math.abs(this._cf - c.fov) > 6); (this._cp ||= new THREE.Vector3()).copy(_pos); (this._cd ||= new THREE.Vector3()).copy(_dir); this._cf = c.fov; const cut = this.pendingCut || jump; this.pendingCut = false;
    s.updateMatrixWorld(); this._frozen = true; s.matrixWorldAutoUpdate = false; r.shadowMap.enabled = this.debug.shadows; this.#looks();
    this.rig.update(s, c, dt); P.mark('shadows + grid');
    yield 'bounce'; if (this.gi?.ready) { this.gi.update(this.#giWarm); if (this.#giWarm) { for (let i = 0; i < 6; i++) this.gi.update(); this.#giWarm = false; } } this.probes?.update(); P.mark('voxel light');
    if (this.mirrors.list.length) { yield 'mirrors'; this.mirrors.render(this.warming); P.mark('mirrors'); }
    yield 'solid'; this.#begin(dt, cut); this._jitter = true; this.frame++;
    if (this.gbuffer) {
      this.composite.prime(r, this.first?.target); this.#stash(); const laid = this.#depthFirst(); r.setMRT(this.gbuffer.mrt); const t = this.gbuffer.target; t.viewport.set(0, 0, this.w, this.h); r.setRenderTarget(t); r.transparent = false; this.bundles.on = !this.warming; const halves = this.sliced && this.bundles.supported && this.bundles.enabled && !this.warming;
      if (halves) { this.bundles.part = 0; r.autoClearDepth = !laid; r.render(s, c); r.autoClearDepth = true; this.#solidDone(); P.mark('g-buffer'); yield 'solid 2'; this.#solidMore(); r.render(s, c); r.autoClear = true; this.bundles.part = null; } else { r.autoClearDepth = !laid; r.render(s, c); r.autoClearDepth = true; } this.#solidDone(); P.mark(halves ? 'g-buffer 2' : 'g-buffer');
      yield 'light'; this.prep.render(r); P.mark('prep'); this.indirect.render(r, P.mark); if (this.haze) { this.haze.render(r, c, this.debug.haze ? this.rig.entries.length : 0); P.mark('haze'); }
      yield 'shade'; this.composite.render(r); P.mark('composite'); this.#transparents(); P.mark('transparent'); this.copyZ.render(r, this.rig.prevDepth, this.w >> 1, this.h >> 1);
      yield 'resolve'; this.taa.render(r); this.resolved.value = this.taa.node.value; P.mark('taau');
    } else { // drawn straight into the picture on screen, so without a break
      const laid = this.#depthFirst(), t = this.sceneTarget; t.viewport.set(0, 0, this.w, this.h); r.setMRT(this.colorMRT); r.setRenderTarget(t); r.transparent = false; r.autoClearDepth = !laid; r.render(s, c); r.autoClearDepth = r.transparent = true; r.setMRT(null); P.mark('forward'); this.prep.render(r);
      if (this.haze && this.debug.haze) { this.haze.render(r, c, this.rig.entries.length); this.hazeAdd.render(r, this.color, this.w, this.h, false); } P.mark('haze'); this.#transparents(); P.mark('transparent');
    }
    this.#thaw(); this.mips.render(r); this.exposure.render(r); P.mark('mips + exposure'); this.bloom.render(r); P.mark('bloom'); if (this._dof || (this.warming && this.dof)) { this.dof.render(r); P.mark('dof'); } this.final.dofOn.value = this._dof ? 1 : 0;
    this.motionBlur?.render(r, !!settings.get('motionBlur') || this.warming === true, this.taa.node.value); // from here on the new picture is on screen
    const S = this.stats; S.lights = this.rig.stats.lights; S.shadowMaps = this.rig.stats.shadowMaps + this.rig.stats.cascades;
  }
  /** True when the depth of the still scenery is in place and must be kept. */
  #depthFirst() { const laid = this.first !== null && this.debug.depthFirst && this.first.render(this.renderer, this.camera, this.rig.shadowRenderer.casters, this.w, this.h, this.warming); if (laid) this.profiler.mark('depth first'); return laid; }
  /** The two halves of the G-buffer pass share one target; between them no state may stay open. */
  #solidDone() { const r = this.renderer; this.bundles.on = false; r.transparent = true; r.setMRT(null); this.#unstash(); const b = this._bg; if (b) { this.scene.background = b[0]; this.scene.backgroundNode = b[1]; this._bg = null; } }
  #solidMore() { const r = this.renderer, s = this.scene; this.#stash(); this._bg = [s.background, s.backgroundNode]; s.background = null; s.backgroundNode = null; r.setMRT(this.gbuffer.mrt); r.setRenderTarget(this.gbuffer.target); r.transparent = false; r.autoClear = false; this.bundles.on = true; this.bundles.part = 1; }
  #transparents() {
    const r = this.renderer, s = this.scene, t = this.color, bg = s.background, bn = s.backgroundNode, ac = r.autoClear; s.background = null; s.backgroundNode = null; t.viewport.set(0, 0, this.w, this.h); r.setMRT(this.colorMRT); r.setRenderTarget(t); r.autoClear = false; r.opaque = false; r.render(s, this.camera); r.opaque = true; r.autoClear = ac; r.setMRT(null); s.background = bg; s.backgroundNode = bn;
  }
  #pace(raw) { // frame rate, frame budget, and a display that turns out faster or slower than at start (moved to another monitor)
    const S = this.stats; this.hz = this.meter.add(raw, Math.max(S.gpuMs, S.cpuMs)); S.fps = this.meter.fps; if (this._dpr !== undefined && this._dpr !== devicePixelRatio && !this._resizeAt) this._resizeAt = performance.now() + SETTLE;
    const f = settings.get('targetFps') || Math.max(this.hz, 60); this.drs.base = 1000 / f * .84; if ((this.lazy || !this.profiler.supported) && !settings.get('renderScale') && !this.fixedScale && this.compiled) this.drs.sample(this.lazy ? this.missed.next(this.pacer.miss, raw, this.drs.base) : raw * 1000 * .8);
    if (this.auto && (this.drs.over > 18 || this.drs.slack > 1) && !this._sagged) { this._sagged = true; const i = TIER_ORDER.indexOf(this.tier); if (i > 0) { cacheTier(this.renderer, TIER_ORDER[i - 1], this.stats.gpuMs); this.emit('overload', { tier: this.tier, suggest: TIER_ORDER[i - 1] }); } }
  }

  // ---------- recovery ----------
  async #onLost(info) {
    if (this.lost || this.disposed) return; this.lost = true; this.emit('lost', info); const t = performance.now(); this.losses = this.losses.filter(x => t - x < 60000); this.losses.push(t); await new Promise(f => setTimeout(f, 350));
    try { this.#teardown(); this.rig.dispose(); this.overlay.dispose(); } catch { } const old = this.renderer, loop = old.getAnimationLoop?.(); old.domElement.remove(); try { old.dispose(); } catch { }
    const keep = { scene: this.overlay.scene, camera: this.overlay.camera }; let t2 = this.tier; if (this.losses.length > 1) t2 = TIER_ORDER[Math.max(0, TIER_ORDER.indexOf(t2) - 1)]; const gl = this.losses.length > 3; if (gl) t2 = 'low';
    await this.#createRenderer(gl); this.overlay = null; this.mirrors = null; this.fog = null; this.#build(t2); Object.assign(this.overlay, keep); this.lost = false; if (this.venue) { const v = this.venue; this.setVenue(v); } this.#needGI(); if (loop) this.renderer.setAnimationLoop(loop); this.emit('restored', { tier: t2, renderer: this.renderer }); if (this.venue && this.compiled) this.compile().catch(e => { console.error(e); });
  }
  dispose() { this.disposed = true; this._ro?.disconnect(); this.setVenue(null); this.#teardown(); this.overlay.dispose(); this.mirrors.dispose(); this.rig.dispose(); this.renderer.dispose(); this.renderer.domElement.remove(); this.clear(); }
}
