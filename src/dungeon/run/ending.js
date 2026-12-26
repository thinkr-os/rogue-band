import { DIFF_PAY } from '../../modes/rewards.js';
import { money, num, plural } from '../../modes/text.js';
import { DEAL } from '../raid/deals.js';
import { foeDef } from '../raid/foes.js';
import { CLASS, REACTION, variantOf } from '../armoury/index.js';
import { HEAT, MAX_HEAT } from './heat.js';
import { legsOf, heroOf } from './acts.js';
import { checkUnlocks, count } from './unlocks.js';
import { buildSummary } from './summary.js';
/**
 * How a run ends, and what is left of it. winRun() is called the moment the last Hero falls: from then on the win is in the books, whatever the
 * encore does. finishRun() closes the file: cash, favours, records, unlocks and the summary. Both work on the Run (run.js) and nothing else.
 */
export function winRun(R) {
  const { run: r, v, m, now } = R, daily = r.slot === 'daily', k = R._class(r.classId); r.won = true; r.wonAt = now; k.wins++; count(v.stats, { wins: 1 }); m.wins++; if (daily) return;
  k.heat = Math.max(k.heat, r.baseHeat); count(v.stats, { heat: r.baseHeat }); for (const b of [v.beaten, m.beaten]) if (b === v.beaten || r.baseHeat <= 10) b[r.baseHeat] = now;
  if (r.baseHeat >= v.heat && v.heat < MAX_HEAT) { v.heat++; m.heat = Math.min(10, Math.max(m.heat, v.heat)); const h = HEAT[v.heat]; r.unlocks.push({ kind: 'heat', id: `heat${v.heat}`, name: `Heat ${v.heat}: ${h.name}`, text: h.text }); }
}
const five = (x) => Math.round(x / 5) * 5;
const WON = ['The van is full, the city is empty, and somewhere behind you three very important people are filling in a very long form.', 'You took the crown jewels, the crown, and the chair it was on.', 'By morning they will rename a street after you. By noon you will have stolen the sign.'];
const LOST = ['They took your name, your shoes and one very good photograph.', 'It took nine of them, and one of them was on a lunch break.', 'You asked for a lawyer. You already are the lawyer.', 'The guitar kept playing for a while. It never liked you much.'];
const pick = (l, seed) => l[seed.length % l.length];

/**
 * @param {object} R the Run  @param {{ won?:boolean, quit?:boolean, banked?:boolean, walked?:boolean, cause?:string, death?:object }} how
 * @returns {object} what profile.recordResult needs: { won, title, text, lines, favours, death, payout, xp, unlockViews }. The run keeps the plain part as run.over.
 */
