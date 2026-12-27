import { useState } from 'react';

/** The five big lines of the game's own menu (src/ui/screens/menu.js, src/ui/band/index.js), in its order and its words. The drawings come out of the game too: tools/site/build.mjs. */
const MODES = [
  { id: 'tour', name: 'Rogue Tour', cap: 'The big one: pubs, theatres, arenas', line: 'A roguelike through your own library. Pick a route, collect perks, and keep Morale up, because mistakes follow you from song to song. A Headliner waits at the end of each of three acts. Lose all your Morale and the band splits up.', seen: 'Choosing the next stop on Rogue Tour: three songs with different terms, and the band’s Morale at 100 of 100.' },
  { id: 'quick', name: 'Quick Play', cap: 'Any song you own, right now', line: 'Pick any song you own and play it. The part is written for you on the spot.', seen: 'The list of songs, with the demo tunes that come with the game.' },
  { id: 'come', name: 'The Come Up', cap: 'The story: from nobody to headliner', line: 'Seven districts, seven Headliners, one of you. Play your way up, venue by venue, with songs from your own library.', seen: 'A hand-drawn map of the city and the poster of the first venue.' },
  { id: 'band', name: 'Start a Band', cap: 'Up to four: guitar, drums, voice', line: 'One to four people on one stage, each with their own part and level. Pick who plays what, or just make a noise.', seen: 'The page where a band is put together, with a place for each of four players.' },
  { id: 'shed', name: 'The Woodshed', cap: 'Practice the bits that beat you', line: 'Train on riffs instead of songs. The game knows which notes trip you up and makes music out of exactly those.', seen: 'The practice room and its lessons.' },
];

/** The bill on the gig poster. Pointing at a line shows it, as strumming to it does in the game. */
export function Menu() {
  const [at, setAt] = useState(0), m = MODES[at];
  const arrows = (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (at + d + MODES.length) % MODES.length; setAt(i); e.currentTarget.querySelectorAll('button')[i].focus(); };
  return (
    <section className="menu" id="tour" aria-labelledby="menu-title">
      <div className="paper mbill">
        <div className="mtop"><h2 id="menu-title">Rogue Band presents</h2><span>Loud</span></div>
        <div className="mlines" role="tablist" aria-orientation="vertical" aria-labelledby="menu-title" onKeyDown={arrows}>
          {MODES.map((x, i) => (
            <button type="button" role="tab" key={x.id} id={`line-${x.id}`} aria-selected={i === at} aria-controls="menu-side" tabIndex={i === at ? 0 : -1} className={`mline l-${x.id}`} onClick={() => setAt(i)} onPointerEnter={(e) => e.pointerType === 'mouse' && setAt(i)}>
              <b><span>{x.name}</span></b><i>{x.cap}</i>
            </button>
          ))}
        </div>
      </div>
      <div className="mside" id="menu-side" role="tabpanel" aria-labelledby={`line-${m.id}`}>
        <div className="mpics">{MODES.map((x, i) => <img key={x.id} className={i === at ? 'on' : ''} src={`media/${x.id}.webp`} width="1280" height="720" loading="lazy" alt={i === at ? x.seen : ''} />)}</div>
        <div className="mcopy"><div className={`paper p-${m.id}`} key={m.id}><img src={`media/mode-${m.id}.svg`} width="400" height="440" alt="" /></div><div><h3>{m.name}</h3><p>{m.line}</p></div></div>
      </div>
    </section>
  );
}
