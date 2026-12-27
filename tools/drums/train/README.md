# Training the strike model

Joints of the body tracker in, hits out: `src/drums/strike/`. Everything here is learned from the **simulated** drummer of `tools/drums/sim`; no number measured here is a real-player number.

## Again, from the start
```
export PATH="/c/Program Files/nodejs:$PATH"; STRIKE_DATA=data-x TRACKS=j-final INIT=d sh tools/drums/train/all.sh <new run name>
```
makes the clips that are missing, trains both nets (on the processor, checkpoints every 100 steps, continues where it stopped) and prints a table of thresholds for simulated players, `val1` and `moveval1`. At most two processes, lowest priority. While the player's game is open, also in its menu, everything saves and stands still (`guard.py`; `RB_LOCK=<file>` watches another file, to try it).

It does not touch `src/` and does not look at `test1`. By hand, in this order:
1. `export.py <run> --on .6 .42 --free .18 .28 --calm .4 --soon .35 .25 --lift 2 3 1.5 1.5 --to test/out/drums/strike/runs/<run>-weights.js`, then `eval.py films:test/out/drums/sim/val1@j-final films:test/out/drums/sim/moveval1@j-final --weights <that file>`, and the same with `src/drums/strike/weights.js`. Both with and without `--song` (the game knows when a hit is due).
2. Only if it is better: `export.py` without `--to`, `fixture.py`, `node --test test/drums-strike.test.mjs`.
   Look at small strokes too: `val1` and `test1` hardly have any under 7 cm, `tipsval` is made of them.
3. Once, at the very end: `eval.py films:test/out/drums/sim/test1@j-final`.

When the tracker or `tools/drums/sim/drumsim/noise.json` has changed: track the films again into a NEW folder (`node tools/drums/track.mjs test/out/drums/sim/train1 test/out/drums/sim/train1/<folder>/`, the same for `val1`, `moveval1`, `test1`) and give `STRIKE_DATA` a new name too. Shards that exist are never made again, so an old folder means old clips.

## Parts
| file | what |
|---|---|
| `data.py` | simulated clips in shards: `python data.py train 12288` (30 and 60 pictures a second as equals, three clips in ten with a camera that follows the player), `--fps 60`, `--pan 1` |
| `checked.py` | players who do the game's own soundcheck and then play |
| `features.py` | joints → inputs. `src/drums/strike/features.js` is the same, picture by picture: change both or neither |
| `clips.py` | shards and films → streams with targets; makes holes in the picture rate for training |
| `real.py` | rendered training films as the real tracker saw them, each used 16 times: mirrored, faster, slower, with pictures missing. Mixed into the simulated clips, because the simulator's tracker mistakes are milder than the real ones. Films of `val1` choose, films of `test1` only judge |
| `guard.py` | the player's game comes first |
| `net.py`, `train.py` | the net (causal dilated convolutions over the last 257 pictures; one copy for hands, one for feet) and its training |
| `score.py` | the decoder and the scoring |
| `tune.py` | looks for the thresholds, on the validation split only |
| `export.py`, `fixture.py` | weights and test fixtures |
| `eval.py`, `play.mjs` | the numbers, through the game's own JavaScript: `python eval.py test30 test60 testpan checked films:test/out/drums/sim/val1` |

