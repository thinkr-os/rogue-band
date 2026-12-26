import { BASE } from './contract.js';
/** Small helpers every item uses. They read foes and contexts defensively, so an item never crashes on a field the Raid leaves out. */

/** Damage numbers in the item data are written for a plain note of 10. */
export const dmg = (n) => Math.round(n * BASE.note / 10);
export const st = (foe, id) => +(foe?.status?.[id]) || 0;
export const frozen = (foe) => st(foe, 'frozen') > 0;
export const living = (foe) => !!foe && foe.hp > 0 && !foe.gone && !foe.untouchable;
export const foes = (api) => (api.foes || []).filter(living);
export const others = (api, foe) => foes(api).filter(f => f !== foe);
export const big = (foe) => !!(foe?.boss || foe?.elite);
export const share = (foe) => foe ? foe.hp / Math.max(1, foe.max) : 1;
export const weakest = (list) => list.reduce((a, b) => !a || b.hp < a.hp ? b : a, null);
/** Who an effect lands on: the foe that was just hit, or whoever is in front now. */
export const aim = (api, ctx) => living(ctx?.foe) ? ctx.foe : living(api.target) ? api.target : foes(api)[0] || null;
export const isNote = (ctx) => ctx.source === 'note' || (ctx.source === undefined && !!ctx.note);
export const perfect = (ctx) => ctx.acc === 'perfect';
export const count = (ctx) => ctx.count || bits(ctx.lanes) || 1;
export const bits = (m) => { let c = 0; for (m |= 0; m; m &= m - 1) c++; return c; };
export const has = (ctx, lane) => ((ctx.lanes || 0) >> lane & 1) === 1;
export const combo = (api) => +api.state?.combo || 0;
export const cover = (api) => +(api.state?.cover ?? 100);
export const coverMax = (api) => +(api.state?.coverMax ?? 100);
export const swag = (api) => +api.state?.swag || 0;
export const alarm = (api) => +api.state?.alarm || 0;
export const perBar = (api) => api.beatsPerBar || api.build?.wiring?.perBar || 4;
/** Fractional position inside the bar and distance of a time to its nearest beat, in beats. */
export const offBeat = (beat) => Math.abs(beat - Math.round(beat));

/** True at most once every `beats` beats per key. */
export function every(self, key, api, beats) { const k = 'cd_' + key, now = api.beat; if (self[k] !== undefined && now - self[k] < beats - 1e-6) return false; self[k] = now; return true; }
/** Counts up and is true on every n-th call. */
export function nth(self, key, n) { const k = 'n_' + key; self[k] = (self[k] || 0) + 1; if (self[k] < n) return false; self[k] = 0; return true; }

/** What a pile of Burn will still do if nobody touches it. */
export function burnLeft(n) { let s = 0; for (; n > 0; n -= Math.ceil(n * .2)) s += n; return s * dmg(4); }

/** Cover lost to somebody, not a price you agreed to. */
export const attacked = (ctx) => !!ctx.foe && ctx.amount > 0;
/** A price in Cover: never blocked by Guard, never fatal. `why` is the name in the log. Returns what was paid. */
export function pay(api, n, floor = 1, why = 'price') {
  const was = cover(api), p = Math.min(n, Math.max(0, was - floor)); if (p <= 0) return 0;
  if (api.hurt) api.hurt(p, why); else api.heal(-p); return p;
}

/**
 * Damage that is itself a copy of a hit (jumps, echoes, splashes). Whatever made the hit bigger is already in it, so the general
 * bonuses below leave these alone. That single rule is what keeps multipliers from squaring each other.
 */
export const COPIES = new Set(['volt', 'echo', 'humbucker', 'splitter', 'ghost_coil', 'loop', 'mosh', 'drop_d', 'pass_it_on', 'small_print', 'execute', 'rushed_job', 'ice_pick']);
/** All damage you do, whatever it comes from. */
export const boost = (ctx, k) => COPIES.has(ctx.source) ? undefined : ctx.n * k;
/** Only the notes you play. */
export const noteBoost = (ctx, k) => isNote(ctx) ? ctx.n * k : undefined;

/** A whammy slam: up from rest to the stop, fast, with no note held. */
export function slammed(self, api, ctx) {
  if (ctx.slam !== undefined) return !!ctx.slam;
  const v = ctx.value || 0, was = self.wv || 0; self.wv = v; if (v <= .3) { self.up = false; return false; } if (was <= .3) self.upT = api.t;
  if (v < .85 || self.up) return false; self.up = true; return api.t - self.upT <= .2 && !api.build?.wiring?.holding;
}
export const pct = (x) => `${Math.round(x * 100)}%`;
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
