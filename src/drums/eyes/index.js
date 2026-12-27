import { Emitter } from '../../core/events.js';
import { settings as shared } from '../../core/settings.js';
import { J } from '../joints.js';
import { Camera } from './camera.js';
import { Watch, STATES, TIPS, tips, plain } from './watch.js';
import makeEyes from './eyes.worker.js?worker';
import makeLimb from './limb.worker.js?worker';
import { Steady } from './move.js';
export { STATES, TIPS, Steady };
/** When another camera is worth a try. */
const NOPIC = ['busy', 'failed', 'asleep', 'lost', 'placeholder', 'frozen', 'covered'];
/**
 * The drum camera: camera + body tracker on their own threads. Pictures never leave them; only joint positions come out.
 *
 *   const eyes = createEyes();
 *   await eyes.cameras()                      [{deviceId, label, remembered}] best first; labels are '' until the camera has been allowed once
 *   await eyes.open({deviceId?, flip?})       from a click. Without deviceId: the remembered camera, else the best match. true = pictures are coming
 *   eyes.close()                              stops the camera at once and frees both workers
 *   eyes.warm()                               loads the networks early (a drum menu is open) so that open() feels instant
 *   eyes.on('frame', f)                       docs/DRUMS.md joints frame {t, dt, w, h, kp, ok} + move [dx, dy, zoom]: how the camera itself moved since the last frame, in kp units; exactly 0 while it stands still.
 *                                             + tip [x, y, confidence of the stick's end in the left hand, the same for the right], in kp units; confidence 0 = no stick seen
 *                                             new Steady().push(f) (exported here) gives the joints as a camera that never moved would see them: use those for speeds
 *   eyes.on('state', s) / eyes.state          {id, hint, ok, tips:[{id, text}], label, width, height, fps, other}. other: {deviceId, label} of a camera to offer when this one gives no picture, else null. id: see STATES in watch.js; 'on' = a player is tracked
 *   eyes.on('error', {message})               something broke that a hint cannot fix
 *   eyes.preview                              MediaStream for a <video> (show it mirrored: transform: scaleX(-1), unless flip) or null
 *   eyes.stats                                {fps, ms, age, dropped, frames}: pictures per second, work per picture, ms from capture to joints, pictures the camera sent that nobody looked at
 *   eyes.seen                                 {hands, knees, feet} booleans + level {…0..1}: what the camera has seen of the player in the last second
 *   eyes.mirror(on)                           the camera app already sends a mirror image
 */