export function finishRun(R, { won = false, quit = false, banked = false, walked = false, outstayed = false, cause = '', death = null } = {}) {
  const { run: r, v, m, now } = R, daily = r.slot === 'daily', legs = legsOf(r.length).length, done = r.songs.filter(s => s.ok), acts = r.won ? legs : Math.min(legs, r.tally.bosses), encores = r.won ? Math.max(0, r.tally.bosses - legs) : 0, bust = !quit && !banked, dp = done.length ? done.reduce((s, x) => s + (DIFF_PAY[x.difficulty] ?? 1), 0) / done.length : 1, short = r.length === 'quick' ? .7 : 1, c = CLASS[r.classId], k = R._class(r.classId);
  const pay = [], add = (label, x) => { const a = five(x); if (a > 0) pay.push({ id: 'heist', label, amount: a, text: money(a) }); };
  add(`${plural(done.length, 'song')} fenced`, done.length * 95 * dp); add(acts === 1 ? 'One boss down' : `${acts} bosses down`, acts * 280 * dp); if (r.won) add('Got away with it', 1400 * short * dp); if (encores) add(plural(encores, 'encore'), encores * 420 * dp * (bust ? .5 : 1)); if (!(bust && r.won)) add('Leftover swag', Math.min(600, r.swag) * .8); if (r.heat) add(`Heat ${r.heat} bonus`, pay.reduce((s, l) => s + l.amount, 0) * r.heat * .1);
  const total = pay.reduce((s, l) => s + l.amount, 0), extra = encores * 3 * (bust ? .5 : 1), favours = Math.round((done.length * .5 + acts * 2.5 + (r.won ? 5 * short : 0) + extra) * (1 + r.heat * .12)) + r.favours; m.favours += favours; if (!r.won && bust) count(v.stats, { deaths: 1 }); k.best = Math.max(k.best, r.score);
  const main = r.score - r.encoreScore, row = { score: main, heat: r.heat, won: r.won, act: Math.min(r.act, legs), encores, songs: done.length, at: now, difficulty: r.difficulty, seed: r.seed, classId: r.classId, className: c.name, length: r.length, cause: (cause || '').slice(0, 200), day: r.day || '' }, top = (list, x, n) => { list.push(x); list.sort((a, b) => b.score - a.score || b.at - a.at); list.length = Math.min(n, list.length); return list.indexOf(x) + 1; }; let place = 0, encorePlace = 0;
  if (daily) { v.boards.daily.push(row); if (v.boards.daily.length > 60) v.boards.daily.shift(); if (v.daily?.day === r.day) v.daily = { day: r.day, done: true, score: r.score, won: r.won, text: (r.won ? 'Clean away' : quit ? 'Withdrawn' : cause || 'Busted').slice(0, 200) }; }
  else if (done.length) { place = top(v.boards.main, row, 10); if (r.encoreScore > 0) encorePlace = top(v.boards.encore, { ...row, score: r.encoreScore }, 10); m.records.push({ score: r.score, heat: r.heat, won: r.won, act: Math.min(3, r.act), songs: done.length, at: now, difficulty: r.difficulty, seed: r.seed.slice(0, 40), perks: r.perks.map(p => p.id) }); m.records.sort((a, b) => b.score - a.score); m.records.length = Math.min(10, m.records.length); }
  for (const u of checkUnlocks(v, now)) r.unlocks.push(u); if (total) R.profile.addCash?.(total, daily ? 'The Daily Heist' : 'Heist'); R.profile.checkAchievements?.();
  const best = [...done].sort((a, b) => b.percent - a.percent)[0], t = r.tally, hero = heroOf(r.hero), react = Object.entries(t.reactions).sort((a, b) => b[1] - a[1])[0], grudge = r.grudge ? v.grudges.find(g => g.id === r.grudge) : null, build = buildSummary(r);
  const title = quit ? r.won ? 'Clean Away' : 'You Walked' : banked ? encores ? 'Took A Bow' : 'Clean Away' : r.won ? 'One Bow Too Many' : walked ? 'Never Seen Again' : outstayed ? 'The Last Night' : 'Busted';
  const text = r.won ? bust ? `They wanted more, and so did you. The job itself is safe: that part is already in the van.` : encores ? `${plural(encores, 'encore')}. They will be talking about this. Mostly to insurance people.` : pick(WON, r.seed) : quit ? 'You put everything back where you found it. Nearly everything.' : walked ? 'You left by the window so often that they moved the window.' : outstayed ? `${cause} The next morning every hotel in town had your picture at the desk.` : death ? death.line : pick(LOST, r.seed);
  const lines = [{ label: 'Songs pulled off', value: `${done.length} of ${r.songs.length}` }, { label: 'Bosses beaten', value: encores ? `${acts} of ${legs}, and ${encores} more` : `${acts} of ${legs}` }, { label: 'Foes dropped', value: num(t.kills) }, ...(t.parries ? [{ label: 'Attacks parried', value: num(t.parries) }] : []), ...(react ? [{ label: 'Loudest reaction', value: `${REACTION[react[0]]?.name || react[0]}, ${num(react[1])} times` }] : []), { label: 'Clean rooms', value: `${t.clean} of ${t.rooms}` }, ...(best ? [{ label: 'Cleanest job', value: `${best.title} (${best.percent.toFixed(1)}%)` }] : []), { label: 'Score', value: num(r.score) }];
  const over = {
    won: !!r.won, quit, banked, walked, outstayed, title, text, score: r.score, place, encorePlace, cash: total, favours, seed: r.seed, heat: r.heat, difficulty: r.difficulty, length: r.length, day: r.day || null, act: r.act, encores, seconds: Math.max(0, Math.round((now - r.started) / 1000)),
    villain: { id: c.id, name: c.name, variant: variantOf(c, r.variant).name }, hero: { id: hero.id, name: hero.name }, death, sting: death || r.won || quit ? '' : pick(LOST, r.seed), best: r.best ? { name: r.best.name, song: r.best.song, accuracy: r.best.accuracy, dealt: Math.round(r.best.dealt), clean: r.best.clean, text: `${r.best.name} in "${r.best.song}": ${num(r.best.dealt)} damage at ${r.best.accuracy}%${r.best.clean ? ', and nobody laid a finger on you' : ''}.` } : null,
    build: { ...build, deals: r.deals.map(id => ({ id, name: DEAL[id].name, text: DEAL[id].text })) }, totals: { kills: t.kills, elites: t.elites, parries: t.parries, vaults: t.vaults, clean: t.clean, rooms: t.rooms, dealt: Math.round(t.dealt), lost: Math.round(t.lost), swag: Math.round(t.earned), spent: Math.round(t.spent), fused: t.fused, reactions: Object.values(t.reactions).reduce((s, n) => s + n, 0) },
    songs: r.songs.map(s => ({ title: s.title, percent: Math.round(s.percent * 10) / 10, ok: s.ok, type: s.type, act: s.act, cover: s.cover, kills: s.kills })), unlocks: r.unlocks.map(u => u.kind === 'heat' ? `${u.name}. ${u.text}` : `${u.name}: ${u.text}`), unlockViews: r.unlocks.slice(), grudge: grudge ? { id: grudge.id, name: grudge.name, line: grudge.line, text: grudge.part ? `${grudge.name} kept a souvenir. ${grudge.she ? 'She' : 'He'} will be wearing it next time.` : `${grudge.name} remembers you.` } : null, ghost: !r.won && bust && !!v.ghost && v.ghost.id === `ghost-${r.id}`, lines,
  };
  r.phase = 'over'; r.node = null; r.live = null; r.over = JSON.parse(JSON.stringify(over));
  return { ...r.over, payout: { lines: pay, total, text: money(total), paid: true }, xp: Math.round((r.won ? (500 + r.heat * 80) * short : acts * 120) + encores * 150 + done.length * 10) };
}
