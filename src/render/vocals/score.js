import { bisect, clamp } from '../../core/math.js';
/**
 * A VocalChart, engraved: where every tube, bubble and word of a whole song sits on the lane. Done once while the song loads, so a frame only has to scroll.
 * Pure maths (runs in Node); the width of a word comes in as `measure(text) → ems`.
 *
 * Lengths are screen heights. x is the distance along the song (time × speed), y is up from the middle of the pitch area.
 */
export const STEP = .010;             // seconds between two points of a pitch curve
export const HUM = '\u266A';
const REST = .8;                      // a gap this long parts two phrases when the chart has none
const CURSIVE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u1800-\u18AF]/, RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/, TIGHT = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[\uD840-\uD88F]/;
/** What a player should see of a syllable: no karaoke marks, one Unicode form. */
export const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\u0000-\u001F\u200B\u2060\uFEFF#^*_~|<>[\]{}=]/g, '').replace(/^[\s\-+]+|[\s\-+]+$/g, '').replace(/\s+/g, ' ').slice(0, 48);
const spaceBetween = (a, b) => TIGHT.test(a.at(-1)) && TIGHT.test(b[0]) ? .05 : .25;

/** The same song for somebody who knows the words (setting vocalWords off): tubes and spoken bubbles stay, and the lane becomes as low as for a song that has none. */
export const wordless = (V) => ({ ...V, voices: V.voices.map(v => v && { ...v, notes: v.notes?.map(n => ({ ...n, text: '' })) }) });

/** Notes of one voice, tidied: sorted, positive lengths, sane kinds, and the phrase each one belongs to. */
function readVoice(v, index, all) {
  const notes = (v?.notes || []).filter(n => Number.isFinite(n?.t)).map(n => ({ t: n.t, dur: Math.max(.05, +n.dur || .12), midi: +n.midi, text: clean(n.text), kind: n.kind === 'spoken' || !(n.midi > 0) ? 'spoken' : 'sung', join: !!n.join, curve: n.curve, ph: null, voice: index })).sort((a, b) => a.t - b.t);
  for (let i = 0; i + 1 < notes.length; i++) if (notes[i].t + notes[i].dur > notes[i + 1].t) notes[i].dur = Math.max(.04, notes[i + 1].t - notes[i].t); // one voice sings one note at a time
  let ph = (v?.phrases || []).filter(p => p.end > p.t).map((p, i) => ({ t: p.t, end: p.end, star: !!p.star, index: i, voice: index }));
  if (!ph.length) for (const n of notes) { const p = ph.at(-1); if (p && n.t - p.end < REST) p.end = n.t + n.dur; else ph.push({ t: n.t, end: n.t + n.dur, star: false, index: ph.length, voice: index }); }
  for (const p of ph) p.notes = []; for (const n of notes) { let k = Math.max(0, bisect(ph, n.t + .02, p => p.t)); if (ph[k + 1] && ph[k].end < n.t && ph[k + 1].t - n.t < n.t - ph[k].end) k++; n.ph = ph[k]; ph[k].notes.push(n); }
  ph = ph.filter(p => p.notes.length); ph.forEach((p, i) => { p.index = i; }); for (const p of ph) { p.spoken = p.notes.filter(n => n.kind === 'spoken').length > p.notes.length / 2; p.t0 = p.notes[0].t; p.t1 = p.notes.at(-1).t + p.notes.at(-1).dur; all.push(p); }
  return { index, name: v?.name || '', notes, phrases: ph };
}

/** The syllables to show. A note without text carries the one before it on; spoken words and joined writing (Arabic) stay in one piece. */
function syllables(phrase) {
  const out = []; for (const n of phrase.notes) {
    const last = out.at(-1), end = n.t + n.dur; if (!n.text) { if (last && last.kind === n.kind) last.t1 = end; else if (n.kind === 'spoken') out.push({ text: '', t0: n.t, t1: end, join: false, kind: n.kind, note: n }); continue; }
    if (last && n.join && last.text && last.kind === n.kind && (n.kind === 'spoken' || CURSIVE.test(n.text))) { last.text += n.text; last.t1 = end; continue; }
    out.push({ text: n.text, t0: n.t, t1: end, join: n.join && !!last?.text, kind: n.kind, note: n });
  } return out;
}

