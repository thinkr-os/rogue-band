// A drummer who does not exist, in front of a camera that does not exist. Same surface as createDrums() from src/drums/index.js: eyes, strike, kit, start, stop, on,
// fitSoundcheck. He stands in a drawn room (a canvas stream, never a device), and he drums what the screen in front of him asks for.
import { Emitter } from '../src/core/events.js';
import { rng } from '../src/core/rng.js';
import { DRUM_LANES, KICK, CRASH, FLOOR, TOM } from '../src/drums/lanes.js';
import { J, JOINT_COUNT } from '../src/drums/joints.js';
import { median } from '../src/ui/drums/plan.js';
const W = 1280, H = 720, A = W / H, mix = (a, b, u) => a + (b - a) * u, smooth = (u) => u * u * (3 - 2 * u), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Where he stands: x, height of the shoulders, shoulder width, all in picture heights. */
export const PLACES = { good: { x: .86, y: .3, sw: .165 }, close: { x: .9, y: .5, sw: .37 }, far: { x: .9, y: .46, sw: .075 }, nofeet: { x: .88, y: .4, sw: .215 }, waist: { x: .88, y: .5, sw: .28 }, side: { x: .2, y: .3, sw: .165 } };

export class FakeDrummer {
  constructor({ place = 'good', seed = 3, jitter = 11, lefty = false } = {}) { this.p = { ...PLACES[place] }; this.r = rng(seed); this.jitter = jitter; this.lefty = lefty; this.L = []; this.R = []; this.K = []; this.gone = this.up = this.cross = this.still = null; this.lost = new Set(); this.pos = { L: [-.55, 1.02], R: [.55, 1.02] }; }
  gauss() { return Math.sqrt(-2 * Math.log(1 - this.r())) * Math.cos(6.283 * this.r()); }
  /** Hit `lane` at `t`. Which hand: the nearer one, unless it is busy. */
  strike(lane, t, velocity = .75) {
    const e = { lane, t: t + this.gauss() * this.jitter, velocity, limb: 'kick' }; if (lane === KICK) this.K.push(e); else { let l = lane === CRASH || lane === FLOOR || lane === TOM ? 'R' : 'L'; if (this.lefty) l = l === 'L' ? 'R' : 'L'; const busy = this[l].at(-1); if (busy && Math.abs(busy.t - e.t) < 150) l = l === 'L' ? 'R' : 'L'; e.limb = l; this[l].push(e); this[l].sort((a, b) => a.t - b.t); } return e;
  }
  pad(l) { const h = DRUM_LANES[l].air; return [h[0] * (this.lefty ? -1 : 1), h[1]]; }
  hand(side, t) {
    const s = side === 'R' ? 1 : -1, rest = [s * .55, 1.02 + Math.sin(t / 900 + s) * .02], within = (x) => x && t >= x[0] && t < x[1]; if (within(this.up)) { const u = smooth(clamp((t - this.up[0]) / 260)); return [mix(rest[0], s * .8, u), mix(rest[1], -1.45, u)]; } if (within(this.cross)) return [-s * .35, .55];
    const q = this[side]; while (q.length > 2 && q[1].t < t - 900) q.shift(); const n = q.find(x => x.t > t), p = q.findLast(x => x.t <= t), a = p ? this.pad(p.lane) : rest; if (n) { const from = Math.max(p ? p.t : 0, n.t - 460), u = clamp((t - from) / (n.t - from)), b = this.pad(n.lane), lift = Math.sin(Math.PI * Math.min(1, u ** .75)) * .5; return [mix(a[0], b[0], smooth(u)), mix(a[1], b[1], smooth(u)) - lift]; }
    if (!p) return rest; const u = smooth(clamp((t - p.t - 500) / 700)); return [mix(a[0], rest[0], u), mix(a[1], rest[1], u) - .14 * clamp((t - p.t) / 120) * (1 - u)];
  }
  /** Joints of the body at real time t. */
  pose(t) {
    const kp = new Float32Array(JOINT_COUNT * 3), { x, y, sw } = this.p, sway = Math.sin(t / 1300) * .006, away = this.gone && t >= this.gone[0] && t < this.gone[1], K = this.K; while (K.length > 2 && K[1].t < t - 900) K.shift(); const set = (n, px, py, c = .92) => { const i = J[n] * 3; kp[i] = x + sway + px * sw; kp[i + 1] = y + py * sw; const out = kp[i + 1] > 1.01 || kp[i] < -.02 || kp[i] > A + .02; kp[i + 2] = away || this.lost.has(n) ? .04 : out ? .1 : c - .05 * this.r(); };
    set('nose', 0, -.92); for (const [n, s] of [['L', -1], ['R', 1]]) {
      const h = this.hand(n, t), ex = mix(s * .5, h[0], .5) + s * .22, ey = mix(0, h[1], .5) + (h[1] < 0 ? -.05 : .24); set('shoulder' + n, s * .5, 0); set('elbow' + n, ex, ey); set('wrist' + n, mix(ex, h[0], .86), mix(ey, h[1], .86)); set('hand' + n, h[0], h[1], .85); set('hip' + n, s * .33, 1.62);
      const near = (n === 'R') !== this.lefty ? K.find(k => k.t > t - 90 && k.t < t + 190) : null, lift = near ? near.t > t ? Math.sin(Math.PI * clamp(1 - (near.t - t) / 190) ** .7) * .22 : 0 : 0; set('knee' + n, s * .42, 2.6 - lift * .8); set('ankle' + n, s * .4, 3.55 - lift); set('toe' + n, s * .62, 3.72 - lift * .3);
    }
    return { kp, ok: !away };
  }
}

