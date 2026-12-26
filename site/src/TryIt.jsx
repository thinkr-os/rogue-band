import { useCallback, useEffect, useRef, useState } from 'react';
import { LANES, Neck } from './neck.js';
import { Player, startOf } from './player.js';
import { Wave } from './Wave.jsx';
import riff from './riff.json';

const LEVELS = [['easy', 'Easy', 3], ['medium', 'Medium', 4], ['hard', 'Hard', 5]];
const LEAD = 2; // seconds between "play" and the first bar
const TIMES = [0, 8, 16, 24]; // notes in a row for 1x, 2x, 3x, 4x
const VERDICTS = [[97, 'Suspiciously good. He wants your phone number.'], [85, 'He is impressed. He will deny it.'], [65, 'Not bad. The crowd kept its bottles.'], [40, 'He has heard worse. Once.'], [0, 'The guitar is filing a complaint.']];
const FRESH = { score: 0, streak: 0, best: 0, hits: 0, seen: 0, mood: 0.6 };

const lanesOf = (level) => LEVELS.find((l) => l[0] === level)[2];
const timesFor = (streak) => TIMES.filter((n) => streak >= n).length;

/** The stage: a robot plays until somebody takes over, with the house riff or with a song of their own. */
export function TryIt({ download }) {
  const canvas = useRef(null), film = useRef(null), box = useRef(null), picker = useRef(null), engine = useRef(null);
  const [phase, setPhase] = useState('show'); // show | reading | ready | playing | done
  const [level, setLevel] = useState('medium');
  const [song, setSong] = useState(null); // the visitor's own, once read
  const [stats, setStats] = useState(FRESH);
  const [reading, setReading] = useState({ p: 0, what: '' });
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false); // a file is being dragged across the page

  // ---------- one engine for the life of the page. React is told about notes, never about frames.
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const e = { player: new Player(), playing: false, seen: false, calm, base: performance.now() };
    e.neck = new Neck(canvas.current, (event) => {
      if (!e.playing) return;
      if (event.type === 'strike') { e.player.clank(); return; }
      const s = { ...e.stats };
      if (event.type === 'hit') { e.player.hit(); s.hits++; s.seen++; s.streak++; s.best = Math.max(s.best, s.streak); s.score += (event.perfect ? 60 : 40) * timesFor(s.streak); s.mood = Math.min(1, s.mood + 0.05); }
      if (event.type === 'miss') { e.player.miss(); s.seen++; s.streak = 0; s.mood = Math.max(0, s.mood - 0.09); }
      e.stats = s;
      setStats(s);
    });
    e.show = () => { const s = (e.shown = e.own || riff); e.neck.auto = true; e.neck.labels = false; e.neck.load({ notes: s.notes[e.level || 'medium'], beats: s.beats, lanes: lanesOf(e.level || 'medium') }); e.neck.downbeat = Math.max(0, s.beats.findIndex((b) => Math.abs(b - s.firstBar) < 0.05)); e.base = performance.now(); };
    e.frame = (stamp) => {
      e.raf = 0;
      if (!e.seen && !e.playing) return;
      let now;
      if (e.playing) {
        now = e.player.time;
        if (now > e.end + 0.7) { e.finish(); now = e.shown.from; }
      } else {
        const { from, to } = e.shown;
        now = from - 1 + (stamp - e.base) / 1000;
        if (now > to + 1.5) { e.show(); now = from - 1; }
      }
      e.neck.advance(now);
      e.neck.draw(now, stamp);
      if (!e.calm || e.playing) e.raf = requestAnimationFrame(e.frame);
    };
    e.wake = () => { if (!e.raf) e.raf = requestAnimationFrame(e.frame); };
    engine.current = e;
    film.current.muted = true; // React leaves the attribute out of prerendered HTML
    e.show();
    const resize = new ResizeObserver(() => { e.neck.resize(); e.wake(); });
    resize.observe(canvas.current);
    const saving = navigator.connection?.saveData;
    const look = new IntersectionObserver(([x]) => {
      e.seen = x.isIntersecting;
      const v = film.current;
      if (e.seen) { e.wake(); if (!calm && !saving) { v.preload = 'auto'; v.play().catch(() => {}); } } else if (!e.playing) v.pause();
    }, { threshold: 0.15 });
    look.observe(canvas.current);
    return () => { resize.disconnect(); look.disconnect(); cancelAnimationFrame(e.raf); e.player.stop(); };
  }, []);

  const stop = useCallback((next) => {
    const e = engine.current;
    e.playing = false;
    e.player.stop();
    e.show();
    e.wake();
    setPhase(next);
  }, []);

  const start = useCallback(async (wanted, atLevel) => {
    const e = engine.current;
    setProblem('');
    try {
      const ctx = await e.player.open();
      let piece = wanted;
      if (!piece) {
        if (!e.house) {
          setPhase('reading'); setReading({ p: 0, what: 'Tuning up' });
          const get = async (name) => { const r = await fetch(`media/riff-${name}.m4a`); if (!r.ok) throw new Error(name); const buffer = await ctx.decodeAudioData(await r.arrayBuffer()); return { buffer, at: startOf(buffer, riff), guitar: name === 'guitar' }; };
          e.house = { ...riff, tracks: await Promise.all([get('guitar'), get('band')]) };
        }
        piece = e.house;
      }
      const lead = Math.min(LEAD, piece.own ? Math.max(1.2, Math.min(LEAD, piece.from + 1.2)) : LEAD);
      e.neck.load({ notes: piece.notes[atLevel], beats: piece.beats, lanes: lanesOf(atLevel) });
      e.neck.downbeat = Math.max(0, piece.beats.findIndex((b) => Math.abs(b - piece.firstBar) < 0.05));
      e.neck.auto = false;
      e.neck.labels = !matchMedia('(hover: none) and (pointer: coarse)').matches; // keys to press, where there are keys
      e.stats = { ...FRESH };
      setStats(e.stats);
      e.end = piece.to;
      e.finish = () => stop('done');
      e.player.play({ tracks: piece.tracks, from: piece.from, to: piece.to, lead });
      e.playing = true;
      const v = film.current; // the band behind the neck plays the same bars
      if (v.readyState > 0) { v.currentTime = piece.own ? 0 : Math.max(0, piece.from - lead - riff.filmFrom - 0.1); v.play().catch(() => {}); }
      setPhase('playing');
      e.wake();
      box.current.focus({ preventScroll: true });
      const r = box.current.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) box.current.scrollIntoView({ block: 'center', behavior: e.calm ? 'auto' : 'smooth' });
    } catch {
      setPhase('show');
      setProblem('The sound would not start. Reload the page and try once more.');
    }
  }, [stop]);

  const read = useCallback(async (file) => {
    if (!file) return;
    const e = engine.current, turn = (e.turn = (e.turn || 0) + 1);
    if (e.playing) stop('show');
    setProblem(''); setPhase('reading'); setReading({ p: 0, what: 'Opening it' });
    try {
      const [{ readSong }, ctx] = await Promise.all([import('./song.js'), (e.player.ctx ??= new AudioContext({ latencyHint: 'interactive' }))]);
      const own = await readSong(file, ctx, (p, what, peaks) => { if (turn === e.turn) setReading({ p, what, peaks }); });
      if (turn !== e.turn) return;
      e.own = own; e.show(); setSong(own); setPhase('ready');
    } catch (err) {
      if (turn !== e.turn) return;
      setPhase('show');
      setProblem(err?.constructor?.name === 'SongError' || /page|file|song|short|minutes/i.test(err?.message || '') ? err.message : 'That did not work. Try another song.');
    }
  }, [stop]);

  // ---------- fingers
  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const e = engine.current, lane = (ev) => { const k = LANES.findIndex((l) => ev.code === `Digit${l.key}` || ev.code === `Numpad${l.key}` || ev.code === `Key${l.also}`); return k < lanesOf(level) ? k : -1; };
    const press = (ev) => {
      if (ev.key === 'Escape') { stop(song ? 'ready' : 'show'); return; }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const k = lane(ev); if (k < 0) return;
      ev.preventDefault(); if (!ev.repeat) e.neck.press(k, e.player.time);
    };
    const lift = (ev) => { const k = lane(ev); if (k >= 0) e.neck.release(k); };
    const touches = new Map(), el = canvas.current;
    const touch = (ev) => { const r = el.getBoundingClientRect(), k = e.neck.laneAt(ev.clientX - r.left, ev.clientY - r.top); if (k < 0) return; ev.preventDefault(); touches.set(ev.pointerId, k); e.neck.press(k, e.player.time); };
    const untouch = (ev) => { const k = touches.get(ev.pointerId); if (k !== undefined) { touches.delete(ev.pointerId); e.neck.release(k); } };
    const away = () => { if (document.hidden) stop(song ? 'ready' : 'show'); };
    addEventListener('keydown', press); addEventListener('keyup', lift); el.addEventListener('pointerdown', touch); addEventListener('pointerup', untouch); addEventListener('pointercancel', untouch); document.addEventListener('visibilitychange', away);
    return () => { removeEventListener('keydown', press); removeEventListener('keyup', lift); el.removeEventListener('pointerdown', touch); removeEventListener('pointerup', untouch); removeEventListener('pointercancel', untouch); document.removeEventListener('visibilitychange', away); };
  }, [phase, level, song, stop]);

  // ---------- a song dropped anywhere on the page
  useEffect(() => {
    let inside = 0;
    const file = (ev) => ev.dataTransfer?.types?.includes('Files');
    const enter = (ev) => { if (file(ev)) { ev.preventDefault(); inside++; setOver(true); } };
    const across = (ev) => { if (file(ev)) ev.preventDefault(); };
    const leave = (ev) => { if (file(ev) && --inside <= 0) { inside = 0; setOver(false); } };
    const drop = (ev) => { if (!file(ev)) return; ev.preventDefault(); inside = 0; setOver(false); canvas.current.scrollIntoView({ block: 'center' }); read(ev.dataTransfer.files[0]); };
    addEventListener('dragenter', enter); addEventListener('dragover', across); addEventListener('dragleave', leave); addEventListener('drop', drop);
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragover', across); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
  }, [read]);

  const percent = stats.seen ? Math.round((stats.hits / stats.seen) * 100) : 0;
  const times = timesFor(stats.streak);
  const pick = () => picker.current.click();
  const levels = (
    <fieldset className="levels">
      <legend>How hard</legend>
      {LEVELS.map(([id, name, n]) => (
        <label key={id}><input type="radio" name="level" value={id} checked={level === id} onChange={() => { setLevel(id); engine.current.level = id; engine.current.show(); }} /><span>{name}<i>{n} frets</i></span></label>
      ))}
    </fieldset>
  );

  return (
    <section className={`try is-${phase}`} id="play" aria-labelledby="try-title">
      <div className="try-words">
        <h2 id="try-title">Bring your own music</h2>
        <p>Drop in a song. The game’s own ear listens to it and writes you a guitar part in a few seconds. Try it right here. Your song never leaves your computer.</p>
      </div>
      <div className="stage-box" ref={box} tabIndex={-1} aria-label="A playable piece of the game">
        <video ref={film} className="stage-film" src="media/back.mp4" poster="media/back.webp" muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} />
        <canvas ref={canvas} className="neck" role="img" aria-label="Notes run down a guitar neck towards the frets" />

        <div className="hud" aria-hidden={phase !== 'playing'}>
          <div className="hud-left"><b className="row"><span>{stats.streak}</span><small>in a row</small></b><b className={`times tape t${times}`} key={times}>{times}X</b><b className="score">{stats.score.toLocaleString('en-US')}</b></div>
          <Crowd mood={stats.mood} />
        </div>
        {phase === 'playing' && <button type="button" className="quit" onClick={() => stop(song ? 'ready' : 'show')}>Stop <kbd>Esc</kbd></button>}

        {phase !== 'playing' && (
          <div className="sign" aria-live="polite">
            {phase === 'show' && <>
              <button type="button" className="tape big" onClick={() => start(null, level)}>Play this riff</button>
              <button type="button" className="tape bone" onClick={pick}>Or use your own song</button>
              {levels}
              <p className="how"><span className="with-keys">Hit {LANES.slice(0, lanesOf(level)).map((l) => <kbd key={l.key}>{l.key}</kbd>)} as the notes land. No strumming here, the game has that.</span><span className="with-thumbs">Tap the frets as the notes land.</span></p>
              {problem && <p className="problem" role="alert">{problem}</p>}
            </>}
            {phase === 'reading' && <div className="reading"><p className="sten">{reading.what}</p>{reading.peaks && <Wave peaks={reading.peaks} scan={reading.p} />}</div>}
            {phase === 'ready' && song && <>
              <p className="sten song-name">{song.title}</p>
              <Wave peaks={song.peaks} notes={song.all[level]} passage={song.passage} duration={song.duration} />
              <button type="button" className="tape big" onClick={() => start(song, level)}>Play my song</button>
              {levels}
              <p className="how">{song.all[level].length} notes, written just now on your computer. You play the red part.</p>
              <button type="button" className="plain" onClick={pick}>Pick another song</button>
            </>}
            {phase === 'done' && <div className="paper verdict">
              <p className="sten percent">{percent}%</p>
              <p className="mark">{VERDICTS.find(([n]) => percent >= n)[1]}</p>
              <p className="tally">{stats.hits} of {stats.seen} notes, {stats.best} in a row at best.</p>
              <a className="tape" href={download}>Download the game</a>
              <p className="again"><button type="button" className="plain" onClick={() => start(song, level)}>Play it again</button><button type="button" className="plain" onClick={pick}>{song ? 'Another song' : 'Use my own song'}</button></p>
            </div>}
          </div>
        )}
        <input ref={picker} type="file" accept="audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav" hidden onChange={(ev) => { read(ev.target.files[0]); ev.target.value = ''; }} />
      </div>
      {over && <div className="drop-here"><p className="sten">Let go. It stays on your computer.</p></div>}
    </section>
  );
}

/** The crowd, on the game's own paper dial. */
function Crowd({ mood }) {
  const needle = useRef(null);
  useEffect(() => { needle.current.style.transform = `rotate(${(mood - 0.5) * 104}deg)`; }, [mood]);
  return (
    <div className="crowd paper">
      <svg viewBox="0 0 200 92" aria-hidden="true"><path d="M22 82A92 92 0 0 1 62 28" className="bad" /><path d="M62 28A92 92 0 0 1 138 28" className="mid" /><path d="M138 28A92 92 0 0 1 178 82" className="good" /><g ref={needle} className="needle"><path d="M100 100V20" /></g></svg>
      <p className="sten">{mood > 0.8 ? 'They love it' : mood > 0.45 ? 'The crowd' : 'Watch out'}</p>
    </div>
  );
}
