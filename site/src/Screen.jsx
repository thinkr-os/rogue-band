import { useEffect, useRef, useState } from 'react';

const PARTS = [
  { id: 'guitar', name: 'Guitar', w: 1600, h: 900, text: 'Use the plastic guitar from your closet, a new one, or the keyboard. Miss, and the guitar drops out of the song.', seen: 'Notes run down a guitar neck towards five coloured frets while the band plays behind it.' },
  { id: 'sing', name: 'Singing', w: 1280, h: 720, text: 'Any microphone. It finds the tune and the words in your song. Rap is scored on timing, not pitch.', seen: 'Words and glowing pitch lines scroll across the top of the screen above a white-haired singer.' },
  { id: 'drums', name: 'Drums', w: 1280, h: 720, text: 'No kit needed. Your webcam watches you hit the air, kick pedal and all. Hold sticks, spoons or nothing. Keys work too.', seen: 'Drum notes run down a neck with five round pads while the band plays beside a cabin on the water.' },
];

/** One big screen. It goes on to the next instrument by itself until somebody chooses. */
export function Screen() {
  const [at, setAt] = useState(0), [loud, setLoud] = useState(false), [still, setStill] = useState(true);
  const box = useRef(null), films = useRef([]), fills = useRef([]), tabs = useRef([]), state = useRef({ seen: false, chosen: false, stopped: false });

  useEffect(() => { // only the film on the screen runs, and only while the screen is in view
    const s = state.current, v = films.current[at];
    s.at = at;
    films.current.forEach((f, i) => { if (i !== at) { f.pause(); if (f.readyState) f.currentTime = 0; fills.current[i].style.transform = 'scaleX(0)'; } });
    if (s.seen && !s.stopped) v.play().catch(() => {});
  }, [at]);

  useEffect(() => {
    const s = state.current;
    s.stopped = matchMedia('(prefers-reduced-motion: reduce)').matches || !!navigator.connection?.saveData;
    const look = new IntersectionObserver(([e]) => { s.seen = e.isIntersecting; const v = films.current[s.at]; if (!s.seen) v.pause(); else if (!s.stopped) v.play().catch(() => {}); }, { threshold: 0.35 });
    look.observe(box.current);
    return () => look.disconnect();
  }, []);

  useEffect(() => { films.current.forEach((f, i) => { f.muted = !(loud && i === at); f.volume = 0.7; }); }, [loud, at]);

  const choose = (i) => { state.current.chosen = true; state.current.stopped = false; if (i === at) films.current[i].play().catch(() => {}); setAt(i); };
  const arrows = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (at + d + PARTS.length) % PARTS.length; choose(i); tabs.current[i].focus(); };
  const ended = () => { if (state.current.chosen || loud) { films.current[at].currentTime = 0; films.current[at].play().catch(() => {}); } else setAt((at + 1) % PARTS.length); };
  const pause = () => { const v = films.current[at], s = state.current; if (v.paused) { s.stopped = false; v.play().catch(() => {}); } else { s.stopped = true; v.pause(); } };

  return (
    <section className="screen" id="game" aria-labelledby="game-title">
      <div className="top">
        <h2 id="game-title">Three ways to be a problem</h2>
        <p className="keys"><button type="button" className={loud ? 'plain loud' : 'plain'} onClick={() => { setLoud(!loud); if (still) choose(at); }}>{loud ? 'Turn sound off' : 'Turn sound on'}</button><button type="button" className="plain" onClick={pause}>{still ? 'Play' : 'Pause'}</button></p>
      </div>
      <div className="glass" ref={box}>
        {PARTS.map((p, i) => (
          <video key={p.id} ref={(el) => { films.current[i] = el; }} className={i === at ? 'on' : ''} id={`film-${p.id}`} src={`media/${p.id}.mp4`} poster={`media/${p.id}.webp`} width={p.w} height={p.h} muted playsInline preload="none" aria-label={p.seen} aria-hidden={i !== at}
            onEnded={ended} onPlay={() => i === at && setStill(false)} onPause={() => i === state.current.at && setStill(true)} onTimeUpdate={(e) => { fills.current[i].style.transform = `scaleX(${i === at ? e.currentTarget.currentTime / (e.currentTarget.duration || 1) : 0})`; }} />
        ))}
      </div>
      <div className="parts" role="tablist" aria-label="Instruments" onKeyDown={arrows}>
        {PARTS.map((p, i) => (
          <button type="button" role="tab" key={p.id} ref={(el) => { tabs.current[i] = el; }} aria-selected={i === at} aria-controls={`film-${p.id}`} tabIndex={i === at ? 0 : -1} className={i === at ? 'part on' : 'part'} onClick={() => choose(i)}>
            <i className="fill"><i ref={(el) => { fills.current[i] = el; }} /></i><b className="sten">{p.name}</b><span>{p.text}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
