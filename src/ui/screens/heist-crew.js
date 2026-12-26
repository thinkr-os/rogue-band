import { h, svg, fill, text } from '../core/dom.js';
import { goodsArt } from '../art/goods.js';
import { DIFFICULTIES, DIFF_NAME, ic, rot, safe } from './common.js';
import { PART_NAME, PART_ICON } from '../band/words.js';
import { mark } from '../band/icons.js';
import { inkText } from '../band/lineup.js';
/**
 * What a Heist looks like for more than one: who goes, whose stop it is, who plays what. Without `app.room`, or with one person in it, nothing here is ever shown.
 */
const KIND_ICON = { all: 'crowd', spot: 'bulb', pair: 'shadow_clone', pass: 'van', champ: 'swords', guards: 'swords', boss: 'crown' }, WHERE = { strings: 'their guitar', keys: 'the keyboard', drums: 'the camera', mic: 'a microphone' };
/** The room, when a crew is in it and this kind of run can take one. */
export const crewRoom = (ctx) => { const r = ctx.app.room; return r && !r.alone && ctx.app.heist?.crewCast ? r : null; };
export const kindIcon = (n) => n.crew && KIND_ICON[n.crew.kind];
const ink = (p) => `--pc:${p.hex || '#efe6d2'};--pt:${inkText(p.colour)}`, initial = (p) => (p.name || '?').trim()[0]?.toUpperCase() || '?', unique = (l) => l.filter((p, i) => l.findIndex(x => x.id === p.id) === i);
/** A person in their colour: what they play, their name, and something about them. */
export const chip = (p, note, cls = '') => h('span.hw-chip', { class: cls, style: ink(p) }, h('i', null, mark(PART_ICON[p.part])), h('b.nowrap', null, p.name), note ? h('span.nowrap', null, note) : null);
/** Small discs under a stop on the map: whose it is. In the colours the people have everywhere else. */
export const tags = (n, r) => { const l = n.crew?.kind === 'pass' ? [] : unique(n.crew?.who || []), R = Math.max(12, r * .4); return l.map((p, i) => `<g class="who" transform="translate(${((i - (l.length - 1) / 2) * R * 2.1).toFixed(1)} ${(r * 1.12).toFixed(1)})"><circle r="${R.toFixed(1)}" style="fill:${p.hex}"/><text y="${(R * .42).toFixed(1)}" style="font-size:${(R * 1.25).toFixed(1)}px;fill:${inkText(p.colour)}">${initial(p).replace(/[<&]/g, '')}</text></g>`).join(''); };
/** On the card below the map: whose stop this is, in names. */
export const whose = (n) => { const c = n.crew; if (!c?.who.length) return null; return h('div.hw-who', null, c.kind === 'pass' ? h('span.dim', null, 'Led by') : null, c.who.map(p => chip(p))); };
/** Left column: everybody, with the character they brought. */
export const crewSide = (c) => h('div.hw-side', { class: c.people.length > 3 ? 'tight four' : c.people.length > 2 ? 'tight' : '' }, c.people.map(p => h('div.hw-one', { style: ink(p) }, h('div.hs-face.paper.kraft', null, svg(goodsArt('villain', p.who))), h('div.grow', null, chip(p), h('p', null, h('b', null, p.trick + (c.people.length > 2 ? '' : '. ')), c.people.length > 2 ? null : p.text)))));

/** Somebody up close, on the crew page: whose trick does what. */
export const personCard = (p) => h('div.hw-card.paper.ink', { style: ink(p) }, h('div.hw-art', null, svg(goodsArt('villain', p.who))), h('div.disp.hw-n.nowrap', null, p.character), h('p.hw-t', null, h('b', null, p.trick + '. '), p.text), h('p.hw-f.blood', null, p.flaw));

/** The strip under the songs: who plays what and what is asked of them, who cheers, who sits out and why. */
export function whoPlays(c, at = 0) {
  const el = h('div.hw-strip'), draw = (i) => fill(el, h('div.hw-line', null, h('span.sten', null, c.kind === 'spot' || c.kind === 'champ' ? 'On stage' : 'Fair for'), c.play.map(p => chip(p, `${p.asked[i] ?? p.asked[0]}%${p.leads.length ? `, leads ${['first', 'second', 'third'].filter((_, k) => p.leads.includes(k + 1)).join(' and ')}` : ''}`)), c.cheer.length ? [h('span.sten', null, 'Cheering'), c.cheer.map(p => chip(p, '', 'quiet'))] : null),
    c.foes.length > 1 ? h('div.hw-line', null, h('span.sten', null, 'Against'), c.foes.map(f => h('span.hw-foe.nowrap', null, mark(PART_ICON[f.part]), f.name))) : null,
    c.out.length ? h('p.brass', null, c.out.map(o => o.why).join(' '), c.couldText ? ` ${c.couldText}` : '') : null); draw(at); return { el, draw };
}

