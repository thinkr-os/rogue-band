import { here, MAC_ACCESS, SYSTEM } from '../../core/machine.js';
import { keyLabel } from '../../input/keyboard.js';
/** Everything the drum screens say about the camera, in one place. `fix` lists the buttons a problem offers, best one first. */
export const PROBLEMS = {
  denied: { title: 'Chrome said no', text: ['The camera is blocked for this page.', 'Click the little camera at the end of the address bar and choose "Allow". No camera there? Click the sign at the start of the address bar and switch Camera on.'], fix: ['again', 'leave'] },
  dismissed: { title: 'No answer', text: ['Chrome asked and nobody said yes. I will ask again, and this time press Allow.'], fix: ['again', 'leave'] },
  none: { title: 'No camera', text: ['This computer has no camera I can find.', 'Plug one in and it turns up by itself. A phone will do as well: put Camo on it and open Camo here too.'], fix: ['again', 'leave'] },
  busy: { title: 'Somebody else has it', text: ['Another program is holding the camera. Close the video call, the browser tab or the recorder that uses it, and I start by myself.'], fix: ['again', 'pick', 'leave'] },
  card: { title: 'The phone is asleep', text: ['Camo is here, but it only sends its waiting card.', 'Open Camo on your phone and connect it. The picture starts by itself.'], fix: ['pick', 'again', 'leave'], live: true },
  frozen: { title: 'A frozen picture', text: ['The camera sends the same picture over and over. Wake it up, or pick another one.'], fix: ['again', 'pick', 'leave'], live: true },
  covered: { title: 'Black as backstage', text: ['The camera sees nothing at all. Is something over the lens?'], fix: ['pick', 'again', 'leave'], live: true },
  asleep: { title: 'The pictures stopped', text: ['The camera is still there, but it sends nothing. Wake it up. If it is a phone, keep its camera app open. I carry on by myself.'], fix: ['again', 'pick', 'leave'] },
  blocked: { title: `${SYSTEM} said no`, text: [`${SYSTEM} keeps the camera away from Chrome.`, here(MAC_ACCESS('Camera'), 'Open Windows Settings, then Privacy & security, then Camera, and let desktop apps use it.')], fix: ['again', 'leave'] },
  lost: { title: 'The camera left', text: ['It was unplugged, or the phone hung up. Bring it back and I carry on by myself.'], fix: ['again', 'pick', 'leave'] },
  failed: { title: 'That did not work', text: ['The camera would not start.'], fix: ['again', 'pick', 'leave'] },
  model: { title: 'My eyes will not open', text: ['The part that finds your hands did not start on this computer. Reload the page once; that usually does it.'], fix: ['again', 'leave'] },
  unsupported: { title: 'Not in this browser', text: ['Air drums need a camera and a current Chrome or Edge.'], fix: ['leave'] },
};
/** An OBSBOT has a motor. It goes to sleep by pointing its lens at the floor, and it follows people around unless told not to. */
export const isObsbot = (label) => /obsbot/i.test(label || '');
const OBSBOT = { asleep: ['The camera is still there, but it sends nothing.', 'This one sleeps with its lens pointing straight down. Turn the lens back up and I carry on by myself.'], covered: ['The camera sees nothing at all. Is something over the lens, or does it point straight down? That is how this one sleeps.'] };
/** The camera itself moves (tips of the eyes). `say` for a screen, `strip` for the small mirror in a song. Every stroke is measured against a picture that stands still. */
export const SWAY = {
  follow: { say: 'The camera turns to follow you. Switch off tracking and gestures in OBSBOT Center.', strip: 'The camera follows you' },
  moving: { say: 'The camera moves. Stand it somewhere steady and switch off automatic framing.', strip: 'The camera moves' },
};
/** What the eyes call it (STATES in drums/eyes/watch.js) and what it is here. wait: they keep trying, so the session stays open. */
export const CAMERA_SAYS = { denied: { is: 'denied' }, blocked: { is: 'blocked' }, nocamera: { is: 'none', wait: true }, busy: { is: 'busy', wait: true }, failed: { is: 'failed', wait: true }, lost: { is: 'lost', wait: true }, asleep: { is: 'asleep', wait: true } };
export const PICTURE_SAYS = { placeholder: 'card', frozen: 'card', covered: 'covered' };
export const FIX = { again: 'Try again', other: 'Use the other camera', pick: 'Pick another camera', leave: 'Never mind' };
export const problem = (id, detail, label) => { const p = PROBLEMS[id] || PROBLEMS.failed, own = isObsbot(label) && OBSBOT[id] || p.text; return { id: PROBLEMS[id] ? id : 'failed', ...p, text: detail ? [...own, `Chrome says: ${detail}`] : own }; };
/** Any error from getUserMedia, the tracker or the glue, as one of the ids above. */
export function explain(e) {
  const s = `${e?.code ?? ''} ${e?.name ?? ''} ${e?.id ?? ''} ${e?.message ?? (typeof e === 'string' ? e : '')}`; if (e?.id && PROBLEMS[e.id]) return problem(e.id); if (typeof e?.code === 'string' && PROBLEMS[e.code]) return problem(e.code);
  if (/dismiss/i.test(s)) return problem('dismissed'); if (/NotAllowed|Permission|denied|Security/i.test(s)) return problem('denied'); if (/NotFound|DevicesNotFound|no.?camera|Overconstrained/i.test(s)) return problem('none'); if (/NotReadable|TrackStart|in use|busy|Abort/i.test(s)) return problem('busy');
  if (/ended|unplug|lost|gone/i.test(s)) return problem('lost'); if (/still|card|placeholder|phone/i.test(s)) return problem('card'); if (/model|wasm|worker|onnx|weights|tracker/i.test(s)) return problem('model'); if (/mediaDevices|unsupported|not supported/i.test(s)) return problem('unsupported'); return problem('failed', e?.message || '');
}
/** What the kick setting means right now, short enough for a row. mode = what the camera has settled on, null while it has seen nothing. */
export const kickSays = (v, mode, key) => v === 'auto' ? mode ? `Auto: ${mode === 'key' ? keyName(key) : KICK_NAME[mode].toLowerCase()}` : 'Auto' : v === 'key' ? /^(Pad|Mouse)/.test(key) ? keyName(key) : `A key: ${keyName(key)}` : KICK_NAME[v];
export const KICK_NAME = { auto: 'Whatever I can see', foot: 'Your foot', knee: 'Your knee', key: 'A key', self: 'It plays itself' };
/** Kick keys are stored as KeyboardEvent.code, 'Mouse0'.. or 'Pad0'.. (gamepad button). Foot pedals over USB arrive as one of the three. */
export const keyName = (c) => { if (!c) return 'none'; const m = /^Mouse(\d+)$/.exec(c), p = /^Pad(\d+)$/.exec(c); return m ? ['Left click', 'Middle click', 'Right click'][m[1]] || `Mouse button ${+m[1] + 1}` : p ? `Controller button ${+p[1] + 1}` : keyLabel(c); };
/** What the song screen says next to each difficulty, instead of counting frets. */
export const DRUM_DIFF_NOTE = { beginner: 'Snare, hi-hat and kick', easy: 'A crash joins in', medium: 'Four pads and the kick', hard: 'The whole kit', expert: 'The whole kit, both hands full' };
/** What the guitar words in the HUD become for a drummer. */
export const DRUM_HINT = { star: 'Both hands up!', starLong: 'Hold both hands above your head', power: 'Cross your arms in an X', powerLong: 'Banked. Press Backspace, or cross your forearms in an X', noInput: 'Step into the picture' };
export const camName = (label) => String(label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim() || 'Camera';
export const isCamo = (label) => /\bcamo\b|reincubate/i.test(label || '');
