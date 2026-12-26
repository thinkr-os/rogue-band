import { Emitter } from '../core/events.js';
import { h, toggle } from './core/dom.js';
import { Focus } from './core/focus.js';
import { UIInput } from './core/input.js';
import { Legend } from './core/legend.js';
import { Toasts, Dialogs } from './core/overlays.js';
import { Router } from './core/router.js';
import { loadTextures, paintWall } from './art/textures.js';
import { loadFonts } from './art/fonts.js';
import { SCREENS, GAME_SCREENS, STYLES } from './screens/index.js';
import { EXTRA } from './screens/menu.js';
import { CATEGORIES } from './data/options.js';
import { createHud } from './hud/index.js';
import { makeSfx } from './core/sfx.js';
import { watchLive } from './screens/live.js';
import { dropMusic } from './core/drop.js';

/**
 * createUI({app, root, plugins}) → UI
 *   plugins: [{ screens?: {id: factory}, css?: string, category?: settings category, menu?: menu line(s), mount?(ctx) → {dispose?()}, pause?(ctx) → rows for the pause menu }]   screens of other modules (drums, band), registered before the first one opens
 *   go(id, params) back() toast(text, kind) ask({title, text, options}) → Promise   current screen: ui.screen
 *   opaque: true while a menu fully covers the 3D canvas (the app may skip rendering the venue)
 *   viewport: null, or {x, y, w, h} in CSS pixels of the hole a menu leaves for the 3D view (shop, title). Event 'viewport' fires when it changes.
 *   events: screen(id) · viewport(rect|null) · preview({kind, id}|null) from the shop
 * The UI drives itself from app events ('state', 'input', 'frame', 'loading', 'results', 'toast', ...). Nothing needs to be called per frame.
 */
