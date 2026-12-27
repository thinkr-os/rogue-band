import { Emitter } from '../core/events.js';
import { DIFFICULTIES } from '../core/types.js';
import { LineUp, INKS, VOICES, inkHex } from '../ui/band/lineup.js';
import { playable } from '../ui/band/parts.js';
import { PART_NAME } from '../ui/band/words.js';

/**
 * Who is here. One list for the whole game: somebody sits down once, on any menu, and stays through every mode until they leave.
 *
 *   const room = new Room({ profile, settings }); room.attach({ input, busy: () => app.state !== 'menu' });
 *   room.people   → Person[]     room.last → the ones from last time who have not shown up yet     room.alone → nobody but the player
 *
 * Person: { id, name, colour, hex, part, difficulty, frets, noFail, kind, input, device, label, here, host, who }
 *   kind    'strings' (a guitar) | 'keys' (the keyboard) | 'drums' (the camera) | 'mic'
 *   input   the InputManager's player number of their neck once arrange() has dealt them (0 or 1), -1 for camera and microphones
 *   here    false while their instrument is gone. Nobody is thrown out for a flat battery
 *   who     their character in Heists, once they have picked one
 *   char    which of the saved characters they are (people/roster.js), '' for a guest. Nobody is two people, and no two people are the same one
 *   host    the first one who ever sat down: the owner of the profile
 *
 * Who may sit where, colours and names: LineUp of ui/band, which `line` hands to the band page, so there is one list and not two.
 * It never opens a camera or a microphone. sang() and hit() are for whoever did, after somebody chose to sing or drum.
 *
 * Events: join{person, first, back} leave{person} lost{person} found{person} full{why} change
 */
