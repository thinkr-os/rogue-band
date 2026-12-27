import { Emitter } from './core/events.js';
import { ShowState } from './core/show.js';
import { settings } from './core/settings.js';
import { hash } from './core/rng.js';
import { DIFFICULTIES } from './core/types.js';
import { routeSfx } from './app-sfx.js';
import { splice } from './audio/splice.js';
import { Taste } from './app-taste.js';

/** Necks built up front; the fourth player of a band sings or drums. */
const NECKS = 3;

/** Resolves when the menu has run smoothly for about two seconds, or after half a minute: while the stage is still being built, separating a song would make its gaps longer. */
const smooth = (go) => typeof requestAnimationFrame !== 'function' ? null : new Promise(done => { const t0 = performance.now(); let last = t0, good = t0; const f = () => { const t = performance.now(); if (t - last > 50) good = t; last = t; if (!go() || t - good > 2000 || t - t0 > 30000 || document.hidden) return done(); requestAnimationFrame(f); }; requestAnimationFrame(f); });
/**
 * The facade the UI talks to, and the only place where modules meet.
 *
 * PlayRequest: { songId, difficulty, mode:'quickplay'|'career'|'heist'|'practice'|'battle'|'duel'|'coop'|'party'|'tutorial'|'demo'|'band'|'karaoke',
 *   modifiers?:string[], loadout?:string[], track?:'guitar'|'bass', venue?:id, dressing?, perks?, seed?,
 *   players?:[{difficulty, track, modifiers, loadout}]   // 2 entries = local two player. mode 'band': 1 to 4 of {part, difficulty, input, name, voice, key, noFail, …}, see game/band
 *   fill?:'original'|'robots'                            // band: who plays the parts nobody took
 *   rival?:{id?, skill?, difficulty?}                    // AI opponent (battle/duel)
 *   practice?:{start, end, rate, autoSpeed, loop:true}, context?:any,    // context is handed back in results
 *   clips?:[{songId, seconds}]                          // play only the best piece of these songs, one after the other (songId = the first)
 *   goal?:{percent}                                      // a score to beat, worth hitting that much of it; `points` and `curve` are added when the chart is there
 *   look?                                                // who stands on stage, instead of the player's usual look
 *   frets?:0|3|4|5                                       // on how many frets; without it the setting decides
 *   tuning?, perks?, raid? }                             // made by the modes: numbers for GameSession, rules for modes.attach, a dungeon for src/dungeon
 * mode 'training' has no song: app.train(plan) starts the riff player of app.trainer and uses it as the clock.
 *
 * Events: state(state) loading({phase,progress}) results({request, results[], session}) toast({text,kind})
 *   input(InputEvent) session({sessions}) song({meta, chart}) audioLocked(bool) analysis({songId, done, left}) practice({pass})
 */
export class App extends Emitter {
  state = 'boot'; sessions = []; rival = null; battle = null; request = null; meta = null; chart = null;
  settings = settings; show = new ShowState();
  audioLocked = true; error = null;
  #m; #last = 0; #loadToken = 0; #warp = null; #late = null; #bg = { on: false, busy: false, queue: [], failed: new Set() }; #preview = null; #venue = null; #band = null; #crowd = null; #highway = null; #frameEvents = []; #ended = false; #wake = null; #place = '';

