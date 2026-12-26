import { bandLayout, vocalLayout } from '../../render/vocals/layout.js';
/**
 * Where the band HUD puts its boxes. Pure maths, no DOM. Everything that comes out is in rem (1/60 of the window height at normal text size), origin top left.
 *
 * A board is a trapezoid in the shape of highwayLayout().keepOut: [x0Top, x1Top, yTop, x0Bottom, x1Bottom, yBottom], 0..1 of the window.
 * The lane and the highways belong to others: their own layouts say where they are (bandLayout's keepOut, or the live highway's own when it has a board for everybody)
 * and the boxes go into what is left. No box ever covers a board or the lane, and no box covers another: test/ui-band-logic.test.mjs checks every line-up.
 *   cards   one per neck, in the strip between the lane and the far end of their own board, so whose it is needs no explanation
 *   voices  one per singer: a small tag beside the lane's own badge in a band, a whole card along the bottom when nobody plays an instrument
 *   score, crowd, call   the band's shared things: between the boards, or beside a single one
 */
/** Left and right edge of a board at height y (all 0..1). */
export const edges = (b, y) => { const k = Math.max(0, Math.min(1, (y - b[2]) / (b[5] - b[2]))); return [b[0] + (b[3] - b[0]) * k, b[1] + (b[4] - b[1]) * k]; };
const box = (x, y, w, h, side = 0) => ({ x, y, w, h, side });   // side: -1 the content leans left, 1 right, 0 middle
/** The live layout of the necks: with a drummer the drum neck's module places all of them. A new object whenever anything moved, null before its first frame. */
export const neckLayout = (app) => app.drumway?.layout ?? app.highway?.layout ?? null;
/** What the stage itself says about the space it takes. The lane knows how many rows of words it draws (null until it is prepared); until then the song has to tell. */
export function wants(app, { necks = 0, singers = 0, chart = null } = {}) {
  const keep = neckLayout(app)?.keepOut, voices = chart?.vocals?.voices?.filter(v => v.notes?.length).length || 0; return { keepOut: keep?.length === necks ? keep : null, upper: app.lane?.needs?.upper ?? (singers > 1 && voices > 1) };
}
/**
 * @param {{aspect:number, rem?:number, necks:number, singers:number, keepOut?:number[][], upper?:boolean, words?:boolean, tilt?:number, curve?:number, textSize?:number}} o   rem = window height in rem (60 unless the text size was changed); textSize = the lane's own (setting vocalTextSize)
 */
