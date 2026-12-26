import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { bisect, clamp, damp } from '../../core/math.js';
import { settings } from '../../core/settings.js';
import { BRAND } from '../../core/palette.js';
import { SINGERS, ink } from './colours.js';
import { BUCKET, H0, HIST, LaneState, Quads, S, curveTexture } from './gpu.js';
import { vocalLayout } from './layout.js';
import { engrave, layoutNeeds, wordless } from './score.js';
import { PLATE, TEXT, groundMaterial, plateMaterial, textMaterial, trailMaterial, tubeMaterial } from './shaders.js';
import { Singers, verdictOf } from './singers.js';
import { WordAtlas, faceReady, measure } from './text.js';

const X = (o) => o.x, X0 = (o) => o.x0, T = (o) => o.t;
const REFILL = .4, WAKE = 6, SLEEP = 4.2;   // seconds between refills; a rest this long before singing starts puts the lane to sleep, and it wakes up this early
const SAY = { spoken: 'Spoken', first: 'Spoken: land the words in time', la: 'No words for this one. Hum it, or la-la', free: 'Anything goes', adlib: 'Ad-lib', shout: 'Shout!' };
const FREE = -1e6;                    // for text that rolls with the song and is never held beside the now-line
const MARGIN = REFILL + .15;

/**
 * The singing lane. Everything that scrolls is laid out once per song (score.js) and drawn by five small materials; a frame writes one uniform buffer, and
 * a few times a second the instances of the visible seconds.
 */
export class VocalLane {
  stats = { cpuMs: 0, maxMs: 0, engraveMs: 0, wordsMs: 0, tubes: 0, words: 0 };
  /** Geometry of the lane in screen heights (layout.js). `box` is the same as {x, y, w, h} in 0..1 of the window: what highways and HUD must leave free. */
  layout = null; box = { x: 0, y: 0, w: 1, h: 0 };
  constructor({ engine, layout }) {
    this.engine = engine; this.plan = typeof layout === 'function' ? layout : vocalLayout; this.asked = layout && typeof layout === 'object' ? { ...layout } : {}; this.boards = this.asked.boards ?? 1;
    const st = this.st = new LaneState(); this.atlas = new WordAtlas(); this.words = texture(this.atlas.texture); this.curves = texture(curveTexture(new Float32Array(4)));
    this.mat = { ground: groundMaterial(st), trail: trailMaterial(st), plate: plateMaterial(st), tube: tubeMaterial(st, this.curves), text: textMaterial(st, this.words) };
    this.P = { ground: new Quads('ground', 1, 1, this.mat.ground, 59), trail: new Quads('trail', 1, HIST * 3, this.mat.trail, 62.5), back: new Quads('back', 3, 192, this.mat.plate, 60), tube: new Quads('tube', 4, 192, this.mat.tube, 61), text: new Quads('text', 4, 420, this.mat.text, 62), front: new Quads('front', 3, 8, this.mat.plate, 63) };
    this.group = new THREE.Group(); this.group.name = 'singing lane'; for (const k in this.P) this.group.add(this.P[k].mesh); this.group.visible = false; engine.overlay.scene.add(this.group);
    this.look = { ground: .985, colours: SINGERS.map(s => s.hex), speed: 1, textSize: 1 }; this.singers = new Singers(); this.score = null; this.last = -1e9; this.head = 0; this.w = this.h = 0; this.clock = 0; this.off = [engine.on?.('restored', () => { this.w = 0; })];
    this.y = new Float32Array(3); this.op = new Float32Array(3); this.lev = new Float32Array(3); this.ok = new Float32Array(3); this.dir = new Float32Array(3); this.share = new Float32Array(3); this.pop = new Float32Array(3); this.said = [null, null, null]; this.saidAt = new Float64Array(3).fill(-99); this.fill = new Float32Array(3); this.by = new Float32Array(3); this.part = new Int8Array(3);
    this.next = { a: -1, ao: 0, b: -1, bo: 0 }; this.awake = 1; this.ready = 0; this.#paint(); faceReady();
  }

