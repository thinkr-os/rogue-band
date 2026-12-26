import { settings } from '../../core/settings.js';
import { Board } from './board.js';
import { BOARD, boardToScreen, highwayLayout } from './layout.js';
import { raidAtlas } from './raid-art.js';
import { glyphAtlas, iconTexture, noiseTexture } from './textures.js';

export { highwayLayout, boardToScreen, BOARD, lookahead, boardSpeed } from './layout.js';
export { HIGHWAY_LOOKS, BOARD_LOOKS, GEM_LOOKS, FLAME_LOOKS } from './looks.js';
export { drawIcon, ICONS as HIGHWAY_ICONS } from './icons.js';

let assets = null;
const loadAssets = async () => assets ??= { noise: noiseTexture(), icons: iconTexture(), glyphs: await glyphAtlas(), raid: await raidAtlas() };

/**
 * @param {{engine:{overlay:{scene, camera}, renderer}, playerCount?:number}} opts  playerCount boards are built up front so attaching one later compiles nothing.
 * Settings read live: noteSpeed, highwayTilt, leftyFlip, colorblind, judgementText, reduceFlashing, cameraShake, and highwayCurve (0..1, undeclared default .25).
 */
export async function createHighway({ engine, playerCount = 1 }) {
  const a = await loadAssets(), { scene, camera } = engine.overlay, renderer = engine.renderer, boards = [];
  for (let i = 0; i < Math.max(1, playerCount); i++) { const b = new Board({ renderer, assets: a, slot: i }); b.player = i; scene.add(b.group); boards.push(b); b.warm = 0; }
  return new Highway(engine, camera, boards);
}

class Highway {
  /** Normalised HUD rects for the current mode, see layout.js. Replaced (never mutated) when the framing changes. */
  layout = null; stats = { cpuMs: 0, notes: 0 };
  constructor(engine, camera, boards) { this.engine = engine; this.camera = camera; this.boards = boards; this.key = ''; this.extra = { speed: 1 }; this.idle = 0; this.off = [
      engine.on?.('tier', () => { this.idle = 0; for (const b of boards) b.warm = 12; }),
      engine.on?.('restored', () => { this.idle = 0; this.camera = engine.overlay.camera; for (const b of boards) { b.renderer = engine.renderer; b.warm = 12; } this.key = ''; }), // new device, maybe another backend and clip range
    ]; this.#frame(true); }
  /**
   * look: {board, gems, flames} keys from looks.js. x: optional centre override, 0..1 of the screen width. rival: draw this one as the small opponent board.
   * trainer: the Trainer of a training session, for the notes a riff is about. A raid needs nothing here: session.raid is picked up whenever it appears.
   */
  attach(player, session, { look, rival = false, x, noteSpeed = 1, trainer } = {}) {
    const b = this.boards[player]; if (!b) return; if (look) b.setLook(look); b.attach(session, { rival, trainer }); b.x = x; b.speedMod = noteSpeed; this.key = '';
  }
  detach(player) { const b = this.boards[player]; if (b?.session) { b.detach(); this.key = ''; } }
  /** Applies to one player, or to both when `player` is omitted. */
  setLook(look, player) { this.boards.forEach((b, i) => { if (player === undefined || player === i) b.setLook(look); }); }
  /** Screen position (0..1, origin top-left) of a point on a player's board: lane 0..4, d units ahead of the strike line. */
  toScreen(player, lane = 2, d = 0, y = 0, out) { const b = this.boards[player]; return boardToScreen(b.view, b.laneX[lane], y, d, out); }
  #frame(force) {
    const c = this.engine.renderer.domElement, on = this.boards.filter(b => b.session), rival = on.some(b => b.rival), mode = on.length > 1 ? rival ? 'battle' : 'duo' : 'solo';
    const aspect = c.width / Math.max(1, c.height), tilt = settings.v.highwayTilt ?? .5, curve = settings.v.highwayCurve ?? .25; this.w = c.width; this.h = c.height; this.tilt = tilt; this.curve = curve; this.dirty = false;
    this.layout = highwayLayout({ aspect, mode, tilt, curve }); let k = 0; const main = this.layout.boards;
    for (const b of this.boards) { const v = (!b.session ? null : b.rival ? main[1] : main[mode === 'battle' ? 0 : k++]) || main[0]; b.frame(b.x === undefined || b.x === 0 ? v : { ...v, cx: b.x, ox: b.x * 2 - 1 }); }
    const v = main[0], cam = this.camera; // keep the overlay camera honest for anything else that lives in that scene
    if (cam) { cam.position.set(0, v.h, BOARD.zs); cam.rotation.set(0, 0, 0); cam.near = 2.2; cam.far = 70; cam.fov = Math.atan(.5 / v.f) * 360 / Math.PI; cam.aspect = aspect; cam.updateProjectionMatrix(); }
  }
  /** @param songTime chart time to draw (video offset already applied by the caller) */
  update(show, songTime, input) {
    const t0 = performance.now(), c = this.engine.renderer.domElement; if (this.key === '' || this.w !== c.width || this.h !== c.height || this.tilt !== (settings.v.highwayTilt ?? .5) || this.curve !== (settings.v.highwayCurve ?? .25)) { this.key = 'ok'; this.#frame(); }
    // Idle boards stay in the scene until the engine has certainly compiled them, then stop costing anything.
    if (this.idle < 900) this.idle++; let n = 0;
    for (const b of this.boards) { if (!b.session) { b.group.visible = this.idle < 900; continue; } b.group.visible = true; this.extra.speed = b.speedMod || 1; b.update(show, songTime, input, this.extra); n += b.P.strum.n + b.P.hopo.n + b.P.tap.n + b.P.open.n; }
    this.stats.notes = n; this.stats.cpuMs += (performance.now() - t0 - this.stats.cpuMs) * .05;
  }
  dispose() { for (const f of this.off) f?.(); for (const b of this.boards) b.dispose(); }
}
