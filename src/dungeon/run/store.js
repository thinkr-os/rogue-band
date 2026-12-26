import { SaveStore } from '../../modes/storage.js';
import { num, int, str, bool, oneOf, obj, list, strings, map, json, maybe, need, clean } from '../../modes/shape.js';
import { DIFFICULTIES } from '../../core/types.js';

/**
 * Everything a Heist keeps between songs and between runs. It lives in its own crash-safe double slot next to the profile (same SaveStore,
 * same checksums, same IndexedDB mirror) and is keyed by the profile's id: resetting or importing a profile brings the matching Heist file with it.
 * Any JSON goes in, a complete and valid save comes out; a damaged field costs only that field.
 */
export const VERSION = 1;
/** MIGRATIONS[n] turns a version n save into version n + 1. */
export const MIGRATIONS = { 0: (s) => ({ ...s, v: 1 }) };
export const MAX_GRUDGES = 3;

const at = num(0, 0), stat = int(0), difficulty = oneOf(DIFFICULTIES, 'medium'), id = need(str('', 80));
const PART = json(null);
const GRUDGE = obj({ id, kind: oneOf(['hero', 'elite', 'thug'], 'thug'), who: id, name: str('Somebody', 80), she: bool(), level: int(1, 1, 3), traits: strings(4), part: PART, line: str('', 300), act: int(1, 1, 3), born: at, dodged: stat, kills: int(1, 1), song: str('', 200) });
const GHOST = obj({ id, name: str('Your Ghost', 80), classId: str('', 40), variant: str('', 40), heat: int(0, 0, 20), act: int(1, 1), difficulty, runes: list(maybe(str('', 40)), 5), gear: json(null), curve: list(num(.8, 0, 1), 32), percent: num(80, 0, 100), at, cause: str('', 200) });
const ROW = obj({ score: need(stat), heat: int(0, 0, 20), won: bool(), act: int(1, 1), encores: stat, songs: stat, at, difficulty, seed: str('', 60), classId: str('', 40), className: str('', 60), length: oneOf(['full', 'quick']), cause: str('', 200), day: str('', 10) });
const CLASS = obj({ runs: stat, wins: stat, bosses: stat, heat: int(-1, -1, 20), best: stat });

const SAVE = obj({
  v: int(VERSION, 1), profile: str('', 60), updated: at,
  runs: obj({ main: json(null), daily: json(null) }),
  heat: int(0, 0, 20), beaten: map(at), stats: map(num(0)), classes: map(CLASS),
  open: strings(400), seen: strings(800), fresh: strings(200), deeds: map(at), events: strings(80),
  grudges: list(GRUDGE, MAX_GRUDGES), ghost: maybe(GHOST),
  boards: obj({ main: list(ROW, 10), encore: list(ROW, 10), daily: list(ROW, 60) }),
  daily: maybe(obj({ day: need(str('', 10)), done: bool(), score: stat, won: bool(), text: str('', 200) })), dailyStreak: stat, lastDaily: str('', 10),
  last: maybe(obj({ classId: str('', 40), variant: str('', 40), heat: int(0, 0, 20), length: oneOf(['full', 'quick']) })),
});

/** @returns {{save:object, repairs:number, newer:boolean}} */
export function loadHeist(raw) {
  let s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}, from = Number.isInteger(s.v) ? s.v : 0; const newer = from > VERSION;
  for (let v = from; v < VERSION; v++) s = MIGRATIONS[v] ? MIGRATIONS[v](s) : { ...s, v: v + 1 };
  const { value, repairs } = clean(SAVE, s); value.v = VERSION; return { save: value, repairs, newer };
}

export class HeistStore {
  /** @param {{profile:object, open?:(key:string)=>SaveStore}} o  `open` lets tests hand in storage of their own */
  constructor({ profile, open = (key) => new SaveStore({ key }) }) { this.profile = profile; this.open = open; this.repairs = 0; this.notice = null; this.#load(); this.ready = this.#recover(); }
  #load() {
    this.id = this.profile.v.id; this.slot = this.open(`gv.heist.${this.id}`); const got = this.slot.read(); this.empty = !got.data; this.damaged = got.damaged; this.rev = got.rev;
    const r = loadHeist(got.data); if (r.newer) { this.slot.stash('newer', got.data); this.notice = 'These Heist files come from a newer version of the game. A copy was kept.'; }
    this.v = r.save; this.v.profile = this.id; this.repairs = r.repairs;
  }
  /** The first slot was empty or damaged: the mirror in IndexedDB may know better. */
  async #recover() {
    if (!this.empty && !this.damaged) return false; const id = this.id, b = await this.slot.readBackup(); if (!b || this.id !== id || (!this.empty && b.rev <= this.rev) || this.touched) return false;
    this.v = loadHeist(b.data).save; this.v.profile = id; this.slot.rev = b.rev; this.notice = 'Your Heist files were recovered from the backup.'; this.save(); return true;
  }
  /** The profile was reset, imported or restored: switch to the file that belongs to it. True when that happened. */
  follow() { if (this.profile.v.id === this.id) return false; this.#load(); this.ready = this.#recover(); return true; }
  save() { this.touched = true; this.v.updated = this.profile.now(); return this.slot.write(this.v); }
  /** For the profile's export file. */
  exportData() { return JSON.parse(JSON.stringify(this.v)); }
  importData(raw) { const r = loadHeist(raw); this.slot.stash('undo', this.v); this.v = r.save; this.v.profile = this.id; this.repairs = r.repairs; this.save(); return { ok: true, repairs: r.repairs }; }
}