/** Closest positions to `want` that keep every item clear of the one before it (pool adjacent violators). items: {want, room} → sets .x */
export function spread(items) {
  const m = [], w = []; let cum = 0; const c = new Float64Array(items.length);
  items.forEach((it, i) => { c[i] = cum; m.push(it.want - cum); w.push(1); cum += it.room; while (m.length > 1 && m.at(-2) > m.at(-1)) { const b = m.pop(), wb = w.pop(), a = m.pop(), wa = w.pop(); m.push((a * wa + b * wb) / (wa + wb)); w.push(wa + wb); } });
  let k = 0; for (let j = 0; j < m.length; j++) for (let q = 0; q < w[j]; q++, k++) items[k].x = m[j] + c[k]; return items;
}

const quantile = (a, q) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
const pitchAt = (n, dt) => { const c = n.curve; if (!c?.length) return n.midi; let i = bisect(c, dt, p => p[0]); if (i < 0) return n.midi + c[0][1] / 100; if (i >= c.length - 1) return n.midi + c.at(-1)[1] / 100; const a = c[i], b = c[i + 1], k = (dt - a[0]) / Math.max(1e-4, b[0] - a[0]); return n.midi + (a[1] + (b[1] - a[1]) * k) / 100; };
export { pitchAt };

/** A tube follows the slides a singer makes and only hints at the vibrato: a trembling tube cannot be read. */
function curveOf(n, t0, count, step) {
  const raw = new Float32Array(count); for (let i = 0; i < count; i++) raw[i] = pitchAt(n, clamp(t0 + i * step - n.t, 0, n.dur)); if (!n.curve?.length || count < 4) return raw;
  const s = .040 / step, R = Math.ceil(s * 2.5), out = new Float32Array(count); for (let i = 0; i < count; i++) { let a = 0, b = 0; for (let j = -R; j <= R; j++) { const w = Math.exp(-j * j / (2 * s * s)); a += raw[clamp(i + j, 0, count - 1)] * w; b += w; } out[i] = a / b; } return out;
}

/**
 * → { speed, tubes: [{x0, x1, step, first, count, lo, hi, voice, star, t0, t1}], curve: Float32Array (y of every point), texts: [...], bubbles: [...], lines: [...],
 *     windows: [{t, end, mid, k}], ends: [{t, voice}], stars, gaps, spokenRuns, flags }
 * layout: from vocalLayout. Call layoutNeeds first to know which rows this song wants.
 */
