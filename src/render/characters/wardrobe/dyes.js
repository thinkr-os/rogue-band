// Colours for everybody. Each dye names a colour per role (see ROLE in ../build/mats.js); a role left out keeps the colour it was made in.
// lame: {on: roles, m metalness, r roughness} weaves metal into the cloth. dirt: more of it than usual.
export const DYES = {
  own: { name: 'As Found', text: 'The colour it was when it was stolen.' },
  oxblood: { name: 'Oxblood', text: 'Hides most things.', main: '#480c0f', second: '#1c1311', leather: '#33100d', metal: '#8a5a3c' },
  moss: { name: 'Bog Moss', text: 'Dyed in a real bog, by accident.', main: '#2c3818', second: '#6b5222', leather: '#2c2c16', metal: '#7d7a48' },
  royal: { name: 'Stolen Royal', text: 'The palace has not noticed yet.', main: '#19245a', second: '#7f6020', leather: '#14183a', metal: '#c39a3e' },
  bone: { name: 'Old Bone', text: 'White, once. So were the teeth.', main: '#8f8267', second: '#3d2a1e', leather: '#6b5f4b', metal: '#9a9082' },
  soot: { name: 'Chimney Soot', text: 'Goes with everything, and then stays on it.', main: '#161619', second: '#56524e', leather: '#101012', metal: '#45444a' },
  mustard: { name: 'Pub Mustard', text: 'Been on the table since 1983.', main: '#7a5a0c', second: '#331d11', leather: '#4a300f', metal: '#8a7344' },
  rust: { name: 'Shipyard Rust', text: 'Not a dye, strictly speaking.', main: '#66290d', second: '#1c363d', leather: '#4e2310', metal: '#96562e' },
  harbour: { name: 'Halifax Harbour', text: 'Teal on a good day. Do not swim in it.', main: '#0d4348', second: '#8c7e60', leather: '#0f3034', metal: '#5f9484' },
  plum: { name: 'Bruised Plum', text: 'Three days old and coming up nicely.', main: '#3b1541', second: '#5f6625', leather: '#2c1532', metal: '#a5a0b4' },
  salmon: { name: 'Tinned Salmon', text: 'Best before the band broke up.', main: '#9c4a42', second: '#2a393f', leather: '#6d302b', metal: '#b0b2b4' },
  fog: { name: 'Sea Fog', text: 'They were on stage the whole time.', main: '#606d77', second: '#222a32', leather: '#434d57', metal: '#a2abb2' },
  hivis: { name: 'High Visibility', text: 'Health and safety insisted. Then it went missing.', main: '#80920c', second: '#8f938f', leather: '#9c3c0c', metal: '#a8acae', dirt: 1.7 },
  gold: { name: 'Fools Gold', text: 'Not worth a penny. Do not tell them.', main: '#c08a2c', second: '#160f0c', leather: '#8a5a1c', metal: '#f0c25e', lame: { on: ['main', 'leather'], m: .85, r: .42 } },
};
/** Cloth patterns, drawn by the material (../pattern.js) over the biggest garments. ink: its two colours on undyed cloth; a dye brings its own. gap: how much lighter or darker than the cloth the ink has to be. */
export const PATTERNS = {
  plain: { name: 'Plain', text: 'Lets the violence speak for itself.' },
  tartan: { name: 'Disputed Tartan', text: 'Three clans have asked for it to be taken off.', ink: ['#5c1410', '#b48a34'] },
  pinstripe: { name: 'Crooked Pinstripe', text: 'For meetings that end with somebody missing.', ink: ['#a39c8e', '#a39c8e'], gap: .34 },
  houndstooth: { name: 'Houndstooth', text: 'The hound wants them back.', ink: ['#8f8574', '#8f8574'], gap: .32 },
  gingham: { name: 'Gingham', text: 'Every picnic so far has ended badly.', ink: ['#938872', '#938872'], gap: .36 },
  argyle: { name: 'Clubhouse Argyle', text: 'Banned from eleven golf clubs, nine of them on sight.', ink: ['#4e1614', '#8f8262'] },
  hazard: { name: 'Hazard Stripes', text: 'You were warned, diagonally.', ink: ['#0b0b0c', '#94700e'], warn: true },
  deckchair: { name: 'Deckchair', text: 'Brighton in August. Collapses without notice.', ink: ['#70211a', '#998d74'], pale: true },
  polka: { name: 'Polka Dots', text: 'Nobody hears a polka dot coming.', ink: ['#968b75', '#968b75'], gap: .36 },
};
