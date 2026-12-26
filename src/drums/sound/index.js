import makeWorker from './kit.worker.js?worker';
import { settings } from '../../core/settings.js';
import { LIMITER_DELAY } from '../../audio/dsp/limiter.js';
import { CRASH, HAT, KICK } from '../lanes.js';
import { KITS, STYLES } from './kits.js';
import { PAN, plan } from './voices.js';
import { excerpt, guess, kitFor } from './character.js';
import { DUD, Follower, ROOM, RoundRobin, hitDb, lateTone, toGain, volumeDb } from './level.js';
export { KITS, STYLES } from './kits.js';
export { characterOf, kitFor } from './character.js';

const SR = 48000, WAKE = 25000, MEMORY = 'gv.drumtone', TOTAL = plan().length, key = (lane, layer, i) => lane * 256 + layer * 16 + i;
const buffer = ({ L, R }) => { const b = new AudioBuffer({ length: L.length, numberOfChannels: 2, sampleRate: SR }); b.copyToChannel(L, 0); b.copyToChannel(R, 1); return b; };
/** A stretch of the song as one channel, copied a second at a time: a loading screen has animations too. */
const mono = async ([l, r = l], a, b) => { const y = new Float32Array(b - a); for (let i = 0; i < y.length;) { await new Promise(r => setTimeout(r, 0)); const e = Math.min(y.length, i + 48000); for (; i < e; i++) y[i] = (l[a + i] + r[a + i]) * .5; } return y; };
/** Traits of songs heard before. A chart from the shelf comes without its audio. */
const memory = { all() { try { return JSON.parse(localStorage.getItem(MEMORY)) || {}; } catch { return {}; } }, get(id) { return id ? this.all()[id] : null; }, set(id, c) { if (!id || !c) return; const a = this.all(); delete a[id]; a[id] = c; for (const k of Object.keys(a).slice(0, -400)) delete a[k]; try { localStorage.setItem(MEMORY, JSON.stringify(a)); } catch { } } };

/**
 * The player's own drums. Everything is synthesised in a worker beforehand, so a hit only starts a finished buffer.
 *   const kit = createKit(audio); await kit.ready;
 *   kit.setSong(chart, loaded.analysis);          // before a drum song: the 'song' style listens to it, and the record makes a little room
 *   kit.hit(lane, velocity, when?); kit.miss(lane);
 *   kit.setSong(null);                            // after it
 * The kit follows settings.drumSound and settings.drumKitStyle by itself; setVolume and setStyle override them.
 */
class Kit {
  /** Resolves when every pad has a sound. The versions that keep it from repeating itself follow within a second or two. */ ready; style = 'song'; volume = .7; stats = { hits: 0, late: 0, loaded: 0, total: TOTAL, song: null };
  #audio; #worker = null; #id = 0; #bank = null; #next = null; #shelf = new Map(); #duds = []; #wait = new Map(); #traits = null; #song = null; #n = null; #voices = []; #rr = new RoundRobin(); #level = new Follower(); #read = 0; #timer = 0; #used = -1e9; #sore = 0; #soreAt = -1e9; #off; #dead = false; #broken = false;
  constructor(audio) {
    this.#audio = audio; this.style = KITS[settings.v.drumKitStyle] ? settings.v.drumKitStyle : 'song'; this.volume = settings.v.drumSound; this.#off = [settings.on('drumSound', v => this.setVolume(v)), settings.on('drumKitStyle', v => this.setStyle(v))]; this.ready = this.#load();
  }

