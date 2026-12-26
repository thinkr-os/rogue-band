// The neck visitors play on. Plain canvas, no React: it draws sixty times a second and tells the page only what happened.
// The notes, colours and proportions follow the game's own highway (src/render/highway).

export const LANES = [
  { name: 'green', key: '1', also: 'A', body: '#1fc24a', light: '#7dffa0', dark: '#0a5a22' },
  { name: 'red', key: '2', also: 'S', body: '#e02236', light: '#ff8f96', dark: '#6b0a16' },
  { name: 'yellow', key: '3', also: 'D', body: '#f2c51c', light: '#fff2a0', dark: '#7a5c05' },
  { name: 'blue', key: '4', also: 'F', body: '#2a62f0', light: '#9dbcff', dark: '#0c2478' },
  { name: 'orange', key: '5', also: 'G', body: '#ef7a1c', light: '#ffc58a', dark: '#7a3205' },
];

const LOOK = 1.75; // seconds of song visible ahead
const FAR = 0.3; // size of things at the far end, compared with the near end
const CURVE = 1 / FAR - 1;
const WINDOW = 0.13; // seconds early or late that still count
const PERFECT = 0.05;

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;

export class Neck {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {(event: { type: 'hit' | 'miss' | 'strike', [k: string]: any }) => void} tell
   */
  constructor(canvas, tell) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tell = tell;
    this.sprites = new Map();
    this.wood = woodTexture();
    this.pressed = new Array(5).fill(0);
    this.glow = new Array(5).fill(0);
    this.sparks = [];
    this.rings = [];
    this.words = [];
    this.notes = [];
    this.beats = [];
    this.count = 4;
    this.heat = 0;
    this.last = 0;
    this.auto = true;
    this.labels = false;
    this.resize();
  }

  /** @param {{ notes: [number, number, number][], beats?: number[], lanes: number, bars?: number }} song */
  load({ notes, beats = [], lanes }) {
    this.notes = notes.map(([t, dur, mask]) => ({ t, dur, mask, got: 0, state: 'coming', held: false }));
    this.beats = beats;
    this.count = lanes;
    this.head = 0;
    this.pressed.fill(0);
    this.sparks.length = this.rings.length = this.words.length = 0;
    this.heat = 0;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h) return;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.cx = w / 2;
    this.near = h * (w < 700 ? 0.8 : 0.83);
    this.far = h * (w < 700 ? 0.16 : 0.13);
    this.vanish = (this.far - this.near * FAR) / (1 - FAR);
    this.lane = Math.min((w * 0.94) / 5.3, h * 0.215);
    this.sprites.clear();
  }

  // ---------- where things are
  scale(z) { return 1 / Math.max(0.05, 1 + z * CURVE); }
  y(z) { return this.vanish + (this.near - this.vanish) * this.scale(z); }
  x(lane, z) { return this.cx + (lane - (this.count - 1) / 2) * this.lane * this.scale(z); }
  half(z) { return (this.count / 2 + 0.12) * this.lane * this.scale(z); }
  /** The lane under a finger, or -1. Generous above and below, because nobody looks at their thumbs. */
  laneAt(px, py) {
    if (py < this.h * 0.35) return -1;
    const k = Math.round((px - this.cx) / this.lane + (this.count - 1) / 2);
    return k < 0 || k >= this.count ? -1 : k;
  }

  // ---------- playing
  press(lane, now) {
    if (lane < 0 || lane >= this.count) return;
    this.pressed[lane] = 1;
    const bit = 1 << lane;
    let best = null;
    for (const n of this.notes) {
      if (n.t > now + WINDOW) break;
      if (n.state !== 'coming' || !(n.mask & bit) || n.got & bit || now - n.t > WINDOW) continue;
      if (!best || Math.abs(n.t - now) < Math.abs(best.t - now)) best = n;
    }
    if (!best) { this.tell({ type: 'strike', lane }); return; }
    best.got |= bit;
    best.off = Math.max(best.off || 0, Math.abs(best.t - now));
    this.burst(lane, best.off < PERFECT);
    if (best.got === best.mask) this.hit(best);
  }

  release(lane) {
    if (lane < 0) return;
    this.pressed[lane] = 0;
    for (const n of this.notes) if (n.held && n.mask & (1 << lane)) n.held = false;
  }

  hit(n) {
    n.state = 'hit';
    n.held = n.dur > 0;
    this.heat = Math.min(1, this.heat + 0.07);
    const perfect = (n.off || 0) < PERFECT;
    const lanes = LANES.map((_, k) => k).filter((k) => n.mask & (1 << k));
    if (!this.auto) this.words.push({ text: perfect ? 'PERFECT' : 'GOOD', lane: lanes.reduce((a, b) => a + b, 0) / lanes.length, age: 0, perfect });
    this.tell({ type: 'hit', perfect, note: n });
  }

  /** Song time has moved on: notes that went by unplayed are lost. In the show nobody misses. */
  advance(now) {
    for (const n of this.notes) {
      if (n.t > now) break;
      if (n.state === 'coming' && this.auto) {
        for (let k = 0; k < 5; k++) if (n.mask & (1 << k)) { this.burst(k, true); this.pressed[k] = 1; n.up = now + Math.max(0.09, n.dur); }
        n.off = 0;
        this.hit(n);
      } else if (n.state === 'coming' && now - n.t > WINDOW) {
        n.state = 'missed';
        this.heat = 0;
        this.tell({ type: 'miss', note: n });
      }
      if (this.auto && n.up && now > n.up) { n.up = 0; for (let k = 0; k < 5; k++) if (n.mask & (1 << k)) this.pressed[k] = 0; }
      if (n.held && now > n.t + n.dur) n.held = false;
    }
  }

  burst(lane, big) {
    this.glow[lane] = 1;
    const x = this.x(lane, 0), y = this.near, u = this.lane;
    this.rings.push({ x, y, age: 0, lane });
    for (let i = 0; i < (big ? 16 : 8); i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = u * (1.6 + Math.random() * 4.2);
      this.sparks.push({ x: x + (Math.random() - 0.5) * u * 0.5, y: y - u * 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.25 + Math.random() * 0.45, lane });
    }
    if (this.sparks.length > 260) this.sparks.splice(0, this.sparks.length - 260);
  }

  // ---------- drawing
  draw(now, stamp) {
    const c = this.ctx, dt = clamp((stamp - this.last) / 1000, 0, 0.05);
    this.last = stamp;
    if (!this.w) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    this.board(c, now);
    this.bars(c, now);
    this.lights(c);
    this.rails(c, now);
    this.targets(c);
    this.trails(c, now);
    this.gems(c, now);
    this.effects(c, dt, now);
    for (let k = 0; k < 5; k++) this.glow[k] = Math.max(0, this.glow[k] - dt * 4);
    if (!this.auto) this.heat = Math.max(0, this.heat - dt * 0.03);
  }

  board(c, now) {
    const tex = this.wood, bottom = this.h, step = 2;
    for (let y = this.far; y < bottom; y += step) {
      const s = (y - this.vanish) / (this.near - this.vanish), z = (1 / s - 1) / CURVE, w = this.half(0) * s;
      let v = (((-now / LOOK - z) * 640) % tex.height + tex.height) % tex.height;
      c.globalAlpha = clamp((1 - z) * 5) * clamp((bottom - y) / (this.h * 0.1));
      c.drawImage(tex, 0, v, tex.width, 1, this.cx - w, y, w * 2, step + 0.5);
    }
    c.globalAlpha = 1;
    // lines between the lanes
    for (let k = 0; k <= this.count; k++) {
      const g = c.createLinearGradient(0, this.far, 0, bottom);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.2, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      const zNear = (1 / ((bottom - this.vanish) / (this.near - this.vanish)) - 1) / CURVE;
      quad(c, this.x(k - 0.5, 1), this.y(1), 1.2, this.x(k - 0.5, zNear), bottom, 4.5, g);
    }
  }

  bars(c, now) {
    for (let i = 0; i < this.beats.length; i++) {
      const z = (this.beats[i] - now) / LOOK;
      if (z < -0.12 || z > 1) continue;
      const strong = i % 4 === (this.downbeat || 0) % 4, y = this.y(z), w = this.half(z), s = this.scale(z);
      c.globalAlpha = clamp((1 - z) * 5) * (strong ? 0.85 : 0.22);
      c.fillStyle = strong ? '#f6ecd8' : '#b9ad98';
      c.fillRect(this.cx - w, y - (strong ? 1.6 : 0.8) * s, w * 2, (strong ? 3.2 : 1.6) * s);
    }
    c.globalAlpha = 1;
  }

  /** The strip of light above a fret that is held down. */
  lights(c) {
    c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < this.count; k++) {
      const on = Math.max(this.pressed[k] * 0.42, this.glow[k] * 0.8);
      if (on < 0.02) continue;
      const g = c.createLinearGradient(0, this.near, 0, this.far);
      g.addColorStop(0, rgba(LANES[k].body, on)); g.addColorStop(0.55, rgba(LANES[k].body, on * 0.2)); g.addColorStop(1, rgba(LANES[k].body, 0));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(this.x(k - 0.5, 0), this.near); c.lineTo(this.x(k - 0.5, 0.9), this.y(0.9)); c.lineTo(this.x(k + 0.5, 0.9), this.y(0.9)); c.lineTo(this.x(k + 0.5, 0), this.near);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
  }

  rails(c, now) {
    const bottom = this.h, sNear = (bottom - this.vanish) / (this.near - this.vanish), u = this.lane;
    for (const side of [-1, 1]) {
      const edge = (s, o) => this.cx + side * (this.half(0) + o * u) * s;
      const strip = (o0, o1, fill) => { c.fillStyle = fill; c.beginPath(); c.moveTo(edge(FAR, o0), this.far); c.lineTo(edge(FAR, o1), this.far); c.lineTo(edge(sNear, o1), bottom); c.lineTo(edge(sNear, o0), bottom); c.fill(); };
      const fade = (a, b, d) => { const g = c.createLinearGradient(0, this.far, 0, bottom); g.addColorStop(0, rgba(a, 0)); g.addColorStop(0.16, a); g.addColorStop(0.72, b); g.addColorStop(1, rgba(d || b, 0)); return g; };
      const hot = lerp(0, 1, this.heat);
      strip(0, 0.05, fade('#8d8579', '#cfc5b2')); strip(0.05, 0.15, fade(mix('#7a1a0e', '#ff3a1a', 0.35 + hot * 0.65), mix('#a3200f', '#ff4a22', 0.35 + hot * 0.65))); strip(0.15, 0.2, fade('#a59b8b', '#f3e9d6'));
      if (hot > 0.25) { c.globalCompositeOperation = 'lighter'; strip(-0.05, 0.5, fade(rgb(255, 60, 20, 0.0), rgb(255, 60, 20, hot * 0.22), rgb(255, 60, 20, 0))); c.globalCompositeOperation = 'source-over'; }
      for (const b of this.beats) { // the studs that hold it together
        const z = (b - now) / LOOK;
        if (z < -0.14 || z > 0.94) continue;
        const s = this.scale(z), r = 0.075 * u * s, x = edge(s, 0.1), y = this.y(z);
        c.globalAlpha = clamp((1 - z) * 4);
        c.fillStyle = '#1b1613'; c.beginPath(); c.ellipse(x, y + r * 0.35, r * 1.2, r * 0.95, 0, 0, 7); c.fill();
        c.fillStyle = '#d9cfbc'; c.beginPath(); c.ellipse(x, y, r, r * 0.72, 0, 0, 7); c.fill();
        c.strokeStyle = '#2a231d'; c.lineWidth = Math.max(0.7, r * 0.26); c.beginPath(); c.moveTo(x - r * 0.5, y); c.lineTo(x + r * 0.5, y); c.moveTo(x, y - r * 0.38); c.lineTo(x, y + r * 0.38); c.stroke();
      }
      c.globalAlpha = 1;
    }
  }

  targets(c) {
    const u = this.lane, y = this.near, w = this.half(0);
    c.fillStyle = 'rgba(16,14,17,.72)';
    c.beginPath(); c.moveTo(this.cx - w * 0.955, y - u * 0.36); c.lineTo(this.cx + w * 0.955, y - u * 0.36); c.lineTo(this.cx + w * 1.06, y + u * 0.42); c.lineTo(this.cx - w * 1.06, y + u * 0.42); c.fill();
    c.fillStyle = '#d8cdb8'; c.fillRect(this.cx - w * 1.06, y + u * 0.41, w * 2.12, Math.max(1.5, u * 0.022));
    for (let k = 0; k < this.count; k++) {
      const down = this.pressed[k] ? 1 : 0, img = this.sprite(`t${k}${down}`, (g, s) => drawTarget(g, s, LANES[k], down));
      c.drawImage(img, this.x(k, 0) - u * 0.5, y - u * 0.4 + down * u * 0.03, u, u * 0.8);
      if (this.labels) { c.font = `900 ${u * 0.24}px "Big Shoulders", sans-serif`; c.textAlign = 'center'; c.fillStyle = down ? '#16130f' : 'rgba(239,230,210,.85)'; c.fillText(LANES[k].key, this.x(k, 0), y + u * (0.03 + down * 0.03)); }
    }
  }

  trails(c, now) {
    for (const n of this.notes) {
      const end = n.t + n.dur;
      if (!n.dur || end < now - 0.2) continue;
      if (n.t > now + LOOK) break;
      const live = n.state === 'hit' && n.held, lost = n.state === 'missed' || (n.state === 'hit' && !n.held);
      const z0 = live ? 0 : (n.t - now) / LOOK, z1 = Math.min(1, (end - now) / LOOK);
      if (z1 <= Math.max(z0, -0.12)) continue;
      for (let k = 0; k < this.count; k++) {
        if (!(n.mask & (1 << k))) continue;
        const L = LANES[k], a = Math.max(-0.12, z0), wob = live ? 1 + Math.sin(now * 60 + k) * 0.12 : 1;
        const bar = (half, fill) => { c.fillStyle = fill; c.beginPath(); c.moveTo(this.x(k - half, a), this.y(a)); c.lineTo(this.x(k - half, z1), this.y(z1)); c.lineTo(this.x(k + half, z1), this.y(z1)); c.lineTo(this.x(k + half, a), this.y(a)); c.fill(); };
        c.globalAlpha = clamp((1 - a) * 5);
        bar(0.125 * wob, lost ? '#3a3531' : L.dark); bar(0.095 * wob, lost ? '#5a534c' : L.body); bar(0.03 * wob, lost ? '#6b635a' : L.light);
        if (live) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.35; bar(0.2, L.body); c.globalCompositeOperation = 'source-over'; this.glow[k] = Math.max(this.glow[k], 0.55); if (Math.random() < 0.4) this.sparks.push({ x: this.x(k, 0) + (Math.random() - 0.5) * this.lane * 0.3, y: this.near, vx: (Math.random() - 0.5) * this.lane * 2, vy: -this.lane * (1 + Math.random() * 3), age: 0, life: 0.3, lane: k }); }
      }
      c.globalAlpha = 1;
    }
  }

  gems(c, now) {
    const seen = [];
    for (const n of this.notes) {
      const z = (n.t - now) / LOOK;
      if (z > 1) break;
      if (z < -0.3 || n.state === 'hit') continue;
      seen.push([n, z]);
    }
    for (const [n, z] of seen.reverse()) { // the far ones first
      const s = this.scale(z), y = this.y(z), w = this.lane * 0.86 * s, lost = n.state === 'missed', on = [];
      c.globalAlpha = clamp((1 - z) * 6) * (lost ? clamp(1 + z * 4) * 0.55 : 1);
      for (let k = 0; k < this.count; k++) if (n.mask & (1 << k) && !(n.got & (1 << k))) on.push(k);
      if (on.length > 1) { c.fillStyle = '#e9e0cf'; const a = this.x(on[0], z), b = this.x(on.at(-1), z); c.fillRect(a, y - w * 0.1, b - a, Math.max(1, w * 0.07)); }
      for (const k of on) c.drawImage(this.sprite(`g${lost ? 'x' : k}`, (g, size) => drawGem(g, size, lost ? { body: '#6a625a', light: '#9a9188', dark: '#2c2825' } : LANES[k])), this.x(k, z) - w / 2, y - w * 0.5, w, w * 0.66);
    }
    c.globalAlpha = 1;
  }

  effects(c, dt, now) {
    const u = this.lane;
    c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < this.count; k++) {
      const f = this.glow[k];
      if (f < 0.03) continue;
      const x = this.x(k, 0), y = this.near - u * 0.12;
      for (let i = 0; i < 3; i++) { // three tongues of fire
        const sway = Math.sin(now * 31 + i * 2.1 + k) * u * 0.07, tall = u * (0.7 + 0.35 * Math.sin(now * 43 + i * 1.7)) * f, wide = u * (0.3 - i * 0.06);
        const g = c.createRadialGradient(x + (i - 1) * u * 0.14 + sway, y - tall * 0.3, 0, x + (i - 1) * u * 0.14, y - tall * 0.3, Math.max(wide, tall) * 0.8);
        g.addColorStop(0, `rgba(255,236,190,${0.85 * f})`); g.addColorStop(0.35, `rgba(255,150,40,${0.5 * f})`); g.addColorStop(1, 'rgba(255,60,0,0)');
        c.fillStyle = g; c.beginPath(); c.ellipse(x + (i - 1) * u * 0.14 + sway * 0.5, y - tall * 0.35, wide, tall * 0.75 + 1, 0, 0, 7); c.fill();
      }
      const g = c.createRadialGradient(x, y, 0, x, y, u * 0.75);
      g.addColorStop(0, rgba(LANES[k].light, 0.55 * f)); g.addColorStop(1, rgba(LANES[k].body, 0));
      c.fillStyle = g; c.beginPath(); c.ellipse(x, y + u * 0.08, u * 0.75, u * 0.45, 0, 0, 7); c.fill();
    }
    for (const r of this.rings) { r.age += dt; const q = r.age / 0.34; if (q < 1) { c.strokeStyle = rgba(LANES[r.lane].light, (1 - q) * 0.8); c.lineWidth = u * 0.05 * (1 - q) + 0.5; c.beginPath(); c.ellipse(r.x, r.y, u * lerp(0.35, 1.05, q), u * lerp(0.2, 0.55, q), 0, 0, 7); c.stroke(); } }
    this.rings = this.rings.filter((r) => r.age < 0.34);
    for (const p of this.sparks) {
      p.age += dt; p.vy += u * 9 * dt;
      const x0 = p.x, y0 = p.y; p.x += p.vx * dt; p.y += p.vy * dt;
      const q = 1 - p.age / p.life; if (q <= 0) continue;
      c.strokeStyle = q > 0.6 ? `rgba(255,244,214,${q})` : `rgba(255,150,50,${q})`; c.lineWidth = Math.max(1, u * 0.022 * q + 0.6);
      c.beginPath(); c.moveTo(x0 - p.vx * 0.012, y0 - p.vy * 0.012); c.lineTo(p.x, p.y); c.stroke();
    }
    this.sparks = this.sparks.filter((p) => p.age < p.life);
    c.globalCompositeOperation = 'source-over';
    c.textAlign = 'center';
    for (const w of this.words) {
      w.age += dt; const q = w.age / 0.5; if (q > 1) continue;
      c.globalAlpha = q < 0.7 ? 1 : (1 - q) / 0.3; c.font = `900 ${u * (0.3 + 0.06 * Math.exp(-q * 14))}px "Big Shoulders Stencil", Impact, sans-serif`;
      const x = this.x(w.lane, 0), y = this.near + u * (0.72 - q * 0.05); c.lineWidth = u * 0.06; c.strokeStyle = 'rgba(8,7,9,.9)'; c.lineJoin = 'round'; c.strokeText(w.text, x, y); c.fillStyle = w.perfect ? '#f3e9d6' : '#c9b48c'; c.fillText(w.text, x, y);
    }
    c.globalAlpha = 1;
    this.words = this.words.filter((w) => w.age < 0.5).slice(-4);
  }

  /** Every gem and fret is drawn once, large, and then only copied. */
  sprite(key, paint) {
    let s = this.sprites.get(key);
    if (!s) { const px = Math.ceil(this.lane * this.dpr * 1.15); s = document.createElement('canvas'); s.width = px; s.height = Math.ceil(px * (key[0] === 't' ? 0.8 : 0.66)); paint(s.getContext('2d'), px); this.sprites.set(key, s); }
    return s;
  }
}

