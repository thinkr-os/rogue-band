import { mmss } from '../../modes/songs.js';
import { ROOM_TYPES } from '../raid/rooms.js';
import { describe, buildFrom } from '../armoury/index.js';
import { crewView } from '../../modes/heist/perks.js';
import { itemCard } from './gear.js';
/** What a run was, told once it is over: the exact moment it went wrong, the best room, the guitar that did it. */
const SECTION = { intro: 'the intro', verse: 'a verse', build: 'the build-up', drop: 'the drop', chorus: 'the chorus', breakdown: 'the breakdown', solo: 'the solo', outro: 'the outro' };
/**
 * Reads the last seconds of a busted raid.
 * @param {object} res RaidResult  @param {object} x { title, artist, chart, coverIn }
 */
export function deathOf(res, { title, artist, chart, coverIn }) {
  const hits = (res.damageTaken || []).filter(d => !d.price && d.amount > 0), last = res.killer || hits[hits.length - 1] || null, t = last?.t ?? 0, room = res.rooms?.[res.rooms.length - 1], sec = (chart?.sections || []).reduce((b, s) => s.t <= t + .01 ? s : b, null), near = hits.filter(d => d.t >= t - 12), by = {};
  for (const d of hits) { const k = d.by.split(':')[0]; by[k] = (by[k] || 0) + d.amount; } const worst = Object.entries(by).sort((a, b) => b[1] - a[1])[0], lost = hits.reduce((s, d) => s + d.amount, 0), name = last ? last.by : 'bad luck', [who, what] = name.split(': ');
  return {
    by: who, move: what || null, id: last?.id ?? null, amount: last ? Math.round(last.amount * 10) / 10 : 0, t, time: mmss(t), song: title, artist, section: sec ? SECTION[sec.kind] || 'the song' : 'the song', room: room ? ROOM_TYPES[room.type]?.name || null : null, coverIn: Math.round(coverIn), lost: Math.round(lost),
    line: `${who}${what ? `, with ${what},` : ''} at ${mmss(t)} in ${sec ? SECTION[sec.kind] || 'the song' : 'the song'} of "${title}".`,
    last: near.slice(-6).map(d => ({ by: d.by, amount: Math.round(d.amount * 10) / 10, time: mmss(d.t) })), worst: worst ? { by: worst[0], amount: Math.round(worst[1]), text: `${worst[0]} cost you ${Math.round(worst[1])} Cover in that song alone.` } : null,
    advice: adviceFor(near, hits, coverIn),
  };
}
function adviceFor(near, hits, coverIn) {
  const why = (w) => hits.filter(d => d.why === w).reduce((s, d) => s + d.amount, 0), claws = hits.filter(d => !d.why).length; if (coverIn <= 30) return `You walked in with ${Math.round(coverIn)} Cover. A hideout would have been cheaper.`; if (why('tripwire') > 8) return 'Tripwires bill you for stray strums. When in doubt, do not strum.'; if (why('glass') > 8) return 'On a Glass Floor every ordinary miss costs Cover. The sign on the door said so.'; if (why('bomb') > 0) return 'A Whammy Bomb goes away if you shake the bar before it runs out.';
  const n = new Set(near.map(d => d.by.split(':')[0])).size; if (n >= 3) return `${n} foes hit you in the last twelve seconds. Clear the weak ones first, or they follow you.`; return claws ? `${claws} claw${claws === 1 ? '' : 's'} got through. When it gets thick, play the clawed notes and let the others go.` : 'Nobody touched you. You did this yourself.';
}
/** The room worth telling people about. */
export function bestRoom(rooms, title) { let b = null; for (const r of rooms || []) { if (r.sec < 4 || r.accuracy < 70) continue; const v = r.dealt / r.sec * (r.clean ? 1.3 : 1) * (r.accuracy / 100); if (!b || v > b.value) b = { value: v, type: r.type, name: ROOM_TYPES[r.type]?.name || r.type, accuracy: r.accuracy, dealt: r.dealt, clean: r.clean, song: title }; } return b; }
export function buildSummary(run) {
  const b = buildFrom(run.items, { difficulty: run.difficulty }), d = describe(b); return { name: d.name, line: d.line, villain: d.villain, frets: d.frets, slots: d.slots, relics: d.relics, reactions: d.reactions.slice(0, 6).map(r => ({ id: r.id, name: r.name, text: r.text, laneNames: r.laneNames })), items: run.items.filter(i => i.kind !== 'class').map(itemCard), crews: crewView(run.perks).map(c => ({ name: c.name, count: c.count, icon: c.icon })), perks: run.perks.reduce((s, p) => s + p.n, 0) };
}
export { mmss };
