The code in this folder belongs to the game.

`model.js` holds the weights of a small network trained for this game from scratch (test/parts/train.py), on
- instruments rendered by the game's own synthesiser and by test/parts/synth.mjs, and
- GuitarSet: Q. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018.
  https://zenodo.org/records/3371780, Creative Commons Attribution 4.0.
- Guitar-TECHS (player 3): H. Pedroza, W. Abreu, R. M. Corey, I. R. Roman, "Guitar-TECHS: An Electric Guitar Dataset Covering Techniques,
  Musical Excerpts, Chords and Scales Using a Diverse Array of Hardware", ICASSP 2025.
  https://zenodo.org/records/14963133, Creative Commons Attribution 4.0.

The recordings were pitch-shifted, filtered, distorted, mixed with other material and partly taken apart again by the separation nets of the game for training; no recording is contained in the weights file.
