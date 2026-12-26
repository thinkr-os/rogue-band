import { bisect, clamp } from '../../core/math.js';
/**
 * What the lane wants to know about the people singing, read from their VocalSessions (src/game/vocals). One session per singer, all on the same chart.
 * Read per singer: session.voice {t, raw, pitch, level, on, tone, good, fine, spoken, way, attack}, session.notes[] (lines with t, end, fill, ways, words[].near),
 * session.windows, session.key, session.state {starReady, starActive, line.pass} and the event 'verdict'. Everything is optional; what is missing is not shown.
 */
export const VERDICTS = ['Perfect', 'Great', 'Good', 'Close', 'Missed'];   // the judge's perfect, great, good, close, miss
const GRADE = { perfect: 0, great: 1, good: 2, ok: 2, close: 3, weak: 3, miss: 4, missed: 4, awful: 4, bad: 4, none: 4 };
/** Any way a judge may put it → one of the words above, which are already drawn. */
export function verdictOf(e) {
  const v = e?.verdict ?? e?.line?.verdict ?? e?.note?.verdict; if (typeof v === 'number') return VERDICTS[clamp(4 - Math.round(v), 0, 4)]; if (typeof v === 'string' && v) { const k = GRADE[v.toLowerCase()]; return k === undefined ? v : VERDICTS[k]; }
  const p = e?.pct ?? e?.share ?? e?.line?.pct; if (typeof p === 'number') return VERDICTS[p >= .93 ? 0 : p >= .80 ? 1 : p >= .56 ? 2 : p >= .36 ? 3 : 4]; return typeof e?.ok === 'boolean' ? VERDICTS[e.ok ? 2 : 4] : null;
}
const T = (n) => n.t, STALE = .35, SOON = 1.6;
const fold = (d) => d - 12 * Math.round(d / 12);

export class Singers {
  constructor() { this.list = []; this.now = { voiced: false, midi: 0, target: null, level: 0, ok: 0, share: 0, spoken: false, voice: 0, pass: 0 }; this.off = []; this.heard = false; this.reset(); }
  reset() { this.chart = this.vocals = this.state = null; this.names = []; this.verdicts = [...VERDICTS]; this.freestyle = []; this.shouts = true; this.spokenAt = null; this.n = 0; this.attack = [-9, -9, -9]; this.li = [0, 0, 0]; this.lines = [null, null, null]; }
  attach(list, names, onVerdict) {
    this.detach(); this.list = list; this.n = list.length; const s = list[0]; this.chart = s.chart || null; this.vocals = s.vocals || s.chart?.vocals || null; this.state = s.state || null; this.shouts = list.some(x => x.shouts !== false); this.names = list.map((x, i) => names?.[i] ?? x.name ?? (list.length > 1 ? `Singer ${i + 1}` : ''));
    const w = list.map(x => x.windows || x.freestyle).find(Array.isArray) || []; this.freestyle = w.map(x => ({ t: x.t, end: x.end, short: x.kind === 'adlib' }));
    list.forEach((x, i) => { if (x.on) this.off.push(x.on('verdict', (e) => onVerdict(i, e))); }); this.#index();
  }
  /** Spoken words by the millisecond they start at: how each was said is written into the judge's own word objects. A seek may build new lines. */
  #index() { this.spokenAt = new Map(); this.list.forEach((x, i) => { this.lines[i] = x.notes || null; for (const l of x.notes || []) for (const q of l.words || []) { const k = Math.round(q.t * 1000), a = this.spokenAt.get(k); if (a) a.push(q); else this.spokenAt.set(k, [q]); } }); }
  detach() { for (const f of this.off) f?.(); this.off = []; this.list = []; this.reset(); }
  /** Was this spoken word said in time? 1, 0, or -1 while nobody can know yet. */
  said(u, now) { const a = this.spokenAt?.get(Math.round(u.t0 * 1000)); if (!a) return -1; for (const w of a) if (Math.abs(w.near ?? 9) < 1 || w.share > .4) return 1; return now > u.t0 + (this.list[0]?.win || .25) + .05 && now > u.t1 ? 0 : -1; }
  /** Is this a moment where anything goes? */
  free(now) { const F = this.freestyle; for (let i = 0; i < F.length; i++) if (now > F[i].t - 3.5 && now < F[i].end + .3) return true; return false; }
  /** Seconds since the note this voice is on began, 0 when it rests. */
  sinceStart(v, now, E) { const N = E.voices[v]?.notes; if (!N) return 0; const i = bisect(N, now, T); return i >= 0 && now < N[i].t + N[i].dur + .02 ? now - N[i].t : 0; }
  /** Fills `now` with singer i at this moment. */
  read(i, now, E) {
    const s = this.list[i], v = s.voice || s.state?.voice || s.state || {}, o = this.now, live = v.t === undefined || now - v.t < STALE, L = s.notes || null, key = s.key || 0; let voice = v.tone?.voice ?? -1; if (L !== this.lines[i]) this.#index();
    if (L?.length) { let k = this.li[i]; if (k >= L.length || L[k].t > now + 2) k = 0; while (k + 1 < L.length && (now > L[k].end + .9 || now > L[k + 1].t - .05)) k++; this.li[i] = k; const l = L[k]; o.pass = s.state?.line?.pass ?? 0; o.share = l.t < now + .1 || l.fill > 0 ? clamp(l.fill || 0) : 0; if (voice < 0) voice = l.ways?.[v.way]?.voice ?? 0; } else o.share = clamp(v.share || 0);
    if (voice < 0) voice = Math.min(v.voice ?? i, E.voices.length - 1); o.voice = voice;
    const N = E.voices[voice]?.notes || E.voices[0].notes, k = bisect(N, now, T), cur = k >= 0 && now < N[k].t + N[k].dur + .03 ? N[k] : null, next = N[k + 1] || null, aim = cur || (next && next.t - now < SOON ? next : null);
    o.spoken = !!(aim ? aim.kind === 'spoken' : v.spoken); o.target = aim && aim.kind === 'sung' ? aim.midi + bend(aim, now) : null;
    const raw = v.raw || v.midi || v.pitch || 0; o.voiced = live && raw > 0 && v.voiced !== false && (v.on ?? true); o.midi = o.voiced ? o.target !== null ? o.target + fold(raw - key - o.target) : (v.pitch || raw) - key : 0; o.level = live ? clamp(v.level || 0) : 0; o.ok = live ? cur && cur.kind === 'spoken' ? (v.on ? 1 : 0) : clamp((v.good ?? v.ok ?? 0) * (v.fine ?? 1)) : 0;
    if (v.attack !== undefined && v.attack !== this.attack[i]) { this.attack[i] = v.attack; if (o.spoken) this.heard = true; }
  }
}
/** Semitones the note's own slide is away from its main pitch right now. */
function bend(n, now) { const c = n.curve; if (!c || !c.length) return 0; const dt = now - n.t; let i = 0; while (i + 1 < c.length && c[i + 1][0] <= dt) i++; const a = c[i], b = c[i + 1]; if (dt <= a[0] || !b) return a[1] / 100; return (a[1] + (b[1] - a[1]) * Math.min(1, (dt - a[0]) / Math.max(1e-4, b[0] - a[0]))) / 100; }
