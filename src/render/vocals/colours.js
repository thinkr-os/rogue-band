/**
 * The three singers. Chosen by search: far from the five fret colours, from open notes and from Villainy green, and still apart from each other (OKLab ≥ .12)
 * for all three kinds of colour blindness, because they also differ in lightness. Every singer has a shape as well, so colour is never the only clue.
 */
export const SINGERS = [
  { id: 'aqua', name: 'Aqua', hex: '#74efff', shape: 'circle' },
  { id: 'rose', name: 'Rose', hex: '#ff74b8', shape: 'diamond' },
  { id: 'violet', name: 'Violet', hex: '#8d74f0', shape: 'triangle' },
];
/** Outline of a singer's shape for the DOM, drawn in a 24 × 24 box. */
export const SHAPE_PATHS = { circle: 'M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17z', diamond: 'M10.6 2.9a2 2 0 0 1 2.8 0l7.7 7.7a2 2 0 0 1 0 2.8l-7.7 7.7a2 2 0 0 1-2.8 0l-7.7-7.7a2 2 0 0 1 0-2.8z', triangle: 'M10.2 4.2a2.1 2.1 0 0 1 3.6 0l7.4 12.7a2.1 2.1 0 0 1-1.8 3.1H4.6a2.1 2.1 0 0 1-1.8-3.1z' };
const LIN = (v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
/** Hex → linear light. */
export const linear = (hex) => [1, 3, 5].map(i => LIN(parseInt(hex.slice(i, i + 2), 16) / 255));
/**
 * The overlay is tone mapped after everything is drawn, and that would turn these colours pastel. This is the light to put in so that `hex` comes out:
 * the ACES curve of three, backwards. Above a level of about .8 that curve cannot show a strong colour any more (aqua turns white), and a colour that is merely
 * multiplied down changes its hue, so darker shades are mixed towards a second, dark ink of the same colour. `level` 0..1 scales the colour to that brightness first (its largest channel), so a dark glass keeps its hue.
 */
export function ink(hex, level = .9) {
  const c = linear(hex), k = Math.min(1, level / Math.max(...c)), [r, g, b] = c.map(v => v * k), un = (y) => { y = Math.min(.97, Math.max(0, y)); const a = 1 - .983729 * y, q = .0245786 - .432951 * y, d = -.000090537 - .238081 * y; return (-q + Math.sqrt(Math.max(0, q * q - 4 * a * d))) / (2 * a); };
  const x = un(.64304 * r + .31119 * g + .04578 * b), y = un(.05927 * r + .93144 * g + .00929 * b), z = un(.00596 * r + .06393 * g + .93011 * b);
  return [1.76474 * x - .67577 * y - .08897 * z, -.14703 * x + 1.16025 * y - .01322 * z, -.03634 * x - .16244 * y + 1.19877 * z].map(v => Math.max(.0005, v * .6));
}
