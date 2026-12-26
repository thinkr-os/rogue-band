/**
 * Records per part, for bands and for people who play or sing alone. Pure: `book` is a plain object the caller keeps (JSON), made by the first call.
 *   book = { parts: { [songId]: { 'bass|hard': { runs, score: {v, at, name}, percent, streak, stars, fc } } }, bands: { [songId]: { 'bass+drums+vocals': { runs, score, stars, percent, unisons } } } }
 * Scores of a band and scores of somebody alone are not the same thing (one tank for all, rescues), so `score` is kept apart as `bandScore`. Percent, streak and stars are.
 */
const KINDS = { percent: { of: (r) => Math.round(r.percent * 10) / 10, say: (v) => `${v}%` }, streak: { of: (r) => r.bestStreak, say: (v, r) => `${v.toLocaleString('en-US')} ${r.part === 'vocals' || r.track === 'vocals' ? 'lines' : 'notes'} in a row` }, stars: { of: (r) => r.stars, say: (v) => v === 6 ? 'gold stars' : v === 1 ? '1 star' : `${v} stars` }, score: { of: (r) => r.score, say: (v) => v.toLocaleString('en-US') } };
const NAME = { guitar: 'guitar', guitar2: 'guitar', bass: 'bass', drums: 'drums', vocals: 'vocals' }, WORDS = { percent: 'Best', streak: 'Longest streak', stars: 'Most stars', score: 'Highest score', bandScore: 'Highest score in a band' };
const partOf = (r) => NAME[r.part || r.track] || 'guitar';
/** Played for real, to the end: no quitting, no robots, nobody who came for the last chorus. */
export const counts = (r) => !r.ai && !r.failed && !r.away && r.hits > 0 && (r.completed ?? true) && !(r.joinedAt > 0) && !(r.awaySeconds > 10) && !(r.difficulties?.length > 1) && !r.assists?.includes('autoStrum');
function put(rec, key, v, who, news, line) {
  const was = rec[key]; if (!(v > 0) || (was && v <= was.v)) return; rec[key] = { v, ...who }; if (was) news.push({ ...line, kind: key.replace('bandScore', 'score'), was: was.v, wasName: was.name, now: v });
}
/** Books one Results (session.finish() or one of band.finish().players). Returns what is new: [{player, part, difficulty, kind, was, wasName, now, first, text}]. */
export function bookPart(book, r, { songId = r.songId, at = 0, name = r.name || '', band = false } = {}) {
  const news = []; if (!songId || !counts(r)) return news; const part = partOf(r), key = `${part}|${r.difficulty}`, rec = ((book.parts ??= {})[songId] ??= {})[key] ??= { runs: 0 }, first = !rec.runs++, who = { at, name }, line = { player: r.player ?? 0, part, difficulty: r.difficulty, first };
  for (const k in KINDS) put(rec, k === 'score' && band ? 'bandScore' : k, KINDS[k].of(r), who, news, line); if (r.fc && !rec.fc) { rec.fc = who; news.push({ ...line, kind: 'fc', was: 0, wasName: '', now: 1 }); } else if (first) news.push({ ...line, kind: 'first', was: 0, wasName: '', now: KINDS.percent.of(r) });
  for (const x of news) x.text = x.kind === 'fc' ? `First time without a mistake on ${part}` : x.kind === 'first' ? `First time on ${part}, ${r.difficulty}: ${KINDS.percent.say(x.now)}` : `${WORDS[x.kind]} on ${part}, ${r.difficulty}: ${KINDS[x.kind].say(x.now, r)}, was ${KINDS[x.kind].say(x.was, r)}${x.wasName && x.wasName !== name ? ` by ${x.wasName}` : ''}`;
  return news;
}
export const lineupKey = (parts) => parts.map(p => NAME[p] || p).sort().join('+');
/** Books band.finish(): every player's part and the band itself. Returns { players: [news per player], band: news }. */
export function bookBand(book, res, { at = 0 } = {}) {
  const players = res.players.map(r => bookPart(book, r, { songId: res.songId, at, band: true })), band = []; if (res.failed || !res.completed || !res.songId || res.count < 2 || !res.score) return { players, band };
  const key = lineupKey(res.lineup), rec = ((book.bands ??= {})[res.songId] ??= {})[key] ??= { runs: 0 }, first = !rec.runs++, who = { at, name: res.players.filter(p => !p.ai).map(p => p.name).filter(Boolean).join(', ') }, line = { lineup: key, first };
  for (const [k, v] of [['score', res.score], ['stars', res.stars], ['percent', Math.round(res.percent * 10) / 10], ['unisons', res.unisons]]) put(rec, k, v, who, band, line); if (first) band.push({ ...line, kind: 'first', was: 0, wasName: '', now: res.score });
  const say = { ...KINDS, unisons: { say: (v) => v === 1 ? '1 unison' : `${v} unisons` } }, W = { ...WORDS, unisons: 'Most unisons' }; for (const x of band) x.text = x.kind === 'first' ? `First time as ${key.replaceAll('+', ', ')}` : `${W[x.kind]} for this line-up: ${say[x.kind].say(x.now, {})}, was ${say[x.kind].say(x.was, {})}`; return { players, band };
}