export function createEyes({ settings = shared } = {}) { return new Eyes(settings); }
class Eyes extends Emitter {
  constructor(settings) {
    super(); this.settings = settings; this.cam = new Camera({ wanted: () => settings.get('drumCamera') || '', remember: (l) => l && settings.set('drumCamera', l) }); this.worker = null; this.helpers = []; this.flip = false; this.watch = new Watch(); this.dark = 0; this.clear();
    this.state = { id: 'off', hint: '', ok: false, tips: [], label: '', width: 0, height: 0, fps: 0, other: null }; this.cam.on('state', (id) => this.say(id)); this.cam.on('track', (t) => this.attach(t)); this.cam.on('gone', () => this.detach()); this.cam.on('devices', () => this.emit('devices'));
  }
  clear() { this.seen = { hands: false, knees: false, feet: false, level: { hands: 0, knees: 0, feet: 0 } }; this.count = 0; this.total = 0; this.ms = 0; this.age = 0; this.rate = 0; this.last = -1; this.lastAt = 0; this.goodAt = -1; this.ever = false; this.advice = new Map(); }
  cameras() { return this.cam.list(); }
  get preview() { return this.cam.stream; }
  get active() { return this.cam.active; }
  get stats() { const s = this.cam.track?.stats, dropped = s ? Math.max(0, (s.totalFrames || 0) - (this.base || 0) - this.count) : Math.max(0, this.total - this.count); return { fps: this.rate, ms: this.ms, age: this.age, dropped, frames: this.count }; }
  /** The network files are part of the page; this unpacks them on three threads: the body network, and two for the close looks at hands and feet. */
  warm() {
    if (this.worker) return this.ready; const w = this.worker = makeEyes(), ports = [0, 1].map(() => { const h = makeLimb(), ch = new MessageChannel(); this.helpers.push(h); h.postMessage({ port: ch.port1 }, [ch.port1]); return ch.port2; });
    this.ready = new Promise((ok, no) => { w.onmessage = ({ data }) => { if (w !== this.worker) return; if (data.type === 'ready') { this.loadMs = data.ms; ok(true); } else if (data.type === 'error' && data.fatal) { no(new Error(data.message)); this.broke(data.message); } else this.hear(data); }; w.onerror = (e) => { no(new Error(e.message)); this.broke(e.message); }; }); this.ready.catch(() => {});
    w.postMessage({ type: 'start', flip: this.flip, origin: performance.timeOrigin, ports }, ports); return this.ready;
  }
  async open({ deviceId = '', flip } = {}) { if (flip !== undefined) this.mirror(flip); this.warm(); if (!this.timer) this.timer = setInterval(() => this.tick(), 250); return this.cam.open({ deviceId }); }
  close() { clearInterval(this.timer); this.timer = 0; this.cam.close(); this.worker?.terminate(); for (const h of this.helpers) h.terminate(); this.worker = null; this.helpers = []; this.clear(); }
  mirror(on) { this.flip = !!on; this.worker?.postMessage({ type: 'flip', flip: this.flip }); }
  broke(message) { this.emit('error', { message }); }
  attach(t) {
    this.watch = new Watch(); this.clear(); this.lastAt = performance.now(); this.openAt = this.lastAt; const s = t.getSettings(); this.base = t.stats?.totalFrames || 0; Object.assign(this.state, { label: t.label, width: s.width || 0, height: s.height || 0, fps: Math.round(s.frameRate || 0) }); const w = this.worker; if (!w) return;
    if (globalThis.MediaStreamTrackProcessor) { const p = new MediaStreamTrackProcessor({ track: t, maxBufferSize: 1 }); w.postMessage({ type: 'camera', readable: p.readable }, [p.readable]); return; }
    // browsers without it: a hidden video hands over each new picture
    const v = this.video = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = this.cam.stream; v.play().catch(() => {}); const next = (now, m) => { if (this.video !== v) return; v.requestVideoFrameCallback(next); try { const at = m.captureTime || now, f = new VideoFrame(v, { timestamp: Math.round(at * 1000) }); this.worker.postMessage({ type: 'frame', frame: f, at }, [f]); } catch { } }; v.requestVideoFrameCallback(next);
  }
  detach() { if (this.video) { this.video.srcObject = null; this.video = null; } }
  hear(d) {
    if (d.type === 'error') { this.broke(d.message); return; } if (d.type !== 'frame' || !this.cam.track) return; const now = performance.now(); this.lastAt = now; this.count++; if (d.dt > 0 && d.dt < 1500) { this.total += Math.max(1, Math.round(d.dt / Math.max(8, this.watch.gap || 33))); this.rate = this.rate ? this.rate + (1000 / d.dt - this.rate) * .05 : 1000 / d.dt; } this.ms = this.ms ? this.ms + (d.ms - this.ms) * .05 : d.ms; this.age = this.age ? this.age + (d.age - this.age) * .05 : d.age;
    Object.assign(this.watch, d.watch); this.others = d.others; if (d.ok) { this.goodAt = now; this.ever = true; } const s = this.seen; for (const k in s.level) { s.level[k] = d.seen[k]; s[k] = s.level[k] > (s[k] ? .3 : .45); } this.kp = d.kp; this.aspect = d.w / d.h; this.state.width = d.w; this.state.height = d.h;
    this.emit('frame', { t: d.t, dt: d.dt, w: d.w, h: d.h, kp: d.kp, ok: d.ok, move: d.move, tip: d.tip }); if (this.count === 1 || !d.ok !== !this.wasOk) { this.wasOk = d.ok; this.tick(); }
  }
  /** Four times a second: is everything all right, and if not, what should the player do? */
  tick() {
    if (!this.cam.track) return; const now = performance.now(), quiet = now - this.lastAt; if (quiet > (this.count ? 1500 : 6000)) { this.cam.asleep(); return; } if (!this.count) return; if (this.cam.id === 'asleep') this.cam.awake();
    const gone = this.goodAt < 0 ? now - this.openAt + 700 : now - this.goodAt, id = this.watch.verdict({ gone, seenEver: this.ever, label: this.cam.label }); this.dark = this.watch.mean < 45 ? this.dark + 1 : 0; if (this.dark === 10) this.cam.brighter();
    const say = id === 'on' && this.kp ? tips({ kp: this.kp, aspect: this.aspect, seen: now - this.openAt > 2500 ? this.seen : null, watch: this.watch, others: this.others > .5 ? 1 : 0, full: this.state.fps || 30, label: this.cam.label }) : [], a = this.advice; for (const k of Object.keys(TIPS)) a.set(k, Math.max(0, Math.min(8, (a.get(k) || 0) + (say.includes(k) ? 1 : -1)))); const shown = new Set(this.state.tips.map(t => t.id)); this.say(id, id === 'on' ? Object.keys(TIPS).filter(k => a.get(k) >= (shown.has(k) ? 1 : 5)) : []);
  }
  say(id, list = []) {
    const s = this.state, fps = Math.round(this.rate) || s.fps, other = NOPIC.includes(id) ? this.cam.other() : null, key = id + '|' + list.join() + '|' + this.cam.label + '|' + (other?.label || ''); if (id === 'starting' && this.count) return; if (key === this.key) { s.rate = fps; return; } this.key = key;
    this.state = { ...s, id, hint: (STATES[id] ?? '') + (other ? ` Or use "${plain(other.label, true)}" instead.` : ''), other, ok: id === 'on', tips: list.map(k => ({ id: k, text: TIPS[k] })), label: this.cam.label || s.label, fps: s.fps }; this.emit('state', this.state);
  }
}
export { J };