export function place({ aspect, rem = 60, necks: n = 0, singers = 0, keepOut = null, upper = false, words = true, tilt = .5, curve = .25, textSize = 1 }) {
  const H = rem, W = aspect * rem, M = 1.5, L = bandLayout({ aspect, boards: n, vocals: singers > 0, upper, words, tilt, curve, textSize }), B = keepOut?.length === n ? keepOut : L.keepOut, under = L.lane ? L.lane.h * H : 1.2;
  const at = (i, y) => edges(B[i], Math.min(1, y / H)).map(v => v * W), mid = (i) => (B[i][0] + B[i][1]) / 2 * W, top = B.length ? Math.min(...B.map(b => b[2])) * H : H, out = { boards: B, lane: L.lane, cards: [], voices: [], score: null, crowd: null, call: null };
  /** The free width between board i and i + 1 (or the window's edge) from height y down to y + h: boards only get wider on the way down. */
  const gap = (i, y, h) => { const l = i < 0 ? M : at(i, y + h)[1] + .7, r = i + 1 >= B.length ? W - M : at(i + 1, y + h)[0] - .7; return [l, r]; };
  const fill = (i, y, h, max, lean = 0) => { const [l, r] = gap(i, y, h), w = Math.min(max, r - l); return box(lean < 0 ? l : lean > 0 ? r - w : (l + r) / 2 - w / 2, y, w, h, lean); };
  const between = (l, r, y, h, max) => { const w = Math.min(max, r - l); return box((l + r) / 2 - w / 2, y, w, h); };
  // The lane draws its own badge per singer: shape, name, verdict. The multiplier stands right beside it, where the tubes have already dissolved.
  if (singers && n) { const V = vocalLayout({ aspect, boards: n, singers, upper, words, textSize }).badge, h = V.h * H / singers; for (let i = 0; i < singers; i++) out.voices.push(box((V.x + V.w) * H, V.y * H + i * h, 3.6, h, -1)); }
  if (!n) {   // singers only: the lane has the upper half, the stage show the middle, people stand along the bottom
    const h = 9.4, y = H - M - h, N = Math.max(1, singers), inner = W - 2 * M, sw = Math.min(25, inner * .235), cw = Math.min(25, inner * .235), w = Math.min(30, (inner - sw - cw - (N + 1) * 1.2) / N), x0 = W / 2 - (w * N + 1.2 * (N - 1)) / 2;
    const l = Math.max(M + cw + 1.2, Math.min(x0, W - M - sw - 1.2 - (w * N + 1.2 * (N - 1)))); for (let i = 0; i < N; i++) out.voices.push(box(l + i * (w + 1.2), y, w, h, 0)); out.crowd = box(M, y + 2, cw, h - 2, -1); out.score = box(W - M - sw, y - 2.4, sw, h + 2.4, 1); out.call = box(W / 2 - 18, Math.min(under + 3, y - 15), 36, 11); return out;
  }
  if (n === 1) {
    const h = 6.6, y = H - M - h, l = gap(-1, y, h), w = Math.min(26, l[1] - l[0]); out.cards.push(box(l[1] - w, y, w, h, 1)); out.crowd = box(l[1] - w, y - 8.4, w, 7.4, 1); out.score = fill(0, H - M - 13, 13, 26, -1); out.call = fill(0, H - M - 13 - 10.4, 9.4, 30, -1); return out;
  }
  // Two or three necks: a plate over the far end of every board, the shared things in the gaps between them.
  // Three small boards leave a free strip under the lane instead: everything shared stands there in one row, because the gaps between the boards are too narrow for it.
  const y0 = top + .9, row = n === 3 && top - under >= 15.4 && gap(1, y0 + 8.2, 7)[1] - gap(1, y0 + 8.2, 7)[0] < 13;
  const pitch = Math.min(...B.slice(1).map((_, i) => mid(i + 1) - mid(i))), strip = top - under, h = row ? Math.max(5.4, Math.min(6.4, strip - 12.8)) : Math.min(6.4, strip - 1.1), w = Math.min(34, pitch - 1.2); for (let i = 0; i < n; i++) out.cards.push(box(Math.max(M * .6, Math.min(W - M * .6 - w, mid(i) - w / 2)), top - .5 - h, w, h));
  if (n === 2) {
    out.crowd = fill(0, y0, 7.4, 34); out.score = fill(0, y0 + 8, 13, 25); out.call = fill(0, y0 + 21.6, 7, 30); if (out.call.w < 15) out.call = fill(1, y0, 7, 27, 1);
    if (out.score.w < 11) { out.score = fill(0, y0, 13, 25); out.crowd = fill(-1, y0, 7.4, 27, -1); }   // large letters in a 16:10 window: the score alone in the middle, the other two outside
    return out;
  }
  if (row) { const ry = under + .7, rh = Math.min(13, top - 1.1 - h - ry), sw = Math.min(25, W * .24), cw = Math.min(27, W * .26); out.crowd = box(M, ry, cw, 7.4, -1); out.score = box(W - M - sw, ry, sw, rh, 1); out.call = between(M + cw + 1.2, W - M - sw - 1.2, ry, Math.min(9.4, rh), 36); return out; }
  out.score = fill(0, y0, 13, 25); out.crowd = fill(1, y0, 7.4, 27); out.call = fill(1, y0 + 8.2, 7, 27); return out;
}
/** Do two boxes, or a box and a board, share space? For the tests. */
export const overlap = (a, b, pad = 0) => a.x + a.w - pad > b.x && b.x + b.w - pad > a.x && a.y + a.h - pad > b.y && b.y + b.h - pad > a.y;
export function overBoard(a, b, aspect, rem = 60) { const W = aspect * rem, y = (a.y + a.h) / rem; if (y <= b[2]) return false; const [l, r] = edges(b, y); return a.x + a.w > l * W + .05 && a.x < r * W - .05; }
/**
 * A free spot for one more card of w x h rem: as high as possible under the lane, on the left before the right, then between the boards. null when the screen is full.
 * `P` is what place() returned for this line-up. A crew's Heist stop puts its card here.
 */
export function freeSpot(P, { aspect, rem = 60, w, h }) {
  const W = aspect * rem, M = 1.5, B = [...P.cards, ...P.voices, P.score, P.crowd, P.call].filter(Boolean), y0 = (P.lane ? P.lane.h * rem : 0) + .9, ok = (b) => b.x >= M - .01 && b.x + w <= W - M + .01 && !B.some(o => overlap(b, o, -.6)) && !P.boards.some(k => overBoard(b, k, aspect, rem) || overBoard({ ...b, x: b.x - .6, w: w + 1.2 }, k, aspect, rem));
  for (const xs of [[M], [W - M - w], Array.from({ length: Math.max(0, Math.floor(W - 2 * M - w)) }, (_, i) => M + i)]) for (let y = y0; y + h <= rem - M; y += .5) for (const x of xs) { const b = { x, y, w, h, side: x < W / 2 ? -1 : 1 }; if (ok(b)) return b; }
  return null;
}