// ---------- the pictures
function octagon(c, x, y, w, h, cut) { const a = w * cut, b = h * cut; c.beginPath(); c.moveTo(x + a, y); c.lineTo(x + w - a, y); c.lineTo(x + w, y + b); c.lineTo(x + w, y + h - b); c.lineTo(x + w - a, y + h); c.lineTo(x + a, y + h); c.lineTo(x, y + h - b); c.lineTo(x, y + b); c.closePath(); }
function down(c, y, h, stops) { const g = c.createLinearGradient(0, y, 0, y + h); for (const [k, v] of stops) g.addColorStop(k, v); return g; }
function across(c, w, stops) { const g = c.createLinearGradient(0, 0, w, 0); for (const [k, v] of stops) g.addColorStop(k, v); return g; }

/** A note: a chrome foot that catches the red and blue of the stage, a coloured body, a slot of chrome on top. */
function drawGem(c, w, L) {
  const h = w * 0.66;
  c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.ellipse(w / 2, h * 0.86, w * 0.48, h * 0.13, 0, 0, 7); c.fill();
  octagon(c, w * 0.02, h * 0.3, w * 0.96, h * 0.6, 0.2); c.fillStyle = across(c, w, [[0, '#ff6a55'], [0.18, '#f2eadd'], [0.5, '#8f8a86'], [0.82, '#e8eefc'], [1, '#6f9dff']]); c.fill();
  octagon(c, w * 0.045, h * 0.2, w * 0.91, h * 0.6, 0.22); c.fillStyle = down(c, h * 0.2, h * 0.6, [[0, L.light], [0.28, L.body], [0.62, L.body], [1, L.dark]]); c.fill();
  octagon(c, w * 0.12, h * 0.14, w * 0.76, h * 0.42, 0.26); c.fillStyle = down(c, h * 0.14, h * 0.42, [[0, L.light], [0.5, L.body], [1, L.body]]); c.fill(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = w * 0.008; c.stroke();
  octagon(c, w * 0.25, h * 0.2, w * 0.5, h * 0.2, 0.3); c.fillStyle = 'rgba(12,10,12,.85)'; c.fill();
  octagon(c, w * 0.27, h * 0.255, w * 0.46, h * 0.13, 0.35); c.fillStyle = down(c, h * 0.25, h * 0.14, [[0, '#ffffff'], [0.5, '#cfc8bd'], [1, '#8d867c']]); c.fill();
}

/** A fret: a chrome frame, a ring in the lane's colour and a well you can look into. */
function drawTarget(c, w, L, pressed) {
  const h = w * 0.8;
  octagon(c, w * 0.03, h * 0.16, w * 0.94, h * 0.76, 0.24); c.fillStyle = 'rgba(0,0,0,.6)'; c.fill();
  octagon(c, w * 0.04, h * 0.1, w * 0.92, h * 0.76, 0.24); c.fillStyle = across(c, w, [[0, '#e0705f'], [0.16, '#cfc7ba'], [0.5, '#77716d'], [0.84, '#cdd5e6'], [1, '#6d93e8']]); c.fill();
  octagon(c, w * 0.075, h * 0.12, w * 0.85, h * 0.64, 0.24); c.fillStyle = '#141114'; c.fill();
  octagon(c, w * 0.115, h * 0.16, w * 0.77, h * 0.56, 0.25); c.fillStyle = down(c, h * 0.16, h * 0.56, pressed ? [[0, L.body], [0.4, L.light], [1, L.light]] : [[0, L.dark], [0.45, L.body], [1, L.light]]); c.fill();
  octagon(c, w * 0.22, h * 0.24, w * 0.56, h * 0.37, 0.26); c.fillStyle = pressed ? L.light : down(c, h * 0.24, h * 0.37, [[0, '#0d0b0d'], [1, '#2b2629']]); c.fill(); c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = w * 0.02; c.stroke();
}

/** Dark planks with grain, twice as long as the neck shows so that nobody notices it repeats. */
function woodTexture() {
  const s = document.createElement('canvas'), c = s.getContext('2d'); s.width = 512; s.height = 1280;
  c.fillStyle = '#221a16'; c.fillRect(0, 0, 512, 1280);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let p = 0; p < 10; p++) { c.fillStyle = `rgba(${70 + rnd() * 40},${46 + rnd() * 22},${32 + rnd() * 14},${0.18 + rnd() * 0.2})`; c.fillRect(p * 51.2, 0, 51.2, 1280); }
  for (let i = 0; i < 1500; i++) { const x = rnd() * 512, len = 60 + rnd() * 420, y = rnd() * 1280; c.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${0.1 + rnd() * 0.25})` : `rgba(160,112,78,${0.04 + rnd() * 0.12})`; for (const o of [0, -1280]) c.fillRect(x, y + o, 0.7 + rnd() * 1.6, len); }
  for (let p = 1; p < 10; p++) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(p * 51.2 - 0.8, 0, 1.6, 1280); }
  return s;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb = (r, g, b, a = 1) => `rgba(${r},${g},${b},${a})`;
const rgba = (h, a) => h[0] === '#' ? rgb(...hex(h), a) : h.replace(/[\d.]+\)$/, a + ')');
const mix = (a, b, k) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(lerp(v, y[i], clamp(k))).toString(16).padStart(2, '0')).join(''); };
function quad(c, x0, y0, w0, x1, y1, w1, fill) { c.fillStyle = fill; c.beginPath(); c.moveTo(x0 - w0 / 2, y0); c.lineTo(x0 + w0 / 2, y0); c.lineTo(x1 + w1 / 2, y1); c.lineTo(x1 - w1 / 2, y1); c.fill(); }
