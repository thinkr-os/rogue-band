import { SFX_NAMES, resolveSfx } from './synth/sfx.js';
const FIRST = ['move', 'confirm', 'back', 'error', 'slam', 'start'], PLAY = ['miss', 'overstrum', 'strum', 'hit', 'perfect', 'release', 'sustainDrop', 'roll', 'sticks', 'multiplier', 'multiplierLost', 'streak', 'streakLost', 'phrase', 'loot', 'starReady', 'starOn', 'starOff', 'drop', 'danger', 'powerOff', 'fail', 'youRock'];
const MENU = new Set(['move', 'hover', 'confirm', 'back', 'error', 'slam', 'start', 'tear', 'page', 'type', 'toggle', 'slider', 'cash', 'buy', 'unlock', 'equip', 'notify', 'heat', 'boss', 'tally', 'starEarned']);
/** Only one of these rings at a time: a hand on the strings stops the previous clunk. */
const CHOKE = { miss: 'hand', overstrum: 'hand', sustainDrop: 'hand', roll: 'roll', move: 'nav', hover: 'nav', back: 'nav' }, MAX = 28;
/** One-shot player: shuffled variations, small pitch drift, voice limit, optional position in the venue. */
export class Sounds {
  #bags = new Map(); #buffers = new Map(); #live = new Set(); #choke = {}; #warned = new Set();
  constructor(renderer) { this.renderer = renderer; }
  /** Render everything, most needed first. Resolves when the gameplay set is in memory. */
  warm() { const load = (n, rank) => this.renderer.get('sfx', n, rank).then(b => this.#buffers.set(n, b)).catch(() => { }); const a = FIRST.map(n => load(n, 0)), b = PLAY.map(n => load(n, 2)); for (const n of SFX_NAMES) if (!FIRST.includes(n) && !PLAY.includes(n)) load(n, 4); return this.ready = Promise.all([...a, ...b]); }
  attach({ ctx, dry, send, space, menu }) { Object.assign(this, { ctx, dry, send, space, menu }); }
  #variant(name, list) { let bag = this.#bags.get(name); if (!bag || !bag.left.length) { const left = list.map((_, i) => i).sort(() => Math.random() - .5); if (left.length > 1 && left[left.length - 1] === bag?.last) left.unshift(left.pop()); this.#bags.set(name, bag = { left, last: -1 }); } return bag.last = bag.left.pop(); }
  /**
   * @param {string} name any key of RECIPES, an alias, 'power:<id>' or 'sabotage:<id>'
   * @param {{gain?:number, pan?:number, pos?:{x,y,z}|number[], rate?:number, when?:number, offset?:number, variant?:number, wet?:number}} o when = context time
   */
  play(name, { gain = 1, pan = 0, pos, rate = 1, when = 0, offset = 0, variant, wet, out } = {}) {
    const key = resolveSfx(name); if (!key) { if (!this.#warned.has(name)) { this.#warned.add(name); console.warn('Unknown sound: ' + name); } return null; }
    const list = this.#buffers.get(key), ctx = this.ctx; if (!list || !ctx || !(gain > 0)) return null;
    if (this.#live.size >= MAX) { const old = this.#live.values().next().value; this.#stop(old, .03); }
    const v = variant ?? this.#variant(key, list), src = ctx.createBufferSource(), g = ctx.createGain(), now = ctx.currentTime, t = Math.max(now, when); src.buffer = list[v % list.length]; src.playbackRate.value = rate * (key === 'sticks' ? 1 : 1 + (Math.random() - .5) * .06); g.gain.value = gain; src.connect(g);
    const menu = MENU.has(key); let tail = g; const extra = [];
    if (pos && this.space) { const p = this.space.panner(pos), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .5; f.frequency.value = this.space.cutoff(pos); g.connect(f).connect(p); tail = p; extra.push(f, p); } else if (pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); tail = p; extra.push(p); }
    tail.connect(out || (menu ? this.menu : this.dry)); if (!menu && this.send) { const s = ctx.createGain(); s.gain.value = wet ?? (pos ? .5 : .14); g.connect(s).connect(this.send); extra.push(s); }
    const voice = { src, g, extra }; this.#live.add(voice); const c = CHOKE[key]; if (c) { if (this.#choke[c]) this.#stop(this.#choke[c], .012); this.#choke[c] = voice; }
    src.onended = () => { this.#live.delete(voice); g.disconnect(); for (const n of extra) n.disconnect(); }; src.start(t, offset); return voice;
  }
  #stop(v, t) { const now = this.ctx.currentTime; v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, t / 3); try { v.src.stop(now + t * 1.6); } catch { } this.#live.delete(v); }
}