export const FORM = 12;
export class Room extends Emitter {
  #save; #offs = []; #busy = () => false; #n = 0; #asked = false; #left = new Map(); #bench = new Set();
  constructor({ profile = null, settings = null, input = null } = {}) {
    super(); this.profile = profile; this.settings = settings; this.input = input;
    // The first time there is a room, the band that used to be remembered by the band page moves in.
    const v = this.#save = (profile?.v ? profile.v.room ??= empty() : empty()), old = v.places.length ? v.places : (settings?.get?.('bandLineup') || []).filter(Boolean), names = [...new Set([...v.names, ...(settings?.get?.('bandNames') || [])])];
    this.line = new LineUp({ saved: old, names, you: profile?.v?.name || '', difficulty: settings?.get?.('lastDifficulty') }); this.#n = v.n; old.slice(0, 4).forEach((s, i) => { const x = this.line.places[i]; if (x) this.#mark(x, s); }); this.#tidy();
    profile?.on?.('character', e => this.#character(e));
  }
  #mark(seat, s = {}) { seat.id = s.id || `p${++this.#n}`; seat.frets = [3, 4, 5].includes(s.frets) ? s.frets : 0; seat.host = !!s.host || !this.line.seats.some(x => x !== seat && x.host); seat.here = !seat.ghost; seat.sure = !!s.sure; seat.who = s.who || seat.who || ''; seat.char = s.char || seat.char || ''; if (seat.host && !seat.ghost && !seat.char) this.#be(seat, this.cast?.active); return seat; }

  // ---------- as whom
  /** The saved characters, once there are any. */
  get cast() { const r = this.profile?.roster; return r?.list.length ? r : null; }
  #be(seat, c) { if (!c) { seat.char = ''; return; } seat.char = c.id; seat.name = c.name; seat.who = c.base; }
  /** Which characters somebody could still be: everyone nobody else is right now. */
  spare(id = '') { const used = new Set(this.line.seated.filter(s => s.id !== id).map(s => s.char)); return (this.cast?.list || []).filter(c => !used.has(c.id)); }
  /** Somebody retired, was renamed, or the owner of the save is somebody else now. */
  #character({ id, what }) {
    const c = this.cast?.get(id), S = this.line.seats; if (what === 'active') { const me = S.find(s => s.host); if (me && me.char !== id) { const other = S.find(s => s !== me && s.char === id); if (other) this.#be(other, null); this.#be(me, c); } } else for (const s of S) if (s.char === id) { if (what === 'gone') { this.#be(s, null); s.name = ''; } else if (what === 'name') s.name = c.name; else s.who = c.base; }
    this.#changed();
  }
  /** After every change: characters who are gone leave nobody behind, and whoever sits here now is asked before whoever sat here last time. */
  #tidy() { const R = this.cast, used = new Set(); for (const s of [...this.line.seated, ...this.line.ghosts]) { const c = s.char && R?.get(s.char); if (!c || used.has(c.id)) s.char = ''; else { used.add(c.id); s.name = c.name; } } }

  // ---------- who is here
  #view(seat) { const i = this.line.places.indexOf(seat); let input = -1; if (neck(seat)) input = this.#necks().indexOf(seat); return { id: seat.id, name: this.line.title(i), colour: seat.color, hex: inkHex(seat.color), part: seat.part, difficulty: seat.difficulty, frets: seat.frets, noFail: !!seat.noFail, kind: seat.kind, input, device: seat.device, label: seat.label, here: !!seat.here, host: !!seat.host, who: seat.who || '', ...(seat.char ? { char: seat.char } : {}) }; }
  /** Necks in the order the InputManager knows them. The first two places with a guitar or the keyboard; LineUp never seats a third. */
  #necks() { return this.line.seated.filter(neck); }
  get people() { return this.line.seated.map(s => this.#view(s)); }
  get last() { return this.line.ghosts.map(s => this.#view(s)); }
  get size() { return this.line.seated.length; }
  get alone() { return this.size < 2; }
  /** Is there anybody to ask about? True once per visit: the question is "last time", not "every time". */
  get remembers() { return !this.#asked && this.size < 2 && this.line.ghosts.length > 0; }
  #seat(id) { return this.line.seated.find(s => s.id === id) || null; }
  get(id) { const s = this.#seat(id); return s ? this.#view(s) : null; }
  /** Whose device is this? A Person or null. Any key of the keyboard belongs to the one person on it. */
  who(device) { const s = this.line.seated.find(x => x.device === device || (x.kind === 'keys' && isKeys(device))); return s ? this.#view(s) : null; }

  // ---------- coming and going
  /**
   * Somebody made a sound with something. `sure`: they said so themselves (a button "I play on the keyboard"), instead of only touching a key.
   * `at`, `part`: that place and that part, picked by hand on the band page.
   * @returns {{person, back:boolean, first:boolean}|{full:true, why:string}}
   */
  sit({ kind = 'strings', device, label = '', sure = false, at = -1, part = '' }) {
    this.#bench.delete(device); if (at >= 0 && !this.line.seated.some(s => s.device === device)) {
      const first = !this.size, r = this.line.sit({ kind, device, label, at, part }); if (r.full) { this.emit('full', { why: r.why }); return r; } this.#mark(r.seat, { frets: r.seat.frets }); r.seat.sure = true; const person = this.#view(r.seat); this.#changed(); this.emit('join', { person, first, back: false }); return { person, back: false, first };
    }
    const L = this.line, seated = L.seated, mine = seated.find(s => s.device === device); if (mine) { if (sure) mine.sure = true; if (label) mine.label = label; if (!mine.here) this.#here(mine, true); return { person: this.#view(mine), back: false, first: false }; }
    // The same person with something else in their hands: a guitar that came back under another name, or the player who pressed Enter before picking it up.
    const one = seated.length === 1 ? seated[0] : null, swap = seated.find(s => !s.here && s.kind === kind && s.label && s.label === label) || seated.find(s => !s.here && s.kind === kind) || (one && !sure && !one.sure && neck(one) && neck({ kind }) && one.kind !== kind ? one : null);
    if (swap) { const was = swap.here; Object.assign(swap, { device, label, sure }); if (swap.kind !== kind) { swap.kind = kind; if (!L.parts(L.places.indexOf(swap)).includes(swap.part)) swap.part = 'guitar'; } if (!was) this.#here(swap, true); else this.#changed(); return { person: this.#view(swap), back: true, first: false }; }
    const first = !seated.length, r = L.sit({ kind, device, label }); if (r.full) { this.emit('full', { why: r.why }); return r; } if (!r.seat.id) { this.#mark(r.seat); this.#again(r); } r.seat.here = true; r.seat.sure = sure; if (kind === 'mic' && !r.back && this.settings?.get?.('vocalDifficulty')) r.seat.difficulty = this.settings.get('vocalDifficulty');
    const person = this.#view(r.seat); this.#changed(); this.emit('join', { person, first, back: r.back }); return { person, back: r.back, first };
  }
  /** Whoever left earlier this evening and takes up the same thing again is the same person: name, level, character, and their place in a Heist. */
  #again(r) {
    const s = r.seat, k = s.kind + ':' + s.device, old = this.#left.get(k), i = this.line.places.indexOf(s); if (!old || this.line.seats.some(x => x.id === old.id)) return; this.#left.delete(k); r.back = true;
    s.id = old.id; s.difficulty = old.difficulty; s.frets = old.frets; s.noFail = old.noFail; s.who = old.who; s.char = this.spare(s.id).some(c => c.id === old.char) ? old.char : ''; if (this.line.parts(i).includes(old.part)) s.part = old.part; if (!this.line.seats.some(x => x !== s && x.color === old.color) && (old.part === s.part)) s.color = old.color; if (old.name) this.line.rename(i, old.name);
  }
  leave(id) { const L = this.line, i = L.places.findIndex(s => s && s.id === id); if (i < 0) return null; const s = L.places[i], person = this.#view(s); this.#left.set(s.kind + ':' + s.device, { ...s }); L.leave(i); if (s.host) { const next = L.seated[0]; if (next) { next.host = true; this.#lead(next); } } this.#changed(); this.emit('leave', { person }); return person; }
  /** This guitar steers and does not play: its strums on a menu no longer seat anybody, until it sits down on the band page. Forgotten once nobody is left. */
  bench(device) { if (device) this.#bench.add(device); }
  /**
   * One press for regulars: everybody from last time sits down again. Singers and drummers come back too, but not awake: `wants` says what has to be switched on
   * for them, and that press is the player's own.
   * @returns {{back: Person[], gone: Person[], wants: ('camera'|'mic')[]}}
   */
  recall() {
    this.#asked = true; const L = this.line, free = this.#guitars().filter(d => !L.seated.some(s => s.device === d.key)), back = []; for (const s of L.ghosts) {
      if (s.kind === 'strings') { const d = free.find(x => x.key === s.device) || free[0]; if (!d) continue; free.splice(free.indexOf(d), 1); s.device = d.key; s.here = true; } else s.here = s.kind === 'keys'; s.ghost = false; back.push(s);
    }
    const gone = this.last; if (back.length) { this.#changed(); for (const s of back) this.emit('join', { person: this.#view(s), first: false, back: true }); } return { back: back.map(s => this.#view(s)), gone, wants: [...(back.some(s => s.kind === 'drums' && !s.here) ? ['camera'] : []), ...(back.some(s => s.kind === 'mic' && !s.here) ? ['mic'] : [])] };
  }
  /** "Not today." They stay remembered until somebody else takes the place. */
  notToday() { this.#asked = true; this.emit('change'); }
  forget() { this.#asked = true; this.#left.clear(); this.line.dropGhosts(); this.#changed(); }

  /** The first person plays as the character the menus and everything for one person go by. */
  #lead(s) { const R = this.cast; if (!R) return; if (s.char) R.play(s.char); }
  /** This one was the owner all along: they only changed instruments. */
  crown(id) { for (const x of this.line.seats) { x.host = x.id === id; if (x.host) this.#lead(x); } }
  /** Change something about somebody: name, colour, part, difficulty, frets, noFail, who, char ('' for a guest). Returns the Person as they are now, or null when it cannot be. */
  change(id, patch) {
    const s = this.#seat(id), L = this.line; if (!s) return null; const i = L.places.indexOf(s); let ok = true;
    if (patch.part && patch.part !== s.part) { if (L.parts(i).includes(patch.part)) s.part = patch.part; else ok = false; } if (patch.difficulty) { if (DIFFICULTIES.includes(patch.difficulty)) s.difficulty = patch.difficulty; else ok = false; }
    if ('frets' in patch) s.frets = [3, 4, 5].includes(patch.frets) ? patch.frets : 0; if ('noFail' in patch) s.noFail = !!patch.noFail; if ('name' in patch) L.rename(i, patch.name); if ('who' in patch) s.who = String(patch.who || '');
    if ('char' in patch) { const c = this.spare(id).find(x => x.id === patch.char); if (c) { this.#be(s, c); if (s.host) this.cast.play(c.id); } else if (patch.char) ok = false; else if (s.char) { this.#be(s, null); s.name = ''; } }
    if (patch.colour) { const l = (s.part === 'vocals' ? VOICES : INKS).map(c => c[0]); if (l.includes(patch.colour) && !L.seats.some(x => x !== s && x.color === patch.colour)) s.color = patch.colour; else ok = false; }
    this.#changed(); return ok ? this.#view(s) : null;
  }

  // ---------- devices
  /** `busy()`: true while a song is on. Nobody sits down in the middle of one by accident; the Band has its own door for that. */
  attach({ input = this.input, busy } = {}) {
    this.detach(); this.input = input; if (busy) this.#busy = busy; if (!input?.on) return this; this.#offs.push(input.on('input', e => { if (e.type === 'strum' || (e.type === 'nav' && isKeys(e.device) && e.dir === 'confirm')) this.heard(e); }), input.on('device', e => this.device(e))); return this;
  }
  detach() { for (const f of this.#offs.splice(0)) f?.(); }
  #guitars() { return (this.input?.devices || []).filter(d => d.connected && !d.shadowOf && !isKeys(d.key) && d.transport !== 'keyboard'); }
  /**
   * A strum or Enter on a menu. The keyboard is there for everybody to steer with, so touching it only seats the very first person; whoever wants to play on it
   * beside a guitar says so (sit({sure: true})). The second identity of a dongle is nobody.
   */
  heard(e) {
    if (this.#busy() || !e.device) return null; if (isKeys(e.device)) return this.size ? null : this.sit({ kind: 'keys', device: e.device }); const d = this.input?.devices?.find(x => x.key === e.device); if (d?.shadowOf) return null; if (!this.size) this.#bench.clear(); if (this.#bench.has(e.device)) return null; if (this.who(e.device)?.here) return null; return this.sit({ kind: 'strings', device: e.device, label: d?.name || '' });
  }
  device({ type, device: d }) {
    const s = this.line.seated.find(x => x.device === d.key); if (!s) return; if (type === 'lost') { if (s.here) this.#here(s, false); } else if (type !== 'mapped' && !s.here) this.#here(s, true);
  }
  /** A camera or microphone came or went. Called by whoever holds it. */
  awake(device, on = true) { const s = this.line.seated.find(x => x.device === device); if (s && s.here !== on) this.#here(s, on); return s ? this.#view(s) : null; }
  /** The drum camera saw a hit. */
  hit({ device = 'camera', label = '' } = {}) { if (this.#busy()) return null; const p = this.who(device); return p?.here ? null : this.sit({ kind: 'drums', device, label }); }
  /** Somebody held a note into this microphone. */
  sang({ device, label = '' }) { if (this.#busy() || !device) return null; const p = this.who(device); return p?.here ? null : this.sit({ kind: 'mic', device, label }); }
  #here(s, on) { s.here = on; const person = this.#view(s); this.#changed(); this.emit(on ? 'found' : 'lost', { person }); }

  /**
   * Hand every neck its player number before a song, only for the people in it (`ids`). One neck needs nothing: then every device belongs to player 0, as ever.
   * A champion or soloist with a second guitar in the room still gets the stage alone: the other neck is dealt to a number nobody listens to.
   */
  arrange(ids = this.line.seated.map(s => s.id)) {
    const I = this.input, all = this.#necks(), play = all.filter(s => ids.includes(s.id)), out = new Map(); play.forEach((s, i) => out.set(s.id, i)); if (!I) return out;
    I.setPlayerCount?.(all.length > 1 ? 2 : 1); if (all.length > 1) { play.forEach((s, i) => I.assign?.(s.device, i)); all.filter(s => !play.includes(s)).forEach((s, i) => I.assign?.(s.device, play.length + i)); } return out;
  }

  /**
   * A PlayRequest for whoever is here, for every mode that starts a song. One person gets the very object back that came in, and nothing else happens.
   * `ask` (whose turn is it?) and `out[].offer` (parts to play instead) are questions to answer first: call again with `turn`, or `parts: {id: part}`.
   * @param {object} rq today's request  @param {object} meta the song's entry in the library  @param {{mode?, parts?, how?, rival?, turn?, only?}} [o] see castFor
   * @returns {{request:object|null, say:string, ask:object|null, out:object[], unsure:object[], how?:string, choices?:string[]}} request null: nobody can play it (`say` says why), or `ask` comes first
   */
  request(rq, meta, o = {}) { const c = castFor({ people: this.people, mode: o.mode || rq.mode, has: partsIn(meta), ...o }), { players, mode, ...rest } = c; return { ...rest, request: c.ask || !mode ? null : !players ? rq : { ...rq, mode, players, ...(mode === 'band' ? { fill: rq.fill || 'original' } : {}) } }; }
  /** Right before app.play(): the necks in order, and every player's number in the request. */
  ready(rq) { if (rq.players?.some(p => p.id)) { const n = this.arrange(rq.players.map(p => p.id)); for (const p of rq.players) p.input = n.get(p.id) ?? -1; } else if (this.input?.playerCount > 1) this.arrange(); return rq; }

  // ---------- remembering
  #changed() { this.#tidy(); this.#store(); this.emit('change'); }
  /** The band page edits `line` directly: call this afterwards. Whoever sat down there gets an id here. */
  sync() { for (const s of this.line.seats) if (!s.id) this.#mark(s, { sure: s.kind === 'keys' }); this.#changed(); }
  #store() {
    const v = this.#save, L = this.line; v.n = this.#n; v.names = L.names.slice(0, 12); v.places = L.seats.map(s => ({ id: s.id, kind: s.kind, device: s.device || '', label: s.label || '', part: s.part, difficulty: s.difficulty, name: s.name || '', color: s.color, noFail: !!s.noFail, frets: s.frets || 0, host: !!s.host, sure: !!s.sure, who: s.who || '', ...(s.char ? { char: s.char } : {}) }));
    const ids = new Set(v.places.map(p => p.id)); for (const id of Object.keys(v.form)) if (!ids.has(id) && Object.keys(v.form).length > 16) delete v.form[id]; this.profile?.touch?.();
  }
}
const empty = () => ({ n: 0, names: [], places: [], form: {} }), neck = (s) => s.kind === 'strings' || s.kind === 'keys', isKeys = (d) => !!d && String(d).startsWith('keyboard');

// ---------- how well somebody plays, so that everybody is asked for what is fair for them
/** Remember a hit rate for this person on this part and level. */
export function learn(save, id, part, difficulty, percent) { if (!save || !id || !Number.isFinite(percent)) return; const f = (save.form[id] ??= {}), k = `${part}:${difficulty}`; (f[k] ??= []).unshift(+percent.toFixed(1)); f[k].length = Math.min(FORM, f[k].length); }
/** The last few hit rates in the shape of the profile's history. */
export const formOf = (save, id, part, difficulty) => (save?.form?.[id]?.[`${part}:${difficulty}`] || []).filter(p => p > 0).map(percent => ({ difficulty, percent, failed: false }));

// ---------- room + mode + song → who plays what
const list = (l, and = 'and') => l.length < 2 ? l[0] || '' : `${l.slice(0, -1).join(', ')} ${and} ${l.at(-1)}`;
const NO = { guitar: 'no guitar part', bass: 'no bassline', drums: 'no drum part', vocals: 'nobody singing' }, UNSURE = { guitar: 'its guitar part', bass: 'a bassline', drums: 'its drums', vocals: 'a voice' };
const INSTEAD = { strings: ['guitar', 'bass'], keys: ['guitar', 'bass', 'drums'], drums: [], mic: [] };
/** @param {number} input the number of their neck in this song */
const spec = (p, seat, input, x = {}) => ({ seat, id: p.id, part: p.part, track: p.part, kind: p.kind, device: p.device, label: p.label, input, difficulty: p.difficulty, name: p.name, color: p.colour, hex: p.hex, noFail: !!p.noFail, ...(p.frets ? { frets: p.frets } : {}), ...(p.char ? { char: p.char } : {}), ...x });

/**
 * The table in docs/CREW.md as one pure function. People in, `players` of a PlayRequest out, and in plain words who sits this one out and why.
 *
 * @param {object} o
 * @param {Person[]} o.people   the room's list
 * @param {string} o.mode       'quickplay' | 'career' | 'heist' | 'battle' | 'sing' | 'training'
 * @param {object} [o.has]      {guitar, bass, drums, vocals}: true, false, or null while nobody knows. See partsIn()
 * @param {object} [o.parts]    {personId: part} what somebody agreed to play instead, for this song only
 * @param {string[]} [o.only]   ids: the people this stop is for. The rest watch
 * @param {string} [o.how]      battle: 'each other' | 'teams' | 'rivals'. sing: 'harmony' | 'duel'
 * @param {object} [o.rival]    the AI opponent of a battle with everybody on one side
 * @param {string} [o.turn]     training: whose turn it is
 * @returns {{mode:string|null, players:object[]|null, out:{id,name,part,why,offer:string[]}[], unsure:{id,name,part,text}[], say:string, ask:null|{text,people:string[]}, how?:string, choices?:string[]}}
 *   mode null: there is nobody to play it. players null: one person, exactly today's request. `offer`: parts they could take instead. `say`: '' or one or two sentences
 */
export function castFor({ people, mode, has = {}, parts = {}, only = null, how, rival = null, turn = null }) {
  const all = people.map(p => parts[p.id] && [p.part, ...INSTEAD[p.kind]].includes(parts[p.id]) ? { ...p, part: parts[p.id] } : p), out = [], unsure = [], res = (x) => ({ mode, players: null, out, unsure, say: '', ask: null, ...x });
  if (all.length < 2 && !only) return res({});
  if (mode === 'training') { const who = all.find(p => p.id === turn && p.here && p.kind !== 'mic'), can = all.filter(p => p.here && p.kind !== 'mic'); if (!can.length) return res({ mode: null, say: 'The coach teaches guitar, bass and drums. Nobody here is holding one.' }); if (!who && can.length > 1) return res({ ask: { text: 'One at a time. Whose turn is it?', people: can.map(p => p.id) } }); const p = who || can[0], on = p.input >= 0 ? p.input : -1; return res({ players: [spec(p, 0, on)], say: `${p.name} is on. ${list(all.filter(x => x.id !== p.id).map(x => x.name))} can heckle.` }); }
  let play = [];
  for (const p of all) {
    if (only && !only.includes(p.id)) continue; if (!p.here) { out.push({ id: p.id, name: p.name, part: p.part, why: gone(p), offer: [] }); continue; }
    if (mode === 'sing' && p.part !== 'vocals') { out.push({ id: p.id, name: p.name, part: p.part, why: `${p.name} has no microphone.`, offer: [] }); continue; }
    if (has[p.part] === false) { const used = new Set(all.filter(x => x.id !== p.id).map(x => x.part)), offer = INSTEAD[p.kind].filter(x => x !== p.part && has[x] !== false && (x === 'guitar' || !used.has(x))); out.push({ id: p.id, name: p.name, part: p.part, why: `This song has ${NO[p.part]}, so ${p.name} sits it out${offer.length ? ` or plays ${list(offer, 'or')}` : ''}.`, offer }); continue; }
    if (has[p.part] === null) unsure.push({ id: p.id, name: p.name, part: p.part, text: `Nobody has looked for ${UNSURE[p.part]} in this song yet.` }); play.push(p);
  }
  let n = 0; const seat = (l, x = () => ({})) => l.map((p, i) => spec(p, i, neck(p) ? n++ : -1, x(p, i))), say = [...out.map(o => o.why), ...unsure.map(u => u.text)].join(' '); if (!play.length) return res({ mode: null, say: say || 'Nobody here can play this one.' });
  if (mode === 'battle') {
    const N = play.length; if (N === 1) return res({ mode: 'battle', players: seat(play), how: 'rivals', say }); const choices = N === 2 ? ['each other', 'rivals'] : N === 3 ? ['teams', 'rivals'] : ['teams'], h = choices.includes(how) ? how : choices[0], twins = N === 2 && play.every(p => neck(p) && p.part !== 'drums');
    if (h === 'rivals') { const k = 4 - N, foes = Array.from({ length: Math.min(k, N) }, (_, i) => ({ part: play[i].part, track: play[i].part, difficulty: play[i].difficulty, name: i ? 'Hired help' : rival?.name || 'The other lot', team: 1, input: -1, ai: { skill: rival?.skill ?? .6, personality: rival?.personality || 'steady' } })); return res({ mode: 'teams', how: h, choices, players: [...seat(play, () => ({ team: 0 })), ...foes.map((f, i) => ({ ...f, seat: N + i }))], say }); }
    if (h === 'each other' && twins) return res({ mode: 'battle', how: h, choices, players: seat(play), say }); if (h === 'each other') return res({ mode: 'teams', how: h, choices, players: seat(play, (p, i) => ({ team: i })), say });
    const T = sides(play); return res({ mode: 'teams', how: h, choices, players: seat(play, p => ({ team: T.get(p.id) })), say: [say, N === 3 ? 'Two against one. A team pulls as hard as its average, so that is fair.' : ''].filter(Boolean).join(' ') });
  }
  if (mode === 'sing') { if (play.length === 1) return res({ mode: 'karaoke', players: seat(play, () => ({ voice: 'any' })), say }); const duel = how === 'duel' && play.length === 2; return res({ mode: duel ? 'singoff' : 'band', how: duel ? 'duel' : 'harmony', choices: play.length === 2 ? ['harmony', 'duel'] : ['harmony'], players: seat(play, (p, i) => ({ voice: duel ? 'any' : i })), say }); }
  return res({ mode: 'band', players: seat(play), say });
}
const gone = (p) => p.kind === 'mic' ? `${p.name}'s microphone is off.` : p.kind === 'drums' ? `The camera is off, so nobody can see ${p.name} drumming.` : `${p.name}'s guitar is asleep.`;
/** Two sides of about the same strength: best with worst. */
function sides(play) { const w = (p) => DIFFICULTIES.indexOf(p.difficulty), l = [...play].sort((a, b) => w(b) - w(a)), T = new Map(); l.forEach((p, i) => T.set(p.id, l.length === 3 ? (i ? 1 : 0) : i === 0 || i === 3 ? 0 : 1)); return T; }
/** What a song can offer, from the short form in the library: true, false, or null (nobody has looked). */
export const partsIn = (meta) => playable(meta);
export { PART_NAME };
