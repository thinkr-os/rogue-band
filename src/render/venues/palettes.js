import { Color } from 'three/webgpu';
/** Front light on the players. It leans away from the gels: near white against warm ones, straw against cold ones, so skin and cloth keep their own colour. */
const KEY_COOL = new Color(1, .95, .89), KEY_WARM = new Color(1, .87, .71);
/** Gel choices. Every look uses two colours plus white, the way a touring LD programs a song. Green never appears: it belongs to Villainy. */
const P = (name, a, b, c, tags) => ({ name, a: new Color(...a), b: new Color(...b), c: new Color(...c), key: a[0] > a[2] ? KEY_COOL : KEY_WARM, tags });
export const PALETTES = [
  P('arterial', [1, .025, .008], [.72, .87, 1], [1, .4, .07], 'foundry cathedral coast'),
  P('furnace', [1, .24, .015], [1, .025, .008], [.8, .9, 1], 'foundry coast cabin'),
  P('petrol', [.01, .36, .72], [1, .3, .03], [1, .82, .6], 'foundry coast cabin lookout'),
  P('steel', [.66, .83, 1], [.03, .1, 1], [1, .03, .01], 'foundry cathedral lookout'),
  P('nocturne', [.035, .11, 1], [.45, .86, 1], [1, .03, .015], 'cathedral coast cabin lookout'),
  P('ultraviolet', [.36, .03, 1], [1, .025, .2], [1, .74, .42], 'cathedral coast'),
  P('vigil', [1, .5, .16], [.3, .02, .9], [1, .85, .62], 'cathedral cabin'),
  P('bone', [1, .74, .44], [1, .025, .008], [.05, .1, 1], 'cathedral foundry'),
  P('magenta', [1, .02, .34], [.04, .09, 1], [1, .84, .6], 'coast'),
  P('sundown', [1, .33, .05], [.85, .03, .3], [.5, .75, 1], 'coast cabin lookout')
];
export const VILLAINY = P('villainy', [.36, 1, .02], [.05, .5, .02], [.85, 1, .6], '');
export const ENCORE = P('encore', [1, .56, .18], [1, .86, .66], [1, .03, .01], '');
export const MENU = P('menu', [1, .03, .01], [1, .45, .12], [.6, .8, 1], '');
export const WHITE = new Color(.86, .93, 1), WARM = new Color(1, .8, .56);
