import { num, int, str, bool, oneOf, maybe, need, obj, list, strings, map, json, clean } from './shape.js';
import { DIFFICULTIES } from '../core/types.js';
import { STARTER_LOOK } from './catalog.js';
import { OWN } from './closet.js';

/** Bump when a change cannot be expressed as "a new field with a default", and add the step to MIGRATIONS. */
export const SAVE_VERSION = 2;
/** MIGRATIONS[n] turns a version n save into version n + 1. Version 0 = a bare object without a version. */
export const MIGRATIONS = {
  0: (s) => ({ ...s, version: 1 }),
  1: (s) => ({ ...s, version: 2, look: s.look && typeof s.look === 'object' ? { ...s.look, board: 'rosewood' } : s.look }), // the player asked for a plain wooden neck as the standard; whatever was worn before stays owned
};
export const HISTORY_MAX = 400, TOP = 5;

const difficulty = oneOf(DIFFICULTIES, 'medium'), stat = int(0, 0, 1e12), at = num(0, 0, 1e14);
export const ROW = obj({ score: need(int(0)), stars: num(0, 0, 6), percent: num(0, 0, 100), fc: bool(), streak: int(0), modifiers: strings(12), at, name: maybe(str('', 40)) });
const STATS = {
  songs: stat, clears: stat, fails: stat, seconds: num(0, 0), hits: stat, misses: stat, perfects: stat, overstrums: stat, bestStreak: stat, stars: num(0, 0), fiveStars: stat, fcs: stat,
  villainy: stat, powers: stat, loot: stat, rolls: stat, drops: stat, phrases: stat, whammySeconds: num(0, 0), earned: num(0, 0), spent: num(0, 0), battlesWon: stat, battlesLost: stat, contracts: stat, days: stat, dayStreak: stat, bestDayStreak: stat, lastDay: str('', 10), liveSongs: stat,
};
const STATS_SHAPE = obj({ ...STATS, byDifficulty: map(stat), byMode: map(stat), byHour: map(stat) });
const SONG = obj({ title: str('', 300), artist: str('', 300), plays: stat, clears: stat, fails: stat, first: at, last: at, bestPercent: num(0, 0, 100), bestStars: num(0, 0, 6), missed: stat, goals: strings(200), nearFc: maybe(obj({ difficulty, misses: int(1, 1) })), lastPercent: num(0, 0, 100), lastDifficulty: difficulty });
const HISTORY = obj({ songId: need(str('', 200)), title: str('', 300), artist: str('', 300), difficulty, mode: str('quickplay', 20), score: int(0), stars: num(0, 0, 6), percent: num(0, 0, 100), fc: bool(), failed: bool(), at, cash: num(0) });
const GIG = obj({ stars: num(0, 0, 6), score: int(0), percent: num(0, 0, 100), clears: stat, plays: stat, hustle: bool(), rider: bool(), difficulty, fc: bool(), losses: stat, songId: str('', 200) });
const GOAL = obj({ type: need(str('', 20)), n: num(0, 0) });
const SLOT = obj({ songId: need(str('', 200)), twist: maybe(str('', 40)), hustle: maybe(GOAL), rider: maybe(str('', 40)), note: maybe(str('', 200)), measured: bool() });
const RESULT = obj({ songId: need(str('', 200)), score: int(0), adj: int(0), stars: num(0, 0, 6), percent: num(0, 0, 100), failed: bool(), skipped: bool(), turn: stat, player: int(0, 0, 7), round: stat, handicap: num(0, -2, 2), difficulty });
const QUEUE = obj({ name: str('Tonight\'s set', 60), songs: need(list(str('', 200), 200), x => x.length > 0), i: stat, difficulty, results: list(obj({ songId: need(str('', 200)), score: int(0), stars: num(0, 0, 6), percent: num(0, 0, 100), failed: bool() }), 200), at });
const PARTY = obj({ v: int(1), format: oneOf(['versus', 'setlist', 'relay']), players: need(list(obj({ name: need(str('', 24)), difficulty, handicap: num(0, -2, 2), points: stat, score: int(0), form: list(num(0, 0, 100), 200), wins: stat }), 8), x => x.length > 1), songs: need(list(str('', 200), 200), x => x.length > 0), auto: bool(true), turn: stat, results: list(RESULT, 400), pot: int(0), over: bool(), at });
const DAILY = obj({ day: need(str('', 10)), songId: need(str('', 200)), name: str('The Daily', 60), twist: need(str('', 40)), contracts: strings(4), goals: need(list(GOAL, 3), x => x.length === 3), done: need(list(bool(), 3), x => x.length === 3), best: int(0), venue: need(str('', 40)), difficulty: maybe(difficulty) });
const JOBLIST = obj({ day: need(str('', 10)), list: list(obj({ type: need(str('', 20)), n: int(1, 1), have: num(0, 0), set: strings(50), paid: bool(), since: str('', 10) }), 5) });
const ROOM_SEAT = obj({ id: need(str('', 12)), kind: need(oneOf(['strings', 'keys', 'drums', 'mic'], '')), device: str('', 200), label: str('', 200), part: need(oneOf(['guitar', 'bass', 'drums', 'vocals'], '')), difficulty, name: str('', 14), color: str('', 20), noFail: bool(), frets: int(0, 0, 5), host: bool(), sure: bool(), who: str('', 40), char: str('', 12) });
const WEAR = obj(Object.fromEntries(Object.entries(OWN).map(([k, d]) => [k, str(d, 40)])));
const CHARACTER = obj({ id: need(str('', 12)), name: need(str('', 14)), base: str('vane', 40), wear: map(WEAR), xp: num(0, 0, 1e7), seed: int(0), picks: list(str('', 8), 60), draws: stat, songs: stat, made: at });
const MASTERY = obj({ m: num(0, 0, 1), best: num(0, 0, 100), speed: num(0, 0, 1), passes: stat, trend: list(num(0, 0, 100), 12), at });

