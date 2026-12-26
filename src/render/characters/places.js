// Who of the people playing stands where on stage. Pure data: the band and the modes that send a crew on stage have to agree on it.
const PLACE = { bass: 'bass', drums: 'drums', vocals: 'singer' };
/** @param parts one per person, in the order of their sessions: 'guitar' | 'guitar2' | 'bass' | 'drums' | 'vocals'
 *  @returns {{lead, bass, singer, drums}} the index of whoever has that place, or null. Two guitars, or two basses, share the front; whoever is left over has no place of their own. */
export function placesFor(parts = []) {
  const at = { lead: null, bass: null, singer: null, drums: null }, left = []; parts.forEach((p, i) => { const r = PLACE[p] || 'lead'; if (at[r] === null) at[r] = i; else if (r === 'lead' || r === 'bass') left.push([i, r]); });
  for (const [i, r] of left) { const o = r === 'bass' ? 'lead' : 'bass'; if (at[o] === null) at[o] = i; } return at;
}
