/** Goodwell, drawn by somebody planning to play all of it. 7 districts in career order. Coordinates in a 480x440 box. */
export const PINS = [[372, 118], [196, 74], [300, 356], [420, 226], [70, 330], [150, 214], [264, 194]];
const K = 'var(--i1)', R = 'var(--i2)';
const hatch = (x, y, w, h, n = 5) => { let d = ''; for (let i = 1; i < n; i++) d += `M${x} ${(y + h * i / n).toFixed(0)}L${x + w} ${(y + h * i / n - 6).toFixed(0)}`; return d; };
export const cityMap = () => {
  let blocks = ''; const B = [[110, 120, 46, 34], [162, 126, 40, 30], [210, 118, 34, 44], [250, 110, 42, 32], [300, 90, 36, 40], [104, 164, 30, 36], [186, 172, 44, 26], [236, 230, 40, 30], [284, 214, 34, 40], [324, 160, 40, 30], [330, 204, 44, 34], [180, 244, 46, 30], [236, 268, 36, 26], [122, 262, 40, 30], [284, 268, 44, 28], [340, 252, 34, 34], [392, 166, 30, 30], [342, 60, 40, 26], [260, 60, 36, 32], [130, 82, 34, 28], [214, 36, 44, 20], [392, 78, 36, 34]];
  for (const [x, y, w, h] of B) blocks += `<path d="M${x} ${y}l${w} -5l3 ${h}l-${w + 1} 6Z"/>`;
  return `<svg class="ill cmap" viewBox="0 0 480 440" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><pattern id="cm" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><circle cx="4" cy="4" r="1.500" fill="${K}"/></pattern></defs>
<path fill="${K}" opacity=".9" d="M0 440V384c30-6 44-26 70-22 22 4 40 34 74 32 40-2 60-26 92-26 26 0 44 26 78 24 40-4 60-40 100-48 28-6 46 2 66-6v102Z"/><path fill="none" stroke="var(--i0)" stroke-width="2.500" d="M20 416c14-8 24-8 36 0s24 8 36 0M150 420c14-8 24-8 36 0s24 8 36 0M300 418c14-8 24-8 36 0s24 8 36 0M390 384c14-8 24-8 36 0"/>
<path fill="none" stroke="${K}" stroke-width="12" opacity=".85" d="M0 150c60 6 70 60 112 104s104 30 116 114"/><path fill="none" stroke="var(--i0)" stroke-width="5" d="M0 150c60 6 70 60 112 104s104 30 116 114"/>
<g fill="none" stroke="${K}" stroke-width="2.200" opacity=".7"><path d="M90 60 400 40M96 110l330 -34M88 160 430 134M80 210l360 -22M110 250l320 -14M120 300l300 -10M160 40l20 320M240 30l14 330M320 24l12 330M400 30l14 290"/></g><g fill="url(#cm)" stroke="${K}" stroke-width="2.200">${blocks}</g>
<path fill="none" stroke="${K}" stroke-width="2.500" d="M150 40c14-22 40-22 50 0M176 30c12-20 42-20 56 2M30 300c10-14 26-16 36-4M22 284c14-18 38-18 50 0"/><path fill="${K}" d="M284 372h40v10h-40zM300 340h8v32h-8z"/>
<g transform="translate(436 60)"><circle r="24" fill="none" stroke="${K}" stroke-width="3"/><path fill="${K}" d="M0-32 7 0H-7Z"/><path fill="${R}" d="M0 32 7 0H-7Z"/></g></svg>`;
};
