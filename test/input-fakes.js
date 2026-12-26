/**
 * Fake hardware for the input tests, usable in Node (virtual clock) and in the browser (real clock).
 * A Guitar has physical state; a Wiring turns that state into gamepad axes/buttons or HID report bytes, the way various real controllers do.
 */
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Guitar {
  constructor(seed = 1) { this.r = rng(seed); this.f = [0, 0, 0, 0, 0]; this.up = 0; this.down = 0; this.w = 0; this.t = 0; this.star = 0; this.power = 0; this.pause = 0; this.side = 0; this.queue = []; this.n = 0; }
  noise(a) { return (this.r() + this.r() + this.r() - 1.5) * a / 1.5; }
  at(time, fn) { let i = this.queue.length; while (i && this.queue[i - 1].time > time) i--; this.queue.splice(i, 0, { time, fn }); return this; }
  /** Apply everything that physically happened up to `now`. */
  advance(now) { let ch = false; while (this.queue.length && this.queue[0].time <= now) { this.queue.shift().fn(this); ch = true; } return ch; }
  // Gestures, all scheduled in absolute ms.
  fret(l, t, dur = 110) { return this.at(t, g => g.f[l] = 1).at(t + dur, g => g.f[l] = 0); }
  strum(dir, t, dur = 45) { const k = dir > 0 ? 'down' : 'up'; return this.at(t, g => g[k] = 1).at(t + dur, g => g[k] = 0); }
  glide(key, from, to, t, dur, steps = Math.ceil(dur / 4)) { for (let i = 1; i <= steps; i++) this.at(t + dur * i / steps, g => g[key] = from + (to - from) * i / steps); return this; }
  tap(key, t, dur = 110) { return this.at(t, g => g[key] = 1).at(t + dur, g => g[key] = 0); }
}
const hat = (g) => g.up ? (g.side < 0 ? 7 : g.side > 0 ? 1 : 0) : g.down ? 4 : g.side > 0 ? 2 : g.side < 0 ? 6 : -1;
const hatAxis = (g, idle = 8) => { const h = hat(g); return (h < 0 ? idle : h) / 3.5 - 1; };
const q = (v, bits = 8) => { const n = 2 ** bits - 1; return Math.round((v + 1) / 2 * n) / n * 2 - 1; };
const B = (n, on) => Array.from({ length: n }, (_, i) => on.includes(i) ? 1 : 0);

