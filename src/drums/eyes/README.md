# The drum camera's eyes

Camera pictures in, 17 joints out: raw, never smoothed, dated by when the camera took the picture. Runs on the processor (WebAssembly), on three threads of its own, so the renderer keeps the whole graphics card. Nothing here touches the network, the disk or the page's main thread beyond passing numbers on.

| file | what |
|---|---|
| `index.js` | `createEyes()`: what the rest of the game uses. Usage is documented at the top |
| `camera.js` | one camera kept alive: which, how fast, unplugged, asleep, busy, refused |
| `watch.js` | what the picture says about the camera (covered, dark, placeholder card, nobody) and every hint the player can see |
| `move.js` | is the camera itself turning or zooming (webcams with a motor or automatic framing)? Measured on the background, and `Steady` puts joints back where a still camera would see them |
| `eyes.worker.js`, `limb.worker.js` | read the frames, date them, run the tracker; `limb.worker.js` runs twice, for close looks at the same time |
| `tracker.js` | the tracker itself. Pure: the page and `tools/drums/track.mjs` run the same code and get the same numbers |
| `net/kernel.c` → `net/kernel.wasm.js` | convolutions and friends in C with WASM SIMD. Build: `node src/drums/eyes/net/build-kernel.mjs <path to zig>` |
| `net/net.js` | loads and runs a network file |
| `net/body.eye`, `net/limb.eye` → `net/weights.js` | the two networks (weights as 8-bit integers). `node test/drums-eyes/pack-weights.mjs` puts them into the page |

## How it looks at a picture
1. **body**: the player's window at 224 × 224 → all joints, roughly.
2. **limb**: each hand and each foot again, 128 × 128 pixels for about 55 cm → wrist and knuckles, ankle and toe, precisely. Trained on limbs that move during the exposure. With a ninth output it can also give the end of the stick in the hand (`tip`): then a hand that holds one gets a window 1.35 times as large, and an empty one every 14th picture. **The network in `net/` does not have that output**, so `tip` is always "none seen": trained for it (`limb5`, 26 Dec, 30000 steps), it was still 5.5 cm off on sharp and 12 cm on moving sticks (median) and never sure of one. A stick is two pixels wide and smears when it matters. Simulated drummers play as well without it, because the drawn stick stands in.
3. Where both see the same joint in the same place, the answer is their mean (hands .7 close look, feet .45): they make different mistakes, and the mean is closer than either (`mix.mjs`, `mix.py` measure it). Where they disagree, hands follow the close look and feet the body network (`disagree.py`): a foot that flips between ankle and shoe tip would be a kick.

Feet are looked at while the body network still runs, in the window they were in a moment ago. Hands wait for the body network at 30 pictures a second; at 60 (less than 22 ms apart) they are looked at ahead of time too, where they are heading, and again if that missed.
A close look keeps its window until the limb has really moved: a window that trembles with the hand makes the answer tremble.
Windows that are mostly dark are brightened first. The player's window follows the player and does not jump to somebody else. Confidence is calibrated: about the chance that the joint is within 5 cm of the truth.

If the feet are not seen, the window still reaches down to where they should be: they may be in the dark, and what is outside the window is never found.
All limits in `tracker.js` are calibrated chances, not raw network scores. They hold for every network that went through `calibrate.py`; `score.mjs` shows what a window with and without a person scores.

## How good it is (25 December 2026, networks `body2-final` + `limb3-final`)
Simulated films of people it never trained on (22 validation, 30 test films): player seen in 100 % and 98.4 % of pictures (in two test films he walks out of the picture for a while), wrists off by 1.4 to 1.8 cm (median, constant offset taken out) and 3.6 to 4.9 cm (90 %), 1.2 to 1.6 ms early, left and right mixed up in .43 and .36 %.
Held-out photos with limbs in motion, the game's own code: wrist 3.5 cm median, 64 % within 5 cm; as good as RTMPose-m and DWPose-m, which are bigger, behind RTMW-m, far ahead of MediaPipe. On crowds and nearly black pictures it can be badly wrong, but then says so (not seen).
Time per picture in Chrome on this PC when it is quiet: 20 ms with a camera at 30 pictures a second (none piles up), 18 ms at 60 (56 to 57 of 60 arrive, the others are skipped). Main thread .3 ms at most. Networks 6.7 MB, 8.9 MB in the page.
Feet below the edge of the picture are a guess and jump about, mostly with a low confidence but not always: check that a joint is inside the picture before believing it. Ankles inside the picture did not jump once (over .15 body lengths at once) in the 28 `val1` and `moveval1` films.
Not measured: a real player in front of a real camera.

## Cameras that move by themselves
The OBSBOT Tiny 2 Lite (maker's data: 1280 x 720 and 1920 x 1080 at up to 60 pictures a second, two motors up to 120 degrees a second, digital zoom, follows people, hand gestures switch that on) can turn or zoom while somebody drums.
Every frame carries `move` = [dx, dy, zoom] of the background since the picture before, exactly 0 while the camera stands still. What the tracker remembers (window, feet) goes along with it. Speeds of joints must be taken from `Steady`, or a pan looks like a kick.
After .6 s of motion the tip `follow` asks the player to switch tracking off. `node test/drums-eyes/pan.mjs <film>` pans and zooms inside a simulated film and prints what is left; `still.mjs` checks that cameras that stand still stay at 0.

## Training it again
All in `test/drums-eyes/`, Python with PyTorch, downloads and results in `test/out/drums/` (not in the repository):
`fetch_images.py` (openly licensed photos) → `teach.py` (big pretrained networks label the sharp full-size photo) → `simset.py` (adds simulated drummers with exact truth) → `train.py body|limb` (`aug.py` makes webcam pictures of moving limbs out of them on the fly) → `ship.sh` (`calibrate.py`, `export.py`, `check-net.mjs`, `pack-weights.mjs`).
Before shipping: `trial.mjs` + `trial.py` compare networks on short pieces of unseen films in half a minute. Always include a film that shows only the upper body.
Checks: `node --test test/drums-eyes.test.mjs` · `check-net.mjs` (our runner against PyTorch) · `int8.py` (what 8-bit weights cost) · `same.mjs` (Chrome against Node) · `compare.py` (against other trackers) · `test/drums-eyes-live.mjs` (the whole path in Chrome with a video as the camera).
After changing a network, run `tools/drums/track.mjs` over the training videos again: the strike model learns from exactly what this tracker outputs.

## Where it comes from
- Network design and starting weights: **RTMPose-t (Halpe-26)** by OpenMMLab, Apache License 2.0, https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose. Copyright (c) OpenMMLab. Changed: new input sizes, a head that also uses the finer feature map, new joints, trained further here.
- Labels for training: RTMPose-x (Halpe-26), RTMW-m and RTMPose-m (Hand5), OpenMMLab, Apache License 2.0. Only used to make labels, not shipped.
- Training photos: **Open Images V7** (validation and test sets): photos CC BY 2.0 by their Flickr authors, box annotations CC BY 4.0 by Google LLC. Every photo used is listed with its author in `test/drums-eyes/credits.txt`. No photo is shipped.
- Simulated drummers: `tools/drums/sim/README.md` lists their sources.
- The WASM runner is our own.
Apache 2.0 asks that this notice stays with the weights: `net/weights.js` points here, and the game's credits should name OpenMMLab RTMPose.
