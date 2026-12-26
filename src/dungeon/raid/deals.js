/**
 * SHRINE DEALS: a gift now, a price for good. A deal is an effect like any other. The raid it was signed in applies it at once and names it in
 * RaidResult.deals; later raids run every id in run.deals. `now(api)` happens once, on signing. `cover` changes your maximum Cover, once.
 */
const d = (id, name, icon, gift, price, flavor, x) => ({ id, name, icon, gift, price, text: `${gift} ${price}`, flavor, order: 60, hooks: {}, ...x });
const played = (c) => c.source === 'note';
export const DEALS = [
  d('blood_ink', 'Blood Ink', 'drop', 'Your notes do 30% more damage.', 'You lose 20 of your maximum Cover.', 'Sign here, here, and slightly deeper here.', { cover: -20, hooks: { modDamage: (api, c) => played(c) ? c.n * 1.3 : undefined } }),
  d('borrowed_time', 'Borrowed Time', 'hourglass', 'Your Cover is full again, right now.', 'From now on every song starts with the Alarm at 1.', 'The rates are reasonable. The collectors are not.', { now: (api) => api.heal(api.state.coverMax), hooks: { raidStart: (api) => api.raid.setAlarm(Math.max(1, api.raid.alarm)) } }),
  d('bad_medicine', 'Bad Medicine', 'pill', 'You earn 50% more swag.', 'Healing works half as well.', 'Take two and call nobody in the morning.', { hooks: { modSwag: (api, c) => c.n > 0 ? c.n * 1.5 : undefined, modHeal: (api, c) => c.n > 0 ? c.n * .5 : undefined } }),
  d('loud_name', 'A Loud Name', 'horn', 'Every song starts with your Villainy half full.', 'Foes have 12% more health.', 'They whisper it now. They used to shout it.', { now: (api) => api.star(.5), hooks: { raidStart: (api) => api.star(.5), foeSpawn: (api, c) => { if (!c.followed && c.foe.max) { c.foe.max *= 1.12; c.foe.hp *= 1.12; } } } }),
  d('glass_grip', 'Glass Grip', 'hand', 'Perfects do 35% more damage.', 'Goods do none at all.', 'Dainty. Lethal. Mostly dainty.', { hooks: { modDamage: (api, c) => !played(c) ? undefined : c.acc === 'perfect' ? c.n * 1.35 : c.acc === 'good' ? 0 : undefined } }),
  d('hungry', 'The Hungry Guitar', 'fangs', 'Every foe you drop heals 2 Cover.', 'Every room you enter costs 1, though never your last.', 'It purrs when you pass a butcher.', { hooks: { kill: (api) => api.heal(2), roomEnter: (api) => api.hurt(1, 'The Hungry Guitar') } }),
  d('loan', 'A Friendly Loan', 'coin', '90 swag, right now.', 'Every song from now on costs 15 swag at the door.', 'He knows where you live. He sold you the door.', { now: (api) => api.swag(90), hooks: { raidStart: (api) => api.swag(-15) } }),
  d('open_wound', 'Open Wound', 'claw', 'A claw parried with a Perfect strikes back for triple damage.', 'Claws cost you 20% more.', 'Pain is just applause from the inside.', { hooks: { parry: (api, c) => { if (c.acc === 'perfect' && c.foe?.max) api.damage(c.foe, 30 * Math.max(1, api.raid.comboMult()), { source: 'open_wound' }); }, modThreat: (api, c) => c.n * 1.2 } }),
  d('dead_mans_solo', 'Dead Man\'s Solo', 'skull', 'The next time you would be busted, you are left with 20 Cover instead. Once.', 'You lose 10 of your maximum Cover.', 'You already played it. That is the odd part.', { cover: -10, spent: true, hooks: { coverLost: (api, c, self) => { if (!c.lethal || self.spent) return; self.spent = true; api.raid.setCover(20); api.raid.dealSpent('dead_mans_solo'); } } }),
];
export const DEAL = Object.fromEntries(DEALS.map(x => [x.id, x]));
