// The cast as the menus see it, and who stands where when somebody is already taken.
import { CAST } from './cast/index.js';
import { STYLES } from './anim/styles.js';
import { GUITARS } from './guitar/designs.js';
import { changed, SLOTS } from './wardrobe/index.js';
const T = (name, blurb, height) => ({ name, blurb, height });
/** Playable villains, keyed by id. */
export const VILLAINS = {
  vane: T('Doctor Vane', 'Plague doctor. Cures nothing. Bills for all of it.', 1.98), stitch: T('Jack Stitch', 'Scarecrow. Scares crows, critics and people called Crow.', 1.95), hollow: T('Brother Hollow', 'Took a vow of silence. Look how that turned out.', 2.05), boiler: T('Boiler', 'A furnace that learned to play. Union member since 1911.', 1.95),
  static: T('Miss Static', 'Has never once stopped at a red light. Or for one.', 1.80), vesper: T('Vesper', 'Porcelain face, hinged jaw, no strings. Do not ask about the strings.', 1.85), gorehorn: T('Gorehorn', 'Seven feet of skull and fur. Collects teaspoons.', 2.20)
};
for (const id in VILLAINS) Object.assign(VILLAINS[id], { id, style: STYLES[id], prop: CAST[id].prop });
/** First free name wins; `guitar` is the bass a stand-in brings along. A lead stands in only when the one asked for already has another place. */
const UNDERSTUDIES = { bass: ['hollow', 'stitch', 'static'], drums: ['boiler', 'gorehorn'], singer: ['vesper', 'static', 'vane'], lead: ['vane', 'stitch', 'static', 'hollow'] }, BASS = { hollow: 'tollbell', stitch: 'gravedigger', static: 'gravedigger' }, ROLES = ['lead', 'bass', 'singer', 'drums'];
/**
 * Who stands where. `cast` {lead?, bass?, singer?, drums?} are people who brought themselves (a crew); everybody else is filled in, and nobody is there twice.
 * An entry is an id, or {who, wear} for a character somebody made (modes/people): two of those may share a body, because they are two people.
 */
export function lineup(lead, cast = null) {
  const asked = {}, taken = new Set(); if (cast) { for (const r of ROLES) if (VILLAINS[cast[r]?.who]) taken.add(asked[r] = cast[r].who); for (const r of ROLES) if (!asked[r] && VILLAINS[cast[r]] && !taken.has(cast[r])) taken.add(asked[r] = cast[r]); }
  const free = (l) => l.find(x => !taken.has(x)) || Object.keys(VILLAINS).find(x => !taken.has(x)), pick = (r) => { if (asked[r]) return asked[r]; const id = free(UNDERSTUDIES[r]); taken.add(id); return id; };
  if (!asked.lead) { const want = VILLAINS[lead] ? lead : 'vane'; taken.add(asked.lead = taken.has(want) ? free(UNDERSTUDIES.lead) : want); } const singer = pick('singer'), bass = pick('bass'), drums = pick('drums'); return { lead: asked.lead, bass, drums, singer, bassGuitar: BASS[bass] || 'gravedigger' };
}
/** What a look means on a stage: the four people and what each of them has on (`on`, by place; `wear` is the same by id). `key` is the same for two looks exactly when nobody could tell them apart. */
export function onStage(look) {
  const cast = lineup(look?.villain, look?.cast), guitar = GUITARS[look?.guitar] ? look.guitar : 'villain', wear = {}, on = {}; for (const r of ROLES) { const own = look?.cast?.[r], c = changed(cast[r], own?.who === cast[r] ? own.wear : look?.wear?.[cast[r]]); if (c) { on[r] = c; wear[cast[r]] ||= c; } }
  return { cast, guitar, wear, on, key: ROLES.map(r => `${r}:${cast[r]}:${SLOTS.map(s => on[r]?.[s] || '').join(',')}`).join('|') + '|' + guitar };
}
