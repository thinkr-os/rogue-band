/**
 * A TASTE of a song: its best few seconds, for somebody who has to choose between songs. The chart knows where the chorus or the solo is, so that is where it
 * starts. One song comes round again for as long as it is looked at; several (a medley) are heard one after the other. Files are streamed, never decoded whole.
 */
export const SECONDS = 15, OF_SET = 8;          // of one song; of each song of a set
const UP = .45, DOWN = .8, GAP = 450, RUN_UP = .3; // seconds in, seconds out, ms of quiet before the next one, seconds heard before the bar
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/** Where to start and how long to stay. Without a chart, or in a very short song, a third of the way in is a fair guess. */
export function tasteOf(chart, duration, { seconds = SECONDS, difficulty = 'medium', pick } = {}) {
  const c = chart && pick?.(chart, { seconds, difficulty, seed: 1 }), end = duration || chart?.duration || 0;
  const start = c && c.end - c.start < seconds * 1.6 ? c.start : end > 40 ? end * .32 : 0, from = Math.max(0, start - RUN_UP);
  return { from, seconds: end ? Math.min(seconds, Math.max(1, end - from - .1)) : seconds };
}
export class Taste {
  #got = new Map(); #dead = false; #el = null;
  /** @param {{library, ids:string[], difficulty?:string, volume:()=>number, pick:Function, on:(id)=>void, make?:()=>HTMLAudioElement}} o   on(id) says what is heard right now */
  constructor(o) { this.o = o; this.seconds = o.ids.length > 1 ? OF_SET : SECONDS; }
  /** Plays until stop(). @returns false when none of the songs could be heard */
  async run() {
    const { ids } = this.o; let bad = 0;
    for (let i = 0; !this.#dead; i++) {
      const id = ids[i % ids.length], x = await this.#get(id); if (this.#dead) return true; if (ids.length > 1) this.#get(ids[(i + 1) % ids.length]);
      if (x && await this.#hear(id, x)) bad = 0; else if (++bad >= ids.length) return this.#dead; if (!this.#dead) await wait(GAP);
    }
    return true;
  }
  #get(id) { let p = this.#got.get(id); if (!p) this.#got.set(id, p = this.#load(id).catch(() => null)); return p; }
  async #load(id) {
    const { library, difficulty, pick, make = () => new Audio() } = this.o, [blob, chart] = await Promise.all([library.getBlob ? library.getBlob(id) : library.getAudio(id).then(b => new Blob([b])), library.getChart(id).catch(() => null)]); if (this.#dead) return null;
    const url = URL.createObjectURL(blob), el = make(), x = { el, url }; el.preload = 'auto'; el.volume = 0;
    try { await new Promise((ok, no) => { el.onloadedmetadata = ok; el.onerror = () => no(new Error('cannot play this')); el.src = url; }); } catch (e) { URL.revokeObjectURL(url); throw e; } if (this.#dead) { URL.revokeObjectURL(url); return null; }
    return Object.assign(x, tasteOf(chart, Number.isFinite(el.duration) ? el.duration : library.get?.(id)?.duration, { seconds: this.seconds, difficulty, pick }));
  }
  async #hear(id, { el, from, seconds }) {
    this.#el = el; el.volume = 0; el.currentTime = from; try { await el.play(); } catch { return false; } if (this.#dead) { el.pause(); return true; } this.o.on?.(id);
    let last = -1, still = 0; while (!this.#dead) {
      const t = el.currentTime - from; if (t >= seconds || el.ended) break; if (el.currentTime === last) { if (++still > 150) break; } else still = 0; last = el.currentTime; // a file that got stuck is not waited for
      el.volume = Math.max(0, Math.min(1, this.o.volume() * Math.min(1, t / UP, (seconds - t) / DOWN))); await wait(30);
    }
    if (!this.#dead) el.pause(); return true;
  }
  /** Fades away and lets go of the files. */
  async stop() {
    if (this.#dead) return; this.#dead = true; const el = this.#el; while (el && !el.paused && el.volume > .01) { el.volume = Math.max(0, el.volume - .06); await wait(20); }
    for (const p of this.#got.values()) { const x = await p; if (x) { x.el.pause(); x.el.removeAttribute?.('src'); URL.revokeObjectURL(x.url); } } this.#got.clear();
  }
}
