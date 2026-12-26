import { BOARD } from './layout.js';

const L = BOARD.length, MAX = 14;
/** Judgement words, the shred counter, section names on the board, and power emblems. Fixed-size records, rewritten in place. */
export class Lettering {
  constructor(glyphs, parts) { this.g = glyphs; this.P = parts; this.word = { text: '', x: 0, r: 0, g: 0, b: 0, born: -9 }; this.stamps = [0, 1, 2].map(() => ({ icon: 0, x: 0, d: 0, size: 1, life: 0, born: -9, c: [1, 1, 1] })); this.next = 0; this.names = new Map(); }
  reset() { this.word.born = -9; for (const s of this.stamps) s.born = -9; }
  judge(text, x, r, g, b, now) { const w = this.word; w.text = text; w.x = x; w.r = r; w.g = g; w.b = b; w.born = now; }
  stamp(icon, x, d, size, life, c, now) { const s = this.stamps[this.next]; this.next = (this.next + 1) % 3; s.icon = icon; s.x = x; s.d = d; s.size = size; s.life = life; s.c = c; s.born = now; }
  /** Section titles are cleaned once and remembered. */
  title(sec) { let t = this.names.get(sec); if (t === undefined) { t = String(sec.name || sec.kind || '').toUpperCase().replace(/[^A-Z0-9!?&+\-.,:/%' ]/g, '').slice(0, MAX); this.names.set(sec, t); } return t; }
  #width(text, h) { let w = 0; for (let i = 0; i < text.length; i++) w += (text[i] === ' ' ? .22 : this.g.width[text[i]] ?? .3) + .035; return w * h * 2 / .82; }
  /** size = half height of the glyph cell. Lies on the board (mode 0) or faces the player (1). */
  line(p, text, x, y, d, size, mode, r, g, b, alpha, born, life, punch, stretch = 1) {
    const W = this.#width(text, size), cell = size * 2 / .82; let cx = -W / 2; const A = p.array;
    for (let i = 0; i < text.length; i++) { const ch = text[i], adv = ((ch === ' ' ? .22 : this.g.width[ch] ?? .3) + .035) * cell, k = this.g.index[ch]; if (k !== undefined && ch !== ' ') { const o = p.next(); if (o < 0) return; A[o] = x; A[o + 1] = y; A[o + 2] = d; A[o + 3] = born; A[o + 4] = size; A[o + 5] = size * stretch; A[o + 6] = k; A[o + 7] = mode; A[o + 8] = r; A[o + 9] = g; A[o + 10] = b; A[o + 11] = alpha; A[o + 12] = cx + adv / 2; A[o + 13] = 0; A[o + 14] = life; A[o + 15] = punch; } cx += adv; }
  }
  frame(bd, show, t, speed, now, warm) {
    const P = this.P, text = P.text, banner = P.banner; text.begin(); banner.begin(); const w = this.word;
    if (now - w.born < .55) this.line(text, w.text, w.x, .16, -1.02, .165, 1, w.r, w.g, w.b, .95, w.born, .55, .30);
    if (bd.rollAge < .7 && bd.rollN) this.line(text, DIGITS(bd.rollN), bd.rollLane, 1.45, .1, .36, 1, 1, .84, .5, 1, now - bd.rollAge, 1.4, .42);
    const se = show.chart?.sections; if (se) for (let k = Math.max(0, show.sectionIndex); k < se.length; k++) { const d = (se[k].t - t) * speed; if (d > L) break; if (d < -3 || se[k].t < .05) continue; const s = this.title(se[k]); if (!s) continue; const fit = Math.min(.62, 4.7 / Math.max(.1, this.#width(s, 1))), hot = se[k].kind === 'drop' ? 1 : 0; this.line(banner, s, 0, .018, d + .95, fit, 0, hot ? .85 : .34, hot ? .08 : .31, hot ? .03 : .26, hot ? .70 : .55, 0, 0, 0, 1.55); }
    text.commit(warm); banner.commit(warm);
    const ic = P.icon, ground = P.icon0; ground.begin(); ic.commit(warm);
    for (const s of this.stamps) if (now - s.born < s.life) { const o = ground.next(), g = ground.array; g[o] = s.x; g[o + 1] = .022; g[o + 2] = s.d; g[o + 3] = s.born; g[o + 4] = s.size; g[o + 5] = s.icon; g[o + 6] = 1; g[o + 7] = s.life; g[o + 8] = s.c[0]; g[o + 9] = s.c[1]; g[o + 10] = s.c[2]; g[o + 11] = .60; }
    ground.commit(warm);
  }
}
const num = Array.from({ length: 200 }, (_, i) => String(i)), DIGITS = (n) => num[n] ?? '199';