export function createUI({ app, root, plugins = [] }) {
  for (const p of plugins) { Object.assign(SCREENS, p.screens); if (p.category && !CATEGORIES.some(c => c.id === p.category.id)) CATEGORIES.splice(-2, 0, p.category); for (const m of [].concat(p.menu || [])) if (!EXTRA.some(e => e.id === m.id)) EXTRA.push(m); }
  const doc = document.documentElement, S = app.settings, ui = new Emitter();
  const style = document.createElement('style'); style.textContent = [STYLES, ...plugins.map(p => p.css || '')].join('\n'); document.head.append(style);
  const wallCanvas = document.createElement('canvas'); wallCanvas.width = 1720; wallCanvas.height = 720;
  const host = h('div.screens'), gv = h('div#gv', { 'data-back': 'none' }, h('div.wall', null, wallCanvas), h('div.scrim'));
  root.append(gv);

  const rem = () => { const s = Math.min(innerHeight / 60, innerWidth / 100) * Math.max(.7, Math.min(1, S.get('uiScale') || 1)); doc.style.fontSize = s.toFixed(3) + 'px'; ui.rem = s; };
  rem();
  const applyPrefs = () => {
    toggle(doc, 'cb', S.get('colorblind')); toggle(doc, 'contrast', S.get('highContrast'));
    const calm = S.get('reduceMotion'); toggle(doc, 'calm', calm === true || (calm !== false && matchMedia('(prefers-reduced-motion: reduce)').matches)); toggle(doc, 'noflash', S.get('reduceFlashing'));
  };
  applyPrefs(); S.on('change', ({ key }) => { applyPrefs(); if (key === 'uiScale') { rem(); router.cur?.resize?.(); } });

  const sfx = makeSfx(app), toasts = new Toasts(), dialogs = new Dialogs(sfx);
  const ctx = {
    app, ui, S, sfx, plugins, root: gv, toast: (t, k) => { if (toasts.show(t, k)) sfx('deny'); }, ask: (o) => dialogs.ask(o), get x() { return ctx._x ??= app.modes?.extras?.({ profile: app.profile, library: app.library }) || {}; },
    get powers() { return app.game?.POWERS || {}; }, get modifiers() { return app.game?.MODIFIERS || {}; },
    /** The same tables in the words of whoever plays: a drummer has pads, not strings, and cannot sign everything. */
    powersFor: (track) => track === 'drums' && app.game?.DRUM_POWERS || ctx.powers, modifiersFor: (track) => track === 'drums' && app.game?.DRUM_MODIFIERS || ctx.modifiers,
    focus: (o = {}) => new Focus({ sfx, ...o, onChange: (it, i) => { o.onChange?.(it, i); ctx.relegend(); } }),
    relegend: () => { legend.set(dialogs.active ? dialogs.active.legend : router.cur?.legend?.() ?? null); },
    go: (id, p, o) => { sfx('confirm'); router.go(id, p, o); }, back: () => goBack(), reset: (ids, p) => router.reset(ids, p), get rem() { return ui.rem; }, get narrow() { return innerWidth / innerHeight < 1.9; }, closeDialog: () => dialogs.close(),
    /** Every "start a song" goes through here so the reason for a refusal is always shown. */
    play: (req) => { if (!req?.songId) { ctx.toast('That gig has no song yet. Add some music first.', 'warn'); return; } sfx('start'); app.play(req); },
  };
  const router = new Router({
    host, screens: SCREENS, make: (def, params, entry) => def(ctx, params, entry),
    onChange: (s) => { gv.dataset.back = s.backdrop || 'wall'; ui.opaque = gv.dataset.back === 'wall'; ui.screen = s.id; ctx.relegend(); requestAnimationFrame(syncViewport); ui.emit('screen', s.id); },
  });
  ctx.router = router; ui.router = router; ui.ctx = ctx;
  const syncViewport = () => { const v = router.cur?.viewport; let r = null; if (v?.isConnected) { const b = v.getBoundingClientRect(); r = { x: b.x, y: b.y, w: b.width, h: b.height }; } const k = JSON.stringify(r); if (k !== ui._vp) { ui._vp = k; ui.viewport = r; ui.emit('viewport', r); } };

  const goBack = () => { if (router.cur?.back?.()) return; if (router.stack.length > 1) { sfx('back'); router.back(); } };
  const inGame = () => router.id === 'play';
  const input = new UIInput(app, gv, {
    wants: () => ({ repeat: router.cur?.repeat || NONE, playing: inGame() && !dialogs.active }),
    nav: (dir, info) => {
      if (dialogs.active) { legend.press(dir); return dialogs.nav(dir); } const s = router.cur; if (!s) return; legend.press(dir);
      if (s.nav?.(dir, info)) return; if (s.focus) { if (dir === 'up' || dir === 'down') { s.focus.move(dir === 'up' ? -1 : 1); return; } if (dir === 'home') { s.focus.to(0); return; } if (dir === 'end') { s.focus.to(s.focus.items.length - 1); return; } if (s.focus.nav(dir)) { ctx.relegend(); return; } }
      if (dir === 'back') goBack();
    },
    whammy: (v, dt) => { if (!dialogs.active) router.cur?.whammy?.(v, dt); }, raw: (e) => router.cur?.raw?.(e),
    key: (e) => !dialogs.active && router.cur?.key?.(e), wheel: (e) => router.cur?.wheel?.(e),
  });
  const legend = new Legend(input, () => app.input?.keyLabels?.()), hud = createHud(ctx), lock = h('div.soundlock.tape.red', { hidden: true }, 'Click once or press a key to switch the sound on');
  gv.append(hud.el, host, legend.el, dialogs.host, toasts.el, lock); dialogs.onchange = () => ctx.relegend(); ctx.legend = legend; ctx.hud = hud; ctx.input = input;
  new MutationObserver(() => ctx.relegend()).observe(doc, { attributes: true, attributeFilter: ['data-device'] });

  const syncLock = () => { lock.hidden = !app.audioLocked || router.id === 'title' || !router.cur; }; app.on('audioLocked', syncLock); ui.on('screen', syncLock);
  app.on('toast', ({ text, kind }) => toasts.show(text, kind));
  // What the machine is busy with when picture or sound stand still for a moment.
  const watchEngine = (e) => { if (!e?.on || e === watchEngine.seen) return; watchEngine.seen = e; e.on('tier', () => { if (e.venue && e.compiled) toasts.show('Changing the picture quality. It stands still for a few seconds.'); }); e.on('restored', () => toasts.show('The graphics card needed a restart. The picture is back in a few seconds.', 'warn')); };
  app.on('engine', watchEngine); watchEngine(app.engine); const MUTE = 'The sound has stopped. Getting it back.'; app.audio?.on?.('output', ({ ok }) => { if (ok) { toasts.drop(MUTE); toasts.show('The sound is back.', 'good'); } else toasts.show(MUTE, 'warn', 60000); });
  app.on('frame', (show) => { if (app.state === 'playing' || app.state === 'paused') hud.update(show); router.cur?.frame?.(show); });
  app.on('session', (s) => hud.attach(s)); app.on('song', (s) => hud.song(s));

  // Loading, playing, paused and results sit on top of whichever menu the song was started from; quitting returns there.
  const gameScreen = (id, params) => router.go(id, params, { replace: GAME_SCREENS.has(router.id) });
  app.on('state', (st) => {
    app.input?.setMode?.(st === 'playing' ? 'play' : 'menu'); if (st !== 'paused') hud.paused(false); dialogs.close();
    if (st === 'loading') { hud.show(false); gameScreen('loading'); } else if (st === 'playing') { gameScreen('play'); hud.show(true); } else if (st === 'paused') { hud.paused(true); gameScreen('pause'); }
    else if (st === 'menu') { hud.show(false); while (GAME_SCREENS.has(router.stack.at(-1)?.id) && router.stack.length > 1) router.stack.pop(); if (GAME_SCREENS.has(router.cur?.id)) router.reload(); }
  });
  app.on('results', (r) => { hud.show(false); gameScreen('results', r); });
  addEventListener('resize', () => { rem(); router.cur?.resize?.(); hud.layout(); syncViewport(); });

  watchLive(ctx); const undrop = dropMusic(ctx, gv), mounted = plugins.map(p => p.mount?.(ctx));
  // Writing parts in the background is a setting, so it survives restarts; the library screen shows how far it is.
  const syncBg = () => app.analyzeInBackground?.(S.get('backgroundAnalysis') !== false); S.on('backgroundAnalysis', syncBg);
  let last = performance.now(); const loop = (now) => { if (ui.dead) return; requestAnimationFrame(loop); const dt = Math.min(.1, (now - last) / 1000); last = now; if (inGame()) return; input.tick(dt); router.cur?.tick?.(dt); }; requestAnimationFrame(loop);
  ui.ready = (async () => { await Promise.all([loadFonts(), loadTextures()]); router.reset('title'); syncBg(); requestAnimationFrame(() => { paintWall(wallCanvas); gv.classList.add('ready'); }); })();
  Object.assign(ui, { go: ctx.go, back: goBack, toast: ctx.toast, ask: ctx.ask, hud, dispose() { ui.dead = true; for (const m of mounted) m?.dispose?.(); undrop(); input.dispose(); gv.remove(); style.remove(); } });
  return ui;
}
const NONE = new Set();
