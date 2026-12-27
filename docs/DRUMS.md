# Air drums — build contract

The wish: a model that watches you play air drums through a webcam and really works in the game, kick pedal included, with whatever camera the computer has. No drum hardware. Two hands, one foot, a camera. Read `docs/ARCHITECTURE.md` first: its hard constraints (file://, offline, one HTML file, nothing may stall a frame) all apply.

## The camera
- The first camera it was built with is **Camo** (Reincubate): a phone used as a webcam, seen by Windows as `Camo`, `1280x720`, YUY2, **30 fps** at its current setting. Camo can offer 60 fps if the player changes it in Camo's own app; take it when offered, never require it.
- The phone can stand anywhere, so ask for the view we want: whole body, seated or standing, **feet in shot**, 2–3 m away. But work with less (see Kick).
- When no phone is connected Camo still delivers frames: a placeholder card. Detect a still or person-less picture and say what to do ("Open Camo on your phone"), do not just fail.
- Any other webcam must work too. Remember the chosen camera by label, fall back to the best match, survive unplugging and coming back mid-song.
- Verified on file:// in Chrome 159: `getUserMedia` works and is a secure context; `requestVideoFrameCallback` gives `captureTime`; `MediaStreamTrackProcessor` exists on the main thread (a track cannot be transferred to a worker, a `VideoFrame`/`ImageBitmap` can); WASM SIMD yes, `SharedArrayBuffer` no (so no WASM threads). Chrome may ask for permission each time the page is opened: ask at a sensible moment, from a click, once.
- For a virtual camera `captureTime` is when the PC received the frame. The real delay (phone, Wi-Fi/USB, Camo) is constant-ish and unknown: **measure it in the soundcheck**.

## Privacy, not negotiable
Pictures never leave the page, are never saved and never logged. Only joint positions (numbers) may be stored, locally, for the player's own soundcheck. The camera runs only while a drum screen or a drum song needs it, there is always an on-screen sign while it is on, and it is released on leaving.
**Builders: never open the real camera.** Every browser you start must use `--use-fake-device-for-media-stream` (add `--use-file-for-fake-video-capture=<file.y4m|.mjpeg>` to play a video as the camera).

## Sticks, or none
Empty fists were the reason air drums felt odd and hits got lost (26 Dec): people swing a stick that is not there. Its tip goes to the drum, the hand only flicks a few centimetres and stops short of the pad. So **the tip of the stick is what counts**, everywhere:
- **A stick is drawn into each hand**, empty or not. It carries on from forearm and hand, and its red tip counts (`GHOST` in `src/drums/strike/features.js`, `tools/drums/train/features.py` and `tools/drums/sim/drumsim/tip.py`: the same three numbers in all of them). Something in the hands (drumsticks, pens, wooden spoons) feels right, but the game does not need it.
- **A real stick is not recognised yet.** Everything from the tracker to the model is ready for its end (`frame.tip`), but no network finds it well enough (`src/drums/eyes/README.md`). In the simulator that costs nothing: with real sticks nobody recognises 99.6 % of the hand notes are hit, as with empty hands.
- **Pads** (`air` in `lanes.js`) are places for tips, in the picture, in the soundcheck, in the model and in the simulator.
- **The song helps** (`strike.expect`, `judge.due`): where a note waits for a hit, a small stroke is enough (between the notes more is asked for than on the practice pad), and the drum sounds while the stick is still falling, which makes up for part of the camera's delay. The exact moment follows a few pictures later (`settle`) and is what gets judged. The drum that sounds is the one of the note the hit counts for (`judge.heard`). One note is for one hand: when both come down together, the surer one takes it and the other has to be unmistakable to sound as well.
- **The kit follows the hands** (`strike.learn`, `judge.meant`): a player looks at the song, not at the mirror. Where the song asks for one pad only, the hit shows where this player keeps it. Never more than half way to the next pad, and only during a song.
- Aim `strict` plays without either help.

## Why this is hard, and the approach
At 30 fps a strike's downstroke lasts one to three frames and the hand is a smear. Thresholding wrist height gives late, doubled and missed hits. What we do instead:
1. **Eyes**: a pretrained body tracker (permissive licence, bundled) gives joints per frame, **raw, unsmoothed**, with confidence.
2. **Strike model**: our own small causal recurrent/temporal network, trained here, reads the joints and answers per limb, every frame: is there a hit, exactly **when** (between frames, or a little in the future), how hard, and where.
3. **Training data**: nobody has published labelled air-drum video. So we simulate: real drummers' performances (Groove MIDI Dataset, CC BY 4.0) drive a simulated body with many builds, styles, seats, kits and mistakes; we **render video of it through a bad webcam** (blur, noise, 24–60 fps, dropped frames, compression, poor light), run the **real tracker** on that video, and train on what the tracker really outputs, with perfect labels. Include plenty of *not drumming*: scratching, pushing up glasses, picking up sticks, talking with the hands, nodding along, tapping a leg.
4. **Personal fit**: a one-minute soundcheck learns this player's delay, where they put each drum, and how they hit.

**Time**: a hit is judged by its physical moment, never by when it was detected. So late detection costs feedback, not score. Feedback still matters: predict ahead so that the sound and the flash land with the hand.

## Shared shapes
Drum lanes are **positions, left to right**, plus the kick. `src/drums/lanes.js` (integrator, exists) is the only source:

| bit | lane | pad | colour | where in the air (right-handed) |
|---|---|---|---|---|
| 0 | 0 | snare | red | in front, low |
| 1 | 1 | hat | yellow | left, a bit higher |
| 2 | 2 | tom | blue | centre, chest height |
| 3 | 3 | crash | orange | right, high |
| 4 | 4 | floor | green | right, low |
| 5 | 5 | kick | bone white, full-width bar | right foot |

- **Chart**: `chart.tracks.drums[difficulty] = Note[]`. **One pad per note** (`lanes` has exactly one bit); things hit together are separate notes with the same `t`. `dur` 0, `kind` 0. Extra field `vel` 0..1 (≥ .8 = accent).
- **Joints frame** (`eyes` → everybody): `{t, dt, w, h, kp:Float32Array(17*3), ok, move, tip:Float32Array(6)}`. `tip` = end of the stick in the player's left and right hand: x, y, confidence each, confidence 0 = none seen. `t` = `performance.now()` ms of capture. `kp` = x, y, confidence for each joint in `src/drums/joints.js`. x and y are in units of picture **height**, y down, x **mirrored** (as in a mirror: the player's right hand is on the right). L/R are the player's own left and right.
- **Hit event** (`InputEvent`): `{type:'hit', player, time, lane:0..5, velocity:0..1, limb:'L'|'R'|'kick', where?:Float32Array(5), conf:0..1, source:'camera'|'keys'}`. `time` = performance.now() ms of the strike itself: may be ~120 ms in the past, or up to ~60 ms in the future. `where` = probability per hand pad, for aim assist.
  `time` is **not** corrected for the camera's delay. `App` judges hits at `songTimeAt(time) - drumOffsetMs/1000` (and does not also apply `audioOffsetMs`): the soundcheck measures the whole path in one go. Because hits arrive late, a drum session must hold back "missed" by that delay plus detection time (`tuning.grace`, seconds).
