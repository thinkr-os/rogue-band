/** Everything the band and singing screens say, in one place. Pure: no DOM, so the tests can read it. */
import { here, MAC_ACCESS, SYSTEM } from '../../core/machine.js';
export const PARTS = ['guitar', 'bass', 'drums', 'vocals'];
export const PART_NAME = { guitar: 'Guitar', bass: 'Bass', drums: 'Drums', vocals: 'Vocals', keys: 'Keys', other: 'The rest' };
export const PART_ICON = { guitar: 'guitar', bass: 'bass', drums: 'drum', vocals: 'mic', keys: 'piano', other: 'note' };
/** What brings somebody to an empty place. */
export const JOIN = { strings: 'Strum to sit down', keys: 'Press Enter to sit down', drums: 'Both hands up, or hit something', mic: 'Sing a note to sit down' };
export const KIND_ICON = { strings: 'guitar', keys: 'keyboard', drums: 'drum', mic: 'mic' };
export const SING_NOTE = { beginner: 'Be near the note, now and then', easy: 'Be near the note', medium: 'Be on the note', hard: 'On the note, nearly all of it', expert: 'Every note, all the way through' };

/** Microphone troubles in plain words. `fix` lists the buttons, best one first. `live`: the microphone is open, only something about it is wrong. */
export const PROBLEMS = {
  denied: { title: 'Chrome said no', text: ['The microphone is blocked for this page.', 'Click the sign at the start of the address bar, switch Microphone on, and try again.'], fix: ['again', 'leave'] },
  dismissed: { title: 'No answer', text: ['Chrome asked and nobody said yes. I will ask again, and this time press Allow.'], fix: ['again', 'leave'] },
  system: { title: `${SYSTEM} said no`, text: [`Chrome would like to, but ${SYSTEM} keeps the microphone from it.`, here(MAC_ACCESS('Microphone'), 'Windows Settings, Privacy & security, Microphone: switch on "Let desktop apps access your microphone".')], fix: ['again', 'leave'] },
  none: { title: 'No microphone', text: ['There is no microphone I can find.', 'Plug one in and I carry on by myself. A headset will do for a start.'], fix: ['again', 'leave'] },
  busy: { title: 'Somebody else has it', text: ['Another program holds the microphone and will not share. Close the call or the recorder that uses it.'], fix: ['again', 'pick', 'leave'] },
  lost: { title: 'The microphone left', text: ['It was unplugged, or its battery gave up. Bring it back and I carry on by myself.'], fix: ['again', 'pick', 'leave'] },
  dead: { title: 'Not a sound', text: ['It is open, but it sends perfect silence. Look for a mute switch on the microphone or its cable, or pick another one.'], fix: ['pick', 'again', 'leave'], live: true },
  muted: { title: 'Switched off', text: [`Its own mute switch, or ${SYSTEM}, has turned it off. Switch it on and I carry on by myself.`], fix: ['pick', 'again', 'leave'], live: true },
  failed: { title: 'That did not work', text: ['The microphone would not start.'], fix: ['again', 'pick', 'leave'] },
  ear: { title: 'My ears will not open', text: ['The part that finds your pitch did not start. Reload the page once; that usually does it.'], fix: ['again', 'leave'] },
  unsupported: { title: 'Not here', text: ['Singing needs a microphone and a current Chrome or Edge.'], fix: ['leave'] },
};
export const FIX = { again: 'Try again', pick: 'Pick another microphone', leave: 'Never mind' };
/** The microphone somebody always uses is not there, and what is there is no replacement. `wait`: it opens by itself once it is plugged in. */
export const absent = (name) => ({ id: 'absent', name, title: `Where is the ${name}?`, text: ['It is not plugged in. Plug it in, and I carry on by myself.'], fix: ['pick', 'leave'], wait: true });
export const problem = (id, detail) => { const known = id in PROBLEMS, p = known ? PROBLEMS[id] : PROBLEMS.failed; return { id: known ? id : 'failed', ...p, text: known || !detail ? p.text : [...p.text, detail] }; };
/** The ear's own words for the same things. */
const CODE = { blocked: 'system', missing: 'none', unplugged: 'lost', silent: 'dead' };
/** Any error from getUserMedia, the ear or its worklet, as one of the ids above. */
export function explain(e) {
  if (e?.code === 'denied' && /dismiss/i.test(e.cause?.message || '')) return problem('dismissed'); if (e?.code === 'error' && e.cause) return explain(e.cause); if (CODE[e?.code]) return problem(CODE[e.code]);
  for (const id of [e?.id, e?.code, e?.reason]) if (typeof id === 'string' && PROBLEMS[id]) return problem(id);
  const s = `${e?.code ?? ''} ${e?.name ?? ''} ${e?.id ?? ''} ${e?.message ?? (typeof e === 'string' ? e : '')}`;
  if (/by system|system denied/i.test(s)) return problem('system'); if (/dismiss/i.test(s)) return problem('dismissed'); if (/NotAllowed|Permission|denied|Security/i.test(s)) return problem('denied');
  if (/NotFound|DevicesNotFound|no.?micro|Overconstrained/i.test(s)) return problem('none'); if (/NotReadable|TrackStart|in use|busy|Abort/i.test(s)) return problem('busy');
  if (/ended|unplug|lost|gone/i.test(s)) return problem('lost'); if (/silent|muted|dead/i.test(s)) return problem('dead'); if (/worklet|worker|wasm|model|module/i.test(s)) return problem('ear'); if (/mediaDevices|unsupported|not supported/i.test(s)) return problem('unsupported');
  return problem('failed', e?.message || '');
}
/** "Default - Yeti Stereo Microphone (046d:0ab7)" is a Yeti Stereo Microphone. */
export const micName = (label) => String(label || '').replace(/^(Default|Communications|Standard|Kommunikation)\s*-\s*/i, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').replace(/^Microphone\s*\((.+)\)$/i, '$1').replace(/^\d+-\s*/, '').replace(/\((\d+)-\s*/, '(').trim() || 'Microphone';
/** Windows lists the default device twice. One entry per real microphone, named ones first. */
export function realMics(list) {
  const seen = new Set(), out = []; for (const m of list || []) { const id = m.deviceId ?? m.id ?? '', label = m.label || ''; if (['default', 'communications'].includes(id) && (list || []).some(x => (x.deviceId ?? x.id) !== id && label.includes(x.label || '\0'))) continue; const k = id || label; if (seen.has(k)) continue; seen.add(k); out.push({ ...m, deviceId: id, label, name: micName(label), sides: m.sides || [] }); }
  return out;
}

const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = (midi) => Number.isFinite(midi) && midi > 0 ? NOTE[((Math.round(midi) % 12) + 12) % 12] : '';
export const noteFull = (midi) => noteName(midi) && noteName(midi) + (Math.floor(Math.round(midi) / 12) - 1);
/** Where a song sits, in words a singer uses. range = [lo, hi] in midi. */
export function rangeSays(r) {
  if (!r || !(r[1] > r[0])) return ''; const mid = (r[0] + r[1]) / 2, w = r[1] - r[0], where = mid < 50 ? 'very low' : mid < 57 ? 'low' : mid < 63 ? 'in the middle' : mid < 69 ? 'high' : 'very high';
  return `${where}, ${w <= 7 ? 'hardly moves' : w <= 12 ? 'about an octave' : w <= 19 ? '1½ octaves' : 'two octaves or more'}`;
}
export const keySays = (k) => !k ? 'As recorded' : `${Math.abs(k)} ${Math.abs(k) === 1 ? 'step' : 'steps'} ${k > 0 ? 'higher' : 'lower'}`;
export const guideSays = (v) => v < .001 ? 'silent' : v < .3 ? `${Math.round(v * 100)}%, a whisper` : v < .7 ? `${Math.round(v * 100)}%` : v >= .999 ? 'as recorded' : `${Math.round(v * 100)}%, loud`;

/** A guitar track that does not follow a guitar says what it does follow. */
export const SOURCE = {
  auto: { name: 'Whatever leads', text: 'The guitar where there is one, and the best riff, hook or bassline where there is not. It only changes over between phrases.' },
  guitar: { name: 'The real guitar', text: 'Every note is one the guitarist played. Where the guitar rests, you rest.' },
  keys: { name: 'The keys', text: 'Riffs and hooks on piano, synths and samples. The best choice for most beats.' },
  bass: { name: 'The bass', text: 'The low end, on your guitar: basslines, 808s, everything the floor feels.' },
  classic: { name: 'The whole mix', text: 'How it worked before songs were taken apart: the liveliest sound at any moment, whatever makes it.' },
};
export const SOURCES = Object.keys(SOURCE);
/** For a stretch of chart: {source} from chart.parts.guitar.from. */
export const FOLLOWS = { guitar: 'Guitar', keys: 'Keys', other: 'Other sounds', bass: 'Bass', vocals: 'The voice', mix: 'The mix', drums: 'Drums' };