/** wire(guitar) → {buttons, axes}. `noisy`: the pad changes on every sample. */
export const PADS = {
  xinput: { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', noisy: true, wire: (g) => { const b = [g.f[0], g.f[1], g.f[3], g.f[2], g.f[4], 0, 0, 0, g.star, g.pause, 0, g.power, g.up, g.down, g.side < 0 ? 1 : 0, g.side > 0 ? 1 : 0, 0]; return { buttons: b, axes: [0, 0, q(-1 + g.w * 1.9, 16), q(-g.t * .95 + g.noise(.05), 16)] }; } },
  hatStrum: { id: 'Guitar Controller (Vendor: 2ff4 Product: 0a10)', mapping: '', wire: (g) => { const b = B(13, []); b[1] = g.f[0]; b[2] = g.f[1]; b[3] = g.f[2]; b[0] = g.f[3]; b[4] = g.f[4]; b[8] = g.star; b[9] = g.pause; b[11] = g.power; return { buttons: b, axes: [q(0), q(0), q(-1 + 2 * g.w), 0, 0, q(g.t * .9), 0, 0, 0, hatAxis(g)] }; } },
  /** Strum on an axis, whammy resting at +1 and pulled to -1, tilt noisy, off-centre and upside down, frets in an odd order. */
  axisStrum: { id: 'USB Gamepad (Vendor: 0079 Product: 0011)', mapping: '', noisy: true, wire: (g) => { const b = B(12, []); [7, 2, 9, 0, 5].forEach((i, l) => b[i] = g.f[l]); b[10] = g.star; b[3] = g.power; b[11] = g.pause; return { buttons: b, axes: [0, g.up ? -1 : g.down ? 1 : 0, 0, q(.3 - 1.1 * g.t + g.noise(.12)), 0, q(1 - 2 * g.w)] }; } },
  /** PlayStation 3 style: hat byte rests at 0x1F, whammy reads 0x7F until touched and again after 1.5 s of rest. */
  rockBand: { id: 'Harmonix Guitar (Vendor: 4242 Product: 0200)', mapping: '', wire: (g, now) => { const b = B(13, []); b[1] = g.f[0]; b[2] = g.f[1]; b[3] = g.f[2]; b[0] = g.f[3]; b[4] = g.f[4]; b[5] = g.t > .6 ? 1 : 0; b[8] = g.star; b[9] = g.pause; b[12] = g.power; if (g.w !== g._w) { g._w = g.w; g._wt = now; g._touched = true; } const idle = !g._touched || (g.w === 0 && now - g._wt > 1500); if (idle) g._touched = false; return { buttons: b, axes: [0, 0, idle ? 127 / 127.5 - 1 : q(-1 + 2 * g.w), 0, 0, 0, 0, 0, 0, hatAxis(g, 31)] }; } },
  /** Hall-effect bar that glides through an analog axis; the whammy is an analog trigger. */
  springy: { id: 'Unknown Device (Vendor: 1234 Product: abcd)', mapping: '', glideStrum: true, wire: (g) => { const b = B(14, []); [3, 4, 5, 6, 7].forEach((i, l) => b[i] = g.f[l]); b[0] = g.w; b[1] = g.star; b[2] = g.pause; b[13] = g.power; return { buttons: b, axes: [q((g.bar || 0) + g.noise(.012), 12), q(-.6 + g.t * 1.3 + g.noise(.03))] }; } },
  /** One axis, three levels: released 1, up -1, down 0. */
  stepped: { id: 'Dongle (Vendor: 1111 Product: 2222)', mapping: '', wire: (g) => { const b = B(10, []); [0, 1, 2, 3, 4].forEach((i, l) => b[i] = g.f[l]); b[6] = g.star; b[7] = g.pause; return { buttons: b, axes: [g.up ? -1 : g.down ? 0 : 1, q(-1 + 2 * g.w), q(g.t)] }; } },
  /** The Stage Tour dongle in Switch mode as Chrome on macOS shows it (measured, 25 Dec 2026): every axis reads 0 until it changes for the first time, the hat too; from then on it rests at 15. */
  stageTourMac: { id: 'Pro Controller (Vendor: 3958 Product: 1900)', mapping: '', wire: (g) => { const b = B(15, []); [2, 1, 3, 0, 4].forEach((i, l) => b[i] = g.f[l]); b[8] = g.star; b[11] = g.power; b[9] = g.pause; if (hat(g) >= 0) g.strummed = true; return { buttons: b, axes: [0, 0, g.w ? q(-g.w) : 0, 0, 0, 0, 0, 0, 0, g.strummed ? hatAxis(g, 15) : 0] }; } },
  gamepad: { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', wire: (g) => ({ buttons: [g.f[4], 0, g.power, g.star, g.f[1], g.f[2], g.f[0] * .9, g.f[3] * .9, 0, g.pause, 0, 0, g.up, g.down, 0, 0, 0], axes: [0, 0, 0, g.w] }) },
};

/** navigator.getGamepads stand-in that samples the guitar every `period` ms like Chrome does and stamps changes with the sample time. */
export class PadHost {
  constructor(clock, { period = 4 } = {}) { this.clock = clock; this.period = period; this.slots = [null, null, null, null]; this.calls = 0; }
  plug(i, wiring, guitar, id) { this.slots[i] = { wiring, guitar, id: id || wiring.id, next: this.clock(), snap: null, stamp: 0 }; this.#sample(this.slots[i], this.clock(), i); return this; }
  unplug(i) { this.slots[i] = null; }
  #sample(s, t, i) {
    s.guitar.advance(t); const r = s.wiring.wire(s.guitar, t), buttons = r.buttons.map(v => ({ pressed: v > .12, touched: v > 0, value: v })), sig = JSON.stringify([r.buttons, r.axes]); s.next = t + this.period;
    if (sig !== s.sig) { s.sig = sig; s.stamp = t; s.snap = { id: s.id, index: i, connected: true, mapping: s.wiring.mapping, axes: r.axes, buttons, timestamp: s.frozenStamp ? 5 : t }; }
  }
  getGamepads = () => { const now = this.clock(); this.calls++; return this.slots.map((s, i) => { if (!s) return null; while (s.next <= now) this.#sample(s, s.next, i); return s.snap; }); };
}

// ---- HID ---------------------------------------------------------------------------------------------------------------------------------
const item = (o) => ({ isAbsolute: true, isArray: false, isConstant: false, isRange: false, usages: [], logicalMinimum: 0, logicalMaximum: 1, reportSize: 1, reportCount: 1, ...o });
const btns = (n, first = 1) => item({ isRange: true, usageMinimum: 0x90000 + first, usageMaximum: 0x90000 + first + n - 1, reportCount: n });
const pad = (n) => item({ isConstant: true, reportSize: 1, reportCount: n });
const hatItem = (size = 4) => item({ usages: [0x10039], logicalMaximum: 7, reportSize: size });
const u8s = (...u) => item({ usages: u.map(x => 0x10000 | x), logicalMaximum: 255, reportSize: 8, reportCount: u.length });
const vendor = (n, page = 0xff00) => item({ usages: [page * 65536 + 0x20], logicalMaximum: 255, reportSize: 8, reportCount: n });
const col = (usagePage, usage, reports, outputReports = []) => ({ usagePage, usage, type: 1, children: [], inputReports: reports.map(([reportId, ...items]) => ({ reportId, items })), outputReports, featureReports: [] });
const bits = (...v) => v.reduce((a, b, i) => a | (b ? 1 << i : 0), 0);
const u = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** report(guitar, n, now) → [reportId, bytes] */
export const HIDS = {
  /** Nintendo-style wired report: 16 buttons, hat, four stick bytes, one vendor byte. Fully described. */
  switchStyle: { vendorId: 0x2ff4, productId: 0x0b22, productName: 'Stage Guitar', rate: 8, collections: [col(1, 5, [[0, btns(14), pad(2), hatItem(4), pad(4), u8s(0x30, 0x31, 0x32, 0x35), vendor(1)]])], report: (g) => { const h = hat(g); return [0, [bits(g.f[3], g.f[0], g.f[1], g.f[2], g.f[4], 0, 0, 0), bits(g.star, g.pause, 0, g.power), h < 0 ? 8 : h, 128, 128, u(g.w), u(.5 + g.t * .45), 0]]; } },
  /**
   * The worst case: a vendor-defined blob. Byte 0-1 packet counter, 2 checksum, 3 low nibble hat (idle 15) + high nibble frets, 4 orange + buttons (pause active low),
   * 5 constant, 6 whammy resting at 255 (signed noise-free), 7-12 three 16-bit accelerometer axes, 13 battery.
   */
  packed: {
    vendorId: 0x3000, productId: 0x0001, productName: 'Wireless Receiver', rate: 4, collections: [col(0xff00, 1, [[1, vendor(14)]])],
    report: (g, n) => { const h = hat(g), i16 = (v) => { const x = Math.round(v) & 0xffff; return [x & 255, x >> 8]; }, b = [n & 255, n >> 8 & 255, 0, (h < 0 ? 15 : h) | bits(...g.f.slice(0, 4)) << 4, bits(g.f[4], g.star, g.power, !g.pause), 0x5a, 255 - u(g.w), ...i16(g.noise(300) - 14000 * g.t), ...i16(900 + g.noise(300)), ...i16(16000 - 12000 * g.t + g.noise(300)), 0x4b]; b[2] = b.reduce((a, x) => a ^ x, 0x55); return [1, b]; },
  },
  /** Exact PS5 Riffmaster layout, documented by PlasticBand; descriptor describes only the first ten bytes. */
  riffmaster: {
    vendorId: 0x0e6f, productId: 0x0249, productName: 'PDP RiffMaster Guitar for PS5', rate: 4, collections: [col(1, 5, [[1, u8s(0x30, 0x31, 0x32, 0x35, 0x33, 0x34), vendor(1), hatItem(4), btns(15), pad(5), vendor(53)]])],
    report: (g, n) => { const b = new Array(63).fill(0), h = hat(g); b[0] = b[1] = b[2] = b[3] = 128; b[7] = (h < 0 ? 15 : h) | bits(g.f[3], g.f[0], g.f[1], g.f[2]) << 4; b[8] = bits(g.f[4], 0, 0, 0, g.star, g.pause, 0, g.power); b[11] = n & 255; b[12] = n >> 8 & 255; b[40] = u(g.w); b[41] = u(Math.max(0, g.t * .85 + .03 + g.noise(.02))); b[42] = bits(...g.f); for (let i = 55; i < 63; i++) b[i] = (n * 37 + i * 91) & 255; return [1, b]; },
  },
  /** Report arrives only when something changes. */
  onChange: { vendorId: 0x4444, productId: 0x0002, productName: 'Kramer', rate: 0, collections: [col(1, 5, [[1, btns(16), hatItem(8), u8s(0x30, 0x31, 0x32, 0x35)]])], report: (g) => { const h = hat(g); return [1, [bits(...g.f, g.star, g.power, g.pause), 0, h < 0 ? 31 : h, u(.5 + g.t * .5), 128, 128, u(g.w)]]; } },
};
export class HidDeviceFake extends EventTarget {
  constructor(spec, guitar) { super(); Object.assign(this, { vendorId: spec.vendorId, productId: spec.productId, productName: spec.productName, collections: spec.collections, opened: false, spec, guitar, n: 0, sig: '', sent: [] }); }
  async open() { if (this.failOpen) throw new Error('Failed to open the device.'); this.opened = true; }
  async close() { this.opened = false; }
  async sendReport(id, data) { this.sent.push([id, ...data.slice(0, 2)]); }
  /** Emit the report for time t with the given event timestamp (undefined = let the event stamp itself). */
  fire(t, stamp = t) { this.guitar.advance(t); const [reportId, bytes] = this.spec.report(this.guitar, this.n++, t); if (!this.spec.rate) { const s = bytes.join(); if (s === this.sig) return; this.sig = s; } if (!this.opened) return; const e = new Event('inputreport'); Object.defineProperties(e, { reportId: { value: reportId }, data: { value: new DataView(Uint8Array.from(bytes).buffer) }, device: { value: this }, ...(stamp === undefined ? {} : { timeStamp: { value: stamp } }) }); this.dispatchEvent(e); }
}
export class HidHost extends EventTarget {
  constructor() { super(); this.granted = []; this.present = []; }
  async getDevices() { return this.granted.slice(); }
  async requestDevice(opts) { this.lastFilters = opts.filters; const d = this.present.filter(x => !this.granted.includes(x)); this.granted.push(...d); return this.present.slice(); }
  #ev(type, device) { const e = new Event(type); Object.defineProperty(e, 'device', { value: device }); this.dispatchEvent(e); }
  unplug(d) { this.granted = this.granted.filter(x => x !== d); this.present = this.present.filter(x => x !== d); d.opened = false; this.#ev('disconnect', d); }
  plug(d) { this.present.push(d); this.granted.push(d); this.#ev('connect', d); }
}
export const fakeSettings = (v = {}) => { const s = { v: { deviceMaps: {}, tiltThreshold: .6, tiltActivates: true, ...v }, get: (k) => s.v[k], set: (k, x) => { s.v[k] = x; }, on: () => () => { } }; return s; };

/**
 * A player who follows the wizard's prompts with human timing. Call step(now) often.
 * `quirks`: {glideStrum, shaky} · returns true when the wizard is done.
 */
export class Player {
  constructor(guitar, wizard, { glideStrum = false, shaky = 0, skip = [], log = null } = {}) { Object.assign(this, { g: guitar, w: wizard, glideStrum, shaky, skipSteps: skip, log }); this.busyUntil = 0; this.did = ''; this.at = 0; }
  strum(dir, t) { if (this.glideStrum) { this.g.glide('bar', 0, dir, t, 26).glide('bar', dir, 0, t + 55, 26); return 120; } this.g.strum(dir, t, 55); return 80; }
  step(now) {
    const w = this.w, v = w.view, g = this.g; if (w.ended) return true; if (now < this.busyUntil) return false;
    const mark = [v.state, v.step, v.again, w.detector?.phase, v.error?.code, w.live.seen.size].join(); if (mark === this.did && now - this.at < 3000) return false; this.did = mark; this.at = now;
    const t = now + 120 + g.r() * 160; let len = 0;
    if (this.shaky) for (let i = 0; i < 6; i++) g.at(t - 80 + i * 45, x => x.t = Math.max(0, x.r() * this.shaky));
    if (v.state === 'offer' || v.state === 'test') {
      if (v.state === 'test') { this.log?.(v); g.fret(0, t, 1700); this.busyUntil = t + 1900; return false; }
      let x = t; for (let l = 0; l < 5; l++, x += 190) g.fret(l, x); this.strum(-1, x); this.strum(1, x + 200); this.busyUntil = x + 420; return false;
    }
    if (v.state !== 'listen') return false;
    if (this.skipSteps.includes(v.step)) { if (w.controls.green) { g.fret(0, t, 1500); this.busyUntil = t + 1700; } else w.skip(); return false; }
    const i = ['green', 'red', 'yellow', 'blue', 'orange'].indexOf(v.step);
    if (i >= 0) { len = 90 + g.r() * 120; g.fret(i, t, len); }
    else if (v.step === 'strumUp' || v.step === 'strumDown') len = this.strum(v.step === 'strumUp' ? -1 : 1, t);
    else if (v.step === 'whammy') { for (let k = 0; k < 2; k++) g.glide('w', 0, 1, t + k * 620, 160).glide('w', 1, 0, t + k * 620 + 260, 160); len = 1300; }
    else if (v.step === 'tilt') { if (w.detector.phase === 'raise') { g.glide('t', 0, 1, t, 350); len = 400; } else if (w.detector.phase === 'lower') { g.glide('t', 1, 0, t, 350); len = 400; } }
    else { len = 130; g.tap(v.step, t, len); }
    this.busyUntil = t + len + 60; return false;
  }
}

/** An invented Gamepad API guitar: every control in a random place, with the odd habits seen on real devices. */
export function randomPad(seed) {
  const r = rng(seed * 7919), pick = (a) => a[Math.floor(r() * a.length)], shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const nb = 12 + Math.floor(r() * 6), bi = shuffle([...Array(nb).keys()]), ai = shuffle([...Array(8 + Math.floor(r() * 3)).keys()]), na = ai.length, strum = pick(['buttons', 'hat', 'hat', 'axis', 'axisFlipped', 'stepped', 'glide']);
  const f = bi.splice(0, 5), [star, power, pause] = bi.splice(0, 3), idle = pick([8, 15, 31]), inv = r() < .12, whammyBtn = r() < .15, mirror = r() < .3, imu = r() < .5, tiltRest = -.6 + r() * 1.2, dir = tiltRest > 0 ? -1 : 1, tiltSpan = dir * (.5 + r() * .4), noise = pick([0, .01, .06, .12]), wRest = pick([-1, 1, 0]), wEnd = wRest ? -wRest : pick([-1, 1]), tiltBtn = r() < .15;
  const sU = strum === 'buttons' ? bi.pop() : -1, sD = strum === 'buttons' ? bi.pop() : -1, sA = strum === 'buttons' ? -1 : ai.pop(), wA = whammyBtn ? -1 : ai.pop(), wB = whammyBtn ? bi.pop() : -1, tA = tiltBtn ? -1 : ai.pop(), tB = tiltBtn ? bi.pop() : -1, mA = mirror ? ai.pop() : -1, i1 = imu ? ai.pop() : -1, i2 = imu ? ai.pop() : -1;
  return {
    id: `Mystery ${seed} (Vendor: 5555 Product: ${(seed & 0xffff).toString(16).padStart(4, '0')})`, mapping: '', noisy: noise > 0 || imu, glideStrum: strum === 'glide', about: { strum, idle, wRest, wEnd, whammyBtn, tiltBtn, tiltRest, tiltSpan, noise, mirror, imu, inv },
    wire(g) {
      const b = B(nb, []), a = new Array(na).fill(0); f.forEach((i, l) => b[i] = g.f[l]); b[star] = g.star; b[power] = g.power; b[pause] = inv ? 1 - g.pause : g.pause;
      if (sU >= 0) { b[sU] = g.up; b[sD] = g.down; } else a[sA] = strum === 'hat' ? hatAxis(g, idle) : strum === 'axis' ? (g.up ? -1 : g.down ? 1 : 0) : strum === 'axisFlipped' ? (g.up ? 1 : g.down ? -1 : 0) : strum === 'stepped' ? (g.up ? 1 : g.down ? 0 : -1) : q((g.bar || 0) + g.noise(.01), 12);
      if (wB >= 0) b[wB] = g.w; else a[wA] = q(wRest + (wEnd - wRest) * g.w); if (tB >= 0) b[tB] = g.t > .6 ? 1 : 0; else a[tA] = q(tiltRest + tiltSpan * g.t + g.noise(noise)); if (mA >= 0) a[mA] = g.f[2] ? 1 : -1;
      if (imu) { a[i1] = q(.1 + .15 * g.t + g.noise(.08)); a[i2] = q(-.3 + .25 * g.t + g.noise(.08)); } return { buttons: b, axes: a };
    },
  };
}
/** An invented guitar that is one undescribed blob of bytes. */
export function randomBlob(seed) {
  const r = rng(seed * 104729), pick = (a) => a[Math.floor(r() * a.length)], len = 10 + Math.floor(r() * 40), free = [...Array(len).keys()], take = () => free.splice(Math.floor(r() * free.length), 1)[0], pair = () => { for (; ;) { const i = pick(free); if (free.includes(i + 1)) { free.splice(free.indexOf(i), 2); return i; } } };
  const x = pair(), y = pair(), counter = pair(), b0 = take(), b1 = take(), hatByte = take(), wB = take(), sum = r() < .5 ? take() : -1, constant = free.map(i => [i, Math.floor(r() * 256)]);
  const bitsAt = []; for (const by of [b0, b1]) for (let k = 0; k < 8; k++) bitsAt.push([by, k]); for (let i = bitsAt.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bitsAt[i], bitsAt[j]] = [bitsAt[j], bitsAt[i]]; }
  const strumBits = r() < .35, low = r() < .3 ? 0 : 1, idle = pick([8, 15]), hatShift = pick([0, 4]), wFlip = r() < .5, tiltK = (r() < .5 ? -1 : 1) * (9000 + r() * 6000), tiltRest = (r() - .5) * 6000, id = pick([0, 1, 5]);
  return {
    vendorId: 0x7777, productId: seed & 0xffff, productName: `Blob ${seed}`, rate: pick([4, 8]), collections: [col(0xff00, 1, [[id, vendor(len)]])], about: { strumBits, low, idle, hatShift, wFlip, tiltK, len },
    report(g, n) {
      const o = new Array(len).fill(0), i16 = (at, v) => { const k = Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff; o[at] = k & 255; o[at + 1] = k >> 8; }; for (const [i, v] of constant) o[i] = v; o[counter] = n & 255; o[counter + 1] = n >> 8 & 255; i16(x, tiltRest + tiltK * g.t + g.noise(260)); i16(y, 1500 + g.noise(260)); o[wB] = wFlip ? 255 - u(g.w) : u(g.w);
      const on = [...g.f, g.star, g.power, g.pause, ...(strumBits ? [g.up, g.down] : [])]; if (!low) { o[b0] = 255; o[b1] = 255; } on.forEach((v, k) => { const [by, m] = bitsAt[k]; if (v) o[by] ^= 1 << m; });
      const h = hat(g); o[hatByte] = strumBits ? 0 : (h < 0 ? idle : h) << hatShift; if (sum >= 0) o[sum] = o.reduce((a, v) => (a * 31 + v) & 255, 7); return [id, o];
    },
  };
}
