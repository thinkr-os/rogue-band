import { VocalLane } from './lane.js';
export { vocalLayout, bandLayout } from './layout.js';
export { SINGERS, SHAPE_PATHS } from './colours.js';
/**
 * The singing lane on engine.overlay, along the top of the screen.
 *
 *   const lane = createVocalLane({ engine, layout: { boards: 2 } });       // once, before engine.compile(): nothing compiles later
 *   await lane.prepare(session, { boards: 2, names: ['Ana'] });            // on the loading screen. lane.attach(…) does the same without waiting for the font
 *   lane.update(show, show.draw);                                          // every frame, before engine.render
 *   lane.attach(null);
 *
 * `session`: one VocalSession, or an array of up to three on the same song. `layout`: { boards } or a function with the signature of vocalLayout.
 * `lane.box` {x, y, w, h} in 0..1 of the window is the space it takes. Settings read live: reduceFlashing, vocalSpeed (1), vocalTextSize (1), vocalWords (true).
 */
export const createVocalLane = (o) => new VocalLane(o);
