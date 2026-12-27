# The band: real parts, singing, everybody together — build contract

Two wishes started this: the guitar should be charted from the real guitar in a song and not from the whole mix, and singing should be a full part beside guitar and drums, also in multiplayer.

Read `docs/ARCHITECTURE.md` first (hard constraints: file://, offline, nothing may stall a frame), then `docs/DRUMS.md` for the drum shapes. This document wins where they differ.

## What changes
1. **Songs are taken apart when they come in**: guitar, bass, drums, vocals, keys, other. Each part of the game is charted from its own sound.
2. **Your part is audible as yours**: miss, and only your instrument drops out. Whammy bends only the guitar.
3. **Singing**: a real microphone part with a pitch lane, words, harmonies and scoring, and a fair way to score rap.
4. **A band of up to four** on one PC: guitar, bass or second guitar, drums, vocals, each with their own difficulty.

## Never break what is good
The player likes how it feels today. The current mix-based charter stays as the fallback (no separator pack, failed separation, live mode) and as a choice (`guitarSource: 'auto' | 'classic'`). Density per difficulty, playability rules, phrases, sections, cues and tempo stay as they are; **which sounds the notes follow** is what changes. Medium must feel as good as now. Hard and Expert must hold up note for note against the real part.

## Many libraries are mostly rap, trap and gym mixes
Many songs have no guitar. The guitar track then follows, per section, the most lead-like part that is really there: guitar → keys/other riff or hook → bass/808. It must not chase the drums or the voice while an instrument plays, and it never sits idle for long stretches of a song where something playable sounds. It switches source at section or phrase borders only, never inside a riff.
Rap has no melody to score: spoken phrases are judged on **words landing in time**, never on pitch.

## Packs: big models on file://
A page on file:// cannot fetch files, but `<script src="packs/…js">` works. Models live next to `index.html` in `packs/` as classic scripts that hand over base64 or binary-string chunks (`ROGUE_PACK('name', index, count, data)`), each file ≤ 48 MB, loaded on demand by `src/stems/packs.js` (`loadPack(name, {onProgress}) → ArrayBuffer`, `hasPack(name)`), decoded off the main thread, freed after use. `index.html` alone must still work: without packs it falls back and says so once, politely.
**Better Notes** (`src/stems/get/`, screen `better`): the game is free for everybody and `packs/` is never given away with it, because not every model may be passed on. A player without the folder presses a button, and their own browser fetches the originals from the authors' pages, checks length and SHA-256, lays them out with `convert.js` (the same code `tools/packs` uses) and keeps them in IndexedDB `rogue-packs`. `loadPack` and `hasPack` read both places. A broken download goes on where it stopped; during a song it waits. When the page of the guitar net closes, Demucs alone does the work (`ALONE` in `src/stems/recipe.js`). Nothing else in the game goes online. Tests: `test/extras.test.mjs`, `test/extras-live.mjs` (real download), `test/extras-pages.mjs`.
`packs/` is git-ignored; `tools/packs/*` rebuilds it from the public originals. Record the licence of every model in `packs/LICENSES.md`. Prefer permissive licences.
Inference runs in a worker, WebGPU first, WASM (single thread, no SharedArrayBuffer) as fallback. **Never during a song.** In the menus it works through the library quietly and stops within 100 ms when a song starts.

## Shapes
**Stems** `{ songId, sampleRate, duration, parts: { guitar, bass, drums, vocals, keys, other } }`, each part `{ channels: Float32Array[], level: number, present: 0..1 }`, or `null` when the part is absent. The parts add up to the mix (put the remainder in `other`). Stored compressed (Opus through WebCodecs, sample-exact alignment kept) in IndexedDB with a size limit and least-recently-played eviction; charts are kept for ever.

**Chart** keeps version 1 and gains optional fields, so old code still reads it:
- `tracks.guitar`, `tracks.bass`, `tracks.drums`: as today.
- `parts: { guitar: { from: [{t, end, source:'guitar'|'keys'|'other'|'bass'|'vocals'|'mix'}], conf }, … }`: what each track follows, when.
- Each note may carry `midi` (sounding pitch, lowest note of a chord) and `src`.
- `analyser: number`: raise it when results change; the app then re-ingests quietly and keeps the old chart until the new one is ready.
- `vocals: VocalChart = { voices: [{ name, notes: VocalNote[], phrases: [{t, end, first, last, star:boolean}] }], lyrics: 'tags'|'lrc'|'heard'|'none', lang, range:[lo, hi] }`, `VocalNote = { t, dur, midi, text, kind: 'sung'|'spoken', join: boolean, curve?: [[dt, cents], …] }`. `text` is one syllable or word; `join` = belongs to the same word as the previous one. `voices[0]` is the lead, up to two harmonies follow.

**Voice frame** (from the microphone ear, about 100 a second) `{ t, player, midi, clarity: 0..1, level: 0..1, onset: 0..1, voiced: boolean }`, `t` = performance.now() ms at the microphone.

**Parts in a band** `players: [{ part: 'guitar'|'bass'|'drums'|'vocals', device, difficulty, name }]`, one to four. More than one microphone sings harmony on one shared vocal lane.

## Modules (one owner each)
| dir | what | exports |
|---|---|---|
| `src/stems/`, `tools/packs/`, `packs/` | separation in the browser, packs, storage | `createStems({settings}) → { available(), separate({channels, sampleRate, songId}, {onProgress, signal}) → Stems, get(songId, parts?), put(stems), has(songId), drop(songId), usage(), setLimit(bytes) }`, `loadPack`, `hasPack` |
| `src/analysis/parts/` | real notes from each stem, then playable charts | `chartFromStems({stems, base: Chart}, {onProgress, signal}) → Chart` (worker; `base` = the chart of the mix, for tempo, sections, cues, phrases), Node-importable core |
| `src/audio/` | playing stems | `load(buffer, {stems?})`, `setPartMuted(part, on)`, `setPartGain(part, 0..1.5)`, `whammy(v, part='guitar')`, `partLevels`; `setGuitarMuted` keeps working and uses the real guitar when there is one |
| `src/vocals/chart/` | melody, words, phrases, rap, harmonies | `addVocals(chart, {vocals, mix, sampleRate, tags?, lrc?}, {onProgress, signal}) → Chart` (worker), `parseLrc`, `parseSylt` |
| `src/vocals/ear/` | microphones to voice frames | `createEar({audio, settings}) → { mics(), open({player, deviceId?}), close(player?), on('frame'|'state'|'error'), state, calibrate(player) → {offsetMs, noise}, level[player] }` |
| `src/game/vocals/` | judging and scoring singing | `VocalSession`: same surface as `GameSession` (`update(songTime)`, `frame(voiceFrame, songTime)`, `on`, `drainEvents`, `state`, `finish`) |
| `src/game/band/` | up to four players as one band | `Band.create({chart, players, seed, mode})`, replaces nothing: `Coop`, `Battle`, `DuelScore` stay for two |
| `src/render/vocals/` | the pitch lane and words | `createVocalLane({engine, layout}) → { attach(session), update(show, songTime), setLook(), dispose() }` on `engine.overlay` |
| `src/ui/band/` | joining, microphone set-up, band HUD, results for four, karaoke | `bandScreens` + `mountBandHud(ctx)`; the integrator registers them |

`src/app.js`, `src/main.js`, `src/core/`, `tools/build.mjs`, `src/library/` wiring and the note highway belong to the integrator and other teams. Say in your report exactly what you need wired.

## Singing: how it must play
- **Lane** along the top of the screen, above the highways, like a karaoke score: smooth tubes at the pitch to sing, scrolling right to left past a fixed "now" line; words underneath, the next phrase readable early; a pointer per singer that shows where their voice is, with a trail. Spoken parts: word bubbles instead of tubes. It must read from three metres.
- **Octave free**: any octave counts. The lane folds the singer's voice to the nearest octave of the target. Range is moved to suit the singer in solo karaoke only if they ask for it (`vocalKey`), using the audio engine's pitch shift.
- **Scoring by phrase**, fair and generous on easy, honest on expert: share of the phrase's length in tune (tolerance per difficulty), slides and vibrato never punished, breath gaps ignored, consonants ignored. Verdicts per phrase, a phrase streak that raises the multiplier, Villainy phrases, Villainy fired by a clear loud shout or a button in a gap (never by singing), freestyle and ad-lib windows for bonus.
- **Rap**: words in time. Syllable onsets against word starts, plus being on while the words are on. Say in the lane that this part is spoken.
- **Bleed**: many will play through speakers. The microphone then hears the original singer and scores itself. Use what we know: we have the exact vocal and mix signals that are playing. Cancel or gate them, detect heavy bleed, turn the original singer down automatically, and suggest headphones once.
- Microphone processing off (`echoCancellation`, `noiseSuppression`, `autoGainControl` all false). Latency measured in a short calibration, stored per device. Voice monitoring optional, off by default (feedback).
- One microphone per singer, or one interface with a singer per channel.

## The band
- Up to three highways (guitar, bass or guitar 2, drums) plus the vocal lane, on 21:9 and 16:9. Each player keeps their colour. Every notice names the player.
- One band score with each player's share, one shared crowd meter with a marker each, one Villainy tank that anyone can open. Playing together earns more: all in one phrase right = **unison bonus**; all with a streak = locked in.
- A player who fails goes down and can be pulled back twice with Villainy. Nobody sits out for long. No-fail per player.
- Joining is physical: strum, hit a drum in the air, or sing a note to claim a place. Leaving and coming back mid-song works; a dropped guitar or microphone pauses the band and says whose it was.
- Solo singing (karaoke) is a full mode of its own with its own career scores.
- Someone playing alone can fill the other parts with AI bandmates or with the original recording (default).

## Privacy, not negotiable
Voice never leaves the page, is never saved and never logged; only pitch, level and timing are used. The microphone runs only while a singing screen or song needs it, with an on-screen sign while it is on. **Builders: never open a real microphone or camera.** Every browser you start uses `--use-fake-device-for-media-stream` (add `--use-file-for-fake-audio-capture=<file.wav>` to sing from a file). The player's music never leaves this PC: no uploads, no online lyric or fingerprint lookups. Never write anybody's songs or their stems into the project folder.

## Working on it
Keep GPU and CPU jobs short and few. Use `tools/shot.mjs` for browsers: it queues. Python with torch, numpy, scipy, cv2, onnx and onnxruntime is only needed for training and for `tools/packs`.

## Targets (report real numbers and say how they were measured)
- Separation of a 4-minute song ≤ 40 s on an RTX 4070 Ti in Chrome, page stays responsive (no main-thread task > 8 ms), GPU memory ≤ 3 GB, freed afterwards. Quality measured against known stems (public test material and the game's own demo songs, whose parts we can render apart). Guitar matters most, then vocals.
- Guitar notes against known parts: on Expert ≥ 85% of real, playable guitar onsets charted within ±40 ms, ≥ 85% of charted notes on a real onset of the source they claim. Every difficulty: chart notes lie on real onsets, median error ≤ 12 ms.
- Vocal melody within 50 cents on ≥ 85% of voiced frames of known vocals; word starts within ±120 ms for ≥ 85% of words when words are heard by the machine, better from tags.
- Microphone: pitch frame ready ≤ 35 ms after the sound at the microphone; right pitch class ≥ 95% on clean test singing, ≥ 85% with speakers bleeding at −12 dB; a silent room scores zero.
- Four players in one song: game logic ≤ 1 ms a frame.
- Honesty: a test with synthetic or public material is not the player's living room. Say which is which.