## How it decides
In every picture each limb's net gives the probability that a hit has happened since the picture before (shifted by a fixed -40, 10 or 30 ms, `DELAYS` in `clips.py`: later is surer and slower, and the first one foresees the hit), when it was relative to this picture (`tb`, the hardest braking), the pad and the loudness. The probabilities add up and fade with 120 ms; when the sum reaches `on` (in a song) or `free` (practice pad, menus, strict aim), one hit goes out and 1 is taken off. A hit the net is unsure how to date, half in one picture and half in the next, is still exactly one hit.
Who has not hit anything for a while probably talks or scratches: then the first hit must be up to `calm` surer (all limbs together, back to normal with the first hit). A soundcheck asks for every hit, so there `calm` is 0.
**Where the song waits for a hit** (`strike.expect(f)`, f says how much, 0 to 1) both triggers are believed more willingly: `lift` is added to their logits, times f. When the foreseeing one reaches `soon`, the hit goes out as `early`, so that the drum sounds in time, and the main one later only dates it (`settle`). Where nothing is due, f is 0 and nothing changes. The surer hand goes first; with one note due and that hand on it, the other hand is not waited for and has to be `SHY` surer for `TWIN` ms, because hands like to move together (a quarter fewer hits that nobody played, no note lost). `export.py --soon --lift` sets these numbers; check them with a song the player does NOT play: that score must not rise.
**What is over the pad** is the tip of the stick (`points()` in `features.py`): the real one if the eyes see it, else of a stick that carries on from the arm. Pads are places for tips.
Lengths are in units of the player's body and seen from the neck, so distance and place in the picture do not matter. When the eyes report that the camera itself moved (`frame.move`), everything remembered is carried along with the picture.

## How good it is (26 Dec, run e3, simulated players, NOT real ones)
`test1`: 30 films of rendered people nobody trained or chose anything on, through the real tracker. Before = the game of 25 Dec.
| | before | now, practice pad | now, in a song |
|---|---|---|---|
| hand hits found | 92.8 % | 96.1 % | 96.9 % |
| right pad without a soundcheck, before aim assist | 77.9 % | 86.2 % | 85.1 % |
| kicks found | 65.2 % | 68.5 % | 79.3 % |
| the hit is known, from the moment the hand stops (plus the camera's own delay) | 29 ms after | 21 ms after | 43 ms before |

Its players swing wide: hardly a stroke is under 7 cm. People at home play smaller, and that is where the drums used to fail. `tipsval`: 16 films of players who swing a stick, hand hits found by how far the HAND travels:
| the hand travels | hits | before | now, practice pad | now, in a song |
|---|---|---|---|---|
| under 3 cm | 112 | 1 % | 56 % | 72 % |
| 3 to 5 cm | 138 | 51 % | 79 % | 88 % |
| 5 to 8 cm | 303 | 81 % | 95 % | 95 % |
| 8 to 14 cm | 62 | 77 % | 94 % | 89 % |
| all | 615 | 59.3 % | 84.2 % | 88.9 % |

The thresholds were chosen with these films, so the last two columns flatter a little. The price: hits nobody played, 3 a minute before, 11 on the practice pad and 17 in a song. They cost no points, but the drum is heard. In a song two in three come within 120 ms of a hit of the OTHER hand, as if both had struck.
What helped: 192 films of such players (`tips1`, `tips2`) in the training. Before them the same net found 71 % and 81 %.

Kicks in a song: 16 of 27 films with kicks give nine in ten or more, 3 next to nothing, because the foot is hidden or only the toes move, the others lie between. The soundcheck notices and offers that the kick plays itself.

Whole songs on Medium after a soundcheck, 18 simulated players a row, with the tracker mistakes the simulator knows (milder than real ones), hand notes hit:
| players | before | now |
|---|---|---|
| flick the wrist, empty hands, aim with a stick that is not there | 39.8 % (worst 9 %) | 99.6 % (worst 98 %) |
| small strokes | 87.1 % | 99.5 % |
| the same, and during the song every pad is missed by about 10 cm, and all of them together by another 10 | - | 95.3 % (worst 72 %) |
| small strokes, 30 pictures a second | - | 98.8 % |
| somebody who plays a different song | - | 21.2 % |

Songs through everything, film, tracker, strike and judge (`tools/drums/sim/fakecam.py`), players up to 3 m away with empty hands and strokes of 4 to 5 cm, no soundcheck, hand notes hit of 90: 89, 79, and 73 for the one whose strokes are 4 to 10 pixels high in the picture (before the small-stroke films: 75, 73, 26). Kicks 119 of 120.
