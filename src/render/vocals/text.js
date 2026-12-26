import * as THREE from 'three/webgpu';
/**
 * Every word a song will ever show, drawn once by the browser's own text engine and kept as one texture. The game's body face comes first; whatever it lacks
 * (Cyrillic, Greek, kana, hangul, Arabic, Thai…) falls through to the system faces exactly as it does in the menus, shaped and accented correctly.
 */
export const FACE = '"Big Shoulders", "Arial Narrow", "Segoe UI", "Noto Sans", sans-serif', WEIGHT = 750;
const CELL = 1.52, BASE = 1.06, PAD = 3, MAXW = 4096;   // cell height and baseline in ems: room for stacked accents and Thai marks above, tails below
const font = (px) => `${WEIGHT} ${px}px ${FACE}`;
let ruler = null; const ems = new Map();
const pen = () => { if (!ruler) { const c = document.createElement('canvas'); c.width = c.height = 8; ruler = c.getContext('2d'); } return ruler; };
/** Width of a piece of text in ems. */
export function measure(text) { let w = ems.get(text); if (w === undefined) { if (ems.size > 20000) ems.clear(); const g = pen(); g.font = font(100); ems.set(text, w = g.measureText(text).width / 100); } return w; }
/** Resolves when the face is there; measuring before that would lay the words out for a different font. */
export async function faceReady() { try { await document.fonts.load(font(40), 'Ag'); } catch { } if (!faceReady.done && document.fonts.check(font(40), 'Ag')) { faceReady.done = true; ems.clear(); } }

export class WordAtlas {
  constructor() { this.map = new Map(); this.em = 0; this.texture = make(new Uint8Array(4), 2, 2); this.w = this.h = 2; this.bytes = 0; }
  /** Where a word sits: {u0, v0, u1, v1, w (ems, with its margin), h (ems), base (ems from the top)}. */
  get(text) { return this.map.get(text); }
  /**
   * Draw `words` ([text, size in px]) and swap the texture. Sizes are what the word will have on screen, so letters land pixel for pixel.
   * Returns the milliseconds it took. Runs while the song loads; nothing is drawn during a song.
   */
  build(words) {
    const t0 = performance.now(), want = new Map(); for (const [t, px] of words) if (t && !(want.get(t) >= px)) want.set(t, px); const limit = 8192; let scale = 1, plan;
    for (; ;) { plan = this.#plan(want, scale); if (plan.h <= limit || scale < .3) break; scale *= Math.max(.5, Math.sqrt(limit / plan.h) * .97); }
    const { places, h: H } = plan, W = plan.w, data = new Uint8Array(W * H), strip = 512, c = document.createElement('canvas'); c.width = W; c.height = strip; const g = c.getContext('2d', { willReadFrequently: true }); g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; this.map.clear();
    // strip by strip, so an 80-minute mix does not need a canvas of its full size
    let i = 0, y0 = 0; while (i < places.length) {
      let j = i, y1 = places[i].y; while (j < places.length && places[j].y + places[j].ch <= y0 + strip) { y1 = Math.max(y1, places[j].y + places[j].ch); j++; } if (j === i) { j = i + 1; y1 = places[i].y + places[i].ch; }
      g.clearRect(0, 0, W, strip); for (let q = i; q < j; q++) { const p = places[q]; g.font = font(p.px); if (p.squeeze < 1) { g.save(); g.translate(p.x + PAD, 0); g.scale(p.squeeze, 1); g.fillText(p.text, 0, p.y - y0 + p.px * BASE); g.restore(); } else g.fillText(p.text, p.x + PAD, p.y - y0 + p.px * BASE); this.map.set(p.text, { u0: p.x / W, v0: p.y / H, u1: (p.x + p.cw) / W, v1: (p.y + p.ch) / H, w: p.cw / p.px, h: p.ch / p.px, pad: PAD / p.px, base: BASE, px: p.px }); }
      const rows = Math.min(strip, y1 - y0, H - y0), px = g.getImageData(0, 0, W, rows).data; for (let s = 3, d = y0 * W, n = W * rows; n--; s += 4) data[d++] = px[s]; i = j; y0 = i < places.length ? places[i].y : y1;
    }
    const old = this.texture; this.texture = make(data, W, H); this.w = W; this.h = H; this.bytes = data.length; old.dispose(); return performance.now() - t0;
  }
  #plan(want, scale) {
    const list = [...want].map(([text, px]) => { const p = Math.max(10, Math.round(px * scale)), w = Math.ceil(measure(text) * p) + PAD * 2, cw = Math.min(w, MAXW - 2); return { text, px: p, cw, ch: Math.ceil(p * CELL), squeeze: cw < w ? (cw - PAD * 2) / (w - PAD * 2) : 1, x: 0, y: 0 }; }).sort((a, b) => b.ch - a.ch || b.cw - a.cw);
    const area = list.reduce((s, p) => s + p.cw * p.ch, 0), W = Math.min(MAXW, Math.max(512, 2 ** Math.ceil(Math.log2(Math.sqrt(area * 1.4) + 1)), 2 ** Math.ceil(Math.log2((list.length ? Math.max(...list.map(p => p.cw)) : 0) + 2)))); let x = 0, y = 0, row = 0;
    for (const p of list) { if (x + p.cw > W) { x = 0; y += row; row = 0; } p.x = x; p.y = y; x += p.cw; row = Math.max(row, p.ch); } return { places: list, w: W, h: Math.max(4, y + row) };
  }
  dispose() { this.texture.dispose(); this.map.clear(); }
}
function make(data, w, h) { const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.name = 'vocal words'; t.needsUpdate = true; return t; }
