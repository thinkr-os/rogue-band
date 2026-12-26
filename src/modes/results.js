import { latestLog } from './attach.js';

/** One flat, always complete record of a finished song, whatever GameSession.finish() left out. Everything downstream reads this and only this. */
const n = (...xs) => { for (const x of xs) if (typeof x === 'number' && Number.isFinite(x)) return x; return 0; };
const at = (x) => typeof x === 'number' && x >= 0 ? x : undefined;
export function readResult(raw, { failed = false, chart = null, request = null } = {}) {
  raw ||= {}; const hits = n(raw.hits), misses = n(raw.misses), total = n(raw.total, hits + misses) || hits + misses, didFail = !!(failed || raw.failed), dur = n(raw.duration, chart?.duration);
  // Failed songs are judged on the whole song, so 20 clean seconds do not count as 100%.
  const percent = didFail ? hits / Math.max(1, total) * 100 : n(raw.percent, total ? hits / total * 100 : 0), end = didFail ? n(at(raw.failedAt), dur * Math.min(1, (hits + misses) / Math.max(1, total))) : dur;
  return {
    score: Math.max(0, Math.round(n(raw.score))), stars: didFail ? 0 : Math.min(6, Math.floor(n(raw.stars) + 1e-6)), percent: Math.round(Math.min(100, Math.max(0, percent)) * 10) / 10, hits, misses, total, failed: didFail,
    fc: !didFail && !!(raw.fc ?? (total > 0 && hits >= total && !n(raw.overstrums))), perfects: n(raw.perfects), greats: n(raw.greats), goods: n(raw.goods), bestStreak: n(raw.bestStreak), overstrums: n(raw.overstrums),
    villainy: n(raw.starUses, raw.villainy?.deployed), powers: n(raw.powersFired, raw.powersUsed?.length), loot: n(raw.lootBanked, raw.powersLooted), rolls: n(raw.rollsHit, raw.rolls?.count), drops: n(raw.drops),
    phrases: n(raw.phrasesHit, raw.villainy?.ok), phraseTotal: n(raw.phrasesTotal, raw.villainy?.total, chart?.phrases?.length), whammySeconds: n(raw.whammySeconds), lowRock: n(raw.lowRock, raw.rock?.low, 1), endRock: n(raw.endRock, raw.rock?.end, .5),
    seconds: Math.max(0, end), duration: dur, survived: dur ? Math.min(1, end / dur) : 1, sections: Array.isArray(raw.sections) ? raw.sections : [], missTimes: missTimes(raw, request?.songId),
    modifiers: raw.modifiers || request?.modifiers || [], assisted: Array.isArray(raw.assisted) ? raw.assisted.length > 0 : !!raw.assisted, raw,
  };
}
function missTimes(raw, songId) { const log = latestLog(), m = Array.isArray(raw.missTimes) ? raw.missTimes : log && log.songId === (songId ?? raw.songId) ? log.misses : []; return m.filter(Number.isFinite); }
