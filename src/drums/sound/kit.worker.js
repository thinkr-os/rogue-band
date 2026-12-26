import { plan, strike, dud } from './voices.js';
import { characterOf } from './character.js';
let job = 0;
const breathe = () => new Promise(r => setTimeout(r, 0));   // lets a newer request in
/** {op:'kit', id, params}: every sound of a kit, one message each, the needed ones first. A new kit stops the old one. {op:'listen', id, song, info}: traits of a song. */
onmessage = async ({ data: m }) => {
  if (m.op === 'listen') { let traits = null; try { traits = characterOf(m.song, m.info); } catch (e) { console.warn('drum character', e); } postMessage({ op: 'traits', id: m.id, traits }); return; }
  job = m.id; if (m.duds) for (let i = 0; i < 4; i++) send({ op: 'dud', i }, dud(i));
  for (const s of plan()) { send({ op: 'sound', id: m.id, lane: s.lane, layer: s.layer, i: s.i }, strike(m.params, s.lane, s.layer, s.i)); await breathe(); if (job !== m.id) return; }
  postMessage({ op: 'done', id: m.id });
};
const send = (head, s) => postMessage({ ...head, L: s.L, R: s.R, level: s.level }, [s.L.buffer, s.R.buffer]);
