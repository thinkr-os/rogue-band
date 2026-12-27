# The simulated air drummer

Labelled air-drum data out of nothing: real drummers' performances → a body that mimes them → joints, video or a fake camera. **Everything here is simulated.** No number measured on it is a real-player number.

## a) Joints without pictures (training) — `drumsim/`, numpy only
```python
import sys; sys.path.insert(0, 'tools/drums/sim')
from drumsim import Sim, targets
sim = Sim('train', seed=0)              # 'train' | 'validation' | 'test': different Groove drummers and random streams
b = sim.batch(64, seconds=8.)           # optional: fps=30, view='feet'|'knees'|'waist', kinds=['drum'], noise=None (a perfect tracker), pose='sit', lefty=False ...
b['kp']      # (64, T, 17, 3) float32: x, y, confidence, exactly the frames of docs/DRUMS.md (picture heights, y down, x mirrored, raw tracker mistakes)
b['true']    # (64, T, 17, 2) the same joints without exposure averaging and without mistakes
b['t']       # (64, T) seconds, the frame's reported time (middle of the exposure + jitter). Multiply by 1000 for the game's ms.  b['dt'] seconds, b['mask'] valid frames
b['hits'][i] # list of hits of clip i, in seconds on the same clock
targets(b['hits'][i], b['t'][i])   # per frame and limb: age of the last hit, time to the next, their indices
```
A hit: `t` the hand has stopped (its downward speed fell under 3 % of the stroke's peak; for feet: the landing) · `tb` the hardest braking, 10..60 ms earlier · `ti` the moment the player *meant* (the note) · `lane` 0..5 · `limb` 'L' 'R' 'kick' 'kickL' (left foot of double kick) as the player's own left/right · `vel` 0..1 intended loudness · `h` stroke height m · `v` peak speed m/s · `gap` s since this limb's last hit · `care` False for ghosts nobody could see (< 3 cm or vel < .12): leave them out of both precision and recall.
`taps` = the other foot (and nothing else) tapping along: never a hit. `gestures` = `{type:'star'|'power', t0, t1}`. `sections` = what happens when (`drum`, `talk`, `glasses`, `leg_tap`...); outside `drum` there are no hits.
No constant camera delay is added: `t` of frames and hits share one clock. Add your own if you want it.

Left-handers (12 %) are full mirror images: same lane ids, mirrored places, L/R swapped, the kick on the left foot. `meta[i]['lefty']` tells.

**Which time to train on.** Air drummers put the *braking* on the beat, not the lowest point: Dahl 2015 measured lowest − beat = +43 ms for slow notes and −3 ms for notes twice as fast, but braking − beat = −14 / −33 ms with less spread. A judge that uses `t` therefore calls slow notes late by up to 45 ms more than fast ones, whatever the calibration. `tb` does not. Recommended: predict `tb` (or both).

Speed, measured on 24 Dec with the PC under load: about 65 ms per 8-second clip per process (120 × real time); run up to 4 processes.

`Sim(split, seed, idle_share=.40, mocap_share=.06)`: about 40 % of the time nobody drums; 6 % of the clips are recorded real people (Rocketbox motion capture: talking, drinking, phoning, dancing, cheering, fidgeting on a chair) who never drum, so every hit reported there is wrong. Section name `mocap`.

**A camera that moves.** 10 % of the clips (`Sim(move_share=.10)`, `batch(moving=True)` for all, `False` for none) are filmed by a webcam on a motor gimbal with its own person tracking on, after the OBSBOT Tiny 2 Lite (720p60, 67° wide, up to 120°/s). It keeps the shoulders in place with a dead zone and soft starts and stops at 10–40°/s, now and then 120, sometimes frames the player anew, and zooms 1.0–1.6× in steps of .5–2 s. How its control loop behaves is guessed, not measured on the real camera. `b['move'][i]` (T,3) = dx, dy, dz: a wall point at q in the picture before is now at c + (q − c)(1 + dz) + (dx, dy), c = the middle of the picture; zeros for a camera that stands still. It is the best fit over the whole picture: a wide lens moves the edges faster than the middle, so even a perfect compensation with these three numbers leaves part of a turn over (`test/drums-sim-api.py` prints how much). `kp` and `true` are what the picture shows, not compensated.
Half of all new clips have 60 pictures a second.

**The tracker's mistakes** in `kp` are modelled on what the game's real tracker did on the training films of (b): where it always puts a joint, a constant offset per film, slow errors that depend on the pose and last many frames, errors that grow with the root of the motion blur, and hands that are lost for a few frames (then its confidence collapses). A joint outside the picture is put near the edge and still gets a high confidence, so do not trust confidence there. Films in which the tracker hardly ever finds the player are left out of that fit: a player lost for seconds is not imitated in (a), so read `ok` in the real thing. The numbers are in `drumsim/noise.json`, with the name of the network they were fitted to.
**When the tracker's network changes, do this again**, or (a) teaches the mistakes of an old tracker:
```
node tools/drums/track.mjs test/out/drums/sim/train1 test/out/drums/sim/train1/j/ --jobs=3 --skip     # also for val1 and test1
python test/drums-sim-noise.py test/out/drums/sim/train1 test/out/drums/sim/train1/j --fit             # writes noise.json and prints model and reality side by side
```

## b) Films with labels
```
export PATH="/c/Program Files/nodejs:$PATH"
python tools/drums/sim/assets.py all                     # once: people, rooms, motion capture (resumes after a break)
node   tools/drums/sim/render/measure.mjs                # once, and again when new people arrived: limb lengths
node   tools/drums/sim/render/moves.mjs                  # once: motion capture for (a)
python tools/drums/sim/jobs.py train1 --split train --minutes 60 --seconds 30 --seed 1     # who, where, camera, performance
node   tools/drums/sim/render/render.mjs train1          # films what is missing; stop and start as you like
node   tools/drums/track.mjs test/out/drums/sim/train1 test/out/drums/sim/train1/j/ --jobs=3 --skip       # the game's real tracker over the films
python test/drums-sim-tracker.py test/out/drums/sim/train1 test/out/drums/sim/train1/j                    # how well it followed
```
Overnight: `jobs.py` with a new `--seed` and as many `--minutes` as you like, then `render.mjs <set>`. `render.mjs --serve` instead keeps running and takes orders from `test/out/drums/sim/queue/*.json` (`{"set":"train1"}`).
The service gives its browser place back after ten minutes of filming, sits through the pauses while the player is in a song, and is restarted by a loop such as `until ! ls test/out/drums/sim/queue/*.json; do node tools/drums/sim/render/render.mjs --serve; sleep 3; done`.
More of what is missing: `--fps 30`, `--view feet|knees|waist`, `--kinds drum` or `--kinds talk,glasses,drum`, `--move 1` (share of moving cameras, .1 without it).

In `test/out/drums/sim/<set>/` per film:
| file | what |
|---|---|
| `name.mp4` | H.264, real frame durations, **not mirrored** (as a camera delivers it) |
| `name.npz` | `t` (F) reported time of every video frame in s, first film second = 0 · `shown` (F) the exposure's true middle · `src` (F) which picture it is (a repeated picture has a new `t` and an old `src`) · `true` (F,17,2) exact joints as in `kp`: picture heights, y down, x mirrored · `move` (F,3) the camera's own movement as in (a), missing in films made before 24 Dec 22:35 (they all stand still) |
| `name.json` | `hits`, `taps`, `gestures`, `sections` as in (a), same clock as `t`; `player`, `camera`, `person`, `room`, `split`, `fps`, `w`, `h` |
| `jobs/` | what the renderer reads (the big `.bin` goes away once filmed) |

**To train on films use the loader**, it puts the tracker's output on the labels' clock. The `.joints` files and the `.mp4` start counting at their first picture, the labels at the start of the clip: 1 to 68 ms apart, different in every film.
```python
from drumsim.films import films
for f in films('test/out/drums/sim/train1'):      # kp (T,17,3) as the real tracker saw it, t (T) seconds, dt, ok, true, hits, taps, gestures, sections, move, meta (player, camera, person), net
    ...
```

A film whose picture came out wrong has a `fault` in its `.json`; `films()` leaves it out (`faulty=True` brings it back).
**Known faults of the films made on 24 Dec** (train1, val1, moveval1 and the first four of test1): lips, foreheads and sometimes whole faces are dyed like the clothes, because three.js gave head and body one shader program (put right since; the tracker's error on the face is the same with and without it: median .023 of the shoulder-to-hip length). In backlit films (11 of train1, 5 of val1) the lens haze was three times too strong; in validation-1-0014 and -0021 the wall shines through the player, these two are marked as faulty.

Splits are by drummer (Groove 1,2,5,6,8,10 / 3,4,9 / 7), **and** by person and room: nobody and no room of the validation or test films is in the training films.

What the camera does: 15–60 fps (60 in half of the new films; in train1, val1 and test1 30 is the most frequent), exposure 1/400–1/24 s averaged over 3–14 sub-frames with a rolling shutter of 4–22 ms, 42–108° lens with distortion, .15–2.1 m high, up to 48° from the side, noise and smear by light, backlight, haze, white balance, sharpening, 360–720 lines, H.264 at .9–14 Mbit/s, dropped and repeated frames, time jitter. Feet in the picture 70 %, cut at the shins 19 %, at the waist 11 %.

## c) The drummer as Chrome's camera — `fakecam.py`
```
python tools/drums/sim/fakecam.py mysong --chart chart.json --difficulty hard --from 0 --to 60        # --queue: let a running `render.mjs --serve` film it
chrome --use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-video-capture=test/out/drums/sim/fake/mysong.mjpeg
```
`chart.json` is a chart of the game (`tracks.drums[difficulty]`) or a plain list `[{"t":1.5,"lane":0,"vel":.7},…]` (a soundcheck plan, say). The drummer rests `--lead` 6 s, plays, rests, and the film starts again. Notes nobody can play in the air are left out and listed.
`mysong.cam.json`: `zero` = film second of chart time 0, `hits` (film seconds: `t` hand stops, `tb` hardest braking, `chart` = the note's time in the chart, `note` = its index, `lane`, `limb`), `missed`, `fps`, `frames`.
**Lining it up**: every picture carries its number in a strip of 20 black and white cells at the top left. `import { readStrip } from 'tools/drums/sim/strip.js'`; `k = readStrip(video, video.videoWidth, video.videoHeight)`; film time = (k + .5)/fps, chart time = film time − `zero`. So a test can start the song when picture `(zero − lead-in) × fps` comes by.
**Chrome's fake camera does not keep real time on a busy PC**: it falls behind and never catches up (measured here with the machine loaded: .32 and .96 of real time). Never trust one offset for a whole run. `filmClock(info)` in `strip.js` takes every picture's time and number, `timeOf(filmSeconds)` gives the moment a hit really was in front of the camera, and `state().worst` says whether a run against a song counts. `node test/drums-sim-fakecam.browser.mjs mysong` checks a film in Chrome.
Without options the player is precise (a few ms), in good light. `--human` gives real timing, laziness and mistakes, `--poor` a bad camera, `--held sticks`, `--pose stand`, `--view knees`. Chrome plays `.mjpeg` at 30 fps; for 60 use `--y4m --fps 60 --size 960x540` (big: 47 MB/s).

## Where it comes from
- **Performances**: Groove MIDI Dataset, Gillick, Roberts, Engel, Eck & Bamman, *Learning to Groove with Inverse Sequence Transformations*, ICML 2019, CC BY 4.0. Plus beginner patterns, single pads, rolls, chart-like shapes and soundchecks (`patterns.py`).
- **People and motion capture**: Microsoft Rocketbox, © 2020 Microsoft Corporation, MIT licence.
- **Rooms**: Poly Haven HDRIs, CC0.
- **Players who swing a stick** (`player.mind` = 'tip': 92 % of those who hold sticks, 75 % with pens, 60 % with empty hands): the tip goes to the drum and the hand only as far as the wrist needs, strokes of the hand from 2 cm on. `frames()` returns `tip` (T,2,3) like the eyes do, with guessed tracking mistakes (`tip.NOISE`); films have the true ends in `name.npz` (`tip`, NaN = no stick).
- **Air drumming measured** (used for stroke shapes and timing): L. Dahl, *Studying the Timing of Discrete Musical Air Gestures*, Computer Music Journal 39:2, 2015, and *Triggering Sounds from Discrete Air Gestures: What Movement Feature Has the Best Timing?*, NIME 2014. Ten people, slow (1.2 s) and fast (.6 s) notes: braking 31–85 / 15–45 ms before the lowest point; lowest − beat +43 / −3 ms; braking − beat −14 / −33 ms (sd 31 / 26); wrist brakes 10–19 ms after the hand; 7 of 10 palms down, 2 as if holding a stick, 1 only flicks. Stroke heights and the whip from shoulder to hand: S. Dahl, *Striking movements: A survey of motion analysis of percussionists*, Acoust. Sci. & Tech. 32, 2011.
- **Body**: segment lengths after Drillis & Contini / Winter; for films the character's own limbs.
Nothing of this ships with the game.

## Checks
`python test/drums-sim-api.py` (formats, clocks, splits) · `python test/drums-sim-films.py` (are the filmed sets whole, is their clock right, who is in them) · `python test/drums-sim-check.py 60` (are labels exact, are strokes like the measured ones) · `python test/drums-sim-look.py` (stick figures to look at) · `python test/drums-sim-sheet.py` (contact sheets of films) · `python test/drums-sim-move.py test/out/drums/sim/moveval1` (does the filmed room move as `move` says) · `drums-sim-tracker.py`, `drums-sim-noise.py` (against the real tracker) · `drums-sim-fakecam.browser.mjs`.
`drumsim/`: `groove` real performances · `patterns` made-up ones · `stick` which hand · `player` one person · `motion` strokes to body · `tip` what they drum with: the end of a stick, or of the one the game draws into an empty hand, and a kit that hangs where that lands · `idle` everything that is not drumming · `mocap` real people · `camera` phone and tracker mistakes.