/**
 * Who goes. Everybody picks a character with their own controller: strum for another one, green to say so. Whoever holds a microphone or sits in front of the camera has
 * nothing to strum with: they come along as they are, and anybody can step over (orange) and choose for them.
 */
let kept = null; // who had picked whom when somebody went to the wardrobe
export function castPage(ctx, { H, room, main, start, leave, dress }) {
  let people = room.people, cast = H.crewCast(people.length), going = 0, last = '', cur = 0; const hands = (p) => p.kind === 'strings' || p.kind === 'keys', open = () => cast.filter(c => c.open).map(c => c.id), at = new Map(), pick = new Map(), ready = new Map(); if (kept) { for (const [a, b] of [[pick, kept.pick], [ready, kept.ready], [at, kept.at]]) for (const [k, x] of b) a.set(k, x); cur = kept.cur; queueMicrotask(() => { kept = null; }); }
  /** Orange chooses for whoever has nothing to strum with. When everybody can do it themselves, it opens the wardrobe on their own character. */
  const helpers = () => !dress || people.some(p => !hands(p) || !p.here);
  const deal = () => { const taken = new Set(); for (const p of people) { const want = pick.get(p.id) || p.who; let w = open().includes(want) && !taken.has(want) ? want : null; w ||= open().find(id => !taken.has(id)); taken.add(w); pick.set(p.id, w); if (!ready.has(p.id)) ready.set(p.id, !hands(p)); } };
  const row = h('div.hw-row'), cols = new Map();
  const col = (p, i) => { const c = { num: h('b.hw-num.sten', null, i + 1), name: h('span.sten.nowrap.grow'), part: h('span.hw-part.nowrap'), art: h('div.hw-art'), who: h('div.disp.hw-n.nowrap'), text: h('p.hw-t'), flaw: h('p.hw-f.blood'), friend: h('p.hw-p.dim'), foot: h('div.opt.btn.hw-go'), stamp: h('div.stamp.blood.hw-in', { hidden: true }, 'In') }; c.el = h('div.hw-col.paper.ink', { style: `${ink(p)};--rot:${rot(p.id, .5)}` }, h('div.hw-top', null, c.num, c.name), c.part, c.art, c.who, c.text, c.flaw, c.friend, c.foot, c.stamp); c.art.addEventListener('click', () => { cur = i; turn(p.id, 1); }); c.foot.addEventListener('click', () => { cur = i; say(p.id); }); return c; };
  /** Whose column a device is in: where it stepped over to, else its own, else the one in front. */
  const zone = (dev) => { const id = at.get(dev) || room.who(dev)?.id; return people.some(p => p.id === id) ? id : people[Math.min(cur, people.length - 1)].id; };
  const draw = () => {
    people.forEach((p, i) => { const c = cols.get(p.id), w = cast.find(x => x.id === pick.get(p.id)), on = ready.get(p.id); if (!c || !w) return; text(c.name, p.name); text(c.part, `${PART_NAME[p.part]}, ${DIFF_NAME[p.difficulty]}`); if (c.shown !== w.id) { c.shown = w.id; fill(c.art, svg(goodsArt('villain', w.id))); text(c.who, w.name); fill(c.text, h('b', null, w.trick + '. '), w.text); text(c.flaw, w.flaw); fill(c.friend, h('b', null, w.perk.name), ' comes along.', w.loan ? ' On loan: only with a crew this big.' : ''); }
      text(c.foot, on ? hands(p) ? 'Not so fast' : `Has ${WHERE[p.kind]}` : 'That is me'); c.stamp.hidden = !on || !hands(p); c.el.classList.toggle('in', on); c.el.classList.toggle('away', !p.here); c.el.classList.toggle('held', [...at.values()].includes(p.id) || (!room.who(last) && people[cur]?.id === p.id)); });
  };
  const layout = () => { deal(); cols.clear(); people.forEach((p, i) => cols.set(p.id, col(p, i))); fill(row, [...cols.values()].map(c => c.el)); row.dataset.n = people.length; draw(); };
  const free = (id) => { const taken = new Set(people.filter(p => p.id !== id).map(p => pick.get(p.id))); return open().filter(w => !taken.has(w)); };
  function turn(id, n) { const l = free(id), i = l.indexOf(pick.get(id)); if (l.length < 2) { ctx.sfx('deny'); return; } pick.set(id, l[(i + n + l.length) % l.length]); const p = people.find(x => x.id === id); if (hands(p)) ready.set(id, false); going = 0; ctx.sfx('toggle'); draw(); }
  function brave(id, n) { const p = people.find(x => x.id === id), i = DIFFICULTIES.indexOf(p.difficulty) + n; if (!DIFFICULTIES[i]) return ctx.sfx('deny'); room.change(id, { difficulty: DIFFICULTIES[i] }); ctx.sfx('toggle'); }
  function say(id) { const on = !ready.get(id); ready.set(id, on); ctx.sfx(on ? 'stamp' : 'toggle'); draw(); if (people.every(p => ready.get(p.id))) { const mine = going = performance.now(); setTimeout(() => { if (going !== mine || !main.isConnected) return; for (const p of people) room.change(p.id, { who: pick.get(p.id) }); off(); start(room.people); }, 700); } else going = 0; }
  const off = room.on('change', () => { const now = room.people; if (now.length < 2) { off(); return leave(); } const same = now.map(p => p.id).join() === people.map(p => p.id).join(); people = now; if (same) return draw(); cast = H.crewCast(people.length); going = 0; layout(); ctx.relegend(); });
  layout(); fill(main, h('p.hs-lead', null, 'Everybody picks somebody, and nobody picks the same. A trick works for whoever brought it. If it is about Cover, swag or shops, everybody gets a part of it.'), row);
  return {
    dispose: off, raw: (e) => { if (e.device) last = e.device; }, legend: () => ({ confirm: 'That is me', back: 'Back to the plan', move: 'Characters', alt1: 'Easier', alt2: 'Harder', alt3: helpers() ? 'Choose for somebody' : 'Wardrobe' }),
    nav(d, info = {}) {
      const dev = info.source === 'mouse' ? 'mouse' : info.source === 'keyboard' ? 'keyboard' : last, own = room.who(dev)?.id, id = zone(dev), i = people.findIndex(p => p.id === id);
      if (d === 'alt3' && !helpers()) { ready.set(id, false); off(); kept = { pick, ready, at, cur }; dress(pick.get(id)); return true; }
      if (d === 'alt3' || !own && (d === 'left' || d === 'right')) { const n = d === 'left' ? -1 : 1; let k = i; do { k = (k + n + people.length) % people.length; } while (own && people[k].id !== own && hands(people[k]) && people[k].here && k !== i); if (own) { if (people[k].id === own) at.delete(dev); else at.set(dev, people[k].id); } else cur = k; ctx.sfx('move'); draw(); return true; }
      if (d === 'up' || d === 'left') turn(id, -1); else if (d === 'down' || d === 'right') turn(id, 1); else if (d === 'alt1') brave(id, -1); else if (d === 'alt2') brave(id, 1); else if (d === 'confirm') { if (own && id !== own) { at.delete(dev); ctx.sfx('confirm'); draw(); } else say(id); }
      else if (d === 'back') { if (at.has(dev)) { at.delete(dev); ctx.sfx('back'); draw(); } else if (own && ready.get(own) && hands(people[i])) { ready.set(own, false); going = 0; ctx.sfx('back'); draw(); } else return false; } else return false; return true;
    },
  };
}

