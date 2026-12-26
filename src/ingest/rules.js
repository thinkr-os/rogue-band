/** What a song that was taken apart remembers, and which of its guitar parts is the one being played. Pure. */
export const SOURCES = ['auto', 'guitar', 'keys', 'bass', 'classic'];
/** {stems: version of the separation everything was heard from, parts, vocals, drums: versions of the writers that have been here, source: what the guitar follows} */
export const apartOf = (chart) => chart?.apart || {};
/** The same in one word on the song itself, so that a thousand songs can be sorted without opening their charts. */
export const STAMP = (a) => [a.parts || 0, a.vocals || 0, a.drums || 0, ...(a.stems ? [a.stems] : [])].join('.');
export const isStale = (meta, v) => meta?.apart !== STAMP(v);
const cut = ({ tracks, phrases, rating, parts, analyser }) => ({ tracks: { guitar: tracks.guitar, bass: tracks.bass }, phrases, rating, ...(parts && { parts, analyser }) });
/** The chart as it was before anybody took the song apart. */
export function mixed(chart) { const m = chart.mixed; if (!m) return chart; const { mixed: _, byStems, parts, analyser, apart, ...c } = chart; return { ...c, ...m, tracks: { ...c.tracks, ...m.tracks } }; }
/**
 * Puts one of the guitar parts on the neck. auto: the chart made from all parts. own: the one made from a single instrument, for want = 'guitar'|'keys'|'bass'.
 * The bass player keeps the bass of the first chart: measured against real parts it misses fewer strokes (93 against 84 in 100). `auto` only where there was none. Both the first chart and `auto` stay inside, so changing one's mind costs nothing.
 */
export function choose(chart, { auto, own = null, want = 'auto' }) {
  const first = chart.mixed || cut(chart), all = cut(auto), lead = want === 'classic' ? first : own ? cut(own) : all, { own: _, parts, analyser, ...c } = chart;
  return { ...c, tracks: { ...c.tracks, guitar: lead.tracks.guitar, bass: first.tracks.bass?.expert?.length ? first.tracks.bass : all.tracks.bass || first.tracks.bass }, phrases: lead.phrases, rating: lead.rating, ...(lead.parts && { parts: { ...lead.parts, bass: all.parts?.bass || lead.parts.bass }, analyser: lead.analyser }), mixed: first, byStems: all };
}
