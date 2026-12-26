// The walk itself: which doors it starts from, and what it does inside the page. Used by ui-crawl.mjs (a real browser) and ui-dry.mjs (Node, no pixels).
const S = 'dur=16&speed=5&auto=.92&rich=1';
export const RUNS = {
  title: '?' + S, fresh: '?fresh=1&dur=16&speed=5&auto=.92&songs=30', library: `?${S}&screen=library`, takeover: `?${S}&screen=takeover`, heist: `?${S}&screen=heist`, oldheist: `?${S}&heist=old&screen=heist`, versus: `?${S}&screen=versus&two=1`, party: `?${S}&screen=party`, practice: `?${S}&screen=library&p={"mode":"practice"}`,
  jobs: `?${S}&screen=jobs`, setlists: `?${S}&screen=setlists`, shop: `?${S}&screen=shop`, wardrobe: `?${S}&heist=old&screen=wardrobe`, settings: `?${S}&screen=settings`, shed: `?${S}&shed=1&screen=woodshed`, nemeses: `?${S}&shed=1&screen=nemeses`, riffbook: `?${S}&shed=1&screen=riffbook`, prep: `?${S}&shed=1&screen=library&p={"mode":"train"}`, drums: `?${S}&shed=1&drums=1&screen=drums`, stranger: `?${S}&shed=1&heard=0&screen=woodshed`, setup: `?${S}&screen=setup`, live: `?${S}&screen=live`, stats: `?${S}&screen=stats`, howto: `?${S}&screen=howto`, empty: '?songs=0&screen=library', locked: `?${S}&locked=1&screen=library`, contrast: `?${S}&screen=menu&set={"highContrast":true}`, calm: `?${S}&screen=menu&set={"uiScale":0.85,"reduceMotion":true,"colorblind":true}`, noguitar: `?${S}&guitar=none&screen=connect`,
};
/** Runs inside the page. look: also measure where every word ended up. */
export async function crawl({ secs, seed, look = true }) {
  const wait = (ms) => new Promise(r => setTimeout(r, ms)), end = performance.now() + secs * 1000, seen = {}, edges = {}, issues = new Map(), used = {}, audited = new Set(), log = []; let steps = 0, escapes = 0, worst = 0, z = seed;
  const rnd = () => { z = z * 16807 % 2147483647; return z / 2147483647; }, tidy = (s) => (s || '').replace(/\s+/g, ' ').replace(/[\d$,.%]+/g, '#').trim().slice(0, 46);
  const modal = () => document.querySelector('.modal:not([hidden])'), scr = () => document.querySelector('.screen.in'), id = () => ui.router.id, issue = (k, t) => { const key = k + ' | ' + t; if (!issues.has(key)) issues.set(key, { n: 0, at: where(), trail: log.slice(-12).join(' > ') }); issues.get(key).n++; };
  const where = () => `${id()}${modal() ? ` [${tidy(modal().querySelector('.disp,h1,h2')?.textContent)}]` : ''}`, focusEl = () => (modal() || scr())?.querySelector('.is-focus'), sig = () => `${where()}#${tidy(scr()?.querySelector('h1')?.textContent)}#${tidy(focusEl()?.textContent)}`;
  const audit = () => {
    if (!look) return;
    const W = innerWidth, H = innerHeight, rem = parseFloat(getComputedStyle(document.documentElement).fontSize), root = modal() || scr(), leg = document.querySelector('.legend'), legendTop = leg && !leg.hidden && getComputedStyle(leg).opacity > .5 && leg.getBoundingClientRect().top < H - 8 ? H - 4.9 * rem : H, boxes = [];
    for (const r of [root, leg]) if (r) {
      const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) {
        const t = n.data.trim(), e = n.parentElement; if (!t || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(n); const rs = [...g.getClientRects()].filter(q => q.width > 1); if (!rs.length) continue;
        let o = 1, clip = { l: -1e9, r: 1e9, t: -1e9, b: 1e9 }, ell = false, scroller = false, deco = !!e.closest('.stamp,.tape,.scrap,.ill,.songart,svg,.plan,.hs-tag'); for (let a = e; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); o *= +c.opacity; if (c.textOverflow === 'ellipsis' && c.overflowX !== 'visible') ell = true; if (a.matches('.scroll,.vlist,.hs-crews')) scroller = true; if (c.overflowX !== 'visible' || c.overflowY !== 'visible') { const b = a.getBoundingClientRect(); clip = { l: Math.max(clip.l, b.left), r: Math.min(clip.r, b.right), t: Math.max(clip.t, b.top), b: Math.min(clip.b, b.bottom) }; } } if (o < .25) continue;
        const label = tidy(t);
        for (const q of rs) {
          const inset = q.height * .24, v = { l: Math.max(q.left, clip.l), r: Math.min(q.right, clip.r), t: Math.max(q.top + inset, clip.t), b: Math.min(q.bottom - inset, clip.b) }; if (v.r - v.l < 2 || v.b - v.t < 2) continue; const cutX = q.right - clip.r > 4 || clip.l - q.left > 4, cutY = (q.bottom - inset) - clip.b > 4 || clip.t - (q.top + inset) > 4;
          if (cutX && !ell) issue('clipped', label); if (cutY && !scroller) issue('cut in half', label); if (v.r > W + 2 || v.l < -2 || v.b > H + 2 || v.t < -2) issue('off screen', label); if (r === scr() && v.b > legendTop + 2) issue('under the legend', label);
          const p = e.closest('.paper'); if (p && !deco) { const b = p.getBoundingClientRect(); if (v.r > b.right + 5 || v.l < b.left - 5 || v.b > b.bottom + 5 || v.t < b.top - 5) issue('outside its paper', label); }
          if (!deco) boxes.push({ ...v, e, label });
        }
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i], b = boxes[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue; const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), hh = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w > 3 && hh > 3 && w * hh > .22 * Math.min((a.r - a.l) * (a.b - a.t), (b.r - b.l) * (b.b - b.t))) issue('on top of each other', a.label + ' + ' + b.label); }
  };
  const ACT = { green: 'confirm', red: 'back', yellow: 'alt1', blue: 'alt2', orange: 'alt3' }, legend = (a) => { const e = document.querySelector(`.legend [data-act="${ACT[a]}"]`); return e && !e.classList.contains('off') && !e.classList.contains('none') ? e.textContent.trim() : ''; };
  const G = rig.one, INPUT = { up: 'up', down: 'down', green: 'confirm', red: 'back', yellow: 'alt1', blue: 'alt2', orange: 'alt3' }; let heard = 0, nSounds = 0; { const f = audio.sfx.bind(audio); audio.sfx = (...x) => { nSounds++; return f(...x); }; } app.on('input', (e) => { if (e.type === 'nav' || e.type === 'strum' || e.type === 'fret' && e.down) heard++; }); let lost = 0;
  /** The machine is shared and slow at times: a press counts once the game has seen it. "Hold: ..." in the legend is held. */
  const press = async (a) => { log.push(id() + ':' + a); const hold = /^hold/i.test(legend(a)), had = heard; if (a === 'up' || a === 'down') G.strum(a, 30); else G.fret(a, hold ? 2900 : 60); await wait(hold ? 3100 : 96); for (let i = 0; i < 40 && heard === had; i++) await wait(50); if (heard === had) lost++; return heard !== had; };
  if (location.search.includes('guitar=none')) setTimeout(() => rig.plug('xinput'), 2500);
  const calm = async () => { for (let i = 0; i < 40 && (id() === 'loading' || app.state === 'loading'); i++) await wait(100); };
  /** The lesson is answered like a player would: do what it asks for, say yes at the end. */
  const lesson = async () => {
    const e = document.querySelector('.s-mapping'), st = e?.dataset.state, s = e?.dataset.step; log.push('mapping:' + st + ' ' + s); if (st === 'offer' || st === 'test') { G.fret('green', 1500); await wait(1800); return; } if (st !== 'listen') { await wait(300); return; }
    if (['green', 'red', 'yellow', 'blue', 'orange'].includes(s)) G.fret(s, 160); else if (s === 'strumUp' || s === 'strumDown') G.strum(s === 'strumUp' ? 'up' : 'down', 160); else if (s === 'whammy') { for (let i = 0; i <= 24; i++) { G.whammy(i < 12 ? i / 12 : (24 - i) / 12); await wait(24); } G.whammy(0); } else if (s === 'tilt') { G.tilt(1); await wait(1400); G.tilt(0); } else G.tap(s, 160); await wait(500);
  };
  const mine = () => document.querySelector('.s-mapping')?.dataset.device === (app.input.devices.find(d => d.player === 0 && d.transport !== 'keyboard') || {}).key;
  const home = async () => { // red all the way out, plus what the screen itself says red does not do
    let n = 0; while (id() !== 'menu' && n < 70) { n++; const i = id(); if (modal() && /walk out|leave/i.test(modal().textContent)) { for (let k = 0; k < 4 && !/leave/i.test(focusEl()?.textContent || ''); k++) await press('up'); await press('green'); } else if (i === 'play') { G.tap('pause', 40); await wait(150); if (id() === 'pause') { for (let k = 0; k < 12 && !/leave|stop listening|that is enough/i.test(focusEl()?.textContent || ''); k++) await press('up'); await press('green'); } } else if (i === 'mapping') { if (modal() || !mine()) await press('red'); else await lesson(); } else if (i === 'title') await press('green'); else if (i === 'setup' && !modal()) await press('orange'); else { await press(legend('red') || modal() ? 'red' : 'green'); } await calm(); await wait(30); } worst = Math.max(worst, n); escapes++; if (id() !== 'menu') { issue('dead end', where() + ' focus ' + tidy(focusEl()?.textContent) + ' legend ' + tidy(document.querySelector('.legend')?.textContent)); return false; } return true; };
  while (performance.now() < end) {
    await calm(); const s = sig(), i = id(); seen[i] = (seen[i] || 0) + 1; steps++;
    if (!audited.has(s)) { audited.add(s); await wait(i === 'results' ? 60 : 230); if (sig() === s) audit(); }
    if (i === 'play') { await wait(rnd() < .4 ? 300 : 3200); if (id() === 'play' && rnd() < .7) { G.tap('pause', 40); await wait(120); } continue; }
    if (i === 'mapping' && mine()) { await lesson(); continue; }
    if (steps % 90 === 0) { if (!await home()) break; continue; }
    const u = used[s] ??= {}, opts = ['down', 'green', 'yellow', 'blue', 'orange', 'up', 'red'].filter(a => a === 'up' || a === 'down' || legend(a)); let a = opts[0], bw = 1e9; for (const o of opts) { const w = (u[o] || 0) * (o === 'red' ? 3 : o === 'up' ? 1.6 : 1) + (o === 'red' ? 1.2 : 0) + rnd() * .5; if (w < bw) { bw = w; a = o; } } u[a] = (u[a] || 0) + 1;
    const lab = legend(a), before = document.querySelector('#gv').textContent + sig(), snd = nSounds; const landed = await press(a); if (landed && ACT[a] && lab && !/^Hold:/.test(lab) && nSounds === snd && document.querySelector('#gv').textContent + sig() === before && !(i === 'title')) { for (let k = 0; k < 24 && nSounds === snd && document.querySelector('#gv').textContent + sig() === before; k++) await wait(60); if (nSounds === snd && document.querySelector('#gv').textContent + sig() === before) issue('dead button', `${a} "${tidy(lab)}" on "${tidy(focusEl()?.textContent)}"`); }
    if (id() !== i) (edges[i] ??= {})[id()] = 1;
  }
  const out = await home(); return { steps, lost, signatures: audited.size, escapes, worst, out, seen, edges: Object.fromEntries(Object.entries(edges).map(([k, v]) => [k, Object.keys(v)])), issues: [...issues].map(([k, v]) => ({ k, ...v })) };
}