  // ---- sounds
  #work() {
    if (this.#worker) return this.#worker; const w = this.#worker = makeWorker(); w.onerror = (e) => { console.error('drum kit', e.message); this.#broken = true; this.#giveUp(); };
    w.onmessage = ({ data: m }) => {
      if (m.op === 'dud') this.#duds[m.i] = { b: buffer(m), level: m.level }; else if (m.op === 'traits') { this.#wait.get(m.id)?.(m.traits); this.#wait.delete(m.id); }
      else { const k = this.#next?.id === m.id ? this.#next : this.#bank?.id === m.id ? this.#bank : null; if (!k) return; if (m.op === 'done') k.full = true; else { k.sounds.set(key(m.lane, m.layer, m.i), { b: buffer(m), level: m.level }); k.lanes.add(m.lane); } if (k === this.#next && k.lanes.size === 6) { this.#bank = k; this.#next = null; k.playable(); } this.stats.loaded = this.#bank?.sounds.size || 0; }
    }; return w;
  }
  /** Nobody may wait for a worker that is gone: a song without drum sounds is better than one that never loads. */
  #giveUp() { for (const f of this.#wait.values()) f(null); this.#wait.clear(); this.#next?.playable(); }
  /** Renders the current style unless it is on the shelf. The old kit plays on until every pad of the new one can be hit. */
  #load() {
    const name = this.style === 'song' ? 'song:' + JSON.stringify(this.#traits) : this.style, had = this.#shelf.get(name); if (this.#dead || this.#broken) return Promise.resolve();
    if (had && (had.full || had === this.#bank || had === this.#next)) { if (had !== this.#next) { this.#bank = had; this.#next = null; } this.#shelf.delete(name); this.#shelf.set(name, had); return had.ready; }
    const k = { id: ++this.#id, sounds: new Map(), lanes: new Set(), full: false }; k.ready = new Promise(r => { k.playable = r; }); this.#next?.playable(); this.#next = k; this.#shelf.set(name, k); if (this.#shelf.size > 2) for (const [n, x] of this.#shelf) if (x !== k && x !== this.#bank) { this.#shelf.delete(n); break; }
    this.#work().postMessage({ op: 'kit', id: k.id, params: this.style === 'song' ? kitFor(this.#traits) : KITS[this.style], duds: !this.#duds.length }); return k.ready;
  }
  /** 'song' | 'house' | 'rock' | 'garage' | '808'. Resolves when it can be played. */
  setStyle(id) { if (!STYLES.includes(id)) id = 'song'; if (id !== this.style) { this.style = id; this.ready = this.#load(); } return this.ready; }
  /** 0..1, .7 is the level it was mixed at. */
  setVolume(v) { this.volume = Math.max(0, Math.min(1, +v || 0)); if (this.#song) this.#room(true); }
  /**
   * Tell the kit which song is on; null when it is over. audio = {channels, sampleRate} of the whole song (LoadedSong.analysis). Without it the kit uses what it
   * remembers of the song, chart.drumTone if somebody stored characterOf() there, or the tempo.
   */
  async setSong(chart, audio) {
    this.#song = chart || null; this.#room(!!chart); if (!chart) return; const id = chart.songId, bpm = chart.tempo?.bpm; this.#touch(); let c = chart.drumTone || memory.get(id);
    if (!c && !this.#broken && audio?.channels?.[0]?.length > audio?.sampleRate * 4) {
      const { channels, sampleRate } = audio, [a, b] = excerpt(channels[0].length / sampleRate), n = ++this.#id, hits = [], cut = await mono(channels, Math.round(a * sampleRate), Math.round(b * sampleRate)); if (this.#dead || this.#song !== chart) return; for (const h of chart.tracks?.drums?.expert || []) if (h.t > a && h.t < b) hits.push({ t: h.t, lane: 31 - Math.clz32(h.lanes) });
      c = this.#broken ? null : await new Promise(r => { this.#wait.set(n, r); this.#work().postMessage({ op: 'listen', id: n, song: { channels: [cut], sampleRate }, info: { t0: a, bpm, hits } }, [cut.buffer]); }); if (this.#dead || this.#song !== chart) return; memory.set(id, c);
    }
    this.#traits = this.stats.song = { ...(c || guess(bpm)), kit: chart.drums?.kit }; if (this.style === 'song') await (this.ready = this.#load());
  }

  // ---- playing
  #nodes() {
    if (this.#n) return this.#n; const { ctx, nodes } = this.#audio; if (!ctx || !nodes) return null; const out = ctx.createGain(), a = ctx.createAnalyser(), hs = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(); a.fftSize = 2048; hs.type = 'highshelf'; hs.frequency.value = 1500; hs.gain.value = 4; hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = -6;
    nodes.songIn.connect(hs).connect(hp).connect(a); out.connect(nodes.low); return this.#n = { ctx, out, a, taps: [hs, hp], songIn: nodes.songIn, x: new Float32Array(2048) };   // behind the song's own input: same volume, hall and Villainy, but never in its own meter
  }
  /** Reads the song's loudness while somebody is drumming, and lets go of everything half a minute after the last hit. */
  #touch() { this.#used = performance.now(); if (this.#timer || this.#dead) return; this.#read = 0; this.#level.quiet = 9; this.#timer = setInterval(() => { if (performance.now() - this.#used > WAKE) { clearInterval(this.#timer); this.#timer = 0; this.#room(false); } else this.#listen(); }, 60); if (this.#song) this.#room(true); }
  #listen() { const n = this.#nodes(), now = performance.now(); if (!n) return; n.a.getFloatTimeDomainData(n.x); let s = 0; for (const v of n.x) s += v * v; this.#level.push(10 * Math.log10(s / 2048 + 1e-12), this.#read ? Math.min(.5, (now - this.#read) / 1000) : .06); this.#read = now; }
  #room(on) { const n = this.#nodes(); if (n) n.songIn.gain.setTargetAtTime(on && this.#timer ? toGain(ROOM * Math.min(1, this.volume / .7)) : 1, n.ctx.currentTime, on ? .12 : .4); }
  /** Context time at which a sound has to start to be heard at `when`: performance.now() ms like InputEvent.time, or context seconds. */
  #startOf(when, n) { if (when === undefined || !Number.isFinite(when)) return n.ctx.currentTime; const now = performance.now(), as = Math.abs(when - now) / 1000 < Math.abs(when - n.ctx.currentTime); return as ? this.#audio.clock.at(now) + (when - now) / 1000 - LIMITER_DELAY / SR : when; }

  /**
   * lane 0..5 (src/drums/lanes.js), velocity 0..1, when = the moment of the strike itself, performance.now() ms like InputEvent.time (default: at once).
   * In the future: heard at exactly that moment. In the past: at once, the later the softer. Returns false when there is nothing to play yet.
   */
  hit(lane, velocity = .7, when) {
    const n = this.#nodes(), k = this.#bank; this.#touch(); if (!n || !k || !(lane >= 0 && lane <= KICK) || this.volume <= 0) return false; if (performance.now() - this.#read > 90) this.#listen();
    const p = this.#rr.pick(lane, velocity, (l, a, i) => k.sounds.has(key(l, a, i))); if (!p) return false; const s = k.sounds.get(key(lane, p.layer, p.i)), now = n.ctx.currentTime, want = this.#startOf(when, n), at = Math.max(now, want), late = Math.max(0, (now - want) * 1000);
    this.#hush(lane, at, n); this.#play(n, s, { lane, at, late, rate: p.rate, db: hitDb(lane, velocity, this.#level.db, this.volume, late) + p.db - s.level }); this.stats.hits++; this.stats.late += (late - this.stats.late) * .1; return true;
  }
  /** A dull tap far below the music, and less of it the more there are: a miss is booked a third of a second late and is sometimes the camera's fault. */
  miss(lane = 0) {
    const n = this.#nodes(), now = performance.now(), d = this.#duds[Math.floor(Math.random() * 4)]; if (!n || !d || this.volume <= 0 || settings.v.missSounds === false || now - this.#soreAt < 220) return false; this.#sore = now - this.#soreAt < 2500 ? Math.min(3, this.#sore + 1) : 0; this.#soreAt = now;
    this.#play(n, d, { lane, at: n.ctx.currentTime, late: 0, rate: .9 + Math.random() * .2, db: Math.max(-30, this.#level.db) + DUD - this.#sore * 3 + volumeDb(this.volume) - d.level, pan: PAN[lane] ?? 0 }); return true;
  }
  #play(n, s, { lane, at, late, rate, db, pan = 0 }) {
    const src = n.ctx.createBufferSource(), g = n.ctx.createGain(), v = { lane, src, g, at, end: at + s.b.duration / rate }; src.buffer = s.b; src.playbackRate.value = rate; g.gain.value = toGain(db); let to = src; if (late > 45) { const f = n.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lateTone(late); f.Q.value = -3; to = to.connect(f); } if (pan) { const q = n.ctx.createStereoPanner(); q.pan.value = pan; to = to.connect(q); }
    to.connect(g).connect(n.out); src.onended = () => { g.disconnect(); const i = this.#voices.indexOf(v); if (i >= 0) this.#voices.splice(i, 1); }; src.start(at); this.#voices.push(v);
  }
  /** A drum has one skin: the next strike takes over from the last. Two crashes may ring together. */
  #hush(lane, at, n) { let same = 0; for (let i = this.#voices.length - 1; i >= 0; i--) { const v = this.#voices[i], old = this.#voices.length > 14 && i < 3; if (!old && (v.lane !== lane || (lane === CRASH && ++same < 2))) continue; this.#voices.splice(i, 1); const t = Math.max(at, v.at + .005); v.g.gain.setTargetAtTime(0, t, lane === HAT ? .006 : lane === CRASH ? .12 : .03); try { v.src.stop(t + (lane === CRASH ? .8 : .2)); } catch { } } }
  dispose() { this.#song = null; this.#room(false); this.#dead = true; clearInterval(this.#timer); this.#timer = 0; for (const f of this.#off) f?.(); for (const v of this.#voices) try { v.src.stop(); } catch { } this.#worker?.terminate(); this.#worker = null; this.#giveUp(); const n = this.#n; if (n) { try { n.songIn.disconnect(n.taps[0]); } catch { } n.out.disconnect(); } this.#shelf.clear(); this.#bank = this.#next = null; }
}
/** @param {import('../../audio/index.js').AudioEngine} audio */
export const createKit = (audio) => new Kit(audio);
