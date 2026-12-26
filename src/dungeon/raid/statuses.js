/**
 * What foes can carry. foe.status[id] is a plain number. The armoury may invent more ids: the raid stores and counts them, and does nothing else.
 * beat / bar(raid, foe, n) return how many are left.
 */
export const STATUS = {
  burn: { id: 'burn', name: 'Burn', color: '#ff5a1f', per: 4, max: 60, text: 'Every beat, each point of Burn deals 4 damage. Then a fifth of the Burn goes out.',
    beat(raid, foe, n) { raid.hurtFoe(foe, n * 4, { source: 'burn', element: 'ember' }); return n - Math.ceil(n * .2); } },
  frost: { id: 'frost', name: 'Frost', color: '#7fd4ff', at: 10, max: 99, text: 'Slows the foe down. At 10 Frost it freezes solid for a bar, then thaws. Elites and bosses need 5 more every time.' },
  rot: { id: 'rot', name: 'Rot', color: '#8a9a3a', weak: .03, floor: .4, max: 30, text: 'Each point of Rot makes the foe\'s attacks 3% weaker, down to 40%. It grows by one every bar.', bar: (raid, foe, n) => n + 1 },
  frozen: { id: 'frozen', name: 'Frozen', color: '#d6f1ff', max: 9, text: 'Cannot act. Its claws have fallen off.', bar: (raid, foe, n) => n - 1 },
  immune: { id: 'immune', name: 'Untouchable', color: '#ffffff', max: 9, text: 'No status sticks to it.' },
};
export const freezeAt = (foe) => STATUS.frost.at + (foe.elite || foe.boss ? 5 * (foe.memo.frozen || 0) : 0);
export const weakened = (foe) => Math.max(STATUS.rot.floor, 1 - STATUS.rot.weak * (foe?.status?.rot || 0));
