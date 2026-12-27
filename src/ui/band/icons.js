import { svg } from '../core/dom.js';
import { mark as house } from '../drums/art.js';
/** Marks the print shop had no block for. Same grid and weight as art/icons.js. */
const I = {
  plus: 'M20 4h8v16h16v8H28v16h-8V28H4v-8h16Z',
  piano: 'M4 8h40v32H4V8Zm5 5v22h6V26h-2V13H9Zm12 0v13h-2v9h10v-9h-2V13h-6Zm14 0v13h-2v9h6V13h-4Z',
  bass: 'M33 2l12 5-2 5-5-1-10 14c6 4 7 11 2 16-6 6-15 7-22 3-6-4-6-13-1-18 4-4 9-5 13-4L31 8l2-6ZM18 27a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
  keyboard: 'M2 12h44v26H2V12Zm5 5v5h5v-5H7Zm9 0v5h5v-5h-5Zm9 0v5h5v-5h-5Zm9 0v5h7v-5h-7ZM7 26v7h6v-7H7Zm10 0v7h15v-7H17Zm19 0v7h5v-7h-5Z',
  scissors: 'M10 4a8 8 0 0 1 6 13l6 6L40 4h6L28 25l18 19h-6L22 29l-6 5a8 8 0 1 1-4-3l6-7-6-6A8 8 0 1 1 10 4Zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0 25a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  headphones: 'M24 4c12 0 21 9 21 21v11c0 4-3 7-7 7h-4V26h5v-1c0-9-6-15-15-15S9 16 9 25v1h5v17h-4c-4 0-7-3-7-7V25C3 13 12 4 24 4Z',
  words: 'M3 8h42v24H27l-9 10V32H3V8Zm7 6v4h28v-4H10Zm0 8v4h19v-4H10Z',
  note2: 'M18 6l24-4v29a7 6 0 1 1-5-6V13l-14 3v21a7 6 0 1 1-5-6V6Z',
  diamond: 'M12 5h24l10 13-22 26L2 18 12 5Zm2 5-6 7h8l4-7h-6Zm11 0 4 7h11l-5-7H25ZM9 21l11 14-4-14H9Zm12 0 3 12 4-12h-7Zm12 0-4 14 11-14h-7Z',
  ambulance: 'M2 12h28v7h8l8 9v11h-5a6 6 0 0 1-11 0H19a6 6 0 0 1-11 0H2V12Zm11 4v4H9v5h4v4h5v-4h4v-5h-4v-4h-5Zm17 8v6h11l-5-6h-6ZM13.500 34a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm22 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  zombie: 'M20 46V30l-9-4-3-13 5-1 2 9 3 1-1-15h5l2 13h2l1-15h5l1 16 2 1 3-11 5 1-3 17-7 8v14H20ZM4 42h12v4H4v-4Zm29 0h11v4H33v-4Z',
  rope: 'M4 10h13a14 14 0 0 1 14 0h13v5H32c5 8 4 19-3 26-3 3-8 3-11 0C11 34 10 23 16 15H4v-5Zm20 6c-9 2-10 14-3 21 2 2 4 2 6 0 6-7 6-18-3-21Z',
  anchor: 'M24 2a7 7 0 0 1 3 13v4h8v5h-8v16c6-1 10-4 12-9l-4 1 5-10 6 9-3 0c-2 10-10 15-19 15S7 41 5 31H2l6-9 5 10-4-1c2 5 6 8 12 9V24h-8v-5h8v-4a7 7 0 0 1 3-13Zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  hush: 'M4 17h8L24 6v36L12 31H4V17Zm26 1 4-4 5 6 5-6 4 4-6 6 6 6-4 4-5-6-5 6-4-4 6-6-6-6Z',
};
export const mark = (n, cls = '') => I[n] ? svg(`<svg class="ic ${cls}" viewBox="0 0 48 48" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="${I[n]}"/></svg>`) : house(n, cls);
export const bare = (n) => mark(n).innerHTML;
