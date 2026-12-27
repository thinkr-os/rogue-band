import { h, svg, fill } from '../core/dom.js';
import { MODE_ART, heroPortrait } from '../art/illustrations.js';
import { goodsArt } from '../art/goods.js';
import { num, plural, cap as up } from '../core/fmt.js';
import { ic, icf, safe, DIFF_NAME } from './common.js';
import { hasShed, train } from '../woodshed/index.js';
import { gem, neck } from './heist-parts.js';
/** The file on a finished run: how it ended, whose fault it was, what guitar did it, and what is left. */
export function overPage(ctx, { H, v, main, focus, close }) {
  const o = v.over, D = o.death, B = o.build, narrow = ctx.narrow, stamp = o.won ? 'Sold out' : o.quit ? 'Went home' : 'Split up', b = h('div.opt.btn', null, 'That was that'), foe = D && hasShed(ctx.app) ? safe(() => ctx.app.trainer.blame()) : null;
  const face = o.villain ? svg(goodsArt('villain', o.villain.id)) : svg(o.won ? MODE_ART.heist() : heroPortrait(v.hero.id));
  const sheet = h('div.ov-sheet', null, o.lines.map(l => h('div.kv', null, h('span.dim', null, l.label), h('b.nowrap', null, l.value))), h('div.kv.big', null, h('span', null, 'Cash'), h('b.brass', null, o.cashText)), h('div.kv.big', null, h('span', null, 'Favours owed to you'), h('b.brass', null, `+${o.favours}`)));
  const why = D ? h('div.ov-why.paper.red', { style: '--rot:-.6deg' }, h('div.sten', null, 'What went wrong'), h('p.big', null, up(D.line)), D.worst ? h('p', null, up(D.worst.text)) : null, h('p.mark', null, D.advice), foe && !narrow ? h('p', null, h('b', null, 'On your hands: '), foe.text) : null) : null;
  const last = D?.last?.length > 1 ? h('div.ov-last', null, h('span.dim', null, 'The last twelve seconds'), D.last.slice(-4).map(x => h('span', null, h('b', null, x.time), ` ${up(x.by.split(':')[0])} -${Math.max(1, Math.round(x.amount))}`))) : null;
  const build = B ? h('div.ov-build.paper.ink', null, h('div.sten.ov-bn', null, B.name), h('p.dim', null, [o.villain?.variant, `Hype ${o.heat}`, DIFF_NAME[o.difficulty]].filter(Boolean).join(', ')), neck(B), h('div.ov-items', null, B.items.filter(i => i.kind !== 'rune').slice(0, 12).map(i => gem(i))), B.reactions[0] ? h('p', null, h('b', null, B.reactions[0].name + '. '), B.reactions[0].text) : null, o.best ? h('p', null, h('b', null, 'Best room: '), o.best.text) : null) : null;
  const extra = [o.place ? h('p.brass', null, o.place === 1 ? 'The best tour so far.' : `Number ${o.place} of all time.`) : null, o.grudge ? h('p.blood', null, o.grudge.text) : null, o.ghost ? h('p.dim', null, 'Your ghost will be waiting on the next tour, with this guitar.') : null, ...o.unlocks.slice(0, narrow ? 2 : 3).map(u => h('p.brass', null, h('b', null, 'New: '), u)), o.unlocks.length > 3 ? h('p.brass', null, `And ${plural(o.unlocks.length - 3, 'more thing')} to find.`) : null].filter(Boolean);
  fill(main, h('div.ov', { class: o.won ? 'won' : '' }, h('div.ov-l', null, h('div.hs-art.paper', { class: o.won ? 'brass' : D ? 'kraft' : 'red', style: '--rot:-1.6deg' }, face, h('div.stamp.hit.ov-stamp', { style: '--rot:-12deg' }, stamp)), h('div.ov-score', null, h('b.sten', null, o.scoreText || num(o.score)), h('span.dim', null, 'points'))),
    h('div.ov-m', null, D?.line === o.text ? null : h('p.hs-story', null, o.text), why, last, sheet, narrow ? null : b), h('div.ov-r', null, build, extra, narrow ? b : null)));
  focus.set([{ el: b, confirm: close, alt1: foe && (() => train(ctx, { kind: 'combos', ids: [foe.id], minutes: 6, difficulty: o.difficulty })) }], 0); return { title: o.title, sub: o.sting || '', legend: { confirm: 'That was that', back: 'Later', alt1: foe ? 'Train what beat you' : '' } };
}
/** The win is in the books. Take the money, or go back out there. */
export function encorePage(ctx, { H, v, act, main, focus }) {
  const e = v.encore, card = (icon, x, cls, tag, f) => ({ el: h('div.choice.paper.en', { class: cls, style: `--rot:${cls === 'red' ? 1.2 : -1.2}deg` }, tag ? h('div.hs-tag.tape', null, tag) : null, h('div.ch-ic', null, ic(icon)), h('div.ch-t.disp', null, x.name), h('p', null, x.text)), confirm: f });
  const items = [card('van', e.bank, '', '', () => { ctx.sfx('cash'); act(() => H.bank()); }), card('crowd', e.goOn, 'red', `Encore ${e.next}`, () => { ctx.sfx('start'); act(() => H.goOn()); })];
  fill(main, h('p.hs-lead', null, e.text), h('div.hs-row.en-row', null, items.map(i => i.el)), h('div.en-rules', null, h('div.sten', null, 'If you go back out'), e.rules.map(r => h('p', null, icf('skull'), r))));
  focus.set(items, 0); return { title: e.title, sub: `${e.scoreText} points so far`, legend: { confirm: 'That one', move: 'Choose' } };
}
