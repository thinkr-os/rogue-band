import { hash } from '../../core/rng.js';
import { TRAITS } from '../raid/foes.js';
import { PART } from '../armoury/parts.js';
/**
 * Traits a foe can bring on top of what it is, written as 'bouncer+quick'. The Raid defines most of them (raid/foes.js); these few belong to the
 * run: three that attack your build instead of your Cover, and one per slot for whoever is wearing a part it took from you.
 */
const mine = (ctx, self) => !!self.foe && ctx.foe === self.foe, up = (self) => !self.foe?.gone && self.foe?.hp > 0;
const RUN_TRAITS = [
  { id: 'jammer', name: 'Jammer', text: 'While it stands, your amp charges half as fast.', hooks: { modCharge: (api, ctx, self) => up(self) && ctx.n > 0 ? ctx.n / 2 : undefined } },
  { id: 'gloomy', name: 'Rain Cloud', text: 'While it stands, everything that heals you heals half as much.', hooks: { modHeal: (api, ctx, self) => up(self) && ctx.n > 0 ? ctx.n / 2 : undefined } },
  { id: 'patient', name: 'Grows On You', text: 'Hits 3% harder for every bar it has been standing, up to 36%.', hooks: { bar(api, ctx, self) { self.age = (self.age || 0) + 1; }, modThreat: (api, ctx, self) => mine(ctx, self) ? ctx.n * (1 + Math.min(.36, .03 * (self.age || 0))) : undefined } },
];
/** The mark a rune leaves, so that wearing the rune also shrugs that off. */
const MARK = { ember: 'burn', frost: 'frost', rot: 'rot' };
const worn = (id, text, x) => ({ id: `worn_${id}`, name: 'Wears your part', text, worn: true, ...x });
const ELEMENTS = { ember: 'Ember', volt: 'Volt', frost: 'Frost', rot: 'Rot', blood: 'Blood', gold: 'Gold', echo: 'Echo', void: 'Void' };
const WORN = [
  ...Object.entries(ELEMENTS).map(([el, name]) => worn(el, `Wears your ${name}: it takes 70% less damage from ${name}${MARK[el] ? ', and only half the marks' : ''}, and hits 10% harder.`, { power: 1.1, defend: (raid, foe, n, h) => h.element === el ? n * .3 : n, ...(MARK[el] ? { hooks: { modStatus: (api, ctx, self) => mine(ctx, self) && ctx.id === MARK[el] && ctx.n > 0 ? Math.ceil(ctx.n / 2) : undefined } } : {}) })),
  worn('pickup', 'Plays through your pickup: hits 15% harder.', { power: 1.15 }),
  worn('strap', 'Wears your strap: takes 15% less damage.', { defend: (raid, foe, n) => n * .85 }),
  worn('amp', 'Carries your amp: the Alarm jumps by half a level when it walks in.', { hooks: { foeSpawn(api, ctx, self) { if (mine(ctx, self) && !ctx.followed && !self.said) { self.said = true; api.alarm(.5); } } } }),
  worn('whammy', 'Has your whammy bar: bends back 2% of its health every bar.', { hooks: { bar(api, ctx, self) { const f = self.foe; if (up(self)) f.hp = Math.min(f.max, f.hp + f.max * .02); } } }),
  worn('strum', 'Has your strum bar: hits a quarter harder until you parry it once.', { hooks: { modThreat: (api, ctx, self) => mine(ctx, self) && !self.done ? ctx.n * 1.25 : undefined, parry(api, ctx, self) { if (mine(ctx, self)) self.done = true; } } }),
];
for (const t of [...RUN_TRAITS, ...WORN]) TRAITS[t.id] ??= t;

/** What Heat and grudges deal from. Every one of them can be read, and answered, while playing. */
export const DEALT = ['armoured', 'quick', 'brutal', 'greedy', 'stubborn', 'shielded', 'thirsty', 'grounded', 'noisy', 'jammer', 'gloomy', 'patient'].filter(id => TRAITS[id]);
export const TRAIT = TRAITS;
/** `n` different traits, always the same ones for the same seed. */
export function dealTraits(seed, n, not = []) { const pool = DEALT.filter(id => !not.includes(id)), out = []; for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(hash(`${seed}:${i}`) % pool.length, 1)[0]); return out; }
/** The trait of a stolen part, or null. A rune is told by its element, everything else by its slot. */
export const wornBy = (part) => { const id = part && `worn_${part.kind === 'rune' ? part.id : PART[part.id]?.slot}`; return id && TRAITS[id] ? id : null; };
/** 'bouncer+quick' with more traits on it, no doubles. */
export const withTraits = (ref, ids) => { const [base, ...have] = ref.split('+'); return [base, ...new Set([...have, ...ids.filter(id => TRAITS[id])])].join('+'); };
export const traitView = (id) => ({ id, name: TRAITS[id]?.name || id, text: TRAITS[id]?.text || '' });
