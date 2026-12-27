import { useEffect, useRef, useState } from 'react';
import { TryIt } from './TryIt.jsx';
import { Screen } from './Screen.jsx';
import { Checksum, Copy } from './Checksum.jsx';

/** @param {{ info: { repo: string, name: string, version: string, sha256: string, size: number, extra: number, download: string } }} props  filled in by tools/site/build.mjs */
export function App({ info }) {
  const github = `https://github.com/${info.repo}`;
  return (
    <>
      <Bar download={info.download} github={github} />
      <Title info={info} github={github} />
      <main>
        <TryIt download={info.download} />
        <Screen />
        <News />
        <Tour />
        <Story />
        <Get info={info} github={github} />
        <SmallPrint github={github} />
      </main>
      <footer>
        <p>
          <a href={`${github}/blob/main/LICENSE`}>Licence (GPL-3.0)</a> <a href={`${github}/blob/main/LEGAL.md`}>Legal</a> <a href={`${github}/blob/main/THIRD-PARTY.md`}>Who helped</a> <a href={`${github}/security`}>Report a security problem</a> <a href={`${github}/issues`}>Something broken?</a>
        </p>
        <p>Copyright © 2026 thinkr-os and contributors. This page sets no cookies and counts nobody.</p>
      </footer>
    </>
  );
}

/** Slides in once the title is out of sight, so the download is never far. */
function Bar({ download, github }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const see = new IntersectionObserver(([e]) => setOn(!e.isIntersecting), { rootMargin: '-120px 0px 0px' });
    see.observe(document.querySelector('.hero'));
    return () => see.disconnect();
  }, []);
  return (
    <nav className={on ? 'bar on' : 'bar'} aria-label="On this page" inert={!on}>
      <a className="disp name" href="#top">Rogue Band</a>
      <span className="places"><a href="#play">Try it</a><a href="#game">The game</a><a href="#new">What’s new</a><a href="#tour">Rogue Tour</a><a href="#print">Small print</a><a href={github}>GitHub</a></span>
      <a className="tape" href={download}>Download</a>
    </nav>
  );
}

function Title({ info, github }) {
  const hero = useRef(null), film = useRef(null);
  const [runs, setRuns] = useState(null); // null = no film here
  useEffect(() => {
    // The band behind the title: only where there is room, and only when nobody asked for less movement or less data.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData || !matchMedia('(min-width: 861px)').matches) return undefined;
    const v = film.current;
    const started = () => { hero.current.classList.add('on'); setRuns(true); }, held = () => setRuns(false);
    v.addEventListener('playing', started); v.addEventListener('pause', held);
    v.muted = true; v.src = 'media/hero.mp4';
    const see = new IntersectionObserver(([e]) => { if (!e.isIntersecting) v.pause(); else if (!v.dataset.stopped) v.play().catch(() => {}); }, { threshold: 0.2 });
    see.observe(hero.current);
    return () => { see.disconnect(); v.removeEventListener('playing', started); v.removeEventListener('pause', held); };
  }, []);
  const toggle = () => { const v = film.current; if (v.paused) { delete v.dataset.stopped; v.play().catch(() => {}); } else { v.dataset.stopped = '1'; v.pause(); } };
  return (
    <header className="hero" id="top" ref={hero}>
      <picture className="stage"><source media="(max-width: 700px)" srcSet="media/stage-phone.webp" /><img src="media/hero.webp" width="1600" height="900" alt="On stage at night: a plague doctor with a guitar, and behind them a white-haired singer." fetchPriority="high" /></picture>
      <div className="live"><video ref={film} width="1600" height="900" muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} /></div>
      <div className="bill">
        <div className="poster paper"><p className="sten"><span>One night only</span><span>No refunds</span></p><img src="media/poster.svg" width="400" height="440" alt="" /><p className="sten">Your music. His problem.</p></div>
        <h1 className="logo"><span>Rogue</span> <span>Band</span></h1>
      </div>
      <div className="pitch">
        <p className="lede">Play guitar, drums and vocals to any song you own. Then take it on tour.</p>
        <p className="doors"><a className="tape big" href={info.download}>Download the game</a><a className="tape bone" href="#play">Try it right here</a></p>
        <p className="fine">Free and open source. Ships with no music: you bring your own. {info.size} MB for Windows and Mac, runs in Chrome or Edge, nothing to install.</p>
        <p className="fine desk">You are on a phone or tablet. The game needs a computer, but you can try it further down.</p>
        <p className="fine sha"><span>SHA-256</span> <code title={info.sha256}>{info.sha256.slice(0, 8)}…{info.sha256.slice(-8)}</code> <Copy text={info.sha256} label="Copy" /> <a href="#check">Check your download</a></p>
        <p><a className="code" href={github}>Source code on GitHub</a></p>
      </div>
      <button type="button" className="plain calm" hidden={runs === null} onClick={toggle}>{runs ? 'Pause the band' : 'Play the band'}</button>
    </header>
  );
}

/** What the last version brought. The first one is the big one. */
const NEW = [
  { pic: 'pad', name: 'Air drums that hear you', text: 'The game draws a pair of sticks into your hands, and the red tip is what hits. Hold drumsticks, wooden spoons or nothing at all. A small flick is enough, the drum sounds while your hand still falls, and the kit follows you when you drift.', seen: 'The practice pad: a skull-headed drummer in front of the camera, two drawn sticks with red tips, five round pads and a kick pedal.' },
  { pic: 'cabin', name: 'The Cabin', text: 'A dock, a boat and a fire at sunset.', seen: 'The band plays beside a wooden cabin with lit windows. Clouds and misty water behind it.' },
  { pic: 'lookout', name: 'George’s Lookout', text: 'A bench, a railing and a town across the water.', seen: 'The band plays on a green hill above a misty bay with wooded shores.' },
  { pic: 'skills', name: 'Characters', text: 'Name them, dress them, and grow a skill tree for each.', seen: 'The skill tree of a character called Moira.' },
  { pic: 'better', name: 'Better Notes', text: 'One button splits your songs into instruments. Another one writes down the words.', seen: 'Two cards in the menu, one for better notes and one for lyrics, each with a button to get it.' },
];