const SAVE = obj({
  version: int(SAVE_VERSION, 1), id: str('', 40), created: at, updated: at, name: str('', 40), xp: num(0, 0, 1e9), cash: num(0, 0, 1e9),
  look: obj(Object.fromEntries(Object.entries(STARTER_LOOK).map(([k, d]) => [k, str(d, 60)]))),
  wardrobe: map(WEAR), // what each of the seven has on when the machine plays them: see closet.js
  roster: obj({ n: stat, active: str('', 12), list: list(CHARACTER, 24) }), // the characters people made: see people/roster.js
  owned: strings(), seenItems: strings(), gifts: strings(),
  lastVenue: maybe(str('', 40)), preferredVenue: str('auto', 40),
  stats: STATS_SHAPE, songs: map(SONG), scores: map(map(list(ROW, TOP))), history: list(HISTORY, HISTORY_MAX), favourites: strings(),
  setlists: list(obj({ id: need(str('', 40)), name: str('Setlist', 60), songs: list(str('', 200), 200), created: at })), queue: maybe(QUEUE), party: maybe(PARTY),
  career: obj({ seed: int(0), difficulty: maybe(difficulty), districts: map(obj({ opened: at, taken: at, gigs: list(SLOT, 5), encore: maybe(SLOT), boss: maybe(SLOT), bribed: bool(), swaps: stat, seen: strings(12) })), gigs: map(GIG), finished: at, runs: stat }),
  heist: obj({ favours: stat, upgrades: map(int(0)), packs: strings(), heat: int(0, 0, 10), runs: stat, wins: stat, found: strings(), records: list(obj({ score: int(0), heat: int(0), won: bool(), act: int(1), songs: int(0), who: str('', 40), at, difficulty, seed: str('', 40), perks: strings(80) }), 10), beaten: map(at), events: strings(), bosses: stat, who: str('vane', 40), songs: obj({ only: bool(), ids: strings() }), run: json(null) }),
  practice: map(map(MASTERY)), lastMisses: maybe(obj({ songId: need(str('', 200)), difficulty, at, times: list(num(0, 0), 400) })),
  challenges: obj({ daily: maybe(DAILY), days: map(obj({ done: bool(), best: int(0), goals: int(0), stars: num(0, 0, 6) })), streak: stat, bestStreak: stat, last: str('', 10), jobs: maybe(JOBLIST), jobsDone: stat }),
  achievements: map(at), counters: map(num(0)), artists: map(stat),
  band: json(null), // records per part and per line-up, written by game/band/records.js
  room: obj({ n: stat, names: list(str('', 14), 12), places: list(ROOM_SEAT, 4), form: map(map(list(num(0, 0, 100), 12))) }), // who plays here: see room.js
}, { keep: false });

export function freshSave(now = Date.now(), seed = 1) { const v = SAVE({ version: SAVE_VERSION }); v.created = v.updated = now; v.id = `gv-${now.toString(36)}-${(seed >>> 0).toString(36)}`; v.career.seed = seed >>> 0; v.look = { ...STARTER_LOOK }; return v; }

/**
 * Any JSON in, a complete and valid save out.
 * @returns {{save:object, repairs:number, from:number, newer:boolean}} `newer`: written by a later version than this build knows
 */
export function loadSave(raw, { migrations = MIGRATIONS, version = SAVE_VERSION } = {}) {
  let s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}, from = Number.isInteger(s.version) ? s.version : 0; const newer = from > version;
  for (let v = from; v < version; v++) { const step = migrations[v]; if (step) s = step(s); s = { ...s, version: v + 1 }; }
  const { value, repairs } = clean(SAVE, s); value.version = Math.min(value.version, version); if (!newer) value.version = version;
  return { save: value, repairs, from, newer };
}
/** Is this plausibly one of our saves, and not some other JSON file? */
export const looksLikeSave = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && ['xp', 'cash', 'stats', 'scores', 'career'].filter(k => k in x).length >= 3;
