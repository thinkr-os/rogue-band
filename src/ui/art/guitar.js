import { svg } from '../core/dom.js';
/** The guitar as the player sees it: neck to the left, body to the right. Every control is a group with data-c, lit by classes. */
const FRET = ['green', 'red', 'yellow', 'blue', 'orange'], VAR = { green: '--g', red: '--r', yellow: '--y', blue: '--b', orange: '--o' };
const BODY = 'M688 206C652 196 604 152 584 112C577 95 592 82 613 92C672 122 734 132 800 116C884 94 960 52 1046 66C1132 82 1168 158 1164 236C1160 330 1112 398 1030 402C948 406 890 368 818 346C768 332 718 346 668 376C646 388 628 374 640 352C660 316 690 290 700 258Z';
let uid = 0;
export function guitarArt() {
  const id = 'gt' + (++uid), dot = (name, col, r, s = 8) => `<pattern id="${id}${name}" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="${col}"/></pattern>`;
  const frets = FRET.map((c, i) => `<g class="gc fr" data-c="${c}" style="--c:var(${VAR[c]})" transform="translate(${206 + i * 66} 230)"><rect class="halo" x="-33" y="-46" width="66" height="92" rx="10"/><rect class="b" x="-25" y="-33" width="50" height="66" rx="7"/><rect x="-25" y="-33" width="50" height="13" rx="6" fill="#fff" opacity=".35"/></g>`).join('');
  const round = (c, x, y, r, inner) => `<g class="gc rb" data-c="${c}" transform="translate(${x} ${y})"><circle class="halo" r="${r + 12}"/><circle class="b" r="${r}"/>${inner}</g>`;
  const el = svg(`<svg class="guitar" viewBox="0 0 1200 460"><defs>${dot('k', '#0b0a0c', 2.4)}${dot('d', '#5c0c04', 2.8)}</defs>
  <g class="body"><path d="${BODY}" fill="#c4200f" stroke="#0b0a0c" stroke-width="12" stroke-linejoin="round"/><path d="${BODY}" fill="url(#${id}d)" clip-path="inset(58% 0 0 0)"/><path d="M612 104C676 136 744 142 806 128C890 106 966 70 1040 80" fill="none" stroke="#ffd9c4" stroke-width="7" stroke-linecap="round" opacity=".8"/>
  <path d="M740 268C800 262 850 282 900 312S1010 366 1060 344C1010 398 930 388 850 352C800 332 760 330 726 342C710 320 716 284 740 268Z" fill="#0b0a0c"/></g>
  <g class="neck"><path d="M150 196H726V264H150Z" fill="#2c1d14" stroke="#0b0a0c" stroke-width="9"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${540 + i * 21} 198V262" stroke="#cfc3a9" stroke-width="3" opacity=".7"/>`).join('')}<path d="M158 188 40 150C18 144 10 160 26 176L70 214 20 238C8 246 12 262 30 260L158 272Z" fill="#c4200f" stroke="#0b0a0c" stroke-width="10" stroke-linejoin="round"/>${[0, 1, 2, 3, 4, 5].map(i => `<circle cx="${62 + i * 16}" cy="${174 + i * 3.4}" r="6" fill="#cfc3a9" stroke="#0b0a0c" stroke-width="3"/>`).join('')}</g>
  <rect x="770" y="180" width="34" height="92" rx="8" fill="#0b0a0c"/><rect x="1010" y="186" width="34" height="86" rx="6" fill="#cfc3a9" stroke="#0b0a0c" stroke-width="6"/>
  ${frets}
  <g class="gc st" data-c="strum"><rect class="halo" x="826" y="176" width="150" height="104" rx="16"/><rect class="b" x="838" y="212" width="126" height="32" rx="10"/><path class="up" d="M901 150 928 190H874Z"/><path class="dn" d="M901 306 928 266H874Z"/></g>
  <g class="gc wh" data-c="whammy"><path class="halo" d="M1030 262C1044 330 1000 386 912 404" fill="none"/><g class="arm"><path class="b" d="M1030 262C1044 330 1000 386 912 404" fill="none"/><circle cx="908" cy="405" r="14" fill="#efe6d2" stroke="#0b0a0c" stroke-width="5"/></g></g>
  ${round('star', 1070, 150, 21, '<path d="M0-12 3.500-4 12-3.500 5.500 2 7.500 11 0 6-7.500 11-5.500 2-12-3.500-3.500-4Z" fill="#0b0a0c"/>')}${round('power', 1110, 214, 19, '<path d="M3-12-7 2H-1L-3 12 7-3H1Z" fill="#0b0a0c"/>')}${round('pause', 1098, 280, 16, '<path d="M-6-7H-2V7H-6ZM2-7H6V7H2Z" fill="#0b0a0c"/>')}
  <g class="gc ti" data-c="tilt"><path class="halo" d="M92 128C96 78 130 40 186 24" fill="none"/><path class="b" d="M92 128C96 78 130 40 186 24" fill="none"/><path class="b2" d="M176-2 214 14 184 46Z"/></g></svg>`);
  const parts = {}; for (const g of el.querySelectorAll('[data-c]')) parts[g.dataset.c] = g; const arm = el.querySelector('.arm'), neck = el, last = {};
  const cls = (k, c, on) => { const key = k + c; if (last[key] === on) return; last[key] = on; parts[k]?.classList.toggle(c, on); };
  return {
    el, parts,
    /** ask: the control being asked for. */
    ask(control) { for (const k in parts) cls(k, 'ask', !!control && (k === control || (k === 'strum' && control.startsWith('strum')))); cls('strum', 'ask-up', control === 'strumUp'); cls('strum', 'ask-dn', control === 'strumDown'); el.classList.toggle('asking', !!control); el.classList.toggle('raise', control === 'tilt'); },
    /** Live state: mask, strum (-1|0|1), whammy 0..1, tilt 0..1, on: Set of button controls held right now. */
    live({ mask = 0, strum = 0, whammy = 0, tilt = 0, tiltActive = false, on } = {}) { FRET.forEach((c, i) => cls(c, 'lit', !!(mask >> i & 1))); cls('strum', 'lit-up', strum < 0); cls('strum', 'lit-dn', strum > 0); cls('whammy', 'lit', whammy > .1); const w = Math.round(whammy * 40) / 40; if (last.w !== w) { last.w = w; arm.style.transform = `rotate(${(-w * 9).toFixed(1)}deg)`; } cls('tilt', 'lit', !!tiltActive); const t = Math.round(tilt * 40) / 40; if (last.t !== t) { last.t = t; neck.style.setProperty('--tilt', (t * 11).toFixed(1) + 'deg'); } for (const c of ['star', 'power', 'pause']) cls(c, 'lit', !!on?.has?.(c)); },
    done(set) { for (const k in parts) cls(k, 'done', k === 'strum' ? set.has('strumUp') && set.has('strumDown') : set.has(k)); },
    flash(k) { const p = parts[k === 'strumUp' || k === 'strumDown' ? 'strum' : k]; if (!p) return; p.classList.remove('pop'); void p.getBBox?.(); p.classList.add('pop'); },
  };
}
/** Follows InputEvents and keeps a guitarArt() in sync, for screens that show "this is you" feedback. */
export function guitarFollower(art, player = 0) {
  const s = { mask: 0, strum: 0, whammy: 0, tilt: 0, tiltActive: false, on: new Set() }; let st = 0; const push = () => art.live(s), pulse = (c) => { s.on.add(c); push(); setTimeout(() => { s.on.delete(c); push(); }, 220); };
  return (e) => { if (e.player !== undefined && e.player !== player && player >= 0) return; if (e.type === 'fret') s.mask = e.mask ?? (e.down ? s.mask | 1 << e.lane : s.mask & ~(1 << e.lane)); else if (e.type === 'strum') { s.strum = e.dir; clearTimeout(st); st = setTimeout(() => { s.strum = 0; push(); }, 130); } else if (e.type === 'whammy') s.whammy = e.value; else if (e.type === 'tilt') { s.tilt = e.value; s.tiltActive = e.active; } else if (e.type === 'star') { if (e.via !== 'tilt') pulse('star'); } else if (e.type === 'power' || e.type === 'pause') pulse(e.type); else return; push(); };
}
