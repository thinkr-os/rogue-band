import { settings } from '../../../core/settings.js';
import { bandLayout } from '../../vocals/layout.js';
import { highwayLayout } from '../layout.js';
import { raidAtlas } from '../raid-art.js';
import { glyphAtlas, iconTexture, noiseTexture } from '../textures.js';
import { DrumBoard } from './board.js';

/**
 * Where every neck on the screen goes. slots: one entry per place, 'guitar' | 'drums' | null. rival: one of two is the small opponent board.
 * One neck and two necks stand exactly where the guitar highway puts them today; three, and any with a singer above, where bandLayout says, which is what the band's HUD uses.
 */
export function neckViews({ aspect, count, rival = false, tilt = .5, curve = .25, vocals = false, upper = false, words = true, textSize = 1 }) {
  if (rival && count === 2 || !vocals && count < 3) return highwayLayout({ aspect, mode: rival && count === 2 ? 'battle' : count > 1 ? 'duo' : 'solo', tilt, curve }); return bandLayout({ aspect, boards: Math.min(3, count), vocals, tilt, curve, upper, words, textSize });
}
/**
 * The drummer's highway, on the same overlay as the guitar's and with the same surface: attach(slot, session, opts), detach(slot), update(show, drawTime, input).
 * guitar: the guitar Highway. Its textures are shared, and while somebody drums beside it this one sets the frames of all necks, because neither can know the other's.
 * `slot` is the place in the row of necks, guitars included, left to right. playerCount: how many drummers at once (a drumming rival counts).
 * Create it before engine.compile(); after that nothing compiles any more. Call update after the guitar highway's.
 */
export async function createDrumHighway({ engine, playerCount = 1, guitar = null }) {
  const assets = guitar?.boards?.[0]?.assets ?? { noise: noiseTexture(), icons: iconTexture(), glyphs: await glyphAtlas(), raid: await raidAtlas() }, boards = [];
  for (let i = 0; i < Math.max(1, playerCount); i++) { const b = new DrumBoard({ renderer: engine.renderer, assets, slot: i }); b.player = i; b.place = -1; engine.overlay.scene.add(b.group); boards.push(b); } return new DrumHighway(engine, guitar, boards);
}

class DrumHighway {
  /** Rects of the row as in ../layout.js (keepOut has one entry per neck), or null while nobody drums. */
  layout = null; stats = { cpuMs: 0, notes: 0 };
  constructor(engine, guitar, boards) {
    this.engine = engine; this.guitar = guitar; this.boards = boards; this.extra = { speed: 1 }; this.idle = 0; this.dirty = true; this.seen = null; this.stage = { vocals: false, upper: false }; this.row = []; const wake = () => { this.idle = 0; for (const b of boards) { b.renderer = engine.renderer; b.warm = 12; } this.dirty = true; };
    this.off = [engine.on?.('tier', wake), engine.on?.('restored', wake)]; const v = neckViews({ aspect: 16 / 9, count: 1 }).boards[0]; for (const b of boards) b.frame(v);
  }
  /** look: {board, gems, flames} from ../looks.js, the player's own. rival: draw it as the small opponent board. noteSpeed: factor. → false when no drum neck is free. */
  attach(slot, session, { look, rival = false, noteSpeed = 1 } = {}) {
    const b = this.boards.find(b => b.session && b.place === slot) || this.boards.find(b => !b.session); if (!b) return false; if (look) b.setLook(look); b.attach(session, { rival }); b.place = slot; b.speedMod = noteSpeed; this.dirty = true; return true;
  }
  detach(slot) { for (const b of this.boards) if (b.session && b.place === slot) { b.detach(); b.place = -1; this.dirty = true; } if (!this.active) this.#release(); }
  get active() { return this.boards.some(b => b.session); }
  setLook(look, slot) { for (const b of this.boards) if (slot === undefined || b.place === slot) b.setLook(look); }
  /** Who sings above the necks: {vocals, upper}, as the band's HUD tells bandLayout. */
  setStage({ vocals = false, upper = false } = {}) { this.stage = { vocals, upper }; this.dirty = true; }
  /** The guitars go back to standing where their own highway puts them. */
  #release() { this.layout = null; if (this.guitar && this.seen) this.guitar.key = ''; this.seen = null; this.dirty = true; }
  #frame(c) {
    const v = settings.v, row = this.row; row.length = 0; for (let i = 0; i < 4; i++) { const g = this.guitar?.boards[i]; if (g?.session) row.push(g); for (const b of this.boards) if (b.session && b.place === i) row.push(b); }
    const rival = row.length === 2 && row.some(b => b.rival), o = this.layout = neckViews({ aspect: c.width / Math.max(1, c.height), count: row.length, rival, tilt: v.highwayTilt ?? .5, curve: v.highwayCurve ?? .25, ...this.stage, words: v.vocalWords !== false, textSize: v.vocalTextSize ?? 1 });
    let k = 0; for (const b of row) b.frame(rival ? o.boards[b.rival ? 1 : 0] : o.boards[Math.min(k++, o.boards.length - 1)]);
    this.w = c.width; this.h = c.height; this.tilt = v.highwayTilt; this.curve = v.highwayCurve; this.words = v.vocalWords; this.text = v.vocalTextSize; this.seen = this.guitar?.layout ?? null; this.dirty = false;
  }
  /** @param songTime chart time to draw (video offset already applied by the caller) */
  update(show, songTime, input) {
    const t0 = performance.now(); if (this.idle < 900) this.idle++; let n = 0, on = false;
    for (const b of this.boards) { if (!b.session) { b.group.visible = this.idle < 900; continue; } on = true; b.group.visible = true; }
    if (on) { const c = this.engine.renderer.domElement, v = settings.v; if (this.dirty || this.w !== c.width || this.h !== c.height || this.tilt !== v.highwayTilt || this.curve !== v.highwayCurve || this.words !== v.vocalWords || this.text !== v.vocalTextSize || (this.guitar && this.seen !== this.guitar.layout)) this.#frame(c); }
    for (const b of this.boards) if (b.session) { this.extra.speed = b.speedMod || 1; b.update(show, songTime, input, this.extra); n += b.shown; }
    this.stats.notes = n; this.stats.cpuMs += (performance.now() - t0 - this.stats.cpuMs) * .05;
  }
  dispose() { for (const f of this.off) f?.(); this.#release(); for (const b of this.boards) b.dispose(); }
}
