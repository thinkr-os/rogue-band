const GRADE = { ok: 0, lower: 1, headphones: 2 }, STRICTER = 3, MILDER = 12;
/**
 * What to tell a singer whose microphone hears the speakers: ok, lower, headphones. Fed about every 0.4 s while music plays.
 * under: how far the music lies below the voice, left: how far what the canceller leaves of it does, both in dB. Steps have a dead band, and advice that changes with every
 * line is none: stricter after a second, milder after five. Before anybody has sung nobody knows how loud they are, so then it never asks for headphones.
 */
export class Advice {
  constructor() { this.now = 'ok'; this.up = 0; this.down = 0; this.under = 99; }
  /** Levels in dB, voice -99 = not heard yet. Returns true when `now` has changed. */
  step({ voice, bleed, rest }) {
    const known = voice > -90, v = known ? voice : -30, left = v - rest; this.under = Math.min(99, v - bleed); const slack = this.now === 'ok' ? 0 : 2.5; let to = this.under < 2 + slack || left < 11 + slack ? 'headphones' : this.under < 15 + slack || left < 20 + slack ? 'lower' : 'ok'; if (!known && to === 'headphones') to = 'lower';
    const d = GRADE[to] - GRADE[this.now]; this.up = d > 0 ? this.up + 1 : 0; this.down = d < 0 ? this.down + 1 : Math.max(0, this.down - 2); if (this.up < STRICTER && this.down < MILDER) return false; if (d === 0) return false; this.now = to; this.up = this.down = 0; return true;
  }
}