export function engrave(vocals, { layout: L, measure, speedMod = 1, freestyle = [] }) {
  const all = [], voices = (vocals?.voices || []).slice(0, 3).map((v, i) => readVoice(v, i, all)); all.sort((a, b) => a.t0 - b.t0 || a.voice - b.voice);
  for (const p of all) p.items = syllables(p); const rows = placeRows(voices, all); if (!L.upper) for (const p of all) if (p.row === 'upper') p.hidden = true; // no second row without words: a second voice that speaks keeps its place in the scoring only
  const hasWords = all.some(p => p.items.some(i => i.text));
  // Humming before the first word of a line, in a song that has words: a note stands where the word would, so nobody searches for one.
  if (hasWords) for (const p of all) { const n = p.notes[0]; if (p.hidden || n.kind !== 'sung' || n.text) continue; let k = 0; while (p.notes[k + 1] && !p.notes[k + 1].text && p.notes[k + 1].kind === 'sung') k++; p.items.unshift({ text: HUM, t0: n.t, t1: p.notes[k].t + p.notes[k].dur, join: false, kind: 'sung', note: n }); }

  // ---- speed: words need room. One speed for the whole song, or the eye never learns it.
  const size = (p) => p.row === 'upper' ? L.upper?.size ?? L.words?.size ?? .03 : p.spoken ? L.speak.size : L.words?.size ?? .03, pad = (s) => s * .42;
  const natural = (p) => { const s = size(p); let w = 0, prev = null; for (const it of p.items) { if (!it.text) continue; it.em = measure(it.text); w += it.em * s + (it.kind === 'spoken' ? pad(s) * 2 + s * .12 : 0) + (prev && !it.join ? spaceBetween(prev.text, it.text) * s : 0); prev = it; } return w; };
  const need = []; all.forEach((p) => { p.width = hasWords ? natural(p) : 0; const nx = voices[p.voice].phrases[p.index + 1]; p.room = Math.max(.25, Math.min(p.t1 - p.t0 + .6, (nx ? nx.t0 : p.t1 + 1) - p.t0)); if (p.items.length > 3 && p.width) need.push(p.width / p.room); });
  const speed = clamp(Math.max(L.baseSpeed, quantile(need, .85) * .98), L.baseSpeed, L.baseSpeed * 1.5) * speedMod;

  // ---- words and bubbles
  const texts = [], bubbles = [], byRow = { main: [], upper: [], speak: [] };
  for (const p of all) {
    if (p.hidden) continue; const s0 = size(p), k = p.width ? clamp(p.room * speed / p.width, .70, 1) : 1; p.scale = k; let first = true;
    for (const it of p.items) {
      const spoken = it.kind === 'spoken', s = (spoken ? p.row === 'upper' ? L.upper.size : L.speak.size : p.row === 'upper' ? L.upper.size : L.words?.size ?? .03) * k, em = it.em ?? (it.text ? measure(it.text) : 0), w = em * s; if (!it.text && !spoken) continue;
      const box = spoken ? Math.max(w + pad(s) * 2, Math.min((it.t1 - it.t0) * speed * .94, .9), s * 1.5) : w, row = byRow[spoken && p.row !== 'upper' ? 'speak' : p.row], o = { text: it.text, w, s, box, spoken, voice: p.voice, t0: it.t0, t1: it.t1, want: it.t0 * speed, room: 0, x: 0, join: it.join, phrase: p, row: spoken && p.row !== 'upper' ? 'speak' : p.row, dash: false };
      const last = row.at(-1); if (last) last.room = last.box + (spoken ? s * .16 : it.join && last.phrase === p ? 0 : first ? s * .6 : spaceBetween(last.text || 'a', it.text || 'a') * s); row.push(o); first = false;
    }
  }
  for (const r of Object.values(byRow)) {
    spread(r); for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; if (b.spoken || !b.join || a.phrase !== b.phrase) continue; const hole = b.x - a.x - a.box; if (hole < b.s * .5) { if (hole > 0) b.x -= hole; } else a.dash = true; }
    // A word stays beside the now-line for as long as its last syllable is held. `hold`: the place on the scrolling axis where it is let go, before the next word gets there.
    r.forEach((o, i) => { const nx = r[i + 1]; o.hold = o.spoken ? -1e6 : Math.min(o.t1 * speed, nx ? nx.x : 1e9); (o.spoken ? bubbles : texts).push(o); });
  }
  const span = L.pitch.usable, windows = pitchWindows(voices, span);

  // ---- tubes: the visible edge of a tube is where its note starts, so the line inside is shorter by the radius at both ends. Nothing is shorter than round.
  const tubes = [], notes = voices.flatMap(v => v.notes.filter(n => n.kind === 'sung')).sort((a, b) => a.t - b.t || b.voice - a.voice), chunks = []; let total = 0;
  for (const n of notes) {
    const r = L.r / speed, t0 = n.t + Math.min(r, n.dur * .5 + r * .5), t1 = Math.max(t0, n.t + n.dur - r), count = Math.max(2, Math.ceil((t1 - t0) / STEP) + 1), step = Math.max(1e-4, (t1 - t0) / (count - 1)), win = windows[clamp(bisect(windows, n.t + .001, w => w.t), 0, windows.length - 1)], c = curveOf(n, t0, count, step); let lo = 1e9, hi = -1e9;
    for (let i = 0; i < count; i++) { const y = clamp((c[i] - win.mid) * win.k, -span / 2, span / 2); c[i] = y; if (y < lo) lo = y; if (y > hi) hi = y; }
    chunks.push(c); tubes.push({ x0: t0 * speed, x1: t1 * speed, step: step * speed, first: total, count, lo, hi, voice: n.voice, star: n.ph.star, t0: n.t, t1: n.t + n.dur, note: n }); total += count;
  }
  const curve = new Float32Array(Math.max(1, total)); let o = 0; for (const c of chunks) { curve.set(c, o); o += c.length; }

  // ---- the line to read ahead: every phrase of the main rows in the order they come
  const lines = all.filter(p => !p.hidden && p.row !== 'upper' && p.items.some(i => i.text)).map(p => { const it = p.items.filter(i => i.text), rtl = RTL.test(it[0].text), S = L.next?.size ?? .03; let x = 0; const parts = it.map((i, q) => { const w = (i.em ?? measure(i.text)) * S; x += q && !i.join ? spaceBetween(it[q - 1].text, i.text) * S : 0; const at = x; x += w; return { text: i.text, x: at, w }; }); if (rtl) for (const a of parts) a.x = x - a.x - a.w; const fit = Math.min(1, (L.aspect - L.now - .1) / x); return { t: p.t0, end: p.t1, voice: p.voice, spoken: p.spoken, star: p.star, w: x * fit, s: S * fit, parts: parts.map(a => ({ ...a, x: a.x * fit, w: a.w * fit })) }; });
  const merged = []; for (const p of all) { const m = merged.at(-1); if (m && p.t0 < m.end + .05) { m.end = Math.max(m.end, p.t1); } else merged.push({ t: p.t0, end: p.t1 }); }
  const gaps = []; for (let i = 0; i <= merged.length; i++) { const a = i ? merged[i - 1].end : -8, b = i < merged.length ? merged[i].t : a + 8; if (i && i < merged.length && b - a > 1.1) gaps.push({ t: a, end: b }); }
  const runs = []; for (const p of all) { if (p.hidden) continue; const m = runs.at(-1); if (p.spoken) { if (!m || m.closed) runs.push({ t: p.t0, x: 0, voice: p.voice, phrase: p, end: p.t1 }); else m.end = p.t1; } else if (m) m.closed = true; }
  const firstOf = new Map(); for (const b of bubbles) if (!firstOf.has(b.phrase)) firstOf.set(b.phrase, b.x); for (const r of runs) r.x = firstOf.get(r.phrase) ?? r.t * speed; bubbles.sort((a, b) => a.x - b.x); texts.sort((a, b) => a.x - b.x); tubes.sort((a, b) => a.x0 - b.x0 || b.voice - a.voice);
  return {
    speed, voices, phrases: all, tubes, curve, points: total, texts, bubbles, lines, windows, merged, gaps, runs, hasWords, freestyle, rows,
    ends: all.filter(p => !p.hidden || p.voice === 0).map(p => ({ t: Math.min(p.t1 + .06, p.t1 + (p.room - (p.t1 - p.t0)) / 2), voice: p.voice })), stars: starZones(all),
    longest: { tube: tubes.reduce((m, a) => Math.max(m, a.x1 - a.x0), 0), text: texts.reduce((m, a) => Math.max(m, a.w, a.hold - a.x), 0), bubble: bubbles.reduce((m, a) => Math.max(m, a.box), 0) },
  };
}

