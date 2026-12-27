import { DIFFICULTIES } from '../../core/types.js';
import { SINGERS } from '../../render/vocals/colours.js';
import { PARTS, PART_NAME } from './words.js';
/**
 * Who stands where. Pure logic behind the "start a band" screen: four places, who may sit in them, and what is remembered until next time.
 * A seat: { kind, device, label, part, difficulty, name, color, noFail, ready, ghost }
 *   kind    what they hold: 'strings' (a guitar) | 'keys' (the keyboard) | 'drums' (the camera) | 'mic'
 *   device  the InputManager's device key, 'camera', or a microphone's deviceId. label survives a new USB port, the id does not
 *   ghost   sat here last time and has not shown up yet
 *   want    a ghost of today: somebody gave this place a part, and the instrument for it is not here yet
 */
export const PLACES = 4;
/**
 * Colours for people. Instruments and singers have their own: the singing lane draws its singers in SINGERS, and a card in any other colour would lie.
 * All seven stay apart for every common kind of colour vision on ink (dataviz validator, all pairs: worst 11.1), and a number always stands beside them.
 */
export const INKS = [['blood', '#ff4a32', 'Blood'], ['brass', '#f2c14e', 'Brass'], ['royal', '#2456c8', 'Royal'], ['berry', '#b8327a', 'Berry']];
export const VOICES = SINGERS.map(s => [s.id, s.hex, s.name]);
const ALL = [...INKS, ...VOICES], inksFor = (part) => part === 'vocals' ? VOICES : INKS;
export const inkHex = (id) => (ALL.find(c => c[0] === id) || INKS[0])[1];
export const inkName = (id) => (ALL.find(c => c[0] === id) || INKS[0])[2];
/** Ink colours are also paper: which text reads on them. */
export const inkText = (id) => ['royal', 'berry'].includes(id) ? '#fff6e4' : '#16130f';
/** A royal or berry line on black is too dark for small type: the same ink with more light in it. */
export const inkLight = (id) => ({ royal: '#7fa2ff', berry: '#ff8fc6' })[id] || inkHex(id);
const CAN = { strings: ['guitar', 'bass'], keys: ['guitar', 'bass', 'drums'], drums: ['drums'], mic: ['vocals'] };
/** One stage: two necks, one kit, a lead voice and two harmonies. */
export const ROOM = { strings: 2, drums: 1, vocals: 3 };
const lane = (part) => part === 'guitar' || part === 'bass' ? 'strings' : part;
const cyc = (list, v, d) => list[(Math.max(0, list.indexOf(v)) + d + list.length * 2) % list.length];
export const SUGGEST = ['Vane', 'Loud', 'Trouble', 'Static', 'The Landlord', 'Feedback', 'Rust', 'Nobody', 'Mum'];

