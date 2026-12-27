import { h, fill, text, toggle } from '../core/dom.js';
import { num, pct, plural } from '../core/fmt.js';
import { big, needSound, say } from '../drums/parts.js';
import { mark } from './icons.js';
import { seed } from './options.js';
import { density, lines, loudest, partState, playable, singable } from './parts.js';
import { FOLLOWS, PART_ICON, PART_NAME, SOURCE, SOURCES } from './words.js';
import { PHASE, hear, isAbort, metaOf, sumsOf } from './shared.js';
/**
 * "The Parts": what is in a song, when, and what your guitar plays along with. Every choice can be heard before it is made.
 * params: {id}
 */
const LEN = 12, SOURCE_ICON = { auto: 'crown', guitar: 'guitar', keys: 'piano', bass: 'bass', classic: 'disc', mix: 'disc', other: 'note', vocals: 'mic', drums: 'drum' }, NEEDS = { auto: ['guitar', 'keys', 'other', 'bass'], guitar: ['guitar'], keys: ['keys'], bass: ['bass'] };
const wanted = (ctx, meta) => meta.guitarSource || 'default';
export function parts(ctx, params = {}) {
  seed(ctx.S); const { app, S } = ctx, lib = app.library, sums = sumsOf(ctx), meta0 = metaOf(ctx, params.id), focus = ctx.focus(); if (!meta0) return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:6rem' }, 'That song has left the building'), h('p', null, 'Press red to go back.'))), legend: () => ({ back: 'Back' }) };
  let sum = null, chart = null, dead = false, pt = 0, turn = 0, voice = null, job = null, engine = null, use = null, seenAuto = null; const offs = [], cache = new Map(), meta = () => metaOf(ctx, meta0.id) || meta0;
  const sub = h('div.sub', null, `${meta0.title}, ${meta0.artist || 'unknown artist'}`), strips = h('div.pt-strips.paper.ink', { style: '--rot:-.2deg' }), rowsEl = h('div.dk-rows.pt-rows'), title = h('div.sten.pt-t'), copy = h('p.pt-p'), state = h('div.pt-state'), headEl = h('div.pt-head', { hidden: true }), el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Parts'), sub), strips, h('div.cols.pt', null, h('div.col.pt-left', null, h('div.sten.pt-h', null, 'What should your guitar follow?'), rowsEl), h('div.col.pt-right.paper.kraft', { style: '--rot:.5deg' }, title, copy, h('hr.rule'), state)));
  const dur = () => chart?.duration || meta().duration || 180, cur = () => wanted(ctx, meta()), eff = () => cur() === 'default' ? S.get('guitarSource') : cur();

  // ---------- the song as five strips
  const strip = () => {
    const D = dur(), from = chart?.parts?.guitar?.from || [], ex = (t) => { const T = chart?.tracks?.[t]; return T ? (T.expert || T.hard || T.medium || Object.values(T)[0] || []).map(n => n.t) : []; }, P = playable(meta(), sum), row = (k, times, blocks) => { const v = P[k]; return h('div.pt-row', { class: v === false ? 'no' : v === null ? 'dunno' : '' }, h('div.pt-n', null, mark(PART_ICON[k]), h('b', null, PART_NAME[k])), h('div.pt-bar', null, times.length ? density(times, D, ctx.narrow ? 110 : 160).map(x => h('i', { style: `--h:${x.toFixed(2)}` })) : h('span.pt-none', null, v === false ? 'not in this song' : v === null ? 'I have not listened yet' : ''), blocks)); };
    const srcs = h('div.pt-src', null, from.map(s => h('span', { class: 's-' + s.source, style: `left:${(s.t / D * 100).toFixed(2)}%;width:${(Math.max(.2, s.end - s.t) / D * 100).toFixed(2)}%` }, (s.end - s.t) / D > .07 ? h('b.nowrap', null, FOLLOWS[s.source] || s.source) : null)));
    fill(strips, row('guitar', ex('guitar'), from.length ? srcs : null), row('bass', ex('bass')), row('drums', ex('drums')), row('vocals', lines(chart).flatMap(l => l.notes.map(n => n.t))), headEl); toggle(strips, 'real', !!sum?.real);
  };

  // ---------- listening before choosing
  const hush = () => { turn++; clearTimeout(pt); if (voice) { const v = voice; voice = null; try { v.g.gain.setTargetAtTime(0, v.c.currentTime, .05); v.src.forEach(s => s.stop(v.c.currentTime + .3)); } catch { } } app.previewSong?.(null); headEl.hidden = true; use = null; };
  const taste = async (id) => {
    hush(); const mine = turn; if (id === 'classic' || !sum?.real) { if (id === 'classic' || !sum) app.previewSong?.(meta0.id); return; } const names = NEEDS[id], c = app.audio?.ctx || app.audio?.context; if (!c || !app.stems?.get) return; if (app.audioLocked && !await needSound(ctx)) return;
    let clip = cache.get(id); if (!clip) {
      let st = null; try { st = await app.stems.get(meta0.id, names, { touch: false }); } catch { } if (dead || mine !== turn) return; const have = names.filter(n => st?.parts?.[n]); if (!have.length) { cache.set(id, clip = { none: true }); } else {
        const rate = st.sampleRate, segs = seenAuto || [], lead = id === 'auto' ? segs.find(s => s.source !== 'mix' && s.end - s.t > 6)?.source || have[0] : have[0], loud = st.parts[lead] || st.parts[have[0]], at = id === 'auto' && segs.length ? Math.max(0, segs.find(s => s.source === lead)?.t ?? 0) : loudest(loud.channels[0], rate), n = Math.min(Math.round(LEN * rate), loud.channels[0].length - Math.round(at * rate)), o = Math.round(at * rate), cut = [];
        // Only twelve seconds of each part are kept; the rest goes back to the garbage collector at once.
        for (const k of have) { const on = id === 'auto' ? segs.filter(s => s.source === k).map(s => [s.t, s.end]) : [[0, 1e9]]; if (!on.length && have.length > 1) continue; const b = c.createBuffer(st.parts[k].channels.length, n, rate); st.parts[k].channels.forEach((x, i) => b.copyToChannel(x.subarray(o, o + n), i)); cut.push({ b, on }); } cache.set(id, clip = { at, cut, len: n / rate });
      }
    }
    if (dead || mine !== turn) return; if (clip.none) { text(copy, `${SOURCE[id].text} There is none in this song.`); return; } const g = new GainNode(c, { gain: 0 }), t0 = c.currentTime + .05, vol = .9 * (S.get('volMaster') ?? 1) * (S.get('volMenu') ?? .7); g.connect(c.destination); g.gain.setTargetAtTime(vol, t0, .06); g.gain.setTargetAtTime(0, t0 + clip.len - .6, .15);
    voice = { c, g, src: clip.cut.map(({ b, on }) => { const s = new AudioBufferSourceNode(c, { buffer: b }), m = new GainNode(c, { gain: 0 }); for (const [a, z] of on) { if (z <= clip.at || a >= clip.at + clip.len) continue; m.gain.setTargetAtTime(1, t0 + Math.max(0, a - clip.at), .02); m.gain.setTargetAtTime(0, t0 + z - clip.at, .02); } s.connect(m).connect(g); s.start(t0); s.onended = () => m.disconnect(); return s; }) }; use = { at: clip.at, len: clip.len, t0: performance.now() + 50 }; headEl.hidden = false;
  };
  const audition = (id) => { clearTimeout(pt); pt = setTimeout(() => { if (!dead) taste(id); }, 620); };

  // ---------- choosing
  const choose = async (id, all) => {
    if (id === eff() && !all) { ctx.sfx('stamp'); if (cur() === 'default') { await store(id); draw(); } return; } ctx.sfx('stamp'); if (all) { S.set('guitarSource', id); if (cur() !== 'default') await store(null); ctx.toast(`${SOURCE[id].name}, for every song that has no wish of its own.`, 'good'); } else await store(id); if (dead) return; sums.forget(meta0.id); const k = turn; chart = await sums.chart(meta()); sum = await sums.ask(meta()); if (dead) return; if (k === turn) seenAuto = chart?.parts?.guitar?.from || seenAuto; strip(); draw();
  };
  const store = async (source) => { try { if (app.setGuitarSource) { text(copy, 'Writing the part again, with other notes.'); await app.setGuitarSource(meta0.id, source); } else await lib.updateMeta?.(meta0.id, { guitarSource: source }); const m = meta(); if (m && m.guitarSource !== (source || undefined)) m.guitarSource = source || undefined; } catch (e) { if (!isAbort(e)) ctx.toast(e.message, 'error'); } };
  const apart = async () => { if (job) return; if (engine && !engine.ok) return ctx.toast(why(), 'warn'); if (!app.separateNow) return ctx.toast('It happens by itself while you are in the menus. This song comes when its turn comes.'); hush(); job = { p: 0, phase: 'load' }; ctx.sfx('confirm'); status(); try { await hear(ctx, meta0, (p, phase) => { job = { p, phase }; status(); }); ctx.sfx('unlock'); } catch (e) { if (!isAbort(e)) ctx.toast(e.message, 'error'); } job = null; if (dead) return; cache.clear(); await load(); };
  const why = () => engine?.reason === 'no-engine' ? 'This computer has no graphics card the separator can use. Songs play the old way.' : 'The part that takes songs apart is not installed. Open "Full band setup", next to the game, to get it. Until then songs play the old way.';
  const status = async () => {
    const L = lib.songs, real = L.reduce((n, s) => n + (s.parts?.real ? 1 : 0), 0), now = job || (app.separating?.songId === meta0.id ? { p: app.separating.progress || 0, phase: app.separating.phase } : null), st = partState(meta(), sum), goes = engine?.ok !== false && S.get('separateInBackground'); if (now) { let b = state._b; if (!b) { b = state._b = { t: h('b'), p: h('b.sten'), bar: h('i') }; fill(state, h('div.row', null, h('span.grow', null, b.t), b.p), h('div.meter', null, b.bar)); } text(b.t, PHASE[now.phase] || 'Taking it apart'); text(b.p, pct(now.p)); b.bar.style.setProperty('--v', now.p.toFixed(3)); return; }
    state._b = null; fill(state, h('div.pt-s', null, mark(st === 'real' ? 'check' : 'scissors'), h('span', null, st === 'real' ? 'Taken apart. The guitar you mute by missing is the real one.' : st === 'odd' ? 'Somebody wrote this chart by hand. It stays as it is.' : engine && !engine.ok ? why() : 'Still in one piece. The part is guessed from the whole mix.')), real || goes ? h('div.pt-s.dim', null, mark('disc'), h('span', null, `${num(real)} of ${plural(L.length, 'song')} done${app.separating && !job ? ', one on the table right now' : goes && real < L.length ? ', the rest while you are in the menus' : ''}.`)) : null, use_ ? h('div.pt-s.dim', null, mark('bag'), h('span', null, use_)) : null);
  }; let use_ = '';
  const info = (id) => { text(title, id === 'default' ? 'The house rule' : SOURCE[id].name); text(copy, id === 'default' ? `Whatever you chose for every song. Right now that is: ${SOURCE[S.get('guitarSource')].name.replace(/^The /, 'the ').replace(/^What/, 'what')}.` : SOURCE[id].text); };
  const draw = () => {
    const st = partState(meta(), sum), odd = st === 'odd', items = []; if (st !== 'real' && !odd && app.extras && engine?.reason === 'pack-missing') items.push({ ...big('Get Better Notes', () => ctx.go('better'), { cls: 'dk-go', note: 'free, once', legend: { confirm: 'Open' } }), focus: () => { hush(); text(title, 'Better Notes'); text(copy, 'A free extra that splits songs into guitar, bass, drums, keys and voice. You do not have it yet. With it your notes are the ones somebody really played.'); } });
    else if (st !== 'real' && !odd) items.push({ ...big('Take it apart now', apart, { cls: 'dk-go', note: 'about half a minute', legend: { confirm: 'Do it' } }), focus: () => { hush(); text(title, 'Take it apart'); text(copy, 'I split the song into guitar, bass, drums, keys and voice. Then your notes are the ones somebody really played, and you can mute them, sing along or bring a drummer.'); } });
    if (!odd) for (const id of SOURCES) { const has = id === 'auto' || id === 'classic' || !sum?.real || (sum.guitar?.[id] ?? 0) > 0 || known(id), on = id === eff(); const it = { id, el: h('div.opt.dk-row.pt-opt', { class: `${on ? 'on' : ''} ${has ? '' : 'none'}` }, mark(SOURCE_ICON[id], 'bd-di'), h('span.grow.nowrap', null, SOURCE[id].name), h('span.pt-now.mark', null, on ? (cur() === 'default' ? 'house rule' : 'this one') : '')), confirm: () => choose(id), alt1: () => taste(id), alt3: () => choose(id, true), focus: () => { info(id); audition(id); }, legend: { confirm: 'Take it', alt1: 'Hear it', alt3: 'For every song' } }; items.push(it); }
    if (singable(meta()) && singable(meta()) !== 'maybe') items.push({ ...big('Sing it instead', () => ctx.go('sing', { id: meta0.id }), { legend: { confirm: 'Open' } }), focus: () => { hush(); text(title, 'Sing it'); text(copy, 'There is a voice in here. It could be yours.'); } }); if (odd) items.push(big('Back', () => ctx.back(), { legend: { confirm: 'Back' } }));
    const at = focus.current?.id ? items.findIndex(i => i.id === focus.current.id) : focus.current ? Math.min(focus.index, items.length - 1) : items.findIndex(i => i.id === eff()); fill(rowsEl, items.map(i => i.el)); focus.set(items, Math.max(0, st !== 'real' && !focus.current ? 0 : at)); status(); ctx.relegend();
  };
  const known = (id) => !!stemsHave?.includes(id); let stemsHave = null;
  const load = async () => { chart = await sums.chart(meta()); sum = await sums.ask(meta()); if (dead) return; if (eff() !== 'classic') seenAuto = chart?.parts?.guitar?.from || null; strip(); draw(); };
  strip(); draw(); load(); const ask = () => app.stems?.status?.().then(s => { engine = s; if (!dead) draw(); }, () => { }); ask(); offs.push(app.extras?.on('have', ask)); app.stems?.usage?.().then(u => { if (dead || !u) return; stemsHave = u.songs?.find(s => s.songId === meta0.id)?.parts || null; use_ = u.bytes ? `${(u.bytes / 1e9).toFixed(1)} of ${Math.round(u.limit / 1e9)} GB used for parts.` : ''; draw(); }, () => { });
  offs.push(app.on?.('separation', e => { if (dead || job) return; if (e.songId === meta0.id && e.done) { cache.clear(); load(); } else status(); }));
  return {
    el, focus, backdrop: 'wall', get source() { return eff(); }, leave: () => { dead = true; hush(); offs.forEach(f => f?.()); }, legend: () => ({ back: 'Back', move: 'Options', ...focus.current?.legend }), resize: () => strip(),
    tick: () => { if (!use) return; const t = (performance.now() - use.t0) / 1000; if (t > use.len) { use = null; headEl.hidden = true; return; } const w = strips.querySelector('.pt-bar'); if (!w) return; const x0 = w.offsetLeft, W = w.offsetWidth, D = dur(); headEl.style.left = `${x0 + (use.at + Math.max(0, t)) / D * W}px`; },
  };
}
