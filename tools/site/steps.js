// Runs in the page before the game does. Until STEPS.hold() everything is ordinary. After it the game's clocks, timers and animations stand still, and each
// STEPS.next(ms) moves all of them on together, so a film has every picture at its exact moment however long the computer takes over it.
(() => {
  const real = { now: performance.now.bind(performance), raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), to: setTimeout.bind(window), cto: clearTimeout.bind(window), iv: setInterval.bind(window) };
  let on = false, t = 0, id = 1e9, frames = new Map(), timers = new Map(), seen = new WeakSet(), ctx0 = 0, t0 = 0;
  performance.now = () => on ? t : real.now();
  window.requestAnimationFrame = (f) => { if (on) { frames.set(++id, f); return id; } return real.raf((at) => { if (on) frames.set(++id, f); else f(at); }); };
  window.cancelAnimationFrame = (n) => { if (!frames.delete(n)) real.caf(n); };
  const timer = (every) => (f, ms = 0, ...a) => { if (!on) return (every ? real.iv : real.to)(f, ms, ...a); timers.set(++id, { f: () => f(...a), at: t + Math.max(1, +ms || 0), every: every ? Math.max(4, +ms || 0) : 0 }); return id; };
  window.setTimeout = timer(false); window.setInterval = timer(true); for (const k of ['clearTimeout', 'clearInterval']) { const was = window[k].bind(window); window[k] = (n) => { if (!timers.delete(n)) was(n); }; }
  const due = () => { for (const [n, x] of [...timers]) if (x.at <= t && timers.has(n)) { if (x.every) x.at += x.every; else timers.delete(n); try { x.f(); } catch (e) { console.error(e); } } };
  /** CSS animations and transitions keep the browser's own time, so they are stopped where they are and moved by hand. */
  const styles = (ms) => { for (const a of document.getAnimations()) { if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime ??= 0; if (a.currentTime < 200 && ms) a.currentTime = 0; continue; } const end = a.effect?.getComputedTiming().endTime ?? Infinity, to = a.currentTime + ms * (a.playbackRate || 1); if (to >= end) a.finish(); else a.currentTime = to; } };
  const heard = [];
  window.STEPS = {
    real,
    /** Remembers what the visuals hear while the song plays at its own speed: they will ask for it again when it does not. */
    listen(audio) { const a = audio.bandsReader.a, f = a.getFloatFrequencyData.bind(a); const go = () => { if (on) return; const db = new Float32Array(a.frequencyBinCount); f(db); if (!heard.length || audio.songTime > heard.at(-1)[0]) heard.push([audio.songTime, db]); real.raf(go); }; go(); },
    hold(audio) {
      t = t0 = real.now(); on = true; styles(0); if (!audio?.ctx) return; const c = audio.ctx; ctx0 = c.currentTime; Object.defineProperty(c, 'currentTime', { get: () => ctx0 + (t - t0) / 1000 });
      if (heard.length) audio.bandsReader.a.getFloatFrequencyData = (into) => { const at = audio.songTime; let lo = 0, hi = heard.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (heard[m][0] < at) lo = m + 1; else hi = m; } into.set(heard[lo][1]); };
    },
    /** One picture later. tick: what has to happen more often than once a picture (the robots' fingers). */
    next: (ms, tick) => new Promise((done) => real.raf(() => { for (let k = 0; k < 4; k++) { t += ms / 4; due(); tick?.(); } const f = [...frames.values()]; frames.clear(); for (const x of f) try { x(t); } catch (e) { console.error(e); } styles(ms); real.raf(() => real.raf(done)); })),
  };
})();