/** Get the necks in order, then play. One guitar, or no room at all: exactly what always happened. */
export function playRequest(ctx, rq) { ctx.app.room?.ready(rq); ctx.play(rq); }
/**
 * Before the page opens: is the crew of the run still the people in the room? After a restart it asks once, because a flat battery is not a resignation.
 * Returns true when it changed something.
 */
export async function syncCrew(ctx, H, v) {
  const room = ctx.app.room; if (!room || !v || !H.setCrew || !room.size || v.phase === 'over') return false; const ids = new Set((v.crew?.people || []).map(p => p.id)), away = room.last.filter(p => ids.has(p.id)); if (!v.crew && room.alone) return false;
  if (away.length) {
    if (!room.remembers) return room.size > 1 || !away.length ? apply() : false; const names = away.map(p => p.name).join(' and '), a = await ctx.ask({ title: 'The same crew?', text: `${names} ${away.length > 1 ? 'were' : 'was'} in on this job last time.`, options: [{ label: 'We are all here', value: 'all' }, { label: `Without ${names}`, value: 'less' }], cancel: 'all' });
    if (a === 'less') { room.notToday(); return apply(); } const r = room.recall(); if (r.gone.length) ctx.toast(`${r.gone.map(p => p.name).join(' and ')}: strum once and you are in.`, 'info'); if (r.wants.length) ctx.toast(r.wants.length > 1 ? 'The camera and the microphones are still off. The band page switches them on.' : r.wants[0] === 'mic' ? 'The microphones are still off. The band page switches them on.' : 'The camera is still off. The band page switches it on.', 'warn'); return r.gone.length ? false : apply();
  } return apply();
  function apply() { const was = JSON.stringify(v.crew || null); safe(() => H.setCrew(room.people)); return JSON.stringify(safe(() => H.view())?.crew || null) !== was; }
}
