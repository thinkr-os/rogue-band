import assert from 'node:assert/strict'; import { checkView } from './modes-lib.mjs';
const LADDER = ['beginner', 'easy', 'medium', 'hard', 'expert'];
/** Plays a Takeover the way a person would: next show on the poster, one difficulty down after three failures, the odd rider, swap or bribe. */
export function career(g, { difficulty = 'medium', max = 1500, onSong, deep = false } = {}) {
  const c = g.career; c.setDifficulty(difficulty); let songs = 0;
  while (songs < max) {
    const v = c.view(); if (deep) checkView(v); if (v.finished) break; assert.ok(v.next, `dead end in ${v.current}`); const n = v.next, d = v.districts.find(x => x.id === v.current);
    if (d.hero.walkover && g.r() < .5) { assert.ok(c.walkover(d.id).ok); continue; } if (d.gate.bribe && d.gate.bribe <= g.profile.v.cash && g.r() < .3) { assert.ok(c.bribe(d.id).ok); continue; }
    if (n.canSwap && g.r() < .06) { c.swap(n.id); continue; }
    const pick = n, s = c.v.gigs[pick.id], lost = (s?.plays || 0) - (s?.clears || 0), diff = LADDER[Math.max(0, LADDER.indexOf(difficulty) - Math.floor(lost / 3))];
    const out = g.play(c.request(pick.id, { difficulty: diff, rider: !!pick.rider && g.r() < .3 })); songs++; if (deep) checkView({ ...out, next: out.next.map(x => ({ ...x, action: { ...x.action } })) }, 'outcome'); onSong?.(songs, out, c);
  }
  assert.ok(songs < max, `career not finished after ${max} songs`); return songs;
}
