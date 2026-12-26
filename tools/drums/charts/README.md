# How the drum ears were made

`src/drums/chart/` finds the drums in any song and writes a drum part. Its ears are a small network (`src/drums/chart/weights.js`), trained with the
scripts here. Nothing in this folder ships with the game. Sources and licences: `SOURCES.txt`, names: `credits.txt`.

Python: a venv with `--system-site-packages` in `test/out/drums/venv-chart` plus `demucs` and `av`. Everything big goes to `test/out/drums/`.

| step | command | what comes out |
|---|---|---|
| 1 download | `python -I fetch.py groove egmd oneshots speech fma demucs` | `dl/chart-*` |
| 2 prepare | `python prep.py speech egmd fma` (GPU) | `chart/pack-*.npy`: takes and, for real songs, drums and rest apart |
| 3 render | `python render.py train <seed> 400 shards/train-x-<seed>.npz`, the same with `test` | 20 s clips with exact labels, as pictures |
| 4 teacher | `python train.py t1 --w 192 --c1 16 --c2 32 --steps 16000` | `chart/runs/t1/best.pt` |
| 5 real songs | `python pseudo.py runs/t1/best.pt` | `shards/real-*.npz`, and `realtest.npz` from artists kept apart |
| 6 student | `python train.py s1 ... --init runs/t1/best.pt --real .4` | better on real recordings |
| 6b average | `python mix.py runs/t1/best.pt runs/s1/best.pt .7 runs/mix/best.pt` | the network that ships |
| 7 export | `python export.py <best.pt> src/drums/chart/weights.js`, `python fixture.py <best.pt>`, `python credits.py` | weights, test numbers, names |

`front.py` and `src/drums/chart/front.js` are the same front end twice, `score.py` and `ears.js` the same peak picker: change both, retrain, and run
`node --test test/drums-chart.test.mjs`, which compares them. `wasm.mjs` assembles the SIMD loops inside `net.js`.

Checking: `train.py <run> --eval [--on file.npz]` (held-out clips), `baseline.mjs` + `baseline.py` (signal processing alone on the same clips),
`demos.mjs` (the five demo songs, whose scores are known, never trained on), `real.mjs <folder of WAVs>` (any songs: statistics, playability, tabs).
