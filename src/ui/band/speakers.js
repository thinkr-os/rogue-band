import { Emitter } from '../../core/events.js';
import { bare, box, inMic, outName, realOutputs } from './gear.js';
/**
 * Where the game's sound comes out. Plugging in a microphone with a headphone socket can make Windows play everything there, and then a room full of people hears nothing.
 * The game can put its own sound back without touching Windows. settings: soundOut (label chosen here, '' = whatever Windows says), soundWas (the last one that was no
 * microphone), soundMine (the microphone whose socket somebody's headphones really are in).
 */
const ALL = new WeakMap(); export const speakersOf = (ctx) => { const app = ctx.app || ctx; let s = ALL.get(app); if (!s) ALL.set(app, s = new Speakers(app)); return s; };
export class Speakers extends Emitter {
  /** what Windows plays on, by its full name */ now = ''; /** where the game was told to play instead */ via = ''; list = []; #looks = 0;
  constructor(app, media = globalThis.navigator?.mediaDevices) { super(); this.app = app; this.S = app.settings; this.media = media; media?.addEventListener?.('devicechange', () => this.look()); app.on?.('audioLocked', () => this.look()); }
  get at() { return this.via || this.now; }
  get name() { return outName(this.at); }
  /** Reads names only. They are empty until a microphone has been allowed. */
  async look() {
    const n = ++this.#looks; let all = []; try { all = (await this.media?.enumerateDevices?.() || []).filter(d => d.kind === 'audiooutput'); } catch { } if (n !== this.#looks) return this; const d = all.find(d => d.deviceId === 'default') || all[0]; if (!d?.label) return this; this.list = realOutputs(all);
    this.now = this.list.find(o => bare(o.label) === bare(d.label))?.label || d.label; if (!inMic(this.now) && this.S.get('soundWas') !== this.now) this.S.set('soundWas', this.now); await this.#apply(); this.emit('change', this); return this;
  }
  async #apply() { const c = this.app.audio?.ctx, want = this.S.get('soundOut'), d = want ? this.list.find(o => o.label === want) || this.list.find(o => bare(o.label) === bare(want)) : null, id = d && d.label !== this.now ? d.deviceId : ''; if (!c?.setSinkId) { this.via = ''; return; } try { if ((c.sinkId || '') !== id) await c.setSinkId(id); this.via = id ? d.label : ''; } catch (e) { console.warn('band ui: sound output:', e?.message || e); this.via = ''; } }
  /** Nobody in the room hears the game, because it plays in this microphone. */
  stuck(micLabel) { return inMic(this.at, micLabel) && this.S.get('soundMine') !== box(micLabel); }
  /** The other loudspeakers, the one that played before first. */
  others(micLabel) { const was = this.S.get('soundWas'); return this.list.filter(o => !inMic(o.label, micLabel)).sort((a, b) => (b.label === was) - (a.label === was)); }
  get able() { return !!this.app.audio?.ctx?.setSinkId; }
  /** Play here from now on; '' = follow Windows again. Resolves true when it does. */
  async use(label) { this.S.set('soundOut', label || ''); this.S.set('soundMine', ''); await this.#apply(); this.emit('change', this); return label ? this.at === label : !this.via; }
  /** "My headphones are in it." */
  keep(micLabel) { this.S.set('soundMine', box(micLabel)); this.emit('change', this); }
}