- **Foreseen hits**: a hit event may carry `early: true` and an `id`; `{type:'settle', id, time, velocity, at}` with the real moment follows. `at` = where the tip was, in the player's own measure (for `strike.learn`).
- Also from the camera: `{type:'star'}` for both hands held above the head, `{type:'power'}` for forearms crossed in an X. They must never fire from normal playing.

## Modules (each has one owner)
| dir | what | exports |
|---|---|---|
| `src/drums/eyes/` | camera + tracker, in a worker | `createEyes() → { cameras(), open({deviceId?}), close(), on('frame'|'state'|'error'), state, preview (MediaStream), stats {fps, ms, dropped}, seen {hands, knees, feet} }` |
| `tools/drums/sim/` + `test/out/drums/` | simulated drummer, video, labels, fake camera files | Python + a render page. See the file's README |
| `src/drums/strike/` + `tools/drums/train/` | the trained model, its JS runtime, soundcheck maths | `createStrike({weights?, fit?}) → { push(frame) → Hit[], reset(), setKick(mode), fit }`, `fitSoundcheck(frames, plan) → fit` |
| `src/drums/chart/` | drum charts for any song, plus live | `addDrums(chart, {channels, sampleRate}, {onProgress}) → Promise<chart>` (worker), Node-importable core, `StreamingDrums` for live |
| `src/drums/sound/` | the player's own drum sounds | `createKit(audio) → { hit(lane, velocity, when?), miss(lane), setStyle(id), setVolume(v), dispose() }` |
| `src/game/drums/` | judging and scoring drums inside `GameSession` | used by `session.js` when `track === 'drums'` |
| `src/drums/index.js` | glue: `createDrums({input, audio, settings}) → { eyes, strike, kit, start({player}), stop(), on('hit'|'frame'|'state') }` feeding hits into `InputManager` | owner of `strike` writes it |
| `src/ui/drums/` | camera setup, soundcheck, in-song camera inset, drum HUD bits, menu entry | `drumScreens` + `mountDrumHud(ctx)`; the integrator registers them |

