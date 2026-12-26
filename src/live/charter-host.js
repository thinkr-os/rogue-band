import { MainCharter, FallbackCharter } from './charters.js';
/**
 * Runs one charter per difficulty over the same audio and normalises what they return. If the main charter throws or goes quiet
 * while music plays, the fallback takes over from the last few seconds of audio without a seam.
 */
const HISTORY = 12;
export class CharterHost {
  constructor({ difficulties, sampleRate, frets = 0, fallback = false, onSwitch }) {
    this.frets = frets;
    this.sr = sampleRate; this.onSwitch = onSwitch; this.difficulties = difficulties; this.main = !fallback && !!MainCharter; this.total = 0; this.offset = 0; this.floor = -1; this.hist = []; this.histN = 0; this.warm = 0; this.lastNote = 0; this.energy = 0; this.eAcc = 0; this.eSkip = 0; this.loudFor = 0; this.make();
  }
  get name() { return this.main ? 'main' : 'fallback'; }
  make() { this.beats = 0; this.down = -1; try { this.c = this.difficulties.map(difficulty => new (this.main ? MainCharter : FallbackCharter)({ difficulty, sampleRate: this.sr, frets: this.frets })); } catch (e) { if (!this.main) throw e; this.swap(e); } }
  swap(why) { this.main = false; this.#restart(); this.onSwitch?.(String(why?.stack || why)); }
  /** Same audio, new difficulties. Notes already delivered stay. */
  retune(difficulties) { this.difficulties = difficulties; this.#restart(); }
  /** New charters warmed up on the recent past. What was already delivered (everything before `floor`) is not repeated. */
  #restart() { this.make(); this.offset = this.total - this.histN / this.sr; this.floor = this.floorNext ?? -1; this.eAcc = 0; this.eSkip = Math.max(0, Math.round(this.energy - this.offset * 10)); for (const c of this.c) for (const p of this.hist) c.push(p); }
  push(pcm) {
    const copy = pcm.slice(); this.hist.push(copy); this.histN += copy.length; while (this.histN - this.hist[0].length > HISTORY * this.sr) this.histN -= this.hist.shift().length; this.total += copy.length / this.sr;
    let s = 0; for (let i = 0; i < copy.length; i += 7) s += copy[i] * copy[i]; this.loudFor = s / copy.length * 7 > 1e-4 ? this.loudFor + copy.length / this.sr : 0;
    try { for (const c of this.c) c.push(copy); } catch (e) { if (this.main) this.swap(e); else throw e; }
  }
  /** One batch per difficulty; the first one also carries the shared data. */
  drain() {
    let raw; try { raw = this.c.map(c => c.drain()); } catch (e) { if (!this.main) throw e; this.swap(e); raw = this.c.map(c => c.drain()); }
    const o = this.offset, floor = this.floor, out = [];
    raw.forEach((r, i) => {
      const lead = i === 0, notes = (r.notes || []).map(n => o ? { ...n, t: n.t + o } : n).filter(n => n.t > floor); if (notes.length) this.lastNote = this.total;
      const b = { difficulty: this.difficulties[i], lead, notes };
      if (lead) {
        const sh = (l) => (l || []).map(x => typeof x === 'number' ? x + o : { ...x, t: x.t + o, ...(x.end !== undefined && { end: x.end + o }) }).filter(x => (x.t ?? x) > floor), en = r.energy, vals = Array.isArray(en) ? en : en?.values || [];
        b.beats = sh(r.beats); b.phrases = sh(r.phrases); b.cues = sh(r.cues); b.bpm = r.bpm ?? r.tempo?.bpm ?? 0; b.downAt = this.#downAt(r, o);
        const flat = vals.map(v => typeof v === 'number' ? v : v?.v ?? v?.value ?? 0); const hop = en?.hop || .1; b.energy = []; for (const v of flat) { this.eAcc += hop; while (this.eAcc >= .0999) { this.eAcc -= .1; b.energy.push(v); } }
        const cut = Math.min(this.eSkip, b.energy.length); if (cut > 0) { b.energy.splice(0, cut); this.eSkip -= cut; }
        this.energy += b.energy.length; b.upTo = r.upTo !== undefined ? r.upTo + o : Math.max(0, this.total - 1.6);
        this.floorNext = Math.max(this.floorNext ?? -1, notes.at(-1)?.t ?? -1, b.beats.at(-1) ?? -1);
      }
      out.push(b);
    });
    if (this.main && this.loudFor > 25 && this.total - this.lastNote > 25) { this.lastNote = this.total; this.swap('no notes for 25 s of loud music'); }
    return out;
  }
  /** Time of the latest beat that starts a bar. The charter gives an index into the beats it has handed out, and not all of those were passed on. */
  #downAt(r, o) { const l = r.beats || [], from = this.beats; this.beats += l.length; if (!(r.downbeat >= 0)) return -1; for (let i = l.length - 1; i >= 0; i--) if (((from + i - r.downbeat) & 3) === 0) this.down = l[i] + o; return this.down; }
  newSong() { for (const c of this.c) c.newSong?.(); }
}
