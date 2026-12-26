import { NS } from '../../core/types.js';

/** Awards for singers on the results screen, best first. Same shape and rules as MEDALS. */
export const VOCAL_MEDALS = [
  { id: 'goldenThroat', name: 'Golden Throat', tier: 'gold', blurb: 'Every line perfect. Insure it.', test: (r) => r.fc && r.perfects === r.hits },
  { id: 'notOneBad', name: 'Not One Bad Line', tier: 'gold', blurb: 'Every line landed.', test: (r) => r.fc && r.perfects < r.hits },
  { id: 'clutch', name: 'Clutch Villain', tier: 'gold', blurb: 'One bad line from being thrown out, and still singing at the end.', test: (r) => r.rock.low <= .15 && r.rock.end >= .3 },
  { id: 'signedInBlood', name: 'Signed in Blood', tier: 'gold', blurb: 'Finished with contracts worth 2x or more.', test: (r) => r.modMult >= 2 },
  { id: 'nearlyThere', name: 'So Close It Hurts', tier: 'silver', blurb: 'One single line short.', test: (r) => r.misses === 1 && r.total >= 8 },
  { id: 'perfectPitch', name: 'Tuning Fork', tier: 'silver', blurb: 'Less than a quarter of a semitone off, all night.', test: (r) => r.vocals.seconds >= 20 && r.percent >= 80 && r.vocals.offCents < 25 },
  { id: 'fastMouth', name: 'Fast Mouth', tier: 'silver', blurb: 'Nine spoken words in ten landed on time.', test: (r) => r.vocals.words.total >= 40 && r.vocals.words.hit >= r.vocals.words.total * .9 },
  { id: 'ironLungs', name: 'Iron Lungs', tier: 'silver', blurb: 'Held one note for five seconds, in tune.', test: (r) => r.vocals.longest.seconds >= 5 },
  { id: 'comeback', name: 'Back from the Dead', tier: 'silver', blurb: 'The second half was much better than the first.', test: (r) => r.halves[1] >= 85 && r.halves[1] - r.halves[0] >= 15 },
  { id: 'fullVenom', name: 'Full Venom', tier: 'silver', blurb: 'Every Villainy line taken.', test: (r) => r.villainy.total >= 3 && r.villainy.ok === r.villainy.total },
  { id: 'nobodyAsked', name: 'Nobody Asked, Everybody Loved It', tier: 'bronze', blurb: 'Filled three gaps with whatever came to mind.', test: (r) => r.vocals.freestyle.count >= 3 },
  { id: 'primal', name: 'Primal', tier: 'bronze', blurb: 'Fired Villainy by screaming at it, twice.', test: (r) => r.vocals.shouts >= 2 },
  { id: 'range', name: 'Two Octaves of Trouble', tier: 'bronze', blurb: 'Sang two octaves in one song.', test: (r) => r.vocals.range && r.vocals.range[1] - r.vocals.range[0] >= 24 && r.percent >= 60 },
  { id: 'survivor', name: 'Hated and Paid', tier: 'bronze', blurb: 'The crowd despised it. You finished anyway.', test: (r) => !r.failed && r.percent < 55 && r.total >= 8 },
];
/** Adds what only a singer wants to know, and replaces what only makes sense on strings. Numbers about the singing only: nothing that was heard is kept. */
export function vocalResults(s, r) {
  const st = s.state, J = s.judge, q = J.stats, verdicts = { perfect: 0, great: 0, good: 0, close: 0, miss: 0 }, half = [0, 0, 0, 0], words = { total: 0, hit: 0, offMs: 0 }, late = [], lines = []; let long = null, held = { total: 0, held: 0 }, best = null, worst = null, said = 0, all = 0, of = 0;
  const L = []; for (let i = s.startIndex; i < s.notes.length; i++) { const l = s.notes[i]; if (l.state !== NS.PENDING && l.verdict !== 'skip') L.push(l); } const total = L.reduce((a, l) => a + l.weight, 0);
  for (const l of L) {
    if (l.verdict) verdicts[l.verdict]++; const h = of < total / 2 ? 0 : 2; of += l.weight; half[h] += l.weight; half[h + 1] += l.weight * Math.min(1, l.pct / .93); all += l.weight; said += l.weight * l.saidShare; lines.push({ t: l.t, end: l.end, pct: l.pct, verdict: l.verdict, points: l.points, spoken: l.spoken, voice: l.ways[l.way].voice });
    if (l.text && l.weight > 1) { if (!best || l.pct * 10 + l.weight * .1 > best.pct * 10 + best.weight * .1) best = l; if (!worst || l.pct < worst.pct) worst = l; }
    for (const w of l.words) { words.total++; if (w.off === w.off) { words.hit++; words.offMs += w.off * 1000 / s.rate; } }
    for (const x of l.ways[l.way].tones) { if (x.spoken) continue; if (x.from >= 0 && x.share >= .5) late.push(Math.max(0, x.from - x.t) / s.rate * 1000); if (x.dur >= 1) { held.total++; if (x.share >= .85) held.held++; if (x.got > (long?.got ?? 0)) long = x; } }
  }
  late.sort((a, b) => a - b); for (const x of r.sections) { const M = L.filter(l => l.section === x.index), w = M.reduce((a, l) => a + l.weight, 0); x.percent = w ? M.reduce((a, l) => a + l.weight * Math.min(1, l.pct / .93), 0) / w * 100 : 0; }
  const top = (dir) => { let b = -1; for (const x of r.sections) if (x.total >= 2 && (b < 0 || (x.percent - r.sections[b].percent) * dir > 0)) b = x.index; return b; };
  r.percent = s.pctOf ? s.pctSum / s.pctOf * 100 : 0; r.halves = [half[0] ? half[1] / half[0] * 100 : 0, half[2] ? half[3] / half[2] * 100 : 0]; r.best = top(1); r.worst = top(-1); r.sustains = held; r.timing.hint = 0;   // the sound delay setting is for hands; a microphone has its own
  r.words = words.total; r.spoken = all ? said / all : 0; r.closes = st.closes;
  r.vocals = {
    lines, verdicts, words: { ...words, offMs: words.hit ? words.offMs / words.hit : 0 }, startMs: late.length ? late[late.length >> 1] : 0, seconds: q.sec, voicedSeconds: q.voiced, biasCents: q.sec ? q.cents / q.sec * 100 : 0, offCents: q.sec ? q.abs / q.sec * 100 : 0, range: q.hi > q.lo ? [q.lo, q.hi] : null,
    longest: { seconds: long?.got ?? 0, text: long?.text || '' }, bestLine: best && { text: best.text, pct: best.pct, t: best.t }, worstLine: worst && worst !== best ? { text: worst.text, pct: worst.pct, t: worst.t } : null, freestyle: { ...s.freePaid, points: s.freePaid.freestyle + s.freePaid.adlib },
    shouts: s.shoutsFired, harmonies: L.filter(l => l.verdict !== 'miss' && l.verdict !== 'close' && l.way > 0).length, droneSeconds: s.droneT, key: s.key, arrival: { frames: q.frames, late: q.late, worstMs: q.worst * 1000, graceMs: s.grace * 1000 },
  };
  r.medals = r.completed && !r.failed ? VOCAL_MEDALS.filter(m => m.test(r, s)).map(({ id, name, tier, blurb }) => ({ id, name, tier, blurb })) : []; return r;
}