  /** @param {object} modules factories and instances, see main.js. Anything visual may be missing (headless tests, engine failure). */
  constructor(modules) { super(); this.#m = modules; Object.assign(this, { library: modules.library, input: modules.input, audio: modules.audio, profile: modules.profile, career: modules.career, heist: modules.heist, practice: modules.practice, trainer: modules.trainer || null, ear: modules.ear || null, ingest: modules.ingest || null, extras: modules.extras || null, drums: modules.drums || null, live: null, engine: null }); this.clock = modules.audio;
    if (this.practice) this.audio?.on?.('loop', () => { if (this.state === 'playing' && this.request?.practice) this.#lap(true); });
    this.ingest?.on('step', e => { this.separating = e.done ? null : e; this.emit('separation', e); });
    this.extras?.on('have', ({ id }) => { this.ingest?.recheck(); this.toast(id === 'words' ? 'Lyrics are in. I write them down while you are in the menus.' : 'Better notes are in. I split your songs while you are in the menus.', 'good'); this.#bgKick(); }); this.extras?.on('gone', () => this.ingest?.recheck());
    this.ear?.on('frame', f => this.#sing(f)); this.ear?.on('shout', e => this.#sing(e, true));
  }

  setState(s) { if (this.state === s) return; const from = this.state; this.state = s; if (s === 'loading' || s === 'playing') { this.ingest?.stop(); this.#closeCloset(); } this.extras?.hold(['loading', 'playing', 'paused'].includes(s)); this.emit('state', s, from); const playing = s === 'playing' || s === 'loading'; playing || s === 'paused' ? this.library?.suspend?.() : this.library?.resume?.(); this.input?.setMode?.(s === 'playing' ? 'play' : 'menu'); document.body.classList.toggle('is-playing', s === 'playing'); playing ? this.#keepAwake() : this.#wake?.release?.().catch(() => { }); if (s === 'menu') { this.audio.menuMusic?.(true); this.#bgKick(); } else this.audio.menuMusic?.(false); }
  toast(text, kind = 'info') { this.emit('toast', { text, kind }); }

  // ---------- boot
  async boot() {
    this.input.on('input', ev => this.#onInput(ev));
    // The guitar's radio link drops now and then, and its dongle may come back as a different kind of controller. Stop the song at once, say so, and say when it is back.
    let gone = false; const pads = () => this.input.devices.some(d => d.connected && d.kind === 'guitar' && d.transport !== 'keyboard' && !d.shadowOf);
    this.input.on('lost', ({ device, reason, inUse }) => { if (reason !== 'unplugged' || !inUse || device.kind !== 'guitar') return; gone = true; if (this.state === 'playing' && this.request?.mode !== 'live') this.pause(); this.toast('Your guitar dropped out. Press any fret to wake it up.', 'warn'); });
    this.input.on('device', ({ type, device }) => { if (!gone || type === 'lost' || type === 'mapped' || !pads()) return; gone = false; this.toast(this.state === 'paused' ? 'Your guitar is back. Press green to carry on.' : 'Your guitar is back.', 'good'); });
    this.input.start();
    // Chrome only unlocks audio on a click or key press; a gamepad button does not count.
    const unlock = async () => { if (!this.audioLocked) return; try { await this.audio.init(); this.audioLocked = false; this.emit('audioLocked', false); if (this.state === 'menu') this.audio.menuMusic?.(true); } catch (e) { this.toast('No sound device: ' + e.message, 'error'); } for (const t of ['pointerdown', 'keydown']) removeEventListener(t, unlock, true); };
    for (const t of ['pointerdown', 'keydown']) addEventListener(t, unlock, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing' && this.request?.mode !== 'live') this.pause(); });
    addEventListener('beforeunload', () => { this.profile?.save?.(); this.trainer?.save?.(); });
    this.library.restore?.().catch(e => console.warn('library restore', e));
    this.library.on?.('change', () => this.#bgKick());
    this.profile?.on?.('look', () => { if (this.state === 'menu' && !this.#closet?.on) this.redress(); });
    this.settings.on('lyrics', (on) => on ? this.#bgKick() : this.lyrics?.stop());
    this.setState('menu');
    requestAnimationFrame(t => this.#frame(t));
    try { await (this.#visualsBoot = this.#initVisuals()); } catch (e) { this.error = e; console.error(e); this.toast('3D could not start on this machine (' + e.message + '). Menus and sound still work.', 'error'); }
  }
  async #initVisuals() {
    if (!this.#m.createEngine) return;
    const e = await this.#m.createEngine({ parent: this.#m.stage }); this.engine = e; this.#m.sculptBand?.(this.profile?.look?.(), e.tier);
    this.materials = await this.#m.createMaterials({ renderer: e.renderer, tier: e.tier });
    this.emit('engine', e);
    await this.setVenue(this.profile?.v?.lastVenue || 'foundry');
  }

  // ---------- visuals
  /** Builds venue + band + crowd if they changed, then warms every pipeline so nothing compiles mid-song. */
  setVenue(id, opts = {}) { // one at a time: a song started while the menu stage is still being built waits for it instead of tearing it down half made
    const run = this.#venueQueue.then(() => this.#buildVenue(id, opts)); this.#venueQueue = run.catch(() => { }); return run;
  }
  #venueQueue = Promise.resolve(); #stageReady = false; #visualsBoot = null;
  async #buildVenue(id, { dressing, look, players = 1, seed, onProgress = () => { } }) {
    const e = this.engine; if (!e) return; const m = this.#m, tier = e.tier, place = JSON.stringify([id, dressing, players, tier]); look ||= this.profile?.look?.();
    if (place === this.#place && await this.#dress(look, onProgress)) return; this.#place = ''; m.sculptBand?.(look, tier); // the workers sculpt while the place is being built
    if (this.materials?.tier && this.materials.tier !== tier) this.materials.setTier?.(tier); this.#stageReady = false; // no frame may be drawn until compile() is done: rendering in between leaves the engine with destroyed buffers
    if (this.#venue) { const old = [this.#band, this.#crowd, this.#venue, this.#atmos]; this.#venue = this.#band = this.#crowd = this.#atmos = null; e.setVenue(null); for (const x of old) try { x?.dispose?.(); } catch (err) { console.error('stage clean-up', err); } } // a leak is better than no next stage
    onProgress(.05); const atmos = this.#atmos = await m.createAtmosphere?.({ engine: e, tier, venue: id }); atmos?.on?.('thunder', x => this.audio.thunder?.(x?.gain ?? 1)); // comes late already, as thunder does
    const v = await m.createVenue(id, { engine: e, materials: this.materials, atmosphere: this.#atmos, tier, dressing, seed }); onProgress(.4);
    const band = await m.createBand({ engine: e, materials: this.materials, anchors: v.anchors, look }); onProgress(.65);
    const crowd = await m.createCrowd({ engine: e, materials: this.materials, areas: v.crowdAreas, tier }); onProgress(.8);
    this.#venue = v; this.#band = band; this.#crowd = crowd; v.group.add(band.group, crowd.group); this.venue = v; this.band = band;
    e.setVenue(v); this.audio.setAcoustics?.(v.acoustics);
    this.#highway ??= await m.createHighway({ engine: e, playerCount: NECKS }); this.highway = this.#highway;
    await this.materials.ready?.(); this.materials.trim?.(e.scene); await e.compile(); onProgress(1); this.#place = place; this.#stageReady = true;
  }
  /** The people on this stage as `look` says, with the place left alone. Whoever changes is made ready in small steps while the old one plays on. @returns false when that cannot be done and everything has to be built */
  async #dress(look, onProgress = () => { }, go = () => true) {
    const e = this.engine, band = this.#band; if (!band?.redress) return false; const next = await band.redress(look); if (!next) return true; let ok = false; onProgress(.2);
    try { for (const g of next.build()) { ok = go() && band === this.#band && await this.#m.warm(e, g, { turn: () => this.#turn(), go: () => go() && band === this.#band }); if (!ok) break; } } catch (err) { console.error('dressing the band', err); ok = false; }
    if (!ok) { next.drop(); return false; } next.enter(); onProgress(1); return true;
  }
  /** The next frame, or a moment later when the page is hidden and none comes. */
  #turn() { return new Promise(f => { const t = setTimeout(f, 60); requestAnimationFrame(() => { clearTimeout(t); f(); }); }); }

  // ---------- the wardrobe
  #closet = null; /** The hole a menu leaves for the picture, in CSS pixels; main.js hangs in the UI's. */ viewport = () => null;
  /**
   * One thing from the wardrobe or the Black Market, drawn live in the menu's hole: { kind: 'wear', who, wear, slot } · { kind: 'villain', key } · { kind: 'guitar', key } · null ends it.
   * Call it at every step of the cursor. @returns false when there is nothing to draw it with, or nothing to draw: then the menu shows its printed picture.
   */
  previewLook(item) {
    if (!item) { this.#closeCloset(); this.redress(); return false; } const e = this.engine; if (!e || e.lost || !this.#m.createCloset || ['loading', 'playing', 'paused'].includes(this.state)) return false;
    this.#closet ??= this.closet = this.#m.createCloset({ engine: e, look: () => this.profile?.look?.(), rect: () => this.viewport() }); return this.#closet.show(item);
  }
  #closeCloset() { if (!this.#closet?.on) return; this.#closet.end(); this.engine?.cut(); }
  /** Puts the band of the menu's stage into what the save says now. Costs nothing when they have it on already. */
  redress() { const run = this.#venueQueue.then(() => this.#stageReady && this.state === 'menu' ? this.#dress(this.profile?.look?.(), undefined, () => this.state === 'menu') : null); this.#venueQueue = run.catch(e => console.error('redress', e)); return run; }
  #atmos = null; /** The neck with five pads and a kick bar, once somebody drums. */ #drumway = null;

  // ---------- songs
  /** Load audio + chart. Charts are cached; a song is only ever analysed once per analyser version. */
  async #prepareSong(id, progress, drums = false) {
    const meta = this.library.songs.find(s => s.id === id); if (!meta) throw new Error('That song is no longer in your library.');
    progress('Reading ' + meta.title, .05); const buf = await this.library.getAudio(id);
    let chart = await this.library.getChart(id); const imported = chart && !chart.enriched && (chart.source === 'chart' || chart.source === 'midi');
    if (chart?.byStems) chart = await this.ingest?.fresh(chart, meta) || chart; const stems = chart?.byStems ? await this.ingest?.forPlaying(id) : null; // with the parts at hand a miss takes out your instrument and nothing else
    progress('Decoding', .15); const load = (stems) => this.audio.load(buf, { name: meta.title, analysis: !chart || imported || drums, stems, onProgress: p => progress('Decoding', .15 + p * (stems ? .5 : .2)) }), a = await load(stems).catch(e => { if (!stems) throw e; console.warn('playing without the separate parts', e); return load(null); });
    if (imported && a.analysis) chart = await this.library.enrich?.(id, a.analysis).catch(() => null) || chart; // the light show follows the real sound
    if (!chart) { chart = await this.#m.analyzeSong({ ...a.analysis, songId: id }, { onProgress: p => progress('Writing your part', .35 + (p.progress ?? p) * .4) }); await this.#storeChart(chart); }
    if (drums) chart = await this.#withDrums(chart, a.analysis, p => progress('Listening for the drums', .75 + p * .2), !imported);
    return { meta, chart, heard: drums ? a.analysis : null }; // the kit tunes itself to the song's own drums
  }
  /** Somebody sits at the kit and this song's drums were never written: that takes seconds, so it happens now, and is kept. A song without any stays as it is. */
  async #withDrums(chart, sound, onProgress = () => { }, keep = true) {
    const write = this.ingest?.write?.drums; if (!write || !sound?.channels || !chart?.tempo?.beats || Object.values(chart.tracks?.drums || {}).some(l => l?.length)) return chart;
    try { const out = await write(chart, sound, { onProgress: p => onProgress(p.progress ?? 0) }); if (keep) await this.library.putChart(out).catch(e => console.warn('drums not kept:', e?.message || e)); return out; } catch (e) { console.warn('no drums for this song:', e?.message || e); return chart; }
  }
  /** A stop of a Heist: pieces of one song or of several, cut from the sound and from the chart alike and played as one. The chart in the library stays whole. */
  async #prepareClips(req, progress) {
    const g = this.#m.game, n = req.clips.length, got = [], names = [];
    for (const [i, { songId, seconds }] of req.clips.entries()) {
      const meta = this.library.songs.find(s => s.id === songId); if (!meta) throw new Error('That song is no longer in your library.'); progress(n > 1 ? `Reading ${meta.title} (${i + 1} of ${n})` : 'Reading ' + meta.title, .05 + .6 * i / n); names.push(meta);
      const written = await this.library.getChart(songId) || await this.analyse(songId), sound = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await this.library.getAudio(songId)), chart = req.players?.some(p => p.part === 'drums') ? await this.#withDrums(written, { channels: Array.from({ length: sound.numberOfChannels }, (_, c) => sound.getChannelData(c)), sampleRate: sound.sampleRate }) : written, p = g.pickClip(chart, { seconds, difficulty: req.difficulty, track: req.track || 'guitar', seed: (req.seed ?? 0) + i, sung: !!req.players?.some(p => p.part === 'vocals') });
      const by = Math.max(0, p.start - 3), a = Math.floor(by * sound.sampleRate), z = Math.ceil((p.end + 3) * sound.sampleRate); got.push({ chart, ...p, title: n > 1 ? meta.title : undefined, by: a / sound.sampleRate, audio: { numberOfChannels: sound.numberOfChannels, ch: Array.from({ length: sound.numberOfChannels }, (_, c) => sound.getChannelData(c).slice(a, z)), getChannelData(c) { return this.ch[c]; } } }); // only the piece is kept, not three whole songs
    }
    progress('Cutting the tape', .68); const { chart, parts } = g.joinClips(got, { songId: 'clip:' + req.clips.map(c => c.songId).join('+') }), wav = splice(parts.map((p, i) => ({ ...p, from: p.from - got[i].by, to: p.to - got[i].by, audio: got[i].audio })), { sampleRate: 44100, seconds: chart.duration });
    await this.audio.load(wav, { name: names[0].title, analysis: false }); const by = [...new Set(names.map(m => m.artist).filter(Boolean))].join(', '); chart.pieces = parts.map(p => p.at); // where each piece begins, for whoever says who leads it
    return { chart, meta: { ...names[0], duration: chart.duration, clip: true, ...(n > 1 ? { title: names.map(m => m.title).join(' / '), artist: by } : {}) } };
  }
  /** A crew's stop: what everybody is asked for. Who holds a neck gets a riff score, so perks and streaks count; whoever has nothing to do in this piece is not asked. */
  #crewGoal(goal, req, only = -1) {
    const V = this.chart.vocals?.voices?.[0]?.notes.length || 0; return { ...goal, each: goal.each.map((g, i) => { if (only >= 0 && only !== i) return g; const T = this.chart.tracks[g.part]?.[g.difficulty]?.length || 0; if (g.part === 'vocals' ? !V : !T) return { ...g, idle: true }; return g.part === 'guitar' || g.part === 'bass' ? { ...g, ...this.#m.game.riffGoal({ chart: this.#m.game.withFrets(this.chart, req.players?.[i]?.frets), difficulty: g.difficulty, track: g.part, percent: g.percent, seed: req.seed, modifiers: req.modifiers }), percent: g.percent } : g; }) };
  }
  #riffGoal(req, difficulty = req.difficulty) { return this.#m.game.riffGoal({ chart: this.chart, difficulty, track: req.track || 'guitar', percent: req.goal.percent, seed: req.seed, modifiers: req.modifiers }); }
  async #storeChart(chart) { await this.library.putChart(chart); await this.library.updateMeta(chart.songId, { analyzed: true, bpm: Math.round(chart.tempo.bpm), rating: chart.rating, duration: chart.duration }); }

  async play(req) {
    if (this.state === 'loading') return; this.previewSong(null); req = { mode: 'quickplay', modifiers: [], loadout: [], ...req, difficulty: req.difficulty || settings.get('lastDifficulty') }; this.request = req = this.profile?.roster?.prepare(req) || req; // everybody as the character they are
    this.lyrics?.stop(); this.setState('loading'); const run = ++this.#loadToken, prog = (phase, progress) => this.emit('loading', { phase, progress }); if (this.engine) this.#m.sculptBand?.(req.look || this.profile?.look?.(), this.engine.tier);
    try {
      if (this.audioLocked) await this.audio.init().then(() => { this.audioLocked = false; });
      const { meta, chart: written, heard } = await (req.clips?.length ? this.#prepareClips(req, prog) : this.#prepareSong(req.songId, prog, !!req.players?.some(p => p.part === 'drums' || p.track === 'drums'))); this.meta = meta; this.clock = this.audio; const chart = this.chart = this.#m.game.withFrets(written, req.frets ?? settings.v.frets);
      const seed = req.seed ?? hash(req.songId + ':' + req.difficulty); if (req.goal?.percent) { prog('Asking around', .74); req.goal = req.goal.crew ? this.#crewGoal(req.goal, req) : { ...req.goal, ...this.#riffGoal(req) }; } const fans = req.context?.crew?.cheer; this.cheers = fans?.length ? new this.#m.modes.Cheers(chart.phrases || [], fans) : null;
      if (!this.#stageReady) { prog('Building the stage', .76); await this.#visualsBoot?.catch(() => { }); } // a song picked seconds after opening the page
      if (this.engine) { prog('Setting the stage', .78); await this.setVenue(req.venue || this.#pickVenue(meta), { dressing: req.dressing, look: req.look, players: req.players?.length || 1, seed, onProgress: p => prog('Setting the stage', .78 + p * .2) }); }
      this.audio.setChart?.(chart); this.#begin(chart, req, seed); await this.#singLane(prog); await this.#drumNeck(prog); await this.#drumKit(chart, heard); this.emit('song', { meta, chart }); prog('Go', 1); const rate = this.sessions[0].rate ?? 1; // Overclock and Slow Poison are speeds of the whole song
      const p = req.practice; if (p) { this.audio.loop?.(p.start, p.end); this.audio.play({ at: p.start, leadIn: 2, rate }); } else this.audio.play({ at: 0, leadIn: 3.2, rate });
      this.setState('playing');
    } catch (e) { console.error(e); this.toast(e.message, 'error'); this.setState('menu'); this.emit('loadFailed', e); }
  }
  #pickVenue(meta) { const v = this.#m.VENUES ? Object.keys(this.#m.VENUES) : ['foundry']; const d = this.profile?.v?.preferredVenue; return d && d !== 'auto' ? d : v[hash(meta.id) % v.length]; }

  #begin(chart, req, seed) {
    this.#endSessions(); const { GameSession, VocalSession, Band, Rival, Battle, DuelScore, Coop } = this.#m.game; this.show.setChart(chart); this.#ended = false; this.#warp = null;
    const assist = { noFail: settings.get('noFail') || !!req.raid || ['practice', 'tutorial', 'demo', 'live'].includes(req.mode), autoStrum: settings.get('autoStrumAssist'), aim: settings.v.drumAim, autoKick: settings.v.drumKick === 'self' };
    const specs = req.players?.length ? req.players : [{}], base = (p, i) => ({ chart: p.frets ? this.#m.game.withFrets(chart, p.frets) : chart, track: p.track || req.track || 'guitar', difficulty: p.difficulty || req.difficulty, modifiers: p.modifiers || req.modifiers, loadout: p.loadout || req.loadout, tuning: p.tuning || req.tuning, mode: req.mode, seed: seed + i, player: i, assist: p.noFail ? { ...assist, noFail: true } : assist, ...this.#handling(req), ...(req.raid ? { loot: 'off', whammySlam: false } : {}), rate: req.practice?.rate || 1 });
    const shout = settings.v.vocalShout !== false, sings = (p) => (p.part || p.track || req.track) === 'vocals';
    if (req.mode === 'band') { // makes everybody's session itself, and may gain some while playing
      this.battle = Band.create({ chart, seed, fill: req.fill || 'original', modifiers: req.modifiers || [], tuning: req.tuning || {}, handling: this.#handling(), players: req.players.map(p => ({ ...p, assist: { autoStrum: assist.autoStrum, aim: assist.aim, shout, ...p.assist } })) });
      this.sessions = this.battle.sessions; this.battle.on('fail', () => this.#fail()); this.battle.on('joined', ({ player }) => { const s = this.sessions[player]; this.#cast(s, player); if (s?.drums) { this.#drumSeat(s); this.#drumBoard(); this.#drumKit(this.chart); } });
    } else {
      this.sessions = specs.map((p, i) => sings(p) ? new VocalSession({ ...base(p, i), voice: p.voice, key: p.key, range: req.practice ? { from: req.practice.start, to: req.practice.end } : p.range, assist: { ...assist, noFail: assist.noFail || !!p.noFail, shout } }) : new GameSession(base(p, i)));
      if (req.rival) { const s = new GameSession({ ...base({ difficulty: req.rival.difficulty }, 1), assist: { noFail: true } }); this.sessions.push(s); this.rival = new Rival({ session: s, seed: seed + 99, ...req.rival }); }
      if (req.mode === 'demo') this.rival = new Rival({ session: this.sessions[0], skill: 1, seed });
      const [a, b] = this.sessions; this.battle = b ? (req.mode === 'battle' ? new Battle(a, b, { seed, boss: req.rival?.boss }) : req.mode === 'coop' ? new Coop(a, b) : req.mode === 'duel' ? new DuelScore(a, b, chart) : null) : null;
      this.battle?.on?.('end', e => { if (e.reason === 'ko' || e.reason === 'fail') this.#finish(); }); if (req.mode === 'coop') this.battle?.on('fail', () => this.#fail());
    }
    this.sessions.forEach((s, i) => this.#cast(s, i)); this.#clearNecks(); for (const s of this.sessions) this.#drumSeat(s); this.#drumBoard();
    this.emit('session', { sessions: this.sessions, battle: this.battle, rival: this.rival, request: req });
  }
  #known = new WeakSet();
  /** Is this place played by the machine? */
  #robot(i) { return this.battle?.seats ? !!this.battle.seats[i]?.ai : !!this.rival && this.rival.s === this.sessions[i]; }
  /** Gives a session its listeners and, if it has frets, its neck. Again for whoever joins a band in the middle of a song. */
  #cast(s, i) {
    const req = this.request, songId = this.chart.clip ? req.songId : this.chart.songId || req.songId, robot = this.#robot(i);
    if (!this.#known.has(s)) {
      this.#known.add(s); if (!robot) { this.#m.modes?.attach?.(s, req, i); if (!s.singer && !s.drums && (i === 0 || this.battle?.seats || req.players?.length !== 2)) this.trainer?.attach(s, { songId, mode: req.mode }); }
      this.#listen(s, i); s.on('timeWarp', e => this.#timeWarp(e)); s.on('fail', () => { if (!this.battle && (i === 0 || !this.rival)) this.#fail(); });
    }
    if (!s.singer && !s.drums && !(robot && this.battle?.seats)) this.#highway?.attach(this.#neck(i), s, { slot: i, count: this.sessions.length, rival: robot && req.mode !== 'demo', look: this.profile?.look?.() });
    if (s.drums && !(robot && this.battle?.seats)) this.#drumTo(s, i);
  }
  /** A band's necks are counted among the people who hold one; everybody else's place is their neck. */
  #neck(i) { const seats = this.battle?.seats; if (!seats) return i; let n = 0; for (let k = 0; k < i; k++) if (!seats[k].ai && !seats[k].session.singer) n++; return n; }
  #clearNecks() { const used = new Set(this.sessions.map((s, i) => s.singer || s.drums || this.battle?.seats && this.#robot(i) ? -1 : this.#neck(i))); for (let i = 0; i < NECKS; i++) if (!used.has(i)) this.#highway?.detach?.(i); for (let i = 0; i < NECKS; i++) if (!this.sessions.some((s, k) => s.drums && !(this.battle?.seats && this.#robot(k)) && this.#neck(k) === i)) this.#drumway?.detach(i); }
  /** The microphones: a hundred frames a second, and a shout when there is one. Each carries the moment it was sung. */
  #sing(e, shout = false) {
    if (this.state !== 'playing' || this.#ended) return; const t = this.judgeTime(e.t), band = this.battle?.seats ? this.battle : null;
    if (band) return shout ? band.shout(e.player, t) : band.frame(e, t); const s = this.sessions[e.player]?.singer ? this.sessions[e.player] : this.sessions.find(x => x.singer); if (shout) s?.shout(t); else s?.frame(e, t);
  }
  /** What the hands may do, from the settings. */
  #handling() { return { tiltDeploys: !!settings.v.tiltActivates, whammySlam: !!settings.v.whammySlamUsesPower, lookahead: 3.2 / (.55 + settings.v.noteSpeed * .17) }; }
  /** A session's events, for the show and for the ears. Muting and Villainy go to whatever makes the guitar sound: the song, the live stream, or the riff player (which mutes by itself). */
  #listen(s, i) {
    if (s.drums) { // the kit has its own sound for a miss, and the song's drums go on
      s.on('*', (e, type) => { this.#frameEvents.push({ ...e, type, player: i }); if (type === 'miss') { if (!this.#robot(i) && settings.v.missSounds) this.kit?.miss(e.lane ?? 31 - Math.clz32(e.lanes || 1)); } else if (type !== 'overstrum' && type !== 'hit') routeSfx({ sfx: (...a) => this.audio.sfx(...a), crowd: (o) => this.audio.crowd(o), setGuitarMuted() { }, starFx: (on) => this.audio.starFx?.(on) }, type, e, { player: i, count: this.sessions.length, ai: this.#robot(i), state: s.state }); }); return;
    }
    const training = this.request.mode === 'training', src = training || this.request.mode === 'live' ? this.clock : this.audio, out = src === this.audio ? this.audio : { sfx: (...a) => this.audio.sfx(...a), crowd: (o) => this.audio.crowd(o), setGuitarMuted: (on) => { if (!training) src.setGuitarMuted?.(on); }, starFx: (on) => src.starFx?.(on) };
    if (this.battle?.seats && !s.singer && !this.#robot(i) && this.sessions.filter((x, k) => !x.singer && !this.#robot(k) && x.track === s.track).length === 1) { // in a band a miss takes out that player's own instrument, when the song was taken apart
      const mute = (on) => { if (this.audio.parts?.includes(s.track)) this.audio.setPartMuted(s.track, on); }; s.on('hit', () => mute(false)); for (const t of ['miss', 'overstrum']) s.on(t, () => { if (settings.v.missMute) mute(true); });
    }
    s.on('*', (e, type) => { this.#frameEvents.push({ ...e, type, player: i }); routeSfx(out, type, e, { player: i, count: this.sessions.length, ai: this.#robot(i), state: s.state }); });
  }
  /** The lane with the words, for whoever sings. Built the first time somebody does, on the loading screen: in a song nothing may compile. */
  async #singLane(prog) {
    const L = this.sessions.map((s, i) => [s, i]).filter(([s, i]) => s.singer && !(this.battle?.seats && this.#robot(i))); if (!L.length || !this.engine || !this.#m.createVocalLane) return; prog('Hanging up the words', .99);
    if (!this.#lane) { this.#lane = this.lane = this.#m.createVocalLane({ engine: this.engine }); await this.engine.compile(); } const boards = this.sessions.filter((s, i) => !s.singer && !(this.battle?.seats && this.#robot(i))).length, seats = this.battle?.seats;
    await this.#lane.prepare(L.length > 1 ? L.map(x => x[0]) : L[0][0], { boards, names: L.map(([, i]) => seats?.[i]?.name || this.request.players?.[i]?.name || '') });
  }
  #lane = null;
  /** The drummer's neck. Built on the loading screen the first time somebody drums, or could join a band and drum: in a song nothing may compile. */
  async #drumNeck(prog) {
    const own = (i) => !(this.battle?.seats && this.#robot(i)), D = this.sessions.map((s, i) => [s, i]).filter(([s, i]) => s.drums && own(i)); if (!this.engine || !this.#m.createDrumHighway || !D.length && !this.battle?.seats) return;
    if (!this.#drumway) { prog('Setting up the drums', .99); this.#drumway = this.drumway = await this.#m.createDrumHighway({ engine: this.engine, playerCount: 2, guitar: this.#highway }); await this.engine.compile(); }
    this.#drumway.setStage({ vocals: this.sessions.some((s, i) => s.singer && own(i)), upper: !!this.#lane?.needs?.upper }); for (const [s, i] of D) this.#drumTo(s, i);
  }
  #drumTo(s, i) { this.#drumway?.attach(this.#neck(i), s, { rival: this.#robot(i) && this.request.mode !== 'demo', look: this.profile?.look?.() }); }
  // ---------- drums
  /** Hits seen by a camera arrive late, so a drummer's misses are only certain a moment after the note. */
  #drumSeat(s) { if (s.drums && !this.#robot(this.sessions.indexOf(s))) s.setGrace?.(this.#m.game.graceFor({ source: this.drums?.eyes?.active ? 'camera' : 'keys', offsetMs: this.#late?.ms ?? (settings.v.drumOffsetMs || 0) })); }
  /** Without a camera the keyboard is the kit: the one drummer who plays with keys gets them for the song. */
  #drumBoard() { this.#drumEar(); const i = this.sessions.findIndex((s, k) => s.drums && !this.#robot(k)); this.input.drumKeys = i < 0 || !this.#m.game.DrumKeys ? null : new this.#m.game.DrumKeys({ player: i, kick: /^(Key|Space|Digit|Arrow)/.test(settings.v.drumKickKey) ? settings.v.drumKickKey : 'Space' }); }
  /** The player's own drum sounds, made to fit the song. */
  async #drumKit(chart, heard) { if (!this.sessions.some((s, i) => s.drums && !this.#robot(i)) || !this.#m.createKit) return; this.kit ??= this.drums?.kit || this.#m.createKit(this.audio); await this.kit.setSong(chart, heard)?.catch?.(e => console.warn('drum kit', e)); }
  #endSessions() { this.#keepLate(); this.#lane?.attach(null); if (this.input) this.input.drumKeys = null; this.drums?.strike?.expect?.(null); this.kit?.setSong?.(null); for (const s of this.sessions) s.clear?.(); this.sessions = []; this.rival = null; this.battle = null; }
  #timeWarp({ rate, dur }) { const base = this.sessions[0]?.rate ?? 1; this.clock.setRate(rate, { glide: .25 }); this.#warp = dur > 0 ? { until: this.clock.songTime + dur, base } : null; } // the rate is the song's own, not a factor

  // ---------- live
  async playLive({ difficulty, source = 'tab', deviceId, again = false } = {}) {
    this.previewSong(null); this.request = { mode: 'live', source, deviceId, difficulty: difficulty || settings.get('lastDifficulty'), modifiers: [], loadout: [] };
    try {
      if (this.audioLocked) { await this.audio.init(); this.audioLocked = false; }
      this.live ??= this.#m.createLive({ audio: this.audio, input: this.input }); this.setState('loading'); this.emit('loading', { phase: 'Listening', progress: .3 });
      await (again ? this.live.restart({ difficulty: this.request.difficulty, source, deviceId, autoplay: false }) : this.live.start({ difficulty: this.request.difficulty, source, deviceId, autoplay: false })); // must run inside the user's gesture: the browser shows its share picker here
      if (!this.#stageReady) await this.#visualsBoot?.catch(() => { });
      if (this.engine) await this.setVenue(this.#pickVenue({ id: 'live' + Date.now() }), {});
      this.meta = { id: 'live', title: 'Live', artist: 'Whatever is playing', kind: 'live' }; this.chart = this.live.chart; this.clock = this.live.clock || this.live;
      this.#begin(this.chart, this.request, Date.now() >>> 0); this.live.attachSession?.(this.sessions); this.emit('song', { meta: this.meta, chart: this.chart }); this.setState('playing'); this.live.play?.();
      this.#liveOff = [this.live.on('error', e => { this.toast(e.message || String(e), 'error'); this.quit(); }), this.live.on('notes', n => this.sessions[0]?.appendNotes?.(n)), this.live.on('ended', () => { for (const s of this.sessions) s.live = false; this.#finish(); }), this.live.on('help', h => { if (h?.text || h?.message) this.toast(h.text || h.message, h.kind === 'error' ? 'error' : 'warn'); })];
    } catch (e) { this.toast(e.message, 'error'); this.live?.stop(); this.setState('menu'); }
  }
  #liveOff = [];

  // ---------- training
  /** Riffs instead of a song: the trainer's player is the clock, its chart grows while it plays, and its summary is the end. Throws when it cannot start. */
  async train(plan) {
    const T = this.trainer; if (!T) throw new Error('Training is not part of this build.'); if (this.state === 'loading') return;
    const sound = this.audioLocked ? this.audio.init() : null; // has to be asked for inside the click or key press
    this.previewSong(null); if (this.sessions.length || this.chart) this.quit(); this.audio.stop(); this.#coachOn(T);
    this.request = { mode: 'training', training: plan, difficulty: plan.difficulty || settings.get('lastDifficulty'), modifiers: [], loadout: [] }; this.meta = { id: 'training', title: 'The Woodshed', artist: '' };
    this.setState('loading'); const run = ++this.#loadToken, prog = (phase, progress) => this.emit('loading', { phase, progress }); prog('Tuning up', .2);
    try {
      if (sound) { await sound; this.audioLocked = false; } if (!this.#stageReady) { prog('Building the stage', .4); await this.#visualsBoot?.catch(() => { }); }
      await this.#venueQueue; prog('Writing the first riff', .8); const go = await T.start(plan); if (run !== this.#loadToken) return; if (!go) return this.setState('menu');
      this.#endSessions(); this.#ended = false; this.#warp = null; const s = new this.#m.game.GameSession({ chart: go.chart, difficulty: go.difficulty, mode: 'practice', loot: 'off', assist: { noFail: true, autoStrum: settings.get('autoStrumAssist') }, ...this.#handling(), whammySlam: false });
      this.sessions = [s]; this.chart = go.chart; this.clock = go.clock; this.show.setChart(go.chart); this.#lesson = T.attach(s, { mode: 'training' }); this.#listen(s, 0);
      this.#highway?.attach(0, T.view(s), { slot: 0, count: 1, rival: false, look: this.profile?.look?.(), trainer: T }); for (let i = 1; i < NECKS; i++) this.#highway?.detach?.(i);
      this.emit('session', { sessions: this.sessions, battle: null, rival: null, request: this.request }); this.emit('song', { meta: this.meta, chart: this.chart }); this.setState('playing');
    } catch (e) { if (run !== this.#loadToken) return; T.stop({ quiet: true }); this.#endSessions(); this.chart = null; this.clock = this.audio; this.setState('menu'); throw e; }
  }
  #lesson = null; #coach = null;
  #coachOn(T) {
    if (this.#coach === T) return; this.#coach = T; T.on('error', e => console.warn('training', e));
    T.on('summary', training => { if (this.request?.mode !== 'training' || !['playing', 'paused'].includes(this.state)) return; this.#lesson?.detach(); this.#lesson = null; this.setState('results'); this.emit('results', this.lastResults = { request: this.request, meta: this.meta, chart: this.chart, results: [], training }); });
  }

  // ---------- difficulty in the middle of a song
  /** Who can change to what right now: [{player, part, name, difficulty, options}], one per person playing. Empty where the difficulty is not theirs to change. */
  levels() {
    const rq = this.request; if (!rq || !['playing', 'paused'].includes(this.state) || this.#ended || rq.raid || ['training', 'tutorial', 'demo'].includes(rq.mode)) return []; const seats = this.battle?.seats;
    return this.sessions.flatMap((s, i) => { if (this.#robot(i) || !s.setDifficulty || s.over || s.done) return []; const tr = s.chart.tracks[s.track], options = DIFFICULTIES.filter(d => rq.mode === 'live' || s.singer || tr[d]?.length); return options.length > 1 ? [{ player: i, part: s.singer ? 'vocals' : seats?.[i]?.part || s.track, name: seats?.[i]?.name || '', difficulty: s.difficulty, countsAs: s.countsAs, options }] : []; });
  }
  /** The song carries on from the same spot, with the score as it is. A rival without a difficulty of its own comes along. @returns the difficulty that player is on now */
  setDifficulty(d, i = 0) {
    const rq = this.request, s = this.sessions[i]; if (!this.levels().some(x => x.player === i && x.options.includes(d))) return s?.difficulty; if (rq.mode === 'live') this.live?.setDifficulty(d);
    const now = this.battle?.setDifficulty ? this.battle.setDifficulty(i, d) : s.setDifficulty(d);
    if (rq.rival && !rq.rival.difficulty) this.rival?.s.setDifficulty(now); if (rq.players?.[i]) rq.players = rq.players.map((p, k) => k === i ? { ...p, difficulty: now } : p);
    if (rq.goal?.crew && rq.goal.each[i]) { const old = rq.goal.each[i], want = this.#crewGoal({ ...rq.goal, each: rq.goal.each.map((g, k) => k === i ? { ...g, difficulty: now } : g) }, rq, i); if (old.curve && want.each[i].curve) want.each[i] = { ...want.each[i], ...this.#m.game.blendGoal(old, want.each[i], Math.max(0, this.clock.songTime || 0)), percent: old.percent }; rq.goal = want; }
    if (i === 0 && rq.goal?.curve) rq.goal = this.#m.game.blendGoal(rq.goal, this.#riffGoal(rq, now), Math.max(0, this.clock.songTime || 0));
    if (i === 0) { rq.difficulty = now; if (rq.mode === 'quickplay' || rq.mode === 'live') settings.set('lastDifficulty', now); } return now;
  }

  // ---------- transport
  #resumed = -1e9;
  pause() { if (this.state !== 'playing') return; this.clock.pause?.(); this.setState('paused'); }
  resume() { if (this.state !== 'paused') return; this.#resumed = performance.now(); this.clock.resume?.({ leadIn: 1.5 }); this.setState('playing'); }
  restart() { const r = this.request; if (r?.mode === 'training') return this.train(r.training); if (r?.mode === 'live') { for (const off of this.#liveOff.splice(0)) off?.(); return this.playLive({ ...r, again: true }); } this.audio.stop(); this.state = 'menu'; return this.play(r); } // live: the share stays open
  quit() { this.#warp = null; if (this.request?.mode === 'training') { this.trainer?.stop({ quiet: true }); this.#lesson?.detach(); this.#lesson = null; } this.audio.stop(); this.audio.setRate?.(1); this.#stopLive(); this.#endSessions(); for (let i = 0; i < NECKS; i++) { this.#highway?.detach?.(i); this.#drumway?.detach(i); } this.show.setChart(null); this.chart = null; this.clock = this.audio; this.setState('menu'); }
  #stopLive() { for (const off of this.#liveOff.splice(0)) off?.(); if (this.request?.mode === 'live') this.live?.stop(); }
  #fail() { if (this.#ended || this.state !== 'playing') return; this.#ended = true; this.audio.sfx('fail'); this.audio.crowd?.({ boo: 1 }); this.clock.setRate?.(.4, { glide: 1.6 }); setTimeout(() => { if (this.state !== 'playing') return; this.audio.stop(); this.audio.setRate?.(1); this.#results(true); }, 1900); }
  #finish() { if (this.#ended || this.state !== 'playing') return; this.#ended = true; this.audio.crowd?.({ cheer: 1 }); this.#frameEvents.push({ type: 'win' }); setTimeout(() => { if (this.state === 'playing') { this.audio.stop(); this.#stopLive(); this.#results(false); } }, 2600); }
  #results(failed) {
    const results = this.sessions.map(s => s.finish()), rq = this.request, winner = this.battle?.finish?.() ?? null; if (this.cheers) rq.cheers = this.cheers.value; let rewards = null, news = null;
    const mixed = results[0]?.difficulties?.length > 1, booked = mixed ? { ...rq, difficulty: results[0].difficulty, players: rq.players?.map((p, i) => ({ ...p, difficulty: results[i]?.difficulty || p.difficulty })) } : rq; // changed half way: it counts as the easiest one played
    try { if (!['demo', 'tutorial'].includes(rq.mode)) rewards = this.profile?.recordResult?.({ request: booked, meta: this.meta, chart: this.chart, results, failed, winner }); news = rewards?.news ?? null; if (mixed) for (const x of rewards?.next || []) if (x.action?.request === booked) x.action.request = rq; } catch (e) { console.error('profile', e); }
    this.trainer?.save?.(); this.lastResults = { request: rq, meta: this.meta, chart: this.chart, results, failed, winner, rewards, news }; this.setState('results'); this.emit('results', this.lastResults);
  }
  /** Practice: jump to a loop, or change speed, without leaving the song. */
  setPractice({ start, end, rate }) { const p = this.request?.practice; if (!p) return; Object.assign(p, { start: start ?? p.start, end: end ?? p.end, rate: rate ?? p.rate }); this.audio.loop?.(p.start, p.end); this.#speed(p.rate); if (start != null) this.#seek(p.start); }
  #speed(r) { for (const s of this.sessions) s.setRate?.(r); this.audio.setRate(this.sessions[0]?.rate ?? r); }
  #seek(t) { this.audio.seek(t); this.#rewind(t); }
  #rewind(t) { this.show.seek(t); for (const s of this.sessions) s.seek?.(t); }
  /** One pass of the loop is over. The audio engine jumps back by itself, without a gap; anything that cannot is sent back. */
  #lap(jumped) { const pr = this.request.practice, r = this.sessions[0].finish(); this.emit('practice', { pass: r }); const next = this.practice?.nextRate?.(pr, r); if (next && next !== pr.rate) { pr.rate = next; this.#speed(next); } if (jumped) this.#rewind(pr.start); else this.#seek(pr.start); }

  // ---------- per frame
  /** Chart time at which an action at performance.now()==ms should be judged. */
  judgeTime(ms) { return this.clock.songTimeAt(ms) - settings.v.audioOffsetMs / 1000; }
  /** What the camera saw is judged by the soundcheck's own measurement, which already contains the sound's delay. */
  #when(ev) { return ev.source === 'camera' ? this.clock.songTimeAt(ev.time) - (this.#late?.ms ?? (settings.v.drumOffsetMs || 0)) / 1000 : this.judgeTime(ev.time); }
  /** The song itself corrects the camera's delay while somebody drums (src/game/drums/late.js); at the end the setting keeps what was learned. */
  #learnLate(ev, s) { if (ev.source !== 'camera' || (ev.type === 'hit' ? ev.early : ev.type !== 'settle') || !s?.drums || !this.#m.game.Late) return; this.#late ??= new this.#m.game.Late(settings.v.drumOffsetMs || 0); if (this.#late.hit(this.clock.songTimeAt(ev.time), ev.lane, s.notes, s.rate || 1)) this.#drumSeat(s); if (ev.at && s.judge.meant && settings.v.drumAim !== 'strict') { const l = s.judge.meant(this.#when(ev)); if (l >= 0) this.drums?.strike?.learn?.(l, ev.at); } }
  #keepLate() { const l = this.#late; this.#late = null; if (l?.moved && l.hits >= 40) settings.set('drumOffsetMs', Math.round(Math.max(-50, Math.min(500, l.ms)))); }
  #whose(ev) { return this.battle?.seats ? this.battle.whose(ev) : this.sessions[ev.player] ? ev.player : 0; }
  /** The song tells the camera when a hit is due: there a small stroke will do, and the drum sounds while the stick still falls (src/drums/strike). Strict aim plays without that help. */
  #drumEar() {
    const e = { type: 'hit', source: 'camera', player: 0, time: 0 }; this.drums?.strike?.expect?.((ms, kick, taken) => { if (this.state !== 'playing' || this.#ended || settings.v.drumAim === 'strict') return null; e.player = this.drums.player; e.time = ms; const s = this.sessions[this.#whose(e)]; return s?.drums && s.judge.due ? s.judge.due(this.#when(e), kick, taken) : 0; });
  }
  #onInput(ev) {
    if (this.state === 'playing' && !this.#ended) {
      if (ev.type === 'pause') return performance.now() - this.#resumed < 250 ? undefined : void setTimeout(() => this.pause()); // after this key press is over, or the pause menu it opens takes the same Escape as "back"; and an Escape that has just closed that menu does not open it again
      if (this.cheers && ev.type === 'strum') { const t = this.judgeTime(ev.time), p = this.cheers.who(ev.device, this.room, t); if (p) { if (this.cheers.press(p.id, t)) this.emit('cheer', p); return void this.emit('input', ev); } } // whoever stands beside the stage: not a strum of the song
      const band = this.battle?.seats ? this.battle : null, who = this.#whose(ev), s = band || this.sessions[ev.player] || this.sessions.length === 1 ? this.sessions[who] : null;
      if (s && ev.type !== 'nav' && !this.#robot(who)) { const own = this.sessions[who]; this.#learnLate(ev, own); (band || s).input(ev, this.#when(ev)); if (ev.type === 'hit' && own?.drums && own.judge.heard >= 0) this.kit?.hit(own.judge.heard, ev.velocity, ev.time - (ev.source === 'camera' ? this.#late?.ms ?? (settings.v.drumOffsetMs || 0) : 0)); if (ev.type === 'whammy') this.clock.whammy?.(settings.v.whammyBend && s.state.sustaining ? ev.value : 0); if (ev.type === 'strum') this.#frameEvents.push({ type: 'strum', dir: ev.dir, player: who }); }
    }
    this.emit('input', ev);
  }
  #frame(now) {
    requestAnimationFrame(t => this.#frame(t)); const dt = Math.min(.1, (now - this.#last) / 1000 || 0); this.#last = now;
    try { this.tick(dt, now); } catch (e) { if (!this.#reported.has(e.message)) { this.#reported.add(e.message); console.error(e); this.toast('Something broke: ' + e.message, 'error'); } }
  }
  #reported = new Set();
  /** What moves on stage; the engine runs these as slices between refreshes (see engine.advance). */
  #stage = [{ name: 'venue', run: (show) => { this.materials.update?.(show); this.#venue.update(show); this.#atmos?.update(show); } }, { name: 'band', run: (show) => this.#band?.update(show) }, { name: 'crowd', run: (show) => this.#crowd?.update(show) }];
  /** @param now timestamp of the display refresh; notes are placed for that moment, not for when this code gets its turn, or they would jitter */
  tick(dt, now) {
    const now0 = performance.now(), playing = this.state === 'playing', t = this.chart && (playing || this.state === 'paused') ? this.clock.songTime : 0;
    if (playing) {
      if (!this.#ended) {
        this.rival?.update(t); const jt = t - settings.v.audioOffsetMs / 1000; if (!this.battle?.seats) for (const s of this.sessions) s.update(jt); this.battle?.update?.(jt);
        if (this.#warp && t >= this.#warp.until) { this.clock.setRate(this.#warp.base, { glide: .35 }); this.#warp = null; }
        const pr = this.request.practice, training = this.request.mode === 'training'; if (training) this.trainer.tick(); if (pr && t >= pr.end) this.#lap(false);
        else if (!pr && !training && this.request.mode !== 'live' && t > this.chart.duration + .4) this.#finish();
      }
    }
    const ev = this.#frameEvents; this.#frameEvents = [];
    this.show.update({ dt, songTime: t, playing, bands: this.clock.bands, session: this.sessions[0], events: ev }); this.show.sessions = this.sessions; this.show.draw = t + settings.v.videoOffsetMs / 1000 - (playing && now ? Math.max(0, Math.min(.02, (performance.now() - now) / 1000)) * (this.clock.rate ?? 1) : 0);
    if (playing && this.audio.crowd && this.show.onBeat) this.audio.crowd({ mood: this.show.crowd });
    const e = this.engine, C = this.#closet; if (e && C?.on) { if (e.resizing && this.#stageReady) e.advance(this.show, this.#stage); C.frame(this.show, dt); e.present(this.show, { from: now0, stamp: now }); } // the stage rests meanwhile
    else if (e && this.#stageReady) {
      const fresh = e.advance(this.show, this.#stage); this.#highway?.update(this.show, this.show.draw, this.input); this.#drumway?.update(this.show, this.show.draw, this.input); if (this.#lane) this.#lane.update(this.show, this.show.draw);
      if (fresh) this.audio.updateListener?.(e.camera); e.present(this.show, { stamp: now });
    }
    this.emit('frame', this.show); if (e && now) { e.pacer?.rest(performance.now() - now0 - (e.stats.sliceMs || 0)); this.#measure(now, performance.now() - now0); }
  }
  #perf = { from: 0, last: 0, n: 0, late: 0, worst: 0, ms: [], stage: 0 };
  /** Keeps the last few minutes of frame statistics in this browser ('rb.perf'), so a report of "it stutters" can be looked up instead of guessed at. */
  #measure(now, ms) {
    const p = this.#perf, e = this.engine; if (this.state !== 'playing') { p.from = 0; return; } if (!p.from) { Object.assign(p, { from: now, last: now, n: 0, late: 0, worst: 0, ms: [], stage: e.frame }); return; }
    const gap = now - p.last; p.last = now; p.n++; p.ms.push(ms); if (gap > 1500 / e.hz) p.late++; if (gap > p.worst) p.worst = gap; if (now - p.from < 8000) return;
    p.ms.sort((a, b) => a - b); const sec = (now - p.from) / 1000, r = (x) => +(+x || 0).toFixed(2), S = e.stats, row = { at: new Date().toISOString().slice(11, 19), hz: e.hz, fps: r(p.n / sec), stageFps: r((e.frame - p.stage) / sec), latePct: r(p.late / p.n * 100), worstMs: r(p.worst), jsMs: [r(p.ms[p.n >> 1]), r(p.ms[p.n * .95 | 0]), r(p.ms.at(-1))], gpuMs: r(S.gpuMs), stageGpuMs: r(S.stageGpuMs), scale: r(S.scale), tier: e.tier, size: [e.W, e.H], venue: this.venue?.id, mode: this.request?.mode, pace: e.pacer?.report() }; p.from = 0;
    try { const a = JSON.parse(localStorage.getItem('rb.perf') || '[]'); a.push(row); localStorage.setItem('rb.perf', JSON.stringify(a.slice(-24))); } catch { }
  }

  // ---------- menu services
  /** Plays a song in the menus; null stops it. `best`: only its best seconds, over and over, or those of several songs in turn (id is a list). 'tasting' (id or null) says which one is heard. */
  async previewSong(id, { best = false, difficulty } = {}) {
    const old = this.#preview; if (old?.stop) { this.#preview = null; old.stop(); this.emit('tasting', null); } else if (old) { this.#preview = null; const a = old.el; const f = setInterval(() => { a.volume = Math.max(0, a.volume - .12); if (a.volume <= 0) { clearInterval(f); a.pause(); URL.revokeObjectURL(old.url); } }, 25); }
    if (!id || this.audioLocked) { if (this.state === 'menu') this.audio.menuMusic?.(true); return; }
    if (best) {
      const p = this.#preview = new Taste({ library: this.library, ids: [].concat(id), difficulty, pick: this.#m.game.pickClip, volume: () => settings.v.volMaster * settings.v.volMenu * 1.2, on: (x) => { if (this.#preview !== p) return; this.audio.menuMusic?.(false); this.emit('tasting', x); } });
      if (!await p.run() && this.#preview === p) { this.#preview = null; p.stop(); this.emit('tasting', null); if (this.state === 'menu') this.audio.menuMusic?.(true); } return;
    }
    const p = this.#preview = { id, el: new Audio(), url: '' }; let buf; try { buf = await this.library.getAudio(id); } catch { return; } if (this.#preview !== p) return;
    p.url = URL.createObjectURL(new Blob([buf])); p.el.src = p.url; p.el.volume = 0; p.el.onloadedmetadata = () => { if (p.el.duration > 40) p.el.currentTime = p.el.duration * .32; };
    try { await p.el.play(); } catch { return; } if (this.#preview !== p) { p.el.pause(); return; } this.audio.menuMusic?.(false); const vol = settings.v.volMaster * settings.v.volMenu * 1.2; const f = setInterval(() => { if (this.#preview !== p || p.el.volume >= vol - .04) return clearInterval(f); p.el.volume = Math.min(1, p.el.volume + .04); }, 30);
  }
  /** Analyse the library quietly while the player is in the menus, one song at a time. */
  analyzeInBackground(on = true) { this.#bg.on = on; if (!on) this.lyrics?.stop(); this.#bgKick(); }
  async #bgKick() {
    const b = this.#bg; if (!b.on || b.busy) return; b.busy = true;
    try { if (this.ingest) await smooth(() => b.on && this.state === 'menu'); while (b.on && this.state === 'menu') { if (await this.ingest?.next([], { played: true })) continue; if (settings.v.lyrics && this.lyrics?.asked && await this.lyrics.next()) continue; const s = this.#nextToRead(); if (!s) { if (this.state === 'menu' && await this.ingest?.next(this.#wishes())) continue; if (settings.v.lyrics && this.state === 'menu' && await this.lyrics?.next()) continue; break; } try { if (!await this.analyse(s.id, () => this.state === 'menu')) break; this.emit('analysis', { songId: s.id, left: this.library.songs.filter(x => !x.analyzed).length }); } catch (e) { b.failed.add(s.id); console.warn('analyse', s.title, e.message); } await new Promise(r => setTimeout(r, 250)); } } finally { b.busy = false; }
  }
  #wishes() { const want = []; for (const m of [this.heist, this.career]) try { want.push(...(m?.wishlist?.() || [])); } catch { } return want; }
  /** Takes a song apart now, for somebody who waits for it. Progress goes out as 'separation' {songId, progress, phase, done?}, and before that, for a song without a chart, as 'reading' {songId, progress}. */
  async separateNow(id) { if (!this.ingest) throw new Error('Taking songs apart is not part of this build.'); if (!await this.library.getChart(id)) await this.analyse(id, undefined, p => this.emit('reading', { songId: id, progress: p.progress ?? p })); return this.ingest.run(id, { pace: 'full' }); }
  /** What this song's guitar follows: 'auto' | 'guitar' | 'keys' | 'bass' | 'classic', null for the house rule. */
  setGuitarSource(id, source) { return this.ingest ? this.ingest.follow(id, source) : this.library.updateMeta(id, { guitarSource: source || undefined }); }
  separating = null;
  /** The songs a mode is about to offer come first, then the library in order. */
  #nextToRead() {
    const open = (x) => x && !x.analyzed && x.available !== false && !x.dupeOf && !this.#bg.failed.has(x.id) && (!x.duration || x.duration < 720), songs = this.library.songs, want = this.#wishes();
    for (const id of want) { const x = songs.find(s => s.id === (id?.id ?? id)); if (open(x)) return x; } return songs.find(open);
  }
  /** Writes the chart of a song that is not being played. go() === false after decoding stops it. @returns chart, or null when stopped */
  async analyse(id, go = () => true, onProgress) {
    const buf = await this.library.getAudio(id), a = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(buf); if (!go()) return null;
    const chart = await this.#m.analyzeSong({ channels: [a.getChannelData(0), ...(a.numberOfChannels > 1 ? [a.getChannelData(1)] : [])], sampleRate: a.sampleRate, songId: id }, { onProgress }); await this.#storeChart(chart); return chart;
  }
  async #keepAwake() { try { this.#wake = await navigator.wakeLock?.request('screen'); } catch { } }
  get difficulties() { return DIFFICULTIES; }
}