export class LineUp {
  constructor({ saved = null, names = [], you = '', difficulty = 'medium', /** is there an air kit at all? */ kit = true } = {}) {
    this.kit = kit;
    this.places = Array(PLACES).fill(null); this.names = names.filter(Boolean); this.you = you; this.difficulty = DIFFICULTIES.includes(difficulty) ? difficulty : 'medium';
    (saved || []).slice(0, PLACES).forEach((s, i) => { if (!s || !CAN[s.kind]?.includes(s.part)) return; if (!this.room(s.part)) return; const c = clean(s), f = this.#fresh(s.kind, s.part, i), taken = this.seats.some(x => x.color === c.color); this.places[i] = { ...f, ...c, color: c.color && !taken ? c.color : f.color, ready: false, ghost: true }; });
  }
  get seats() { return this.places.filter(Boolean); }
  get seated() { return this.places.filter(s => s && !s.ghost); }
  get ghosts() { return this.places.filter(s => s?.ghost); }
  find(device) { return this.places.findIndex(s => s && !!device && s.device === device); }
  /** Is there still room for this part? `except`: the place that is about to change over. */
  room(part, except = -1) { const l = lane(part); if (part === 'drums' && !this.kit) return false; return this.places.filter((s, i) => s && i !== except && lane(s.part) === l).length < ROOM[l] && (part !== 'bass' || !this.places.some((s, i) => s && i !== except && s.part === 'bass')); }
  /** The same question from somebody who picks a part by hand: whoever was only here last time does not hold it any more. clearFor() then makes the room. */
  open(part, i) { const was = this.places; this.places = was.map((s, k) => s?.ghost && !s.want && k !== i ? null : s); const ok = this.room(part, i); this.places = was; return ok; }
  clearFor(part, i) { for (let k = this.places.length - 1; k >= 0 && !this.room(part, i); k--) { const s = this.places[k]; if (k !== i && s?.ghost && !s.want && lane(s.part) === lane(part) && (this.places.filter((x, j) => x && j !== i && lane(x.part) === lane(part)).length >= ROOM[lane(part)] || s.part === part)) this.places[k] = null; } }
  #ink(part) { const used = new Set(this.seats.map(s => s.color)), l = inksFor(part); return (l.find(c => !used.has(c[0])) || l[0])[0]; }
  #fresh(kind, part, i) { return { kind, device: '', label: '', part, difficulty: this.difficulty, name: this.you && !this.seats.some(s => s.name === this.you) && kind !== 'mic' && !this.seats.length ? this.you : '', color: this.#ink(part), noFail: false, ready: false, ghost: false }; }
  /**
   * Somebody made a sound. Takes their own old place back, else a ghost's of the same kind, else a free one.
   * `at` and `part`: somebody picked this very place and what is played there. Nobody else's old place is taken for it.
   * @returns {{i: number, seat: object, back: boolean}|{full: true, why: string}}
   */
  sit({ kind, device, label = '', at = -1, part: chosen = '' }) {
    if (at >= 0 && this.find(device) < 0 && (!this.places[at] || this.places[at].ghost)) {
      const g = this.places[at], part = chosen || CAN[kind].find(p => this.room(p, at)); if (!part || !CAN[kind].includes(part) || !this.room(part, at)) return { full: true, why: this.why(kind) };
      this.places[at] = null; const seat = this.places[at] = { ...this.#fresh(kind, part, at), device, label, ...(g && (g.want || g.kind === kind) ? keep(g) : {}) }; return { i: at, seat, back: false };
    }
    const old = this.find(device); if (old >= 0) { const s = this.places[old], back = s.ghost; s.ghost = false; if (label) s.label = label; return { i: old, seat: s, back }; }
    const g = this.places.findIndex(s => s?.ghost && s.kind === kind && (!s.label || !label || s.label === label)), any = g >= 0 ? g : this.places.findIndex(s => s?.ghost && s.kind === kind); if (any >= 0) { const s = this.places[any]; Object.assign(s, { device, ghost: false, want: false }, label ? { label } : {}); return { i: any, seat: s, back: true }; }
    const part = CAN[kind].find(p => this.room(p) && (p !== 'guitar' || !this.seats.some(s => s.part === 'guitar'))) || CAN[kind].find(p => this.room(p)); let i = this.places.indexOf(null);
    if (!part) return { full: true, why: this.why(kind) };
    if (i < 0) { i = this.places.findIndex(s => s.ghost); if (i < 0) return { full: true, why: 'Four is a band. Five is a crowd.' }; this.places[i] = null; }
    const seat = this.places[i] = { ...this.#fresh(kind, part, i), device, label }; return { i, seat, back: false };
  }
  why(kind) { return kind === 'mic' ? 'Three singers is a choir. That is the limit.' : kind === 'drums' ? 'There is one kit, and somebody is on it.' : this.kit ? 'Two necks are on stage already. Sing, or take the drums.' : 'Two necks are on stage already. Sing instead.'; }
  /** Keep a place for a part whose instrument is not here yet. It is taken by whoever makes a sound with one. */
  want(i, kind, part) { const g = this.places[i]; if (!this.room(part, i) || (g && !g.ghost)) return null; this.places[i] = null; return this.places[i] = { ...this.#fresh(kind, part, i), ...(g && (g.want || g.kind === kind) ? keep(g) : {}), ghost: true, want: true }; }
  leave(i) { const s = this.places[i]; this.places[i] = null; return s; }
  /** Sit down everybody from last time whose instrument is here. */
  recall(present = () => true) { const back = []; this.places.forEach((s, i) => { if (s?.ghost && present(s)) { s.ghost = false; back.push(i); } }); return back; }
  dropGhosts() { this.places = this.places.map(s => s?.ghost ? null : s); }
  parts(i) { const s = this.places[i]; return s ? CAN[s.kind].filter(p => this.room(p, i)) : []; }
  /** Change one thing about a place. Returns false when there was nothing to change to. */
  turn(i, key, d = 1) {
    const s = this.places[i]; if (!s) return false; const was = s[key];
    if (key === 'part') { const l = this.parts(i); if (l.length < 2) return false; s.part = cyc(l, s.part, d); } else if (key === 'difficulty') s.difficulty = cyc(DIFFICULTIES, s.difficulty, d); else if (key === 'noFail') s.noFail = !s.noFail;
    else if (key === 'color') { const used = new Set(this.places.filter((x, k) => x && k !== i).map(x => x.color)); s.color = cyc(inksFor(s.part).map(c => c[0]).filter(c => !used.has(c)), s.color, d); } else if (key === 'name') { const used = new Set(this.places.filter((x, k) => x && k !== i).map(x => x.name).filter(Boolean)); s.name = cyc(this.pool().filter(n => !used.has(n)), s.name, d); }
    if (s[key] === was) return false; s.ready = false; return true;
  }
  /** Names to strum through: nobody in particular, you, everybody who ever played here, then some ideas. */
  pool() { return [...new Set(['', this.you, ...this.names, ...this.seats.map(s => s.name), ...SUGGEST])].filter((n, i) => n || !i); }
  rename(i, name) { const s = this.places[i]; if (!s) return ''; s.name = String(name || '').trim().slice(0, 14); if (s.name) this.names = [s.name, ...this.names.filter(n => n !== s.name)].slice(0, 12); return s.name; }
  /** What everybody else calls them: their name, or what they play. */
  title(i) { const s = this.places[i]; if (!s) return ''; if (s.name) return s.name; const same = this.places.filter((x, k) => x && !x.name && x.part === s.part && k <= i).length, n = this.places.filter(x => x && !x.name && x.part === s.part).length; return PART_NAME[s.part] + (n > 1 && same > 1 ? ` ${same}` : ''); }
  /** 'empty' | 'waiting' (somebody is not ready) | 'go' */
  get state() { const l = this.seated; return !l.length ? 'empty' : l.every(s => s.ready) ? 'go' : 'waiting'; }
  /**
   * Everything the game needs to know, one entry per person, in the order of the places. `seat` is the index the rest of the game uses.
   * `id` and `frets` come from the room (src/modes/room.js), when there is one.
   * `input` = which of the InputManager's players a neck is (0 or 1), -1 for camera and microphones.
   */
  players() {
    let neck = 0; return this.places.map((s, i) => s && !s.ghost ? { seat: 0, place: i, part: s.part, track: s.part, kind: s.kind, device: s.device, label: s.label, input: s.kind === 'strings' || s.kind === 'keys' ? neck++ : -1, difficulty: s.difficulty, name: this.title(i), color: s.color, hex: inkHex(s.color), noFail: !!s.noFail, ...(s.id ? { id: s.id } : {}), ...(s.frets ? { frets: s.frets } : {}), ...(s.char ? { char: s.char } : {}) } : null).filter(Boolean).map((p, k) => ({ ...p, seat: k }));
  }
  /** Parts the band wants that the song does not have. `has` = {guitar: bool, …}, null while unknown. */
  missing(has) { return has ? [...new Set(this.seated.map(s => s.part))].filter(p => has[p] === false) : []; }
  save() { return this.places.map(s => s ? clean(s) : null); }
}
/** What stays with a place when its instrument changes. */
const keep = (s) => ({ difficulty: s.difficulty, name: s.name || '', noFail: !!s.noFail, ...(s.frets ? { frets: s.frets } : {}), ...(s.char ? { char: s.char, who: s.who } : {}) });
const clean = (s) => ({ kind: s.kind, device: s.device || '', label: s.label || '', part: s.part, difficulty: DIFFICULTIES.includes(s.difficulty) ? s.difficulty : 'medium', name: String(s.name || '').slice(0, 14), color: inksFor(s.part).some(c => c[0] === s.color) ? s.color : '', noFail: !!s.noFail });
export { PARTS, DIFFICULTIES };
