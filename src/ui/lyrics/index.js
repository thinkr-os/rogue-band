import { h, text } from '../core/dom.js';
import { highwayLayout } from '../../render/highway/layout.js';
import css from './lyrics.css';
import { Strip } from './strip.js';
/** Words on screen for whoever is in the room: a plugin of createUI. Needs app.lyrics (src/lyrics). Nobody has to join as a singer; where somebody does, the pitch lane already has the words. */
const NOT_IN = new Set(['live', 'training', 'tutorial', 'karaoke']), NOTE = { wait: 'I have not listened to the words of this one yet. They come next.', none: 'Nobody sings in this one.', off: 'The words cannot be worked out on this PC yet.' };
function mount(ctx) {
  const { app, S } = ctx, strip = new Strip(); let song = null, turn = 0, up = false; ctx.root.insertBefore(strip.el, ctx.hud.el.nextSibling);
  const wanted = () => !!song && S.get('lyrics') === true, playing = () => app.state === 'playing' || app.state === 'paused';
  const place = () => { const z = highwayLayout({ aspect: innerWidth / innerHeight }).zones.top, y = (z.y * innerHeight) + 4.6 * ctx.rem; strip.place({ x: z.x * innerWidth, y, w: z.w * innerWidth }, ctx.rem); return (y + strip.height * ctx.rem) / innerHeight; };
  /** The big calls over the neck move down while the strip is there. */
  const sync = () => { const on = wanted() && playing() && !!(strip.sheet || strip.say); if (on) ctx.stripEnd = place() + .008; else ctx.stripEnd = 0; if (on !== up) { up = on; strip.show(on); ctx.hud.layout(); } };
  const load = async () => { const mine = ++turn, s = song; if (!wanted()) return sync(); const sheet = await app.lyrics?.get(s.meta.id, s.chart).catch(e => { console.warn(e); return null; }); if (mine !== turn) return; const can = sheet || await app.lyrics?.finder?.ready().catch(() => false); if (mine !== turn) return; strip.set(sheet, sheet ? NOTE.none : can ? NOTE.wait : NOTE.off); sync(); };
  const offs = [
    app.on('song', ({ meta, chart }) => { const rq = app.request || {}, sings = app.sessions.some(x => x.track === 'vocals' || x.part === 'vocals' || x.singer); song = meta?.id && !meta.clip && !NOT_IN.has(rq.mode) && !sings ? { meta, chart } : null; strip.set(null); up = false; strip.show(false); load(); }),
    app.on('state', (st) => { strip.el.classList.toggle('paused', st === 'paused'); if (!playing() && st !== 'loading') { song = null; turn++; } sync(); }),
    app.on('frame', (show) => { if (!up) return; strip.update(show.songTime); if (strip.say && show.songTime > 4) { strip.set(null); sync(); } }), S.on('lyrics', load),
  ];
  const resize = () => { if (up) { sync(); ctx.hud.layout(); } }; addEventListener('resize', resize); ctx.lyrics = strip;
  return { dispose() { for (const f of offs) f?.(); removeEventListener('resize', resize); strip.el.remove(); } };
}
/** One row on the pause page, so it can be switched while everybody is already singing. */
function pause(ctx) { const rq = ctx.app.request || {}; if (NOT_IN.has(rq.mode)) return []; const val = h('b'), draw = () => text(val, ctx.S.get('lyrics') ? 'On' : 'Off'), flip = () => { ctx.S.set('lyrics', !ctx.S.get('lyrics')); draw(); ctx.sfx('confirm'); }; draw(); return [{ el: h('div.opt', null, h('span.grow', null, 'Lyrics on screen'), val), confirm: flip, alt1: flip, alt2: flip, legend: { confirm: 'Switch' } }]; }
export const LYRICS = { css, mount, pause };