  /**
   * One VocalSession, or up to three (one per singer) on the same song. null takes the lane away.
   * boards: highways on screen; 0 gives the big karaoke lane. names: shown beside each singer's meter.
   */
  attach(session, { boards, names } = {}) {
    this.detach(); const list = (Array.isArray(session) ? session : [session]).filter(Boolean).slice(0, 3); if (!list.length) return; if (boards !== undefined) this.boards = boards;
    this.singers.attach(list, names, (i, e) => this.#verdict(i, e)); const V = this.singers.vocals; if (!V?.voices?.some(v => v?.notes?.length)) { this.singers.detach(); return; }
    this.vocals = V; this.needs = layoutNeeds(V); this.group.visible = true; this.w = 0; this.#fit(); this.#clear(); this.last = -1e9; this.awake = 0; this.next.a = this.next.b = -1; this.next.ao = this.next.bo = 0;
  }
  detach() { this.singers.detach(); this.score = null; this.vocals = null; this.needs = null; this.group.visible = false; this.box = { x: 0, y: 0, w: 1, h: 0 }; }
  /** Waits for the typeface, then attaches: use it on the loading screen, so no word is ever measured with the wrong face. */
  async prepare(session, opts) { await faceReady(); this.attach(session, opts); }
  /** {ground 0..1, colours: [hex × 3], speed, textSize}: any of them. */
  setLook(look = {}) { const again = (look.speed && look.speed !== this.look.speed) || (look.textSize && look.textSize !== this.look.textSize); Object.assign(this.look, look); this.#paint(); if (again) this.w = 0; }

  #paint() {
    const st = this.st, put = (slot, hex, level) => { const [r, g, b] = ink(hex, level); st.set(slot, r, g, b, 0); }; this.look.colours.slice(0, 3).forEach((hex, i) => { put(S.COL0 + i, hex, .78); put(S.DEEP0 + i, hex, .10); });
    put(S.BONE, BRAND.bone, .90); put(S.VENOM, BRAND.venom, .90); put(S.INK, BRAND.ink, 1);
  }

  /** Lay the song out for this window. Only when a song starts or the window changes its shape. */
  #fit() {
    const c = this.engine.renderer.domElement; this.w = c.width; this.h = Math.max(1, c.height); this.text = settings.v.vocalTextSize ?? 1; this.pace = settings.v.vocalSpeed ?? 1; this.told = settings.v.vocalWords !== false; if (!this.vocals) return;
    const s = this.singers, n = this.needs, L = this.layout = this.plan({ aspect: this.w / this.h, boards: this.boards, singers: s.n, words: n.words && this.told, upper: n.upper && this.told, textSize: this.look.textSize * this.text }), t0 = performance.now();
    this.box = { x: 0, y: 0, w: 1, h: L.bottom }; const E = this.score = engrave(this.told ? this.vocals : wordless(this.vocals), { layout: L, measure, speedMod: this.look.speed * this.pace, freestyle: s.freestyle }); this.stats.engraveMs = performance.now() - t0;
    this.curves.value.dispose(); this.curves.value = curveTexture(E.curve); const H = this.h, want = [], add = (t, size) => want.push([t, size * H]);
    for (const o of E.texts) add(o.text, o.s); for (const o of E.bubbles) add(o.text, o.s); if (L.next) for (const l of E.lines) for (const p of l.parts) add(p.text, l.s); const K = this.small = L.big ? .036 : .029;
    this.names = s.names.map(x => String(x || '')); for (const x of this.names) add(x, K); for (const v of s.verdicts) add(v, L.big ? .050 : .040); for (const k in SAY) add(SAY[k], K); this.stats.wordsMs = this.atlas.build(want); this.words.value = this.atlas.texture;
    const beats = s.chart?.tempo?.beats || [], per = s.chart?.tempo?.beatsPerBar || 4, first = s.chart?.tempo?.firstDownbeat || 0; this.beats = beats; this.per = per; this.firstBeat = first; this.duration = s.chart?.duration || E.merged.at(-1)?.end || 1;
    const st = this.st, V = L.aspect; st.set(S.VIEW, V, L.now, 1 / H, 0); st.set(S.PITCH, L.pitch.mid, L.pitch.h / 2, L.r, 1); st.set(S.FADE, ...L.fade); st.set(S.PANEL, L.bottom, L.words ? L.words.y + L.words.h : L.pitch.y + L.pitch.h, this.look.ground, 0);
    const { front: F, ground: G, trail: R } = this.P, reach = L.now - L.fade[0], put = (p, a, b, c, d) => { const o = p.next(); if (o >= 0) { p.array[o] = a; p.array[o + 1] = b; p.array[o + 2] = c; p.array[o + 3] = d; } };
    G.begin(); put(G, L.aspect / 2, L.bottom / 2 + .013, L.aspect / 2 + .01, L.bottom / 2 + .023); G.commit(); const slices = Math.min(HIST - 4, Math.ceil(reach / E.speed / BUCKET)); R.begin(); for (let i = s.n - 1; i >= 0; i--) for (let k = 0; k < slices; k++) put(R, k, i, reach / E.speed, 0); R.commit();
    F.begin(); for (let i = s.n - 1; i >= 0; i--) this.#plate(F, L.now, L.pitch.mid, L.r * 3.6, L.r * 3.6, PLATE.VOICE, 0, i, s.n > 1 ? .86 : 1); F.commit(); this.refillAt = -1e9;
  }
  #plate(p, x, y, hw, hh, kind, scroll, a, b, c = 0, o = 1) { const i = p.next(); if (i < 0) return; const A = p.array, d = this.st.data, k = c * 4; A[i] = x; A[i + 1] = y; A[i + 2] = hw; A[i + 3] = hh; A[i + 4] = kind; A[i + 5] = scroll; A[i + 6] = a; A[i + 7] = b; if (c) { A[i + 8] = d[k]; A[i + 9] = d[k + 1]; A[i + 10] = d[k + 2]; } A[i + 11] = o; }
  /** One piece of text. x = left edge, y = middle of the capitals; maxW squeezes what is too long. */
  #word(text, x, y, size, mode, t0, t1, voice, a = FREE, o = 1, spoken = 0, hit = -1, maxW = 9) {
    const g = this.atlas.get(text); if (!g) return 0; const p = this.P.text, i = p.next(); if (i < 0) return 0; const A = p.array, inner = (g.w - g.pad * 2) * size, k = Math.min(1, maxW / inner), s = size * k;
    A[i] = x - g.pad * s; A[i + 1] = y - (g.base - .355) * s; A[i + 2] = g.w * s; A[i + 3] = g.h * s; A[i + 4] = g.u0; A[i + 5] = g.v0; A[i + 6] = g.u1; A[i + 7] = g.v1; A[i + 8] = t0; A[i + 9] = t1; A[i + 10] = mode; A[i + 11] = voice; A[i + 12] = a; A[i + 13] = o; A[i + 14] = spoken; A[i + 15] = hit; return inner * k;
  }

  /** Instances of everything that can be on screen until the next refill, relative to a fresh origin so that floats stay exact in an 80-minute mix. */
  #refill(now) {
    const E = this.score, L = this.layout, { back, tube, text } = this.P, v = E.speed, o = this.origin = now * v, from = o - L.now - .05, to = o + (L.aspect - L.now) + MARGIN * v, tFrom = from / v, tTo = to / v, mid = L.pitch.mid, half = L.pitch.h / 2 - .003, sing = this.singers; this.refillAt = now + REFILL; this.refillFrom = now;
    back.begin(); tube.begin(); text.begin();
    const low = L.words ? L.words.y + L.words.h : L.pitch.y + L.pitch.h;
    for (let i = 0; i < E.stars.length; i++) { const z = E.stars[i]; if (z.end < tFrom || z.t > tTo) continue; const a = z.t * v - o - .02, b = z.end * v - o + .02, foot = z.spoken ? low : L.pitch.y + L.pitch.h; this.#plate(back, (a + b) / 2, (L.pitch.y + foot) / 2, (b - a) / 2, (foot - L.pitch.y) / 2, PLATE.STAR, 1, 0, 0, S.VENOM); }
    for (let i = 0; i < E.freestyle.length; i++) { const z = E.freestyle[i]; if (z.end < tFrom || z.t > tTo) continue; const a = z.t * v - o, b = z.end * v - o; this.#plate(back, (a + b) / 2, mid, (b - a) / 2, L.pitch.h / 2, PLATE.FREE, 1, 0, 0, S.BONE); this.#word(z.short ? SAY.adlib : SAY.free, a + .02, L.words ? L.words.mid : mid, this.small, TEXT.SONG, 1e6, 2e6, 0, FREE, .8); }
    const B = this.beats; for (let i = Math.max(0, bisect(B, tFrom)); i < B.length && B[i] < tTo; i++) { const bar = (((i - this.firstBeat) % this.per) + this.per) % this.per === 0; this.#plate(back, B[i] * v - o, mid, .002, half * (bar ? 1 : .55), PLATE.BEAT, 1, 0, 0, S.BONE, bar ? .085 : .040); }
    for (let i = Math.max(0, bisect(E.ends, tFrom, T)); i < E.ends.length && E.ends[i].t < tTo; i++) this.#plate(back, E.ends[i].t * v - o, mid, .0011, half * .92, PLATE.END, 1, 0, 0, S.BONE, E.ends[i].voice ? .10 : .26);
    for (let i = 0; i < E.gaps.length; i++) { const g = E.gaps[i]; if (g.end < tFrom || g.t > tTo) continue; const w = Math.min(.20, (g.end - g.t) * v - .06), h = L.r * 2.1, x = g.t * v - o + .03; if (w < .13) continue; this.#plate(back, x + w / 2, mid, w / 2, h, PLATE.SHOUT, 1, 0, 0, S.VENOM); const s = this.small, tw = measure(SAY.shout) * s; this.#word(SAY.shout, x + (w - Math.min(tw, w * .8)) / 2, mid, s, TEXT.SHOUT, 0, 0, 0, 0, 1, 0, -1, w * .8); }
    this.#plate(back, L.now, (L.pitch.y + low) / 2, .0013, (low - L.pitch.y) / 2, PLATE.NOW, 0, 0, 0, S.BONE, .62);
    if (L.next) this.#plate(back, L.now + .19, L.next.y + L.next.h + .002, .19, .0018, PLATE.WAIT, 0, 0, 0, S.BONE);
    // ---- badges
    const b = L.badge, n = sing.n, big = L.big ? 1.3 : 1, clock = this.clock; let starred = 0; for (let i = 0; i < E.stars.length; i++) if (now > E.stars[i].t - .3 && now < E.stars[i].end + .4) starred = 1; for (let i = 0; i < n; i++) {
      const row = b.h / n, y0 = b.y + row * i, R = n === 1 ? .036 * big : Math.min(row * .42, .029 * big), said = this.said[i], fresh = said && clock - this.saidAt[i] < 1.5, name = this.names[i], star = starred;
      if (n === 1) { const cy = b.y + R + .006, g = L.big ? .054 : .042; this.#plate(back, b.x + R, cy, R, R, PLATE.RING, 0, i, 0, 0, star); let y = cy + R + g * .60; if (name) { this.#word(name, b.x, y, this.small, TEXT.STILL, 0, 0, i, 0, .8, 0, -1, b.w); y += g * 1.05; } if (said && y + .02 < L.bottom) this.#word(said, b.x, y, L.big ? .050 : .040, TEXT.STILL, 0, 0, i, 0, fresh ? 1 : .45, fresh ? 1 : 0, -1, b.w); }
      else { const cy = y0 + row / 2, x = b.x + R * 2 + .014, w = b.w - R * 2 - .014; this.#plate(back, b.x + R, cy, R, R, PLATE.RING, 0, i, 0, 0, star); if (fresh || !name) { if (said) this.#word(said, x, cy, L.big ? .042 : .034, TEXT.STILL, 0, 0, i, 0, fresh ? 1 : .45, 1, -1, w); } else this.#word(name, x, cy, this.small, TEXT.STILL, 0, 0, i, 0, .9, 0, -1, w); }
    }
    // ---- tubes and bubbles
    const Q = tube.array, tubes = E.tubes, many = E.voices.length > 1; let shown = 0;
    for (let i = Math.max(0, bisect(tubes, from - E.longest.tube - .1, X0)); i < tubes.length && tubes[i].x0 < to; i++) { const u = tubes[i]; if (u.x1 < from) continue; const k = tube.next(); if (k < 0) break; shown++; Q[k] = u.x0 - o; Q[k + 1] = u.x1 - o; Q[k + 2] = u.lo; Q[k + 3] = u.hi; Q[k + 4] = u.first; Q[k + 5] = u.count; Q[k + 6] = u.step; Q[k + 7] = 0; Q[k + 8] = u.voice; Q[k + 9] = u.star ? 1 : 0; Q[k + 10] = u.t0 * v - o; Q[k + 11] = u.t1 * v - o; Q[k + 14] = many && u.voice > 0 ? 1 : 0; Q[k + 15] = -1; }
    const bubs = E.bubbles; for (let i = Math.max(0, bisect(bubs, from - E.longest.bubble - .1, X)); i < bubs.length && bubs[i].x < to; i++) {
      const u = bubs[i]; if (u.x + u.box < from) continue; const k = tube.next(); if (k < 0) break; const up = u.row === 'upper', y = up ? L.upper.mid : L.speak.mid, hh = up ? L.upper.h * .46 : u.s * .80, hit = sing.said(u, now); shown++;
      Q[k] = u.x - o; Q[k + 1] = u.x + u.box - o; Q[k + 7] = 1; Q[k + 8] = u.voice; Q[k + 9] = u.phrase.star ? 1 : 0; Q[k + 10] = u.t0 * v - o; Q[k + 11] = Math.max(u.t1, u.t0 + .12) * v - o; Q[k + 12] = hh; Q[k + 13] = y; Q[k + 14] = up ? 1 : 0; Q[k + 15] = hit;
      if (u.text) this.#word(u.text, u.x - o + (u.box - u.w) / 2, y, u.s, TEXT.SONG, u.t0 * v - o, Math.max(u.t1, u.t0 + .12) * v - o, u.voice, FREE, 1, 1, hit);
    }
    // ---- words, dashes between syllables that are held, and the line to read ahead
    const W = E.texts; for (let i = Math.max(0, bisect(W, from - E.longest.text - .1, X)); i < W.length && W[i].x < to; i++) { const u = W[i], row = u.row === 'upper' ? L.upper : L.words; if (Math.max(u.x, u.hold) + u.w < from) continue; this.#word(u.text, u.x - o, row.mid, u.s, TEXT.SONG, u.t0 * v - o, u.t1 * v - o, u.voice, u.hold - o); if (u.dash && W[i + 1]) { const nx = W[i + 1].row === u.row ? W[i + 1] : W[i + 2], hole = nx ? nx.x - u.x - u.w : 0; if (hole > 0) this.#plate(back, u.x + u.w + hole / 2 - o, row.mid + u.s * .06, Math.min(u.s * .16, hole * .3), u.s * .030, PLATE.END, 1, 1, 0, S.BONE, .5); } }
    if (L.next) { this.#line(this.next.a); this.#line(this.next.b); }
    for (let i = 0; i < E.runs.length; i++) { const r = E.runs[i]; if (r.t < tFrom - 2 || r.t > tTo) continue; const t = i ? SAY.spoken : SAY.first; this.#word(t, r.x - o, L.pitch.y + this.small * .45, this.small, TEXT.SONG, 1e6, 2e6, r.voice, FREE, .85); }
    if (!E.hasWords && E.tubes.length && tFrom < E.tubes[0].t0 + 6) this.#word(SAY.la, E.tubes[0].t0 * v - o, L.pitch.y + this.small * .45, this.small, TEXT.SONG, 1e6, 2e6, 0, FREE, .85);
    back.commit(); tube.commit(); text.commit(); this.stats.tubes = shown; this.stats.words = text.n;
  }
  #line(i) { const E = this.score, l = E.lines[i]; if (!l) return; const L = this.layout; for (let k = 0; k < l.parts.length; k++) { const p = l.parts[k]; this.#word(p.text, L.now + p.x, L.next.mid, l.s, TEXT.LINE, 0, 0, l.voice, i); } }
  #verdict(i, e) { const v = verdictOf(e); if (!v) return; this.said[i] = v; this.saidAt[i] = this.clock; this.pop[i] = 1; this.refillAt = -1e9; }
  #clear() { const d = this.st.data; d.fill(0, H0 * 4); this.said[0] = this.said[1] = this.said[2] = null; this.saidAt.fill(-99); this.pop.fill(0); this.op.fill(0); this.dir.fill(0); this.fill.fill(0); this.share.fill(0); this.lev.fill(0); this.ok.fill(0); }

  /** @param songTime chart time to draw (video offset already applied by the caller) */
  update(show, songTime) {
    if (!this.vocals) return; const t0 = performance.now(), c = this.engine.renderer.domElement; if (this.w !== c.width || this.h !== c.height || this.text !== (settings.v.vocalTextSize ?? 1) || this.pace !== (settings.v.vocalSpeed ?? 1) || this.told !== (settings.v.vocalWords !== false)) this.#fit();
    const E = this.score, L = this.layout, st = this.st, d = st.data, dt = Math.min(.1, show.dt || 0), now = songTime, sing = this.singers, n = sing.n, calm = !!settings.v.reduceFlashing; this.clock += dt;
    const head = Math.floor(now / BUCKET); if (now < this.last - .04 || now > this.last + .9) { this.#clear(); this.head = head - 1; this.refillAt = -1e9; } this.last = now;

    // ---- which line can be read ahead: the one after the line being sung, or the first one after a rest
    const lines = E.lines; let li = bisect(lines, now + .02, T); if (li >= 0 && now > lines[li].end - .10) li++; const want = li < 0 ? 0 : li < lines.length && now < lines[li].t ? li : li + 1, N = this.next;
    if (want !== N.a) { N.b = N.a; N.bo = N.ao; N.a = want; N.ao = 0; this.refillAt = -1e9; }
    // ---- a long rest: the lane steps back and lets the stage be seen, then wakes up with a bar that runs out when the singing starts
    const M = E.merged, mi = bisect(M, now, T), cur = mi >= 0 ? M[mi] : null, nx = M[mi + 1] || null, inside = cur && now < cur.end + .5, wait = nx ? nx.t - now : 99, rest = nx ? nx.t - (cur ? cur.end : -1e9) : 1e9, free = sing.free(now), up = inside || free || wait < Math.max(WAKE, L.ahead * .98) ? 1 : 0;
    this.awake = damp(this.awake, up, up ? 5 : 2.4, dt); N.bo = damp(N.bo, 0, 18, dt); N.ao = damp(N.ao, N.bo < .08 ? up : 0, 9, dt); /* one line leaves before the other comes: two in one place cannot be read */ const bar = up && !inside && rest > SLEEP && wait > 0 ? clamp(wait / Math.min(WAKE, rest)) : 0;
    st.set(S.NEXT, N.a, N.ao, N.b, N.bo); d[S.WAIT * 4] = bar; d[S.WAIT * 4 + 1] = damp(d[S.WAIT * 4 + 1], bar > .01 ? 1 : 0, 9, dt);

    if (now >= this.refillAt || now < this.refillFrom) this.#refill(now);
    // ---- the voices
    const headM = ((head % HIST) + HIST) % HIST, dead = Math.min(HIST, head - this.head), win = E.windows[clamp(bisect(E.windows, now, T), 0, E.windows.length - 1)]; this.fill.fill(0); this.by.fill(0);
    for (let i = 0; i < n; i++) {
      sing.read(i, now, E); const s = sing.now, aim = s.target, talk = s.spoken; let y = this.y[i];
      const goal = s.voiced && !talk ? clamp((s.midi - win.mid) * win.k, -L.pitch.h / 2 + L.r, L.pitch.h / 2 - L.r) : aim === null ? y * .6 : clamp((aim - win.mid) * win.k, -L.pitch.h / 2 + L.r, L.pitch.h / 2 - L.r), jump = s.voiced && this.op[i] > .5 ? s.voice === this.part[i] ? Math.abs(goal - y) : 99 : 0; this.part[i] = s.voice; // somebody else's line now: a fresh trail
      this.y[i] = y = jump > 7 * win.k ? goal : damp(y, goal, s.voiced ? 38 : 9, dt); this.op[i] = damp(this.op[i], talk ? 0 : s.voiced ? 1 : aim === null ? 0 : .34, s.voiced ? 30 : 7, dt); this.lev[i] = damp(this.lev[i], s.level, s.level > this.lev[i] ? 30 : 9, dt); this.ok[i] = damp(this.ok[i], s.ok, s.ok > this.ok[i] ? 26 : 12, dt);
      this.dir[i] = damp(this.dir[i], s.voiced && !talk && aim !== null && s.ok < .3 ? clamp((aim - s.midi) * .8, -1, 1) : 0, 8, dt); this.share[i] = s.share < this.share[i] ? damp(this.share[i], s.share, 9, dt) : damp(this.share[i], s.share, 16, dt); this.pop[i] = Math.max(0, this.pop[i] - dt / (calm ? .9 : .6));
      const k = (S.SING0 + i) * 4, a = (S.AIM0 + i) * 4; d[k] = y; d[k + 1] = this.op[i]; d[k + 2] = this.lev[i]; d[k + 3] = this.ok[i]; d[a] = this.dir[i]; d[a + 1] = this.share[i]; d[a + 2] = this.pop[i]; d[a + 3] = s.pass;
      const trail = s.voiced && !talk ? Math.min(1, this.op[i] * 1.1) : 0; for (let q = dead; q >= 0; q--) { const o = (H0 + i * HIST + (((headM - q) % HIST) + HIST) % HIST) * 4; d[o] = y; d[o + 1] = jump > 7 * win.k ? 0 : trail; }
      if (s.voice >= 0 && s.ok > this.fill[s.voice]) { this.fill[s.voice] = s.ok; this.by[s.voice] = i; }
    }
    for (let v = 0; v < 3; v++) { // how well each tube is being sung. A consonant at the start is not a hole in the tube.
      const f = this.fill[v], back = f > .5 ? sing.sinceStart(v, now, E) : 0, reach = Math.max(dead, back > 0 && back < .26 ? Math.floor(back / BUCKET) : 0); for (let q = Math.min(HIST - 1, reach); q >= 0; q--) { const o = (H0 + v * HIST + (((headM - q) % HIST) + HIST) % HIST) * 4; d[o + 2] = q > dead ? Math.max(d[o + 2], f) : f; d[o + 3] = this.by[v]; } }
    this.head = head; if (sing.heard) { sing.heard = false; this.refillAt = now; } // a word was said: its bubble lights up with the next frame

    // ---- the rest of the frame
    const s = sing.state; this.ready = damp(this.ready, s?.starReady && !s?.starActive && sing.shouts ? 1 : 0, 6, dt); st.set(S.SCROLL, now * E.speed - this.origin, E.speed, now / BUCKET - head, headM); st.set(S.LOOK, s?.starActive ? 1 : 0, this.ready, calm ? 1 : 0, calm ? .5 : Math.pow(1 - (show.beatPhase || 0), 2));
    d[S.VIEW * 4 + 3] = this.clock % 3600; d[S.PITCH * 4 + 3] = this.awake; d[S.PANEL * 4 + 3] = clamp(now / this.duration); d[S.PANEL * 4 + 2] = this.look.ground;
    st.flush(); const ms = performance.now() - t0; this.stats.cpuMs += (ms - this.stats.cpuMs) * .05; if (ms > this.stats.maxMs) this.stats.maxMs = ms;
  }
  dispose() { for (const f of this.off) f?.(); this.detach(); this.group.removeFromParent(); for (const k in this.P) this.P[k].dispose(); for (const k in this.mat) this.mat[k].dispose(); this.atlas.dispose(); this.curves.value.dispose(); }
}
