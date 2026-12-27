/**
 * What can be equipped with highway.setLook({board, gems, flames}). Ids are stable: the shop sells these keys.
 * Pure data (no three), safe to import from Node.
 */
export const BOARD_LOOKS = {
  rosewood: { name: 'Plain Rosewood', text: 'Wood, wire, frets. The rest is up to you.', glow: '#ffb070', gloss: .5, art: 1.7 },
  ebony: { name: 'Coffin Varnish', text: 'Ebony planks, bone inlay, one occupant.', glow: '#ff5a2a', gloss: .75, art: .80 },
  arterial: { name: 'Arterial', text: 'Lacquer the colour of a bad decision. It has a pulse.', glow: '#ff2a12', gloss: 1, art: .62 },
  ossuary: { name: 'Ossuary', text: 'Somebody had a lot of spine.', glow: '#ffa347', gloss: .35, art: .52 },
  foundry: { name: 'Foundry Floor', text: 'Rolled steel. Do not stand here while it is moving.', glow: '#ff7a1a', gloss: .6, art: .60 },
  serpent: { name: 'Two Snakes', text: 'One bites you, the other signs you.', glow: '#ff8a2a', gloss: .8, art: .80 },
  gigposter: { name: "Last Night's Posters", text: 'Every wall you ever took down, one layer deep.', glow: '#ff4a2a', gloss: .2, art: .40 },
  cathedral: { name: 'Black Mass Glass', text: 'Stained glass from a chapel that asked for you by name.', glow: '#ff3a4a', gloss: .95, art: .55 },
  tarot: { name: "The Dealer's Hand", text: 'You drew Death. So did everybody else.', glow: '#ffa040', gloss: .55, art: .72 },
  nstartan: { name: 'Nova Scotia Modern', text: 'The provincial tartan, with the schooner off the dime.', glow: '#ffe08a', gloss: .2, art: .6 },
  bluenose: { name: 'Ten Cents', text: 'She never lost the cup. She did lose the reef.', glow: '#ffe08a', gloss: .6, art: .55 },
  jellybean: { name: 'Jellybean Row', text: 'Paint it loud, or the boats will not find it.', glow: '#ffd27a', gloss: .3, art: .36 },
  lobster: { name: 'Out Of Season', text: 'Technically these were in the trap already.', glow: '#ffb060', gloss: .4, art: .5 },
  screech: { name: 'Screeched In', text: 'Kiss the cod. Nobody asked the cod.', glow: '#ff8a4a', gloss: .3, art: .5 },
  fogsignal: { name: 'Stay Off The Black Rocks', text: 'The signs mean it. The sea means it more.', glow: '#ffe9b0', gloss: .35, art: .55 },
  donair: { name: 'Quarter To Three', text: 'Sweet sauce, no plan, somebody crying by the machine.', glow: '#ff5a4a', gloss: .6, art: .5 },
  kitchenparty: { name: 'Kitchen Party', text: 'Everybody ends up in there. Nobody knows why.', glow: '#ffb45a', gloss: .5, art: .5 },
  moose: { name: 'Night Danger', text: 'It is bigger than the car. It is not sorry.', glow: '#ffc21a', gloss: .35, art: .55 },
  safetypin: { name: 'God Save The Din', text: 'Cut out, pinned on, handed in as homework.', glow: '#ff5a4a', gloss: .25, art: .36 },
  mindthegap: { name: 'No Service', text: 'Replacement buses run until further notice.', glow: '#ff6a5a', gloss: .5, art: .42 },
  chipsupper: { name: "Yesterday's News", text: 'Today it holds the chips.', glow: '#ffc860', gloss: .15, art: .4 },
  localpub: { name: 'The Crown And Crowbar', text: 'The carpet has seen things. The carpet is a thing.', glow: '#ffb84a', gloss: .3, art: .5 },
  blackwatch: { name: 'Night Watch', text: 'Dark enough to hide a claymore. Two, actually.', glow: '#b98aff', gloss: .2, art: .95 },
  twotone: { name: 'Bank Holiday', text: 'Sharp suit, scooter, wet promenade.', glow: '#ff5a4a', gloss: .6, art: .45 },
  phonebox: { name: 'Out Of Order', text: 'It rings. Do not.', glow: '#ff5a3a', gloss: .8, art: .5 },
  crownjewels: { name: 'On Loan', text: 'From the Tower. They have not noticed.', glow: '#ffd86a', gloss: .7, art: .5 },
  woodland: { name: 'Skull Woodland', text: 'You cannot see it. That is rather the point.', glow: '#c8e07a', gloss: .12, art: 1.15 },
  hotrod: { name: 'Hot Rod', text: 'It goes no faster. It looks faster.', glow: '#ff9a2a', gloss: 1.1, art: .4 },
  gold: { name: 'Solid Gold', text: 'A thousand songs of overtime.', glow: '#ffd86a', gloss: 1, art: .42 },
  diamond: { name: 'Diamond', text: 'Hardest thing known to man, after the solo.', glow: '#bfe8ff', gloss: 1.2, art: .26 },
  blackopal: { name: 'Black Opal', text: 'Whatever is in there, it moves when you do.', glow: '#c07aff', gloss: 1.2, art: .55 },
};
/** metal + rough: the plating. gloss: lacquer sharpness. inner: how much the body glows by itself. cap: colour of the stud. */
export const GEM_LOOKS = {
  steel: { name: 'Cut Steel', text: 'Standard issue. Sharp corners.', metal: '#c9c6c0', rough: .20, gloss: 1, inner: .30, cap: '#3a3836' },
  brass: { name: 'Brass Knuckles', text: 'They leave a mark, then a tan line.', metal: '#e0a548', rough: .24, gloss: .9, inner: .28, cap: '#5a3b12' },
  bone: { name: 'Knucklebones', text: 'Roll them. See who loses a finger.', metal: '#e6dabd', rough: .75, gloss: .45, inner: .26, cap: '#8f8468' },
  obsidian: { name: 'Obsidian', text: 'Black glass with something lit inside.', metal: '#2c2a30', rough: .08, gloss: 1.5, inner: .55, cap: '#0b0a0c' },
  candy: { name: 'Poisoned Candy', text: 'Hard shell. Harder centre.', metal: '#f2ece2', rough: .12, gloss: 1.7, inner: .42, cap: '#d8d0c2' },
  blood: { name: 'Dried Ketchup', text: 'Dark red plating. It was a long drive.', metal: '#7d1a12', rough: .3, gloss: 1, inner: .30, cap: '#2a0705' },
};
/** core/mid/edge: flame colours from hot to cold. lane: how much of the fret colour bleeds in. smoke: black tips. height, sparks multiply. */
export const FLAME_LOOKS = {
  hellfire: { name: 'Hellfire', text: 'The classic. Smells of eyebrows.', core: '#fff0c0', mid: '#ff8a1e', edge: '#c01804', lane: .15, smoke: .2, height: 1, sparks: 1 },
  lanes: { name: 'Gel Pack', text: 'Every fret burns in its own colour.', core: '#ffffff', mid: '#ffffff', edge: '#808080', lane: 1, smoke: 0, height: 1, sparks: 1 },
  arterial: { name: 'Arterial Spray', text: 'Red, and it keeps coming.', core: '#ff8a70', mid: '#e01208', edge: '#3a0000', lane: 0, smoke: .1, height: 1.1, sparks: 1.3 },
  ghost: { name: 'Corpse Candle', text: 'Cold fire. The note was already dead.', core: '#ffffff', mid: '#a9c8d8', edge: '#2a3a52', lane: 0, smoke: 0, height: 1.25, sparks: .7 },
  ink: { name: 'Black Flame', text: 'Burns dark with a red lining.', core: '#ff4a20', mid: '#7a0c04', edge: '#120304', lane: 0, smoke: 1, height: 1.15, sparks: .8 },
  gold: { name: 'Burning Money', text: 'Yours, technically.', core: '#fffbe0', mid: '#ffc23a', edge: '#8a4a08', lane: 0, smoke: 0, height: .9, sparks: 2 },
};
export const HIGHWAY_LOOKS = { board: BOARD_LOOKS, gems: GEM_LOOKS, flames: FLAME_LOOKS };
/** Known key, or a stable stand-in for an unknown one, so a stale save never breaks the highway. */
export function resolveLook(kind, key) {
  const set = HIGHWAY_LOOKS[kind], ids = Object.keys(set); if (set[key]) return key; if (!key || key === 'default') return ids[0];
  const k = String(key).toLowerCase(); for (const id of ids) if (k.includes(id) || id.includes(k)) return id;
  let h = 7; for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return ids[h % ids.length];
}