/** Which row each phrase's words go to. Harmonies that sing the lead's words show none of their own; others share the main row where it is free. */
function placeRows(voices, all) {
  let upper = false; const near = (p, q, m) => p.t0 < q.t1 + m && q.t0 < p.t1 + m, longest = all.reduce((m, p) => Math.max(m, p.t1 - p.t0), 0), alone = voices.length < 2;
  /** The phrases that share time with p. They are sorted by start, so only a few neighbours can. */
  const around = (p, m) => { const out = []; for (let i = Math.max(0, bisect(all, p.t0 - longest - m, q => q.t0)); i < all.length && all[i].t0 < p.t1 + m; i++) if (all[i] !== p && near(p, all[i], m)) out.push(all[i]); return out; };
  for (const p of all) { p.row = 'main'; p.hidden = false; } if (alone) return { upper };
  for (const p of all) {
    if (p.voice === 0) continue; const mine = p.items.filter(i => i.text), others = around(p, .35).filter(q => q.voice < p.voice && !q.hidden); if (!others.length) continue;
    const words = others.flatMap(q => q.items), same = mine.filter(a => words.some(b => Math.abs(a.t0 - b.t0) < .16 && a.text.toLowerCase() === b.text.toLowerCase())).length;
    if (mine.length === 0 && !p.spoken) p.hidden = true; else if (mine.length && same / mine.length >= .6) p.hidden = true; else { p.row = 'upper'; upper = true; }
  }
  // somebody speaks over somebody who sings: the bubbles would cover the tubes, so they move up
  for (const p of all) if (p.spoken && !p.hidden && p.row === 'main' && around(p, .1).some(q => !q.spoken)) { p.row = 'upper'; upper = true; }
  return { upper };
}
/** Cheap first look at a song: does it need the row above the tubes, has it any words, how many voices. */
export function layoutNeeds(vocals) { const all = [], voices = (vocals?.voices || []).slice(0, 3).map((v, i) => readVoice(v, i, all)); all.sort((a, b) => a.t0 - b.t0 || a.voice - b.voice); for (const p of all) p.items = syllables(p); const { upper } = placeRows(voices, all); return { upper: upper && all.some(p => p.items.some(i => i.text)), words: all.some(p => p.items.some(i => i.text)), voices: voices.filter(v => v.notes.length).length, phrases: all.length, spoken: all.filter(p => p.spoken).length }; }

