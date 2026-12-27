import { Emitter } from '../../core/events.js';
import { Light, Still } from './checks.js';
import { explain, problem, isCamo, camName, CAMERA_SAYS, PICTURE_SAYS, SWAY } from './words.js';
import { kickMode } from './body.js';
import { KICK } from '../../drums/lanes.js';
/**
 * The camera as the screens see it: one shared session around app.drums (createDrums from src/drums/index.js), so moving between drum screens
 * never restarts it, and leaving the last one always lets go of it. The eyes find, reopen and wake the camera by themselves; the rig turns what they say
 * (eyes.on('state', {id}), see drums/eyes/watch.js) into one phase and at most one problem.
 *   shut   the player switched it off by hand
 *   phase  'off' | 'asking' (Chrome's prompt is open) | 'starting' (also: waiting for a camera to come back) | 'on'      problem  null | {id, title, text[], fix[]}
 *   events change · frame(joints frame) · hit(hit) · settle(the exact moment of a hit that was foreseen) · cams
 * Pictures stay in the <video> element. The only pixels ever read are a 32 x 18 copy ("is it dark?") and four stamps of 16 x 9 ("is it a card?"), and
 * they are thrown away on the spot.
 */
const RIGS = new WeakMap(), LINGER = 900, safe = (f) => { try { return f(); } catch (e) { console.warn('drums ui:', e); } };
export const rigOf = (ctx) => { const app = ctx.app || ctx; let r = RIGS.get(app); if (!r) RIGS.set(app, r = new DrumRig(app)); return r; };