The note highway for drums (five round pads + a full-width kick bar, colours above) is built by the highway owner after its redesign lands. Do not touch `src/render/`.

## Kick
In order of preference, chosen automatically from what the camera sees and shown to the player:
`foot` (ankle/toe visible: heel-up stamps and heel-down taps) → `knee` (only the thigh visible: the knee bounce) → `key` (any key, mouse button, gamepad button or USB foot pedal the player binds).
Left foot: optional second kick (`drumDouble`), off by default. A kick must not fire because the body bounced from a hand hit, or from tapping along with the heel of the other foot.

## Fairness
There is nothing to touch, so pads must forgive. Timing is always honest; **aim** is assisted: a hit with probability spread over neighbouring pads counts for the pad that is due, unless the hand was clearly somewhere else. `drumAim: 'loose' (default) | 'normal' | 'strict'` with a small score bonus for stricter. Beginner uses snare + kick + hat, Easy adds crash, Medium adds floor, Hard and Expert use all. Charts obey hands and feet: at most two hand notes at once, no hand faster than a person can play in the air, one foot on the kick.

## Settings (declared)
`drumCamera` '' label · `drumKick` 'auto'|'foot'|'knee'|'key'|'self' (the game plays it, `assist.autoKick`, pays `AUTO_KICK`; the soundcheck offers it when it cannot see a foot) · `drumKickKey` 'Space' · `drumDouble` false · `drumAim` 'loose' · `drumLefty` false · `drumSound` .7 · `drumKitStyle` 'song' · `drumOffsetMs` 0 (from the soundcheck) · `drumInset` true

## Targets (report real numbers, on data the model never saw, with the real tracker in the loop)
- At 30 fps: hand hits F1 ≥ .95 and kick F1 ≥ .93 within ±60 ms; timing spread (1 σ) ≤ 18 ms after the offset; pad right ≥ .93 before aim assist.
- False hits: under 1 per minute of not drumming.
- Median detection delay after the physical hit ≤ 40 ms at 30 fps plus the camera's own delay.
- Tracker + model ≤ 20 ms per camera frame off the main thread, ≤ 1 ms on the main thread, and the game keeps its frame rate with both running.
- Seamless: from choosing drums to the first note of a song in under two minutes the first time, and straight in after that.
- **Honesty**: simulated numbers are not real-player numbers. Say which is which everywhere, including in the final report.