/**
 * Every stretch of singing gets its own vertical window, so a tube never moves up or down once it is on screen, and a semitone is as tall as the song allows.
 * Neighbouring windows keep the same middle as long as the notes fit: the shape of the melody carries over.
 */
export function pitchWindows(voices, usable) {
  const ph = voices.flatMap(v => v.phrases).map(p => { let lo = 1e9, hi = -1e9; for (const n of p.notes) if (n.kind === 'sung') { const e = [n.midi]; for (const q of n.curve || []) e.push(n.midi + clamp(q[1], -700, 700) / 100); for (const x of e) { if (x < lo) lo = x; if (x > hi) hi = x; } } return { t: p.t0, end: p.t1, lo, hi }; }).filter(p => p.hi > -1e9).sort((a, b) => a.t - b.t), groups = [];
  for (const p of ph) { const g = groups.at(-1); if (g && p.t < g.end + .02) { g.end = Math.max(g.end, p.end); g.lo = Math.min(g.lo, p.lo); g.hi = Math.max(g.hi, p.hi); } else groups.push({ ...p }); }
  if (!groups.length) return [{ t: -1e9, end: 1e9, mid: 60, k: usable / 12, span: 12 }];
  const base = clamp(quantile(groups.map(g => g.hi - g.lo), .9) + 1.6, 9, 16); let mid = null;
  const out = groups.map(g => { const span = Math.max(base, g.hi - g.lo + 1.2), free = (span - (g.hi - g.lo)) / 2 - .5; const c = (g.lo + g.hi) / 2; mid = mid === null ? c : clamp(mid, c - free, c + free); return { t: g.t, end: g.end, mid, k: usable / span, span }; });
  out[0].t = -1e9; for (let i = 1; i < out.length; i++) { const a = out[i - 1], half = (a.end + out[i].t) / 2; a.end = half; out[i].t = Math.min(half, out[i].t); } out.at(-1).end = 1e9; return out;
}
function starZones(all) { const z = []; for (const p of all) if (p.star) { const m = z.at(-1); if (m && p.t0 < m.end) { m.end = Math.max(m.end, p.t1); m.spoken ||= p.spoken; } else z.push({ t: p.t0, end: p.t1, spoken: p.spoken }); } return z; }
