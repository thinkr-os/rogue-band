# ROGUE BAND — build contract

**The game is called ROGUE BAND**. Import `NAME` from `src/core/brand.js` for anything the player sees: title, logo, exports, credits. **The story is a band coming up, not villains or robberies**: `docs/THEME.md` has the words the player reads and the old ones the code still uses.
Internal ids (`gv.settings`, the `guitar-villain` database, save file names) stay as they are so saves keep working.

A rhythm game that runs in the browser and plays any song. You are the band nobody booked: the opponents are squeaky-clean Headliners, star power is
the **Rogue meter** (`villainy` in code), the career is The Come Up. It is played with a plastic guitar (the newest one it was built with is a wireless Stage Tour guitar on its USB dongle),
a keyboard, a microphone, or air drums in front of a camera.

## Hard constraints
1. **Runs by double-clicking `index.html` (file://), offline, on any machine.** `tools/build.mjs` bundles everything into one
   HTML file. So: no fetch of local files, no CDN, no external images/fonts/models/samples. Textures, meshes, SFX and the demo songs are
   **generated in code**. Fonts are OFL woff2 files imported (esbuild inlines them as data URLs). Workers: `import make from './x.worker.js?worker'` → `make()`.
   AudioWorklets: `import src from './x.worklet.js?worklet'` + `addWorklet(ctx, src)`. CSS: `import css from './x.css'` gives a string.
2. **Any song.** A real library may be mostly hip-hop, trap, rap and gym mixes, not guitar rock.
   Auto-charting has to feel great on beats, basslines, hooks and vocal rhythm. Most tracks are 1–8 min; mixes of 80 min must not crash the tab.
3. **Rhythm first.** Input is judged on event timestamps, never on frames. Nothing visual may ever stall the main thread during a song (no shader compiles,
   no GC storms, no sync layout). Everything is created and compiled during loading.
4. **Smooth at 3440×1440 @174 Hz on an RTX 4070 Ti** (21:9 is the primary display; 16:9 must also look right), degrading by quality tier to integrated GPUs and to the WebGL2 fallback.
5. Original names, art and music. No Guitar Hero / Stage Tour logos, characters, sounds or songs.

## Stack
three r188 **WebGPURenderer + TSL** only (`import * as THREE from 'three/webgpu'`, `from 'three/tsl'`, addons from `three/addons/...`). Plain JS ES modules, JSDoc types, no framework, no TypeScript.
**Your memory of three is older than r188. Read `node_modules/three/src` and `node_modules/three/examples/jsm` before using an API.** Known renames: `packNormalToRGB/unpackRGBToNormal`
(was directionToColor/colorToDirection), `RenderPipeline` (was PostProcessing), `GPUTimer` (was trackTimestamp). MRT must stay ≤ 32 bytes/pixel in total: use UnsignedByte/RG formats for normals, albedo, roughness.
Verified working from file:// in headless Chrome 159 on this GPU: WebGPU, WebGL2 fallback, SSGI, VXGI, SSR, TRAA, bloom, blob workers, AudioWorklet, IndexedDB, WebHID, Gamepad, showDirectoryPicker, getDisplayMedia.
**file:// reality check** (Chrome 159, no flags, `self.origin === 'null'`): AudioWorklet modules must be `data:` URLs (`addWorklet` in core/blob.js does this; Blob URLs fail). OPFS (`navigator.storage.getDirectory`) is NOT available.
Working without flags: IndexedDB read/write, localStorage, Blob workers, `<audio>` from a Blob URL through WebAudio, data-URL fonts, WebGPU, WebHID, Gamepad, showDirectoryPicker, getDisplayMedia present. Never add Chrome flags to a test that a double-click would not have, without saying so.
Measured at 3440×1440: scene + 7 shadow lights 3 ms; + VXGI + SSR + TRAA + bloom 9 ms.

## Tools
- `node tools/build.mjs` → `index.html`. Your own page: `node tools/build.mjs --entry=test/<you>.js --out=test/out/<you>.html` (add `--dev` for readable stacks).
- `node tools/shot.mjs "test/out/<you>.html?x=1" --size=1720x720 --wait=2500 --out=<png> --eval="js"` runs real-GPU headless Chrome, prints console errors and the eval result.
  It queues behind a machine-wide limit of 4 browsers. `--exclusive` takes the whole machine for a trustworthy timing run; keep those short. `import { launch, fileUrl } from './tools/shot.mjs'` for scripted Playwright runs.
- `test/lib/harness.js` gives visual modules a lit test stage with GI, SSR, TRAA, bloom, a fake ShowState and URL camera control.
- Pure logic: `node --test test/<name>.test.mjs`. Keep each command under a minute; run independent ones in parallel.
- Look at your own screenshots with Read.

## Ownership
Edit only the directories you own (plus `test/<yourname>*`). If you need something from a neighbour, code against this contract, put a note in your final report, and stub it in your test page.
`src/core/*`, `tools/*`, `src/main.js`, `src/app.js` belong to the integrator. `src/core/types.js` defines Chart, Note, SongMeta and InputEvent. `src/core/show.js` defines ShowState.
`src/core/settings.js` lists every setting (reading an undeclared key is fine if you report it).

| dir | public exports |
|---|---|
| `src/analysis/` | `analyzeSong({channels:Float32Array[], sampleRate, songId}, {onProgress}) → Promise<Chart>` (index.js, runs in a worker). Core algorithm importable in Node from `core-analysis.js`. `chartFromFeatures`, and `StreamingCharter` for live use |
| `src/live/` | `createLive({audio, input}) → { start({difficulty}), stop(), chart (growing), on('notes'|'state'|'error') }` |
| `src/audio/` | `createAudio() → AudioEngine` (below) |
| `src/library/` | `createLibrary() → Library` (below), `.chart`/`.mid` import, `.chart` export, tag parsing, demo songs |
| `src/input/` | `createInput() → InputManager` (below), mapping + calibration logic |
| `src/game/` | `GameSession`, `POWERS`, `MODIFIERS`, `Rival` (AI player), `Battle` (below). Pure logic, no DOM, runs in Node |
| `src/modes/` | `createProfile()`, `Career`, `Heist`, `Practice`, `SHOP`, challenges, high scores. Pure logic + persistence |
| `src/render/engine/` | `createEngine({parent}) → Engine` (below) |
| `src/render/materials/` | `createMaterials({renderer, tier}) → { get(name, opts), decals, ready() }` procedural PBR library |
| `src/render/highway/` | `createHighway({engine, playerCount}) → Highway` (below) |
| `src/render/venues/` | `VENUES`, `createVenue(id, {engine, materials, atmosphere, tier}) → Venue` (below), light show, camera director. Five sets: `foundry`, `cathedral`, `coast`, `cabin` (The Cabin) and `lookout` (George's Lookout); the last two share their Newfoundland bay, `props/bayland.js`, and their dock, boat, fire pit, bench and town, `props/shoreside.js`, and the trees and plants of `props/trees.js`. A set under open sky also goes in `OUTDOORS`, `src/render/atmosphere/index.js` |
| `src/render/atmosphere/` | `createAtmosphere({engine, tier}) → Atmosphere` sky, sun/moon, clouds, fog, weather, wind, foliage, water |
| `src/render/characters/` | `createBand({engine, materials, anchors, look}) → {group, update(show), dispose()}`, `createCrowd({engine, materials, areas, tier}) → same`, `GUITARS`, `VILLAINS`, `buildGuitar(id)` |
| `src/ui/` | `createUI({app, root}) → UI` all menus, HUD, wizards, results. DOM overlay |

## Interfaces

### AudioEngine
`await init()` (call from a user gesture; `new AudioContext({sampleRate:48000, latencyHint:'interactive'})`: some outputs run at 96 kHz, never decode at that rate) · `load(ArrayBuffer, {onProgress}) → {duration, kind:'buffer'|'stream', analysis:{channels:Float32Array[], sampleRate}}` makes the song ready to play AND returns PCM for `analyzeSong`; songs over ~12 min must stream (compressed data stays compressed, analysis PCM is decoded in pieces to low-rate mono) so an 80-minute mix cannot exhaust the tab's memory · `play({at=0, leadIn=3, rate=1})` songTime starts at `at-leadIn` ·
`pause() resume() stop() seek(t) setRate(r, {glide})` (rate keeps pitch) · `songTime` (chart time of the sound **leaving the speakers now**, smooth and monotonic, output latency compensated, valid during lead-in) · `songTimeAt(perfNowMs)` (same, for an input timestamp) ·
`bands` {bass,mid,high,rms} 0..1 · `setGuitarMuted(bool)` (on a miss, duck the lead band/centre so the part drops out, restore on hit) · `whammy(0..1)` pitch-bend/wah on the lead band · `starFx(bool)` · `sfx(name,{gain,pan,pos})` · `crowd({mood:0..1, cheer, boo, clap})` · `setAcoustics({size, wet, damping, outdoor, ambience})` · `updateListener(camera)` · `menuMusic(on)` · `on('ended')` ·
`captureTab() → {stream…}` helpers for live mode live in `src/live`.

### Library
`songs: SongMeta[]` · `addFiles(FileList|File[])` · `pickFolder()` / `restore()` (persisted directory handle, re-permission flow) · `getAudio(id) → ArrayBuffer` · `getChart(id) → Chart|null` / `putChart(chart)` · `updateMeta(id, patch)` · `on('change'|'progress')` · `importChartFolder` (.chart / notes.mid + audio) · `exportChart(id) → Blob`. Scales to thousands of songs: list first, tags lazily, never read the whole disk.

### InputManager
`start()` · `on('input', (InputEvent)=>{})` · `held[player]` fret mask · `whammy[player]`, `tilt[player]` · `devices` [{key,name,transport:'gamepad'|'hid'|'keyboard',player,mapped}] · `beginMapping(deviceKey) → MappingWizard` (step machine: green, red, yellow, blue, orange, strum up, strum down, whammy, tilt, star button, power button, pause; every step skippable; shows raw live values) · `requestHid()` · `rawState(deviceKey)`.
Nobody has published this guitar's PC button map, so it must work for a completely unknown device: buttons, analog axes with any rest value, hat-switch axes, d-pad strum. Known profiles are guesses to prefill, never required.

### GameSession (pure, deterministic given seed + inputs)
`new GameSession({chart, track='guitar', difficulty, modifiers:[], loadout:[], seed, player, assist:{noFail,autoStrum}})` ·
`update(songTime)` advances misses, sustains, timers · `input(InputEvent, songTime)` · `on(type, fn)` / `drainEvents()` · `finish() → Results` · `notes[]` runtime notes `{t,dur,lanes,kind,state:NS,holdEnd,heldTo,phrase:index|-1,loot:powerId|null,acc}` ·
`state {score, streak, bestStreak, mult, starMeter 0..1, starActive, starReady, rock 0..1, stars 0..5+, starProgress, hits, misses, perfects, powers:[{id}|null ×3], active:[{id,remaining,total}], failed, percent, multCap, mods}` ·
Event types: `hit{note,acc:'perfect'|'great'|'good',lanes,offsetMs}` `miss{note}` `overstrum` `sustainStart` `sustainEnd{complete}` `rollTick` `streak{n}` `mult{mult}` `phrase{index,ok}` `starReady` `starOn` `starOff` `loot{power}` `powerOn{power}` `powerOff` `sabotage{…}` `incoming{id,eta}` `guardUp` `guardReady{n}` `sabotageBlocked{id,by,parry}` `rock{zone}` `fail` `fc`.
Time-bending powers ask for it with `event timeWarp{rate,dur}`; the app drives AudioEngine.setRate.

### Engine
`renderer, tier, scene (venue world, metres, +Y up), camera` · `overlay {scene, camera}` highway layer: drawn after the venue's post chain, with its own MSAA, bloom and tone map, so notes never ghost, blur or fog · `setVenue(venue)` ·
`render(show)` · `post` live uniforms `{exposure, bloom, dofFocus, dofAperture, fog, godray, saturation, tint, vignette, aberration, grain, flash}` · `setTier(t)` · `resize()` · `compile() → Promise` warms every pipeline · `stats {fps, gpuMs, cpuMs, scale}` · `on('tier')` · dynamic resolution holds the target frame time · `registerGI(boundsBox)`.
Tiers: **ultra** VXGI + SSGI detail, SSR, TAAU ≥ 0.75, volumetrics, clouds, PCSS, DoF · **high** SSGI/GTAO, SSR half-res, TAAU 0.6 · **medium** probe grid + GTAO · **low / WebGL2** baked probes + hemisphere, no SSR, FXAA.

### Highway
World-space strip on `engine.overlay`. `attach(player, session, {x offset, look})` · `update(show, songTimeForDraw, inputState)` · `z = (note.t - songTime) * speed`. Reads `session.notes` and `session.state`, listens to session events for hit flames, breaks and drops. ·`setLook({board, gems, flames})`.

### Venue
`{id, name, group, anchors:{lead,bass,drums,singer: {position,rotationY}}, crowdAreas:[{min,max,rows,facing}], shots:[{id, kind, position/target curves, fov, focus, weight, sections}], acoustics, giBounds, lights, update(show), dispose()}`. The stage front edge is z = 0, the crowd is at +z, the stage height is 1.2, and the band faces +z.

### ShowState
See `src/core/show.js`. Every visual module animates from `update(show)`: beat phase, bands, energy, section kind, build, drop, star, rock, events.

### App (facade the UI talks to, `src/app.js`, integrator)
`settings, library, input, audio, engine, profile, career, heist, live, show` · `play({songId, difficulty, mode, modifiers, loadout, players, rival, practice, venue})` · `playLive({difficulty})` · `pause() resume() restart() quit()` · `state: 'boot'|'menu'|'loading'|'playing'|'paused'|'results'` · `sessions[]` ·
events `state`, `loading{phase, progress}`, `results{results}`, `toast{text}` · `previewSong(id)` · `setVenue(id)`.

## Signature mechanics (design intent)
- **The Rogue meter** (star power, `villainy` in code; using it is "going Rogue"): earned from phrases and whammying their sustains, deployed by tilt or the CTRL/Stage Power button, doubles the multiplier (4x→8x).
- **Loot**: some short runs of notes carry a power. Hit the whole run to bank it (3 slots). Fire with the power button or a **whammy slam** outside a sustain. Solo set: Half Time (song slows), Chain Lightning (hits arc to the next notes), Bloodsucker (hits refill the rock meter), Shadow Clone (a double plays for you), Iron Streak (absorbs misses), Magnet (taps, wide window), Overload (detonates everything on screen), Double or Nothing (gamble). Battle set sabotages the rival: Lane Swap, Blackout, Broken String (its notes move to the frets beside it), Pile On (chords grow by a finger or two), Whammy Bomb, Amp Fire, Difficulty Up, Pickpocket, Earthquake.
- **Guard**: in a fight everybody holds up to two charges (`state.guard`, numbers in `GUARD` in session.js), earned by clean hits. While an attack is announced or in the air, the power button, a whammy slam, crossed arms or a shout raises the shield instead of firing a power. It stops that attack; raised in the last .45 s it sends it back.
- **Drops**: analysis finds the build and the drop. The build tightens the screws, the drop slams the highway and pays out a Fever window.
- **Shred Rolls**: hi-hat/snare rolls become ROLL notes: hold the fret and strum as fast as you can.
- **Contracts**: opt-in handicaps (Blackout, Mirror, No Net, Overclock, Vampire Hours…) for score multipliers and cash.
- **Rogue Tour** (`heist`): a roguelite run through your own library: branching map, pick a perk between songs, rising Hype, a Headliner at the end.
- **The Come Up** (career, `takeover`): venues fall one by one, songs are drawn from your library by measured difficulty, encores, Headliner battles, cash, shop, fame.

## Look
Gig-poster noir: ink black, bone, arterial red, brass, with toxic venom green kept for the Rogue meter only. Menus feel like torn posters, stencils, tape and Sharpie, not sci-fi glass. Venue rendering is photoreal; the highway is crisp, physical and readable.

## Quality bar
Finish things: no TODOs, no placeholder art, no dead buttons. Verify by running it: tests for logic, screenshots you actually looked at for visuals, numbers for performance. In your report, state what you verified and how, what is not done, and what you need from neighbours.
