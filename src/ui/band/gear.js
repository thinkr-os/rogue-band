import { bestMic, kindOf, rankMics, usable } from '../../vocals/ear/devices.js';
import { micName } from './words.js';
/**
 * What the names of microphones and loudspeakers mean for the people in front of them. The order and the kinds are the ear's (src/vocals/ear/devices.js); in here is
 * what the screens do with them: which ones listen for a singer, what to say about this one, and whether the sound has moved into the microphone. Pure.
 */
const POOR = new Set(['webcam', 'soundcard', 'wireless']), GOOD = new Set(['voice', 'interface', 'headset']), YETI = /\byeti\b/i;
export const kind = (m) => m?.kind || kindOf(m?.label);
/** Made to sing into, as opposed to a camera's ear or a socket that may be empty. */
export const isGood = (m) => GOOD.has(kind(m));
export const isPoor = (m) => POOR.has(kind(m));
/** "Speakers (2- Yeti Nano)" and "Microphone (Yeti Nano)" are the same box. */
export const box = (label) => micName(String(label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/^[^(]+\((.+)\)$/, '$1'));
const named = (list) => list.some(m => m.label);
/**
 * One microphone for one singer. want: the label they used before. busy: ids that are taken.
 * @returns {{mic?: object, absent?: string}} absent = the name of the one that has to be plugged in, because what is left is a camera or a socket. Both empty: the browser gives no names yet.
 */
export function pick(list, { want = '', busy = [] } = {}) {
  if (!named(list)) return {}; const same = want && (list.find(m => m.label === want) || list.find(m => micName(m.label) === micName(want))); if (same) return { mic: same };
  const L = list.map(m => ({ ...m, kind: kind(m) })), b = bestMic(L, busy); return want && (!b || isPoor(b)) ? { absent: micName(want) } : b ? { mic: list.find(m => m.deviceId === b.deviceId) } : {};
}
/** What the ear itself would open for this player when nobody names one: their own earlier choice, else the best free one. Its #choose, seen from outside. */
export function earPick(list, { busy = [], memory = null, player = 0 } = {}) {
  if (!named(list)) return ''; const old = memory?.players?.[player], m = old?.chosen && list.find(m => m.label && m.label === old.label); if (m) return old.side === 0 || old.side === 1 ? `${m.deviceId}#${old.side}` : m.deviceId; return bestMic(list.map(m => ({ ...m, kind: kind(m) })), busy)?.deviceId || '';
}
/** The microphones that listen until somebody sings into one: the wanted one and every real one. A camera or a socket only when there is nothing else and nobody is missed. */
export function listeners(list, { want = '', max = 4 } = {}) {
  if (!named(list)) return []; const L = rankMics(list.map(m => ({ ...m, kind: kind(m) }))).filter(usable), p = pick(list, { want }), first = p.mic && p.mic.label && L.find(m => m.deviceId === p.mic.deviceId), real = L.filter(m => !isPoor(m)); return [...new Set([first, ...real].filter(Boolean))].slice(0, max);
}
/** How to stand in front of it. From the maker's quick start guide: a side-address microphone, sung into from the front, where the logo is. The distance is ours. */
export const standSays = (label) => YETI.test(label || '') ? 'Sing into its front, where the logo is, not into its top. A hand\'s width away.' : '';
/** The same in one breath, for a card. */
export const standShort = (label) => YETI.test(label || '') ? 'Into its front.' : '';
/** Where its mute switch is, for the ones we know. */
export const muteSays = (label) => /yeti nano/i.test(label || '') ? 'Press the round knob on the front of the Yeti Nano: red is muted, green is on.' : YETI.test(label || '') ? 'The Yeti has a mute button on its front.' : '';
/** Loudspeakers as the player knows them: [{deviceId, label, name}], without the doubles for "default" and without programs that only pretend to be one. */
export function realOutputs(all) { const seen = new Set(); return all.filter(d => d.kind === 'audiooutput' && d.label && !['default', 'communications'].includes(d.deviceId) && kindOf(d.label) !== 'virtual' && !seen.has(d.label) && seen.add(d.label)).map(d => ({ deviceId: d.deviceId, label: d.label, name: outName(d.label) })); }
/** "Speakers (2- Sound Blaster ZxR)" is the Sound Blaster ZxR to a player, "LG ULTRAGEAR (NVIDIA High Definition Audio)" is the LG ULTRAGEAR. */
export const outName = (label) => { const s = bare(label), m = /^([^(]+?)\s*\((.+)\)$/.exec(s); return !m ? s : /^(speakers?|headphones?|headset|earphones?|digital|spdif|line|lautsprecher|kopfh)/i.test(m[1]) ? m[2] : m[1]; };
export const bare = (label) => String(label || '').replace(/^(Default|Communications|Standard|Kommunikation)\s*-\s*/i, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/\((\d+)-\s*/, '(').trim();
/** A microphone with a headphone socket is a loudspeaker for Windows too, and a new one is often made the standard. A headset or an interface plays sound on purpose. */
export const inMic = (outLabel, micLabel = outLabel) => !!outLabel && kindOf(box(micLabel)) === 'voice' && box(outLabel) === box(micLabel);