export class DrumRig extends Emitter {
  phase = 'off'; problem = null; shut = false; cams = []; label = ''; frame = null; player = 0; fps = 0; seen = { hands: false, knees: false, feet: false }; light = new Light(); still = new Still(); lostAt = 0; lastFrame = 0; person = 0; busy = false; /** 'follow' | 'moving' while the camera itself moves, else ''. */ sway = '';
  #run = 0; #held = new Set(); #timer = 0; #bound = null; #offs = []; #sampler = null; #ticker = 0; #stamped = -1e9; #warm = false; #window = null;
  constructor(app) { super(); this.app = app; this.S = app.settings; this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true }); this.video.setAttribute('aria-hidden', 'true'); this.S.on('drumKick', () => this.emit('change')); this.S.on('drumFlip', () => { safe(() => this.eyes?.mirror?.(this.flip)); this.#attach(); }); this.#foot(); }
  get drums() { return this.app.drums || null; }
  get eyes() { return this.drums?.eyes || null; }
  get kit() { return this.drums?.kit || null; }
  get strike() { return this.drums?.strike || null; }
  get running() { return this.phase === 'on'; }
  /** True while a camera is held, or about to be: whenever the sign must hang. */
  get live() { return this.phase !== 'off'; }
  get camo() { return isCamo(this.label); }
  get name() { return camName(this.label); }
  /** Another camera to offer while this one gives no picture: {deviceId, label} or null. */
  get other() { if (!this.problem?.fix.includes('pick')) return null; const o = this.eyes?.state?.other || (this.label ? this.cams.find(c => c.deviceId && camName(c.label) !== this.name) : null); return o?.deviceId ? o : null; }
  /** The camera app already sends a mirror image. */
  get flip() { return !!this.S.get('drumFlip'); }
  get kick() { const own = this.drums?.kickMode ?? this.strike?.kick; return kickMode(this.S.get('drumKick'), typeof own === 'string' && own !== 'auto' ? { feet: own === 'foot', knees: own === 'knee' } : this.seen); }
  /** Learned pad places, {lane: [x, y]} in shoulder widths. */
  get places() { const f = this.strike?.fit || this.S.get('drumFit'); return f?.version >= 3 && f.pads || null; }
  get fitted() { return !!this.S.get('drumCheck'); }

  #offer = '';
  #set(phase, p = this.problem) { if (phase === this.phase && p === this.problem) return; this.phase = phase; this.problem = p; this.emit('change'); }
  #bind() {
    const d = this.drums; if (!d || this.#bound === d) return; this.#offs.splice(0).forEach(f => f?.()); this.#bound = d; const e = d.eyes, add = (f) => this.#offs.push(f);
    add(e?.on?.('frame', f => this.#frame(f))); add(e?.on?.('state', s => this.#state(s))); add(e?.on?.('devices', () => this.refresh()));
    add(e?.on?.('error', x => { console.warn('drums ui: eyes:', x?.message || x); const at = performance.now(), run = this.#run; setTimeout(() => { if (run === this.#run && this.lastFrame < at && (this.live || this.#warm)) this.#broken(); }, 2500); }));   // one bad picture is no reason to stop, a silent tracker is
    add(d.on?.('hit', h => this.#hit(h))); add(d.on?.('settle', h => this.emit('settle', h)));
  }
  #frame(f) {
    const now = performance.now(), gap = now - this.lastFrame; this.lastFrame = now; if (gap > 0 && gap < 1000) this.fps += (1000 / gap - this.fps) * .05; if (!this.fps) this.fps = 30; this.frame = f; if (f.ok) this.person = now; const s = this.eyes?.seen; if (s) this.seen = s;
    if (this.live && !this.running && now - this.lostAt > 300) { this.fps = this.eyes?.stats?.fps || 30; this.#attach(); this.#set('on', null); this.refresh(); } this.emit('frame', f);
  }
  /** The bound key may be reported by the game's own input as well: one stamp is one hit. */
  #hit(h) { if (h.source === 'keys') { const now = performance.now(); if (now - this.#stamped < 50) return; this.#stamped = now; } this.emit('hit', h); }
  /**
   * The kick key, mouse button or pedal. Outside songs it goes to the soundcheck, the practice pad and the menus. In a song it goes to the game as an input event, but only
   * what the game's own keyboard kit (app.input.drumKeys) does not take: that one knows letters, digits, arrows and the space bar.
   */
  #foot() {
    const song = () => this.app.state === 'playing' && this.#held.has('song'), can = () => this.kick === 'key' && (song() || (this.running && !['playing', 'loading'].includes(this.app.state))), was = new Set();
    const stamp = (code, time) => { if (this.S.get('drumKickKey') !== code || !can()) return false; const h = { type: 'hit', player: this.player, time, lane: KICK, velocity: .8, limb: 'kick', conf: 1, source: 'keys' }; if (!song()) this.#hit(h); else if (this.app.input?.drumKeys?.owns?.(code)) return false; else this.app.input?.emit?.('input', h); return true; };
    /** In a band a guitar's buttons are frets, never somebody else's pedal. */
    const guitar = (p) => song() && this.app.request?.players?.length > 1 && !!this.app.input?.allDevices?.().some(d => d.padId === p.id && (d.kind === 'guitar' || this.app.request.players.some(x => x.kind === 'strings' && x.device === d.key)));
    addEventListener('keydown', e => { if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target?.tagName === 'INPUT') return; if (stamp(e.code, e.timeStamp)) e.preventDefault(); }, true); addEventListener('pointerdown', e => { if (e.button) stamp('Mouse' + e.button, e.timeStamp); else if (!e.target.closest?.('[data-nav], [data-act]')) stamp('Mouse0', e.timeStamp); }, true); addEventListener('contextmenu', e => { if (this.S.get('drumKickKey') === 'Mouse2' && can()) e.preventDefault(); }, true);
    this.pedal = () => { const k = /^Pad(\d+)$/.exec(this.S.get('drumKickKey') || ''); if (!k || !can()) return; for (const [i, p] of [...(navigator.getGamepads?.() || [])].entries()) { const on = p?.buttons[+k[1]]?.pressed && !guitar(p); if (on && !was.has(i)) { was.add(i); stamp(k[0], performance.now()); } else if (!on) was.delete(i); } };
  }
  /** What the eyes say about the camera itself. While they wait for one (unplugged, asleep, taken) the session stays open and the picture comes back by itself. */
  #state(s) {
    const id = typeof s === 'string' ? s : s?.id || '', says = CAMERA_SAYS[id]; if (!this.live) return; const sway = s?.tips?.find(t => t.id in SWAY)?.id || '', offer = s?.other?.deviceId || ''; if (sway !== this.sway || offer !== this.#offer) { this.sway = sway; this.#offer = offer; queueMicrotask(() => this.emit('change')); } if (id === 'asking') return this.#set('asking', null); if (id === 'starting') { if (!this.running) this.#set('starting', null); return; } if (id === 'off') return this.#set('off', null); if (!says) return;
    if (says.wait) { this.lostAt = performance.now(); this.frame = null; return this.#set('starting', problem(says.is, '', s?.label || this.label)); }
    this.#let(); this.#set('off', problem(says.is)); if (id === 'denied') navigator.permissions?.query?.({ name: 'camera' }).then(p => { if (p.state === 'prompt' && this.problem?.id === 'denied') this.#set('off', problem('dismissed')); }).catch(() => { });   // the question was closed, not answered
  }
  #broken() { this.#let(); this.#set('off', problem('model')); }
  /** Tell everybody to let go, without saying why. */
  #let() { this.#run++; this.#warm = false; clearInterval(this.#ticker); this.#ticker = 0; const p = this.phase; this.phase = 'off'; safe(() => this.drums?.stop?.()); safe(() => this.eyes?.close?.()); this.video.srcObject = null; this.frame = null; this.sway = this.#offer = ''; this.phase = p; }
  #look(id) { if (id === 'card' && !this.camo) id = 'frozen'; if ((this.problem?.id || null) !== id) this.#set(this.phase, id ? problem(id, '', this.label) : null); }
  #attach() { const m = this.eyes?.preview || null; if (this.video.srcObject !== m) this.video.srcObject = m; this.video.classList.toggle('flip', this.flip); if (m) this.video.play?.().catch(() => { }); const l = this.eyes?.state?.label || m?.getVideoTracks?.()[0]?.label; if (l) this.label = l; }
  /** Call when the <video> has been moved to another place on the page: Chrome pauses it then. */
  replay() { this.#attach(); }

  /** Open the camera. Best from a click, because Chrome may ask. Resolves true once pictures arrive. */
  async open({ deviceId, player = this.player } = {}) {
    clearTimeout(this.#timer); const e = this.eyes; if (!e) { this.#set('off', problem('unsupported')); return false; } this.shut = false; this.#bind(); const run = ++this.#run; this.player = player; this.label = ''; this.light = new Light(); this.still = new Still(); this.fps = 0; this.frame = null; this.lastFrame = performance.now();
    this.#set('starting', null);
    try {
      this.#warm = true; await e.open({ ...(deviceId ? { deviceId } : {}), flip: this.flip }); if (run !== this.#run) return false; this.#attach();
      await this.drums.start?.({ player }); if (run !== this.#run) return false; this.refresh(); this.#ticker ||= setInterval(() => this.#tick(), 420); return await this.#first(run);
    } catch (err) { if (run === this.#run) { this.#let(); this.#set('off', explain(err)); } return false; }
  }
  #first(run) { return new Promise(res => { const ok = () => run !== this.#run || this.running || this.phase === 'off' || !!this.problem; if (ok()) return res(this.running); const off = this.on('change', () => { if (ok()) { clearTimeout(late); off(); res(this.running); } }), late = setTimeout(() => { off(); if (run === this.#run && this.phase === 'starting' && !this.problem) this.#broken(); res(this.running); }, 25000); }); }
  /** Open unless it is open or opening already. */
  ensure(o = {}) { if (this.live && !this.problem) { clearTimeout(this.#timer); if (o.player !== undefined && o.player !== this.player) { this.player = o.player; safe(() => this.drums.start?.({ player: o.player })); } return Promise.resolve(this.running); } return this.open(o); }
  /** A drum screen is open: load the tracker now, so that the picture is there the moment the player says yes. Opens no camera. */
  warm() { if (this.#warm || this.live || !this.eyes?.warm) return; this.#warm = true; this.#bind(); Promise.resolve(safe(() => this.eyes.warm())).catch(() => { }); }
  /** Let go of the camera now. `byHand`: the player said so, and nothing but the player (or the next song) switches it on again. */
  close(byHand = false) { this.shut = byHand; clearTimeout(this.#timer); if (this.live || this.#warm) this.#let(); this.#set('off', null); }
  /** Screens and songs say when they need the camera; when nobody does it is switched off. */
  hold(who) { clearTimeout(this.#timer); this.#held.add(who); }
  drop(who) { this.#held.delete(who); clearTimeout(this.#timer); if (!this.#held.size) this.#timer = setTimeout(() => { if (!this.#held.size) this.close(); }, LINGER); }
  async #list() { try { const l = await this.eyes?.cameras?.(); return (l || []).map(c => ({ deviceId: c.deviceId ?? c.id, label: c.label || '' })); } catch { return []; } }
  async refresh() { const l = await this.#list(); this.cams = l.filter(c => c.label); this.emit('cams', this.cams); }

  /**
   * Twice a second while the camera is on: brightness, and whether the picture is a still card with nobody on it. Not during a song. The eyes judge that too, from
   * a coarse grid in which an empty room looks frozen; so wherever the picture can be compared pixel by pixel, that decides.
   */
  #tick() {
    const now = performance.now(), v = this.video; this.#pace(now); if (this.app.state === 'playing' || !this.running) return; const says = PICTURE_SAYS[this.eyes?.state?.id] || null; if (v.readyState < 2 || !v.isConnected) return this.#look(says); const c = this.#sampler ||= Object.assign(document.createElement('canvas'), { width: 32, height: 36 }), x = c.g ||= c.getContext('2d', { willReadFrequently: true });
    const W = v.videoWidth, H = v.videoHeight; try { x.drawImage(v, 0, 0, 32, 18); for (let i = 0; i < 4; i++) x.drawImage(v, W * (i & 1 ? .72 : .26) | 0, H * (i & 2 ? .68 : .3) | 0, 16, 9, (i & 1) * 16, 18 + (i >> 1) * 9, 16, 9); this.light.push(x.getImageData(0, 0, 32, 18).data); this.still.push(x.getImageData(0, 18, 32, 18).data, now); x.clearRect(0, 0, 32, 36); } catch { return; }
    this.#look(now - this.person > 2500 ? this.still.ms(now) > 2200 ? 'card' : says === 'covered' ? says : null : null);
  }
  /** Few pictures: is the camera slow, or does this computer skip some? Looked at over three seconds. */
  #pace(now) { const s = this.eyes?.stats, w = this.#window; if (!s || !this.running || s.frames < (w?.n ?? 0)) { this.#window = null; this.busy = false; return; } if (!w) { this.#window = { at: now, n: s.frames, d: s.dropped }; return; } const t = (now - w.at) / 1000; if (t < 3) return; const seen = (s.frames - w.n) / t, sent = seen + Math.max(0, s.dropped - w.d) / t; this.busy = seen < 21 && sent >= 21; this.#window = { at: now, n: s.frames, d: s.dropped }; }
  get env() { const l = this.light, own = this.eyes?.stats; return { light: l.light, contrast: l.contrast, fps: own?.fps || this.fps, busy: this.busy, camo: this.camo }; }
  /** Drum sound for a hit the player should hear, on the screens where no song does it. */
  sound(h) { safe(() => this.kit?.hit?.(h.lane, h.velocity ?? .7)); }
  /** One snare hit after a change of kit or volume. The kit follows the settings by itself, but needs a moment to build a new sound. */
  taste() { Promise.resolve(this.kit?.ready).then(() => this.sound({ lane: 0, velocity: .8 })); }
}
