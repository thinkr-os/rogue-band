import { Emitter } from '../core/events.js';
import { settings as shared } from '../core/settings.js';
import { createEyes } from './eyes/index.js';
import { createKit } from './sound/index.js';
import { createStrike, fitSoundcheck } from './strike/index.js';
/**
 * Air drums, all of it: camera and tracker (`eyes`), strike model (`strike`), the player's own drum sounds (`kit`).
 *
 *   const drums = createDrums({ input, audio, settings });      opens nothing and loads nothing
 *   await drums.eyes.open()       only from a click of the player (src/ui/drums/rig.js does it)
 *   drums.start({ player })       from now on strikes are InputEvents of that player: input emits 'input' {type:'hit', source:'camera', …}, and 'star' / 'power' for the two signs
 *   drums.stop()                  no more strikes, and the camera is let go
 *                                 'settle' = the exact moment of a hit that was reported while the hand was still falling (only while strike.expect is set)
 *   drums.on('hit', h) · on('frame', joints) · on('state', eyes state) · on('sign', {type:'star'|'power', time}) · on('settle', {id, time, velocity})
 *   drums.kickMode                'foot' | 'knee' | 'key': what the kick listens to at the moment
 *   drums.fitSoundcheck(frames, plan) → Promise<fit|null>;      drums.strike.fit = fit puts it to use
 *
 * `time` of a hit is the strike itself as the camera dated it, not corrected for the camera's delay (docs/DRUMS.md). Nothing here ever sees a picture.
 */
export const createDrums = (o) => new Drums(o);
class Drums extends Emitter {
  #kit = null; #audio; #offs = [];
  player = 0; running = false; stats = { ms: 0, worst: 0, hits: 0, frames: 0 };
  constructor({ input = null, audio = null, settings = shared, eyes = null, weights } = {}) {
    super(); this.input = input; this.#audio = audio; this.settings = settings; const S = settings; this.eyes = eyes || createEyes({ settings });
    this.strike = createStrike({ ...(weights ? { weights } : {}), lefty: !!S.get('drumLefty'), double: !!S.get('drumDouble'), fit: S.get('drumFit') || null }); this.strike.setKick(S.get('drumKick'));
    const on = (k, f) => this.#offs.push(S.on(k, f)); on('drumKick', v => this.strike.setKick(v)); on('drumLefty', v => this.strike.setLefty(v)); on('drumDouble', v => this.strike.setDouble(v)); on('drumFit', v => { this.strike.fit = v || null; });
    this.#offs.push(this.eyes.on('frame', f => this.#frame(f)), this.eyes.on('state', s => this.emit('state', s)));
  }
  /** Made when somebody first wants to hear it: players without drums never pay for it. */
  get kit() { return this.#kit ||= this.#audio ? createKit(this.#audio) : null; }
  get kickMode() { return this.strike.kick; }
  start({ player = 0 } = {}) { this.player = player; if (!this.running) { this.running = true; this.strike.reset(); } }
  stop() { this.running = false; this.strike.reset(); this.eyes.close(); }
  #frame(f) {
    if (this.running) {
      const a = performance.now(), got = this.strike.push(f); for (const h of got) { h.player = this.player; if (h.type === 'hit') { this.stats.hits++; this.emit('hit', h); } else this.emit(h.type === 'settle' ? 'settle' : 'sign', h); this.input?.emit('input', h); }
      const ms = performance.now() - a, s = this.stats; s.frames++; s.ms += (ms - s.ms) * .02; if (ms > s.worst) s.worst = ms;
    }
    this.emit('frame', f);
  }
  /** The sums of the soundcheck take a moment; the screen gets to say so first. */
  fitSoundcheck = async (frames, plan) => { await new Promise(r => setTimeout(r)); return fitSoundcheck(frames, plan); };
  dispose() { this.stop(); for (const f of this.#offs.splice(0)) f?.(); this.#kit?.dispose(); this.#kit = null; this.clear(); }
}
