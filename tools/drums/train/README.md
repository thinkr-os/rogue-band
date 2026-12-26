# Training the strike model

Joints of the body tracker in, hits out: `src/drums/strike/`. Everything here is learned from the **simulated** drummer of `tools/drums/sim`; no number measured here is a real-player number.

## Again, from the start
```
export PATH="/c/Program Files/nodejs:$PATH"; STRIKE_DATA=data-x TRACKS=j-final INIT=d sh tools/drums/train/all.sh <new run name>
```
makes the clips that are missing, trains both nets (on the processor, checkpoints every 100 steps, continues where it stopped) and prints a table of thresholds for simulated players, `val1` and `moveval1`. At most two processes, lowest priority. While the player's game is open, also in its menu, everything saves and stands still (`guard.py`; `RB_LOCK=<file>` watches another file, to try it).

It does not touch `src/` and does not look at `test1`. By hand, in this order:
1. `export.py <run> --on .3 .35 --calm .4 --to test/out/drums/strike/runs/<run>-weights.js`, then `eval.py films:test/out/drums/sim/val1@j-final films:test/out/drums/sim/moveval1@j-final --weights <that file>`, and the same with `src/drums/strike/weights.js`.
2. Only if it is better: `export.py` without `--to`, `fixture.py`, `node --test test/drums-strike.test.mjs`.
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
In every picture each limb's net gives the probability that a hit has happened since the picture before (shifted by a fixed 0, 15 or 35 ms: later is surer and slower), when it was relative to this picture (`tb`, the hardest braking), the pad and the loudness. The probabilities add up and fade with 120 ms; when the sum reaches `on`, one hit goes out and 1 is taken off. A hit the net is unsure how to date, half in one picture and half in the next, is still exactly one hit.
Who has not hit anything for a while probably talks or scratches: then the first hit must be up to `calm` surer (all limbs together, back to normal with the first hit). A soundcheck asks for every hit, so there `calm` is 0.
Lengths are in units of the player's body and seen from the neck, so distance and place in the picture do not matter. When the eyes report that the camera itself moved (`frame.move`), everything remembered is carried along with the picture.
