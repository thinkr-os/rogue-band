import { NS } from '../core/types.js';
import { RNote } from '../game/notes.js';

/**
 * What the highway shows of a training session: the session itself, with another `notes` list.
 *   · rounds to be played by ear are left out: they are judged and heard, never seen
 *   · the notes of a listen pass are put in, in the grey of notes that are already gone: to look at, not to play
 * Everything else (state, events, held frets) is the session's own. Like the chart, the list only grows at its end, so asking for it every frame costs nothing.
 */
export function neckView(session) {
  const chart = session.chart, list = []; let taken = 0, ghost = null;
  const byEar = (t) => { const r = chart.riffs; for (let i = r.length - 1; i >= 0; i--) if (t >= r[i].t - .004) return r[i].kind === 'play' && !!r[i].hidden; return false; };
  const shown = (g) => { const n = new RNote(g.t, g.dur > .02 ? g.dur : 0, g.lanes, g.kind); n.state = NS.MISSED; return n; };
  const grow = () => {
    const G = chart.ghosts, N = session.notes, fresh = []; for (let i = ghost ? G.lastIndexOf(ghost) + 1 : 0; i < G.length; i++) fresh.push(shown(G[i])); ghost = G.at(-1) || ghost;
    for (; taken < N.length; taken++) if (!byEar(N[taken].t)) fresh.push(N[taken]); fresh.sort((a, b) => a.t - b.t); list.push(...fresh);
  };
  return Object.create(session, { notes: { get() { if (session.notes.length !== taken || (chart.ghosts.length && chart.ghosts.at(-1) !== ghost)) grow(); return list; } } });
}
