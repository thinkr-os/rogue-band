import { NS } from '../../core/types.js';
import { rng } from '../../core/rng.js';

/** Ways to walk through a dungeon. Each gets the choice { kind: 'door'|'ware'|'deal', options } and the raid, and names an option or -1 for none. */
export const POLICIES = {
  /** Quiet doors, no deals, buys what it can afford. */
  safe(c, raid) { if (c.kind === 'door') return best(c, o => -(o.sign.danger || 2) + (o.sign.type === 'breather' ? 1.5 : 0)); return c.kind === 'ware' ? afford(c, raid) : -1; },
  /** The dangerous door, every deal. */
  greedy(c, raid) { if (c.kind === 'door') return best(c, o => (o.sign.danger || 2) + (o.sign.reward === 'relic' ? 2 : 0)); return c.kind === 'ware' ? afford(c, raid) : 0; },
  /** What a person does: careful when hurt, greedy when not. */
  sensible(c, raid) { const s = raid.state; return (s.cover < s.coverMax * .5 ? POLICIES.safe : POLICIES.greedy)(c, raid); },
  /** Never strums a gem at all. */
  none: () => -1,
  random(c, raid, r) { return r.int(c.kind === 'door' ? 0 : -1, c.options.length - 1); },
};
const best = (c, f) => { let b = 0; c.options.forEach((o, k) => { if (f(o) > f(c.options[b])) b = k; }); return b; };
const afford = (c, raid) => { let b = -1; c.options.forEach((o, k) => { if (o.price <= raid.state.swag && (b < 0 || o.price > c.options[b].price)) b = k; }); return b; };

/**
 * Teaches a Rival (src/game/rival.js) that gems are a question and not three notes, and that the amp has a button. Call once, after making both.
 * choose: a name from POLICIES or a function (choice, raid, r) → option index or -1. Returns the rival.
 */
export function helpRaidBot(rival, raid, { choose = 'sensible', seed = 1, amp = true } = {}) {
  const f = typeof choose === 'function' ? choose : POLICIES[choose] || POLICIES.sensible, plan = rival.plan, think = rival.think, exec = rival.exec, r = rng(`raidbot:${seed}`); let asked = null, answer = -1, ampT = -1;
  rival.exec = (o) => { rival.s.advance(o.t); exec.call(rival, o); };   // whether a late strum still finds its note must not depend on the frame it falls into
  rival.plan = (n, notes, now) => {
    if (n.gem) { const c = n.tag?.choice; if (!c || c.over) return; if (c !== asked) { asked = c; answer = f(c, raid, r) ?? -1; } if (n.tag[c.kind] !== answer || n.state !== NS.PENDING) return; }
    plan.call(rival, n, notes, now);
  };
  rival.think = (t) => { think.call(rival, t); const a = raid.state.amp; if (!amp || !a?.ready || raid.over) { ampT = -1; return; } if (ampT < 0) ampT = t; const f = raid.front(); if (f && (t - ampT > 6 || t - ampT > .6 && (f.elite || f.boss || f.shield > 0 || raid.foes.length > 1))) { rival.send('power', t); ampT = -1; } };
  return rival;
}
