import { Raid } from '../raid/raid.js';
import { buildFrom } from '../armoury/index.js';
import { attach, logOf } from '../../modes/attach.js';
import { dungeonOf } from './cast.js';
import { runEffects } from './boons.js';
import { heatEffects, stretch } from './heat.js';
import { installLoot } from './loot.js';
import { FENCE_CUT } from './economy.js';
import { perkEffect } from './perks.js';
import { bendGoal } from './stops.js';
/** Raids are generous with coins, and a run has a dozen of them: the Fence's prices would mean nothing. His cut comes off before you see a number, never off what a thief took from you. */
const cut = (till, share) => ({ id: 'cut', name: 'The Fence\'s Cut', text: 'What foes drop has already been divided.', order: -20, hooks: { modSwag(api, c) {
  if (!(c.n > 0) || (c.why !== 'kill' && c.why !== 'looting' && c.why !== 'getaway')) return; const back = c.why === 'kill' ? Math.min(c.n, till.stolen * 1.5) : 0; till.stolen -= back / 1.5; return back + (c.n - back) * share;
} } });
/** Everything around a build that has hooks, in no particular order: the runner sorts by `order`. */
export const effectsOf = (spec, { till = { stolen: 0 }, seconds = 0 } = {}) => [cut(till, FENCE_CUT * stretch(seconds)), ...heatEffects(spec.heat), ...runEffects({ boons: spec.raidBoons, terms: spec.terms, angle: spec.angle, soft: spec.soft }), perkEffect(spec.perks, spec.boons)].filter(Boolean);
/** RunState for `new Raid({ run })`. */
export const stateOf = (spec) => ({ cover: spec.cover, coverMax: spec.coverMax, swag: spec.swag, act: spec.act, alarm: spec.alarm, deals: spec.deals, spentDeals: spec.spentDeals, items: spec.items, luck: spec.luck, open: spec.open, shop: spec.shop, difficulty: spec.difficulty, build: buildFrom(spec.items, { difficulty: spec.difficulty }) });
/**
 * Turns a PlayRequest of a run into a running Raid. Call once, after the GameSession exists and modes.attach() ran, before the first update:
 *
 *     const raid = launch({ run, request, session, chart });
 *     each frame:  session.update(t); raid.update(t);
 *     at the end:  results = session.finish();  profile.recordResult({ … })      the run asks the raid for its result by itself
 *
 * When the player is busted, the session emits 'fail', so the app ends the song the way it ends every failed song. Until this function has returned,
 * nothing is at stake. Starting the same job twice counts as walking out of the first one and throws.
 * @param {{ run:object|null, request:object, session:object, chart?:object, strict?:boolean }} o  run may be null for a trial raid that nobody keeps score of
 */
export function launch({ run, request, session, chart = session.chart, strict = false }) {
  const spec = request?.raid; if (!spec) throw new Error('This song is not part of a Heist.'); if (run?.run?.phase === 'playing') { run.walkOut(); throw new Error('You only get one go at a job. That one is over.'); }
  installLoot(); session.noFail = true; const till = { stolen: 0 }, raid = new Raid({ session, dungeon: dungeonOf(chart, spec), run: stateOf(spec), effects: effectsOf(spec, { till, seconds: chart.duration }), strict }), tally = { parries: 0, reactions: {}, vaults: 0, doors: 0, bossLeft: 1 };
  raid.on('swag', e => { if (e.why === 'stolen') till.stolen -= e.amount; }); raid.on('threatParried', () => { tally.parries++; }); raid.on('reaction', e => { if (e.id) tally.reactions[e.id] = (tally.reactions[e.id] || 0) + 1; }); raid.on('vaultOpen', () => { tally.vaults++; }); raid.on('doorChosen', () => { tally.doors++; });
  raid.on('notesChanged', e => { if (request.goal?.curve) bendGoal(request.goal, e); });   // the riff score is for the notes that are really there
  raid.on('foeHurt', () => { const b = raid.foes.find(f => f.boss); if (b?.max > 0) tally.bossLeft = Math.max(0, b.hp / b.max); });
  raid.on('busted', e => session.emit('fail', { at: e.at ?? e.t, raid: true }, e.at ?? e.t)); if (run && !run.began({ request, raid, tally })) throw new Error('That job is over.'); session.raid = raid; return raid;   // the highway looks for it there
}
/**
 * Keeps a run honest about what the app does: a song that would not load costs nothing, leaving one that runs is walking out.
 * With `auto` it also starts the raid when the app has made its sessions, and drives it. Returns a function that undoes everything.
 */
export function wire(app, run, { auto = false } = {}) {
  const off = [app.on('loadFailed', () => { if (run.run?.phase === 'offer') run.cancel(); }), app.on('state', (s) => { if (s === 'menu' && run.run?.phase === 'playing') { const v = run.walkOut(); if (v?.toast) app.toast?.(v.toast, 'warn'); } })];
  if (auto) off.push(app.on('session', ({ sessions, request }) => {
    const s = sessions?.[0]; if (!request?.raid || !s) return; if (!logOf(s)) attach(s, request); Object.assign(s.tuning, request.tuning); const raid = launch({ run, request, session: s }), update = s.update; app.raid = raid; s.update = function (t, ...x) { const out = update.call(this, t, ...x); raid.update(t); return out; };
  }));
  return () => { for (const f of off) f?.(); };
}
