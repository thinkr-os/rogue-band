import { here, MAC_ACCESS, SYSTEM } from '../../core/machine.js';
/** Microphones as a player knows them, and what went wrong in words they can act on. */
const ALIAS = /^(default|communications)$/;
export const cleanName = (label, i = 0) => (label || '').replace(/^(Default|Communications) - /, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim() || `Microphone ${i + 1}`;
/**
 * What a recording device is, by its name, because the browser tells nothing else. In this order, the first that fits:
 *   loopback   hears what the PC plays, and would score the original singer          virtual  another program's idea of a microphone
 *   wireless   Bluetooth earphones: only when somebody picks them by hand or nothing else is there
 *   headset, interface (one singer per input), voice (made for singing and speaking), webcam, soundcard (a socket that may well be empty), unknown
 */
const KINDS = [
  ['loopback', /what (yo)?u hear|stereo ?mix|wave ?out|loop ?back|mixed output|mixage st|was sie h|\bmonitor of\b|rec(ord)?\.? playback/i],
  ['virtual', /steam streaming|\bcamo\b|vb-?audio|\bcable (output|[a-d])\b|voice ?meeter|virtual|nvidia broadcast|rtx voice|krisp|droidcam|iriun|epoccam|\bndi\b|blackhole|soundflower|\bsonar\b|wave link|zoomaudio|rode connect|røde connect|\bvac \d/i],
  ['wireless', /hands-?free|airpods|\bbuds|\bbeats\b|bluetooth|\bwh-|\bwf-/i],
  ['headset', /head ?set|head ?phone|earphone|hands-?free|\bcloud\b|arctis|kraken|blackshark|barracuda|airpods|\bbuds|\bpro x\b|jabra|plantronics|\bpoly\b|\bvoid\b|virtuoso|astro a\d|turtle beach|quantum \d|\bwh-|\bwf-/i],
  ['interface', /focusrite|scarlett|clarett|behringer|\bumc\d|u-?phoria|xenyx|audient|\bevo ?\d|\bmotu\b|presonus|audiobox|steinberg|\bur\d\d|universal audio|\bvolt \d|apollo|m-?audio|m-?track|arturia|minifuse|\bssl ?\d|komplete audio|zoom [hul]\d|tascam|\bus-\d|rubix|duo-?capture|\bid(4|14|22|44)\b|\brme\b|fireface|babyface|antelope|apogee|mackie|onyx|\bag0[36]|\bmg\d\d|rodecaster|goxlr|audio interface|analogue? ?\d|\bin(put)? ?\d ?[-+&/] ?\d|usb audio codec|usbmic|singstar/i],
  ['voice', /yeti|snowball|snowflake|spark sl|\bblue (micro|us)|\bblue\b(?!tooth)|\br[oø]de\b|nt-?usb|podmic|videomic|shure|\bmv\d+|\bsm(7|58)|hyperx|quadcast|solocast|duocast|samson|\bq[29]u\b|g-?track|meteor mic|go mic|audio-technica|\bat20\d\d|\batr2\d+|elgato wave|\bwave:? ?[123x]\b|fifine|maono|tonor|seiren|\bgxt ?2\d\d|marantz|neumann|\bakg\b|\blyra\b|beyerdynamic|\bfox\b|podcast|condenser|karaoke|rock ?band|guitar hero|usb (condenser )?mic|usb pnp/i],
  ['webcam', /web ?cam|camera|\bcam\b|obsbot|\bbrio\b|\bc(270|310|505|615|9\d\d)\b|streamcam|facecam|kiyo|insta360|eyetoy|lifecam/i],
  ['soundcard', /sound ?blaster|realtek|high definition audio|conexant|creative|xonar|sound ?card|smart sound|microphone array|line.?in|\bline \(|\bidt\b/i]
];
export const kindOf = (label) => { const s = String(label || ''); return KINDS.find(([, re]) => re.test(s))?.[0] || 'unknown'; };
/** Loopbacks and virtual devices are never opened unless the player picks them by hand. */
export const usable = (m) => m.kind !== 'loopback' && m.kind !== 'virtual';
const TIER = { voice: 0, interface: 1, headset: 2, unknown: 3, webcam: 4, soundcard: 5, wireless: 6, virtual: 8, loopback: 9 };
/** Bluetooth earphones come last: opening their microphone turns everything they play into a telephone call, or throws the sound back to the loudspeakers. */
/** Smaller is better. Among everyday devices the one Windows calls its default goes first; a real voice microphone goes before that. */
export const rankOf = (m) => { const t = TIER[m.kind] ?? 3; return m.isDefault && m.kind !== 'wireless' && t >= 2 && t < 8 ? 1.5 : t; };
/** Best first: the order the screens show and open() follows. */
export const rankMics = (list) => list.map((m, i) => [rankOf(m), i, m]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
/** The microphone to take when nobody chose one, or null. busy: ids other singers already have; theirs is shared only when what is left is a socket that may be empty. */
export function bestMic(list, busy = []) { const l = rankMics(list).filter(usable), free = l.find(m => !busy.includes(m.deviceId)); return free && (!busy.length || free.kind !== 'soundcard' || free.isDefault) ? free : l[0] || null; }
/**
 * Windows lists its default microphone up to three times: one entry each, best first. Only an interface has a singer per input, so only an interface offers its two sides;
 * both channels of a Yeti, a headset or a webcam hear the same person.
 */
export async function listMics(media) {
  if (!media?.enumerateDevices) return []; const all = (await media.enumerateDevices()).filter(d => d.kind === 'audioinput'), real = all.filter(d => !ALIAS.test(d.deviceId)), std = all.find(d => d.deviceId === 'default'), list = real.length ? real : all;
  return rankMics(list.map((d, i) => { const name = cleanName(d.label, i), kind = kindOf(d.label); let channels = 1; try { channels = d.getCapabilities?.().channelCount?.max || 1; } catch { } return { deviceId: d.deviceId, label: d.label, name, kind, loopback: kind === 'loopback', virtual: kind === 'virtual', channels, isDefault: std ? std.groupId === d.groupId && cleanName(std.label) === name : i === 0, known: !!d.label, sides: channels > 1 && kind === 'interface' ? [{ deviceId: d.deviceId + '#0', name: name + ', left input' }, { deviceId: d.deviceId + '#1', name: name + ', right input' }] : [] }; }));
}
/** What the game plays on right now, by name; sinkId: the output the game was sent to, '' = whatever Windows says ('' until a microphone was allowed, because only then the browser tells names). */
export async function outputName(media, sinkId = '') { try { const o = (await media.enumerateDevices()).filter(d => d.kind === 'audiooutput'), d = (sinkId && o.find(d => d.deviceId === sinkId)) || o.find(d => d.deviceId === 'default') || o[0], same = d && o.find(x => x !== d && !ALIAS.test(x.deviceId) && cleanName(x.label) === cleanName(d.label)); return d?.label ? cleanName((same || d).label) : ''; } catch { return ''; } }
/** 'abc#1' → the right input of device abc. */
export const splitId = (id = '') => { const m = /^(.*)#([01])$/.exec(id); return m ? { deviceId: m[1], side: +m[2] } : { deviceId: id, side: null }; };
/** Everything the browser would do to a voice on a phone call ruins it here. */
export const constraints = (deviceId) => ({ audio: { ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 }, latency: { ideal: 0 } } });
export const STATES = {
  closed: () => 'The microphone is off.', asking: () => 'Allow the microphone in the browser window.', listening: (n) => `${n} is listening.`,
  loopback: (n) => `${n} hears what the ${here('Mac', 'PC')} plays, not a voice. Choose a microphone.`,
  silent: (n) => `${n} is connected but sends nothing at all. Check its mute switch and the volume of the microphone in ${here('System Settings, Sound, Input', 'Windows')}.`,
  muted: (n) => `${n} has been switched off, by its mute switch or by the privacy setting in ${SYSTEM}. Switch it on and it carries on by itself.`,
  unplugged: (n) => `${n} was unplugged. Plug it back in and it carries on by itself, or choose another microphone.`,
  denied: () => 'The browser may not use the microphone. Click the icon left of the address bar, allow the microphone and try again.',
  blocked: () => here(`macOS does not let the browser use the microphone. ${MAC_ACCESS('Microphone')}`, 'Windows does not let the browser use the microphone. Open Settings, Privacy & security, Microphone, and allow desktop apps.'),
  missing: () => 'No microphone found. Plug one in and it will appear here.', busy: (n) => `${n} is in use by another program, or ${SYSTEM} cannot open it. Close the other program and try again.`, error: (n, e) => `${n} could not be opened (${e}).`
};
export function reason(e) { const m = String(e?.message || e); if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return /system/i.test(m) ? 'blocked' : 'denied'; if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return 'missing'; if (e?.name === 'NotReadableError' || e?.name === 'AbortError') return 'busy'; return 'error'; }