function News() {
  return (
    <section className="news" id="new">
      <h2>What’s new</h2>
      <div className="wall">
        {NEW.map((n) => (
          <figure key={n.pic}>
            <img src={`media/${n.pic}.webp`} width="1280" height="720" loading="lazy" alt={n.seen} />
            <figcaption><h3>{n.name}</h3><p>{n.text}</p></figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function Tour() {
  const card = useRef(null);
  const tilt = (e) => {
    if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = card.current.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    card.current.style.transform = `perspective(1100px) rotateX(${-y * 9}deg) rotateY(${x * 11}deg) scale(1.015)`;
  };
  return (
    <section className="heist" id="tour">
      <div className="words">
        <h2>Rogue Tour</h2>
        <p className="mark">The roguelike</p>
        <p>One run through your own library. Pick a route, collect perks, and keep Morale up, because mistakes follow you from song to song. A Headliner waits at the end of each of three acts. Lose all your Morale and the band splits up.</p>
        <p>There is also a story from nobody to the top of the poster, battles, a practice room that trains your weak spots, and a band for up to four on one couch.</p>
      </div>
      <div className="table" onPointerMove={tilt} onPointerLeave={() => { card.current.style.transform = ''; }}>
        <img ref={card} src="media/tour.webp" width="1280" height="720" loading="lazy" alt="Choosing the next stop on Rogue Tour: three songs with different terms, and the band’s Morale at 100 of 100." />
      </div>
    </section>
  );
}

function Story() {
  return (
    <section className="story" id="story">
      <div className="paper kraft">
        <h2>Dev story</h2>
        <div>
          <p>I bought a brand new band game, plugged in the guitar and got 30 frames a second at a resolution I thought we’d left behind. Then a second player joined in, and it ran even worse. The song list was short, half the features I expected weren’t there, and the whole thing felt like a game from 2010 at today’s price.</p>
          <p className="mark">I said, “I could make this in a day.”</p>
          <p>So I did. I ran hundreds of Claude Opus 5.6 agents in parallel, and 24 hours later I had Rogue Band: your own songs, guitar, drums and vocals, a roguelike in the middle, and no price tag.</p>
        </div>
      </div>
    </section>
  );
}

function Get({ info, github }) {
  const clone = `git clone ${github}\ncd ${info.name}\nnpm ci\nnpm run build`;
  return (
    <section className="get" id="get">
      <div className="paper play">
        <h2>Play it</h2>
        <ol>
          <li>Download the zip and unpack it.</li>
          <li>Open <b>ROGUE BAND.html</b> in Chrome or Edge.</li>
          <li>Play one of the five demo tunes, or drop in your own songs.</li>
          <li>To get the real guitar and drum parts, and to sing, open <b>Better Notes</b> in the menu and press the buttons. They fetch another {info.extra} MB, once.</li>
        </ol>
        <a className="tape" href={info.download}>Download, {info.size} MB</a>
        <Checksum info={info} />
        <p className="fine">Version {info.version}. Wants a real graphics card and Chrome or Edge 120 or newer. <a href={`${github}/releases`}>All versions</a></p>
      </div>
      <div className="paper red fork">
        <h2>Fork it</h2>
        <p>All of the game is open: the ear, the drum camera, the rogues, the demo tunes, this page. Take it apart and build your own.</p>
        <pre><code>{clone}</code></pre>
        <p className="row"><Copy text={clone + '\n'} label="Copy" className="tape bone" /> <a className="tape bone" href={github}>Open on GitHub</a></p>
      </div>
    </section>
  );
}

function SmallPrint({ github }) {
  return (
    <section className="print" id="print">
      <h2>The small print</h2>
      <dl>
        <div><dt>No music inside</dt><dd>Rogue Band ships no recordings, lyrics or charts of anybody’s songs. The five demo tunes are its own, played by its own code. You bring the rest.</dd></div>
        <div><dt>Your songs stay yours</dt><dd>They are read on your computer and never uploaded. Only play music you have the right to use. That part is your responsibility.</dd></div>
        <div><dt>Open source</dt><dd>Free under the <a href={`${github}/blob/main/LICENSE`}>GNU GPL, version 3 or later</a>. Other people’s parts keep <a href={`${github}/blob/main/THIRD-PARTY.md`}>their own licences</a>. The optional full band models are not ours and not in the zip: they come from their authors, on their terms.</dd></div>
        <div><dt>No warranty</dt><dd>It comes as it is, without any warranty, and you use it at your own risk. <a href={`${github}/blob/main/LEGAL.md`}>The full text</a></dd></div>
        <div><dt>Flashing lights</dt><dd>The game flashes and moves a lot. If that can harm you, please do not play. “Reduce flashing” in the settings makes it calmer, not safe.</dd></div>
        <div><dt>Nobody else’s game</dt><dd>Rogue Band is independent. It is not made, backed or approved by the makers of any other music game, instrument or console. Their names belong to them.</dd></div>
      </dl>
    </section>
  );
}
