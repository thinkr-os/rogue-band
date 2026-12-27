# What ROGUE BAND is built on

The game's own code is under the GNU General Public License, version 3 or later (`LICENSE`). The parts below come from other people and keep their own terms.

## Inside the game

| What | By | Licence |
|---|---|---|
| three.js | three.js authors, © 2010-2026 | MIT |
| Body tracker of the drum camera (`src/drums/eyes/net/`), trained further from RTMPose-t (Halpe-26) and changed: new input sizes, a finer head, new joints | OpenMMLab, © 2018-2020 Open-MMLab | Apache 2.0, `licenses/Apache-2.0.txt` |
| Code for running Hybrid Transformer Demucs (`src/stems/`), written after the reference code | Meta Platforms, Inc. and affiliates | MIT |
| Code for running Mel-Band RoFormer (`src/stems/`), written after the paper and lucidrains/BS-RoFormer | © 2023 Phil Wang | MIT |
| React (only on the download page, not in the game) | Meta Platforms, Inc. and affiliates | MIT |
| Grenze Gotisch, Big Shoulders, Big Shoulders Stencil, Sedgwick Ave Display, Anton (typefaces) | their project authors | SIL Open Font License 1.1, texts beside the font files |

## What the game's own networks learned from

No recording, picture or video from these is in the game. Full lists of names: `tools/drums/charts/credits.txt`, `tools/drums/charts/SOURCES.txt`, `test/drums-eyes/credits.txt`, `tools/drums/sim/README.md`.

- Guitar: [GuitarSet](https://zenodo.org/records/3371780) (Xi, Bittner, Pauwels, Ye, Bello) and [Guitar-TECHS](https://zenodo.org/records/14963133) (Pedroza, Abreu, Corey, Roman), CC BY 4.0.
- Drums: Groove MIDI and E-GMD (Google Magenta), LibriTTS, CC BY 4.0; Free Music Archive clips and Freesound one-shots, only CC BY, CC0 and public domain.
- Drum camera: Open Images V7 photos (CC BY 2.0, annotations CC BY 4.0 by Google LLC), Microsoft Rocketbox (MIT), Poly Haven (CC0).

## Not included, fetched by you

"Better Notes" in the game and "Full band setup" download these to your computer from their own pages when you press the button. They are not part of this project and not covered by its licence. Do not pass them on, in the `packs/` folder or any other way.

| Model | By | Terms |
|---|---|---|
| [Hybrid Transformer Demucs, 6 sources](https://huggingface.co/adefossez/HTDemucs-6s) | Rouard, Massa, Défossez (Meta AI), "Hybrid Transformers for Music Source Separation", ICASSP 2023 | The terms of the weights are not clearly stated. Treat them as personal and non-commercial |
| [Mel-Band RoFormer Guitar](https://huggingface.co/becruily/mel-band-roformer-guitar) | becruily | No licence stated. Personal use |
| [Whisper large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo), 5-bit file by [whisper.cpp](https://huggingface.co/ggerganov/whisper.cpp) | OpenAI; the ggml authors | MIT |

## The MIT License

Applies to the parts marked MIT above, each under its own copyright line.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