/** Sensor noise: a few grey levels, new every frame, as every real camera has it. */
let noise = null; const grain = (g) => { if (!noise) { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), x = c.getContext('2d'), d = x.createImageData(64, 64); for (let i = 0; i < 4096; i++) { d.data.fill(Math.random() < .5 ? 0 : 255, i * 4, i * 4 + 3); d.data[i * 4 + 3] = Math.random() * 9; } x.putImageData(d, 0, 0); noise = g.createPattern(c, 'repeat'); } return noise; };
/** The room, drawn the way a cheap webcam sees it. x is NOT mirrored here: a camera does not mirror, the page does. */
function room(g, f, { dark = 1, t }) {
  const px = (i) => (A - f.kp[i * 3]) * H, py = (i) => f.kp[i * 3 + 1] * H, w = g.createLinearGradient(0, 0, W, H); w.addColorStop(0, '#a8927a'); w.addColorStop(.6, '#7d6a58'); w.addColorStop(1, '#4d4038'); g.fillStyle = w; g.fillRect(0, 0, W, H); g.fillStyle = '#3e3028'; g.fillRect(0, H * .86, W, H * .14); g.fillStyle = '#d9e2e6'; g.fillRect(70, 70, 210, 280); g.fillStyle = '#8fa5b0'; g.fillRect(84, 84, 86, 252); g.fillRect(180, 84, 86, 252); g.fillStyle = '#2e4b52'; g.fillRect(980, 90, 170, 230); g.fillStyle = '#c96f3b'; g.beginPath(); g.arc(1065, 190, 52, 0, 7); g.fill(); g.fillStyle = '#58402f'; g.fillRect(900, 420, 320, 200); g.fillStyle = '#6d5140'; g.fillRect(912, 432, 296, 50); g.fillRect(912, 496, 296, 50);
  if (f.ok) {
    const sw = Math.abs(px(J.shoulderR) - px(J.shoulderL)), line = (l, wd, c) => { g.strokeStyle = c; g.lineWidth = wd; g.lineCap = g.lineJoin = 'round'; g.beginPath(); l.forEach((i, k) => k ? g.lineTo(px(i), py(i)) : g.moveTo(px(i), py(i))); g.stroke(); };
    for (const s of ['L', 'R']) { line([J['hip' + s], J['knee' + s], J['ankle' + s]], sw * .34, '#27303f'); line([J['ankle' + s], J['toe' + s]], sw * .2, '#ddd6cc'); } g.fillStyle = '#35363c'; g.beginPath(); g.moveTo(px(J.shoulderL) + sw * .16, py(J.shoulderL) - sw * .1); g.lineTo(px(J.shoulderR) - sw * .16, py(J.shoulderR) - sw * .1); g.lineTo(px(J.hipR) - sw * .1, py(J.hipR) + sw * .1); g.lineTo(px(J.hipL) + sw * .1, py(J.hipL) + sw * .1); g.fill();
    g.fillStyle = '#b98a6a'; g.fillRect(px(J.nose) - sw * .14, py(J.nose), sw * .28, sw * .85); g.beginPath(); g.ellipse(px(J.nose), py(J.nose) - sw * .06, sw * .31, sw * .42, 0, 0, 7); g.fill(); g.fillStyle = '#3a2a20'; g.beginPath(); g.ellipse(px(J.nose), py(J.nose) - sw * .24, sw * .34, sw * .28, 0, Math.PI, 0); g.fill();
    for (const s of ['L', 'R']) { line([J['shoulder' + s], J['elbow' + s]], sw * .24, '#35363c'); line([J['elbow' + s], J['wrist' + s], J['hand' + s]], sw * .17, '#b98a6a'); }
  }
  if (dark < 1) { g.fillStyle = `rgba(6,5,10,${1 - dark})`; g.fillRect(0, 0, W, H); } g.fillStyle = `rgba(255,255,255,${.03 + .02 * Math.sin(t / 70)})`; g.fillStyle = grain(g); g.setTransform(1, 0, 0, 1, Math.random() * 64 | 0, Math.random() * 64 | 0); g.fillRect(-64, -64, W + 64, H + 64); g.setTransform(1, 0, 0, 1, 0, 0);
}
/** What Camo sends while no phone is there: a still card. */
const card = (g) => { g.fillStyle = '#20242c'; g.fillRect(0, 0, W, H); g.fillStyle = '#e8edf5'; g.font = '600 54px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.save(); g.fillText('Connect your phone', W / 2, H / 2 + 80); g.fillStyle = '#5a93ff'; g.beginPath(); g.roundRect(W / 2 - 46, H / 2 - 150, 92, 160, 18); g.fill(); g.restore(); };
const CAMS = [{ deviceId: 'a1', label: 'Camo' }, { deviceId: 'b2', label: 'HD Pro Webcam C920 (046d:082d)' }], STOP = { denied: 'denied', dismissed: 'denied', blocked: 'blocked', none: 'nocamera', busy: 'busy' }, WAIT = new Set(['nocamera', 'busy', 'lost', 'asleep']);

/** The same surface as src/drums/eyes/index.js: open() answers true or false, trouble arrives as a state id, and a camera that went away is fetched again. */
class MockEyes extends Emitter {
  state = { id: 'off', hint: '', ok: false, tips: [], label: '' }; preview = null; stats = { fps: 0, ms: 9, age: 12, dropped: 0, frames: 0 }; seen = { hands: false, knees: false, feet: false, level: {} }; opens = 0; closes = 0; warms = 0; active = false;
  constructor(m) { super(); this.m = m; this.canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }); this.g = this.canvas.getContext('2d', { alpha: false }); }
  async cameras() { return this.m.mode === 'none' ? [] : CAMS.map(c => ({ ...c, label: this.m.permission === 'granted' ? c.label : '', remembered: c.label === this.m.settings.get('drumCamera') })); }
  warm() { this.warms++; return Promise.resolve(true); } mirror(on) { this.flip = !!on; }
  async open({ deviceId = '', flip } = {}) { this.opens++; this.active = true; this.choice = deviceId; if (flip !== undefined) this.flip = flip; return this.#get(false); }
  async #get(quiet) {
    this.#drop(); const m = this.m, run = this.run = {}; if (!quiet) this.#say(m.permission === 'prompt' ? 'asking' : 'starting'); if (m.mode === 'dismissed') { await new Promise(r => setTimeout(r, m.wake)); if (run === this.run) this.#say('denied'); return false; } if (m.permission === 'prompt') { const yes = await new Promise(ok => { m.answer = (y) => { m.permission = y ? 'granted' : 'denied'; ok(y); }; if (m.autoAllow !== null) setTimeout(() => m.answer(true), m.autoAllow); }); if (run !== this.run) return false; if (!yes) { this.#say('denied'); return false; } }
    await new Promise(r => setTimeout(r, m.wake)); if (run !== this.run) return false; if (m.mode === 'model') { this.emit('error', { message: 'wasm: tracker model failed to start' }); } if (STOP[m.mode]) return this.#fail(STOP[m.mode]);
    const want = CAMS.find(c => c.deviceId === this.choice) || CAMS.find(c => c.label === m.settings.get('drumCamera')) || CAMS[0]; this.state = { ...this.state, label: want.label }; if (this.choice) m.settings.set('drumCamera', want.label); this.preview = this.canvas.captureStream(30); this.#say('starting'); if (m.mode === 'model') return true;
    this.stats.fps = m.fps; let last = 0; this.timer = setInterval(() => { const now = performance.now(); if (now - last < 1000 / m.fps - 4) return; const dt = last ? now - last : 1000 / m.fps; last = now; this.#frame(now, dt); }, 8); return true;
  }
  #fail(id) { this.#say(id); if (WAIT.has(id)) { clearTimeout(this.retry); this.retry = setTimeout(() => this.active && this.#get(true), 700); } return false; }
  #frame(now, dt) {
    const m = this.m; if (m.mode === 'lost' || m.mode === 'asleep') { this.#drop(); this.#fail(m.mode); return; } if (m.mode === 'card') { card(this.g); this.#say('placeholder'); this.emit('frame', { t: now, dt, w: W, h: H, kp: new Float32Array(JOINT_COUNT * 3), ok: false }); return; } if (m.mode === 'covered') { this.g.fillStyle = '#000'; this.g.fillRect(0, 0, W, H); this.g.fillStyle = grain(this.g); this.g.fillRect(0, 0, 200 + Math.random() * 300, H); this.#say('covered'); this.emit('frame', { t: now, dt, w: W, h: H, kp: new Float32Array(JOINT_COUNT * 3), ok: false }); return; }
    const p = m.man.pose(now - m.delay); room(this.g, p, { dark: m.mode === 'dark' ? .13 : 1, t: now }); const c = (n) => p.kp[J[n] * 3 + 2] > .4; Object.assign(this.seen, { hands: c('wristL') && c('wristR'), knees: c('kneeR'), feet: c('ankleR') }); if (m.mode === 'frozen') return; this.stats.frames++; this.#say(p.ok ? 'on' : 'nobody'); this.emit('frame', { t: now, dt, w: W, h: H, kp: p.kp, ok: p.ok });
  }
  /** The camera moves by itself: 'follow' | 'moving' | ''. */
  sway(id) { this.state = { ...this.state, tips: id ? [{ id, text: id }] : [] }; this.emit('state', this.state); }
  #say(id) { if (this.state.id === id) return; const none = ['busy', 'failed', 'asleep', 'lost', 'placeholder', 'frozen', 'covered'].includes(id); this.state = { ...this.state, id, ok: id === 'on', other: none ? CAMS.find(c => c.label !== this.state.label) : null }; this.emit('state', this.state); }
  #drop() { clearInterval(this.timer); clearTimeout(this.retry); this.run = null; if (this.preview) for (const t of this.preview.getTracks()) t.stop(); this.preview = null; }
  close() { const was = this.active; this.active = false; this.#drop(); if (was) this.closes++; this.#say('off'); }
}

/** ?eyes=ok|ask|denied|dismissed|blocked|none|busy|model|card|covered|frozen|lost|asleep|dark|good|close|far|nofeet|waist|side|nobody  &slow=1 (15 fps)  &miss=tom,kick (never seen) */
export class MockDrums extends Emitter {
  constructor({ input, audio, settings, mode = 'ok', fps = 30, delay = 118, miss = [], jitter, permission = 'granted', autoAllow = null, wake = 260, eyes } = {}) {
    super(); this.input = input; this.settings = settings; this.mode = mode; this.fps = fps; this.delay = delay; this.miss = new Set(miss); this.permission = mode === 'ask' || mode === 'dismissed' ? 'prompt' : permission; this.autoAllow = autoAllow; this.wake = wake; this.man = new FakeDrummer({ place: PLACES[mode] ? mode : 'good', jitter, lefty: settings.get('drumLefty') }); if (mode === 'nobody') this.man.gone = [0, Infinity]; this.eyes = eyes ? eyes(settings) : new MockEyes(this); this.player = 0; this.running = false; this.sent = []; this.eyes.on('frame', f => this.emit('frame', f));
    this.strike = { fit: null, kick: 'auto', setKick: (m) => { this.strike.kick = m; }, reset() { } }; this.sounds = 0; this.kit = { styles: [{ id: 'song', name: 'Suits the song' }, { id: 'rock', name: 'Rock' }, { id: 'machine', name: 'Drum machine' }], hit: () => { this.sounds++; }, setStyle: (s) => { this.style = s; }, setVolume: (v) => { this.volume = v; }, miss() { }, dispose() { } }; this.timer = setInterval(() => this.#tick(), 8); this.queue = [];
  }
  start({ player = 0 } = {}) { this.player = player; this.running = true; } stop() { this.running = false; this.queue.length = 0; }
  /** He hits `lane` at performance.now() time t: the camera sees it `delay` later, the model says so another 30 ms later. */
  hit(lane, t = performance.now() + 260, velocity = .75) { const s = this.man.strike(lane, t, velocity); if (this.miss.has(DRUM_LANES[lane].id)) return s; const e = { type: 'hit', player: this.player, time: s.t + this.delay + this.man.gauss() * 6, lane, velocity, limb: s.limb, conf: .9, source: 'camera' }; this.queue.push({ at: s.t + this.delay + 30, e }); return s; }
  handsUp(ms = 1300, from = performance.now()) { this.man.up = [from, from + ms]; } walkOff(ms = Infinity) { this.man.gone = [performance.now(), performance.now() + ms]; } comeBack() { this.man.gone = null; }
  #tick() {
    const now = performance.now(), plan = globalThis.ui?.router?.cur?.plan; if (this.running && plan && plan !== this.plan) { this.plan = plan; for (const h of plan.hits) if (h.t > now) this.hit(h.lane, h.t); if (plan.kind === 'up') this.handsUp(plan.to - plan.from - 300, plan.from); }
    while (this.queue.length && this.queue[0].at <= now) { const { e } = this.queue.shift(); if (this.running && this.eyes.preview) { this.sent.push(e); this.emit('hit', e); } } this.queue.sort((a, b) => a.at - b.at);
  }
  /** Stand-in arithmetic on the hits he made up; the real one works on the joints. */
  fitSoundcheck = (frames, plan) => {
    this.gotFrames = frames.length; this.gotPlan = plan; const off = [], lanes = {}, falseHits = plan.steps.filter(s => s.kind === 'still').reduce((n, s) => n + this.sent.filter(e => e.time - this.delay > s.from && e.time - this.delay < s.to).length, 0); for (const s of plan.steps) for (const h of s.hits) { const l = lanes[h.lane] ??= { seen: 0, asked: 0 }; l.asked++; const e = this.sent.find(x => x.lane === h.lane && Math.abs(x.time - this.delay - h.t) < 180); if (e) { l.seen++; off.push(e.time - h.t); } }
    if (off.length < 6) return null; const m = median(off); return { version: 1, offsetMs: m, spreadMs: 1.4826 * median(off.map(x => Math.abs(x - m))), lanes, falseHits, pads: Object.fromEntries(DRUM_LANES.slice(0, 5).map((d, i) => [i, this.man.pad(i)])) };
  };
}
