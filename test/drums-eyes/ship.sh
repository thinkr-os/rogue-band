#!/bin/sh
# From trained networks to the game: calibrate the confidence, write the .eye file, compare our runner with PyTorch, put it into the page.
# sh test/drums-eyes/ship.sh body|limb <run name> <photos folder>        (Node must be on the PATH). Afterwards run tools/drums/track.mjs again over the training films.
set -e; k=$1; r=test/out/drums/eyes/runs/$2.pt; n=test/out/drums/eyes/nets; P=${PYTHON:-C:/Python313/python.exe}; export PYTHONUTF8=1 PYTHONWARNINGS=ignore; mkdir -p $n
$P test/drums-eyes/calibrate.py $r $3
$P test/drums-eyes/export.py $r $n/$2.eye $2
node test/drums-eyes/check-net.mjs $n $2
cp $n/$2.eye src/drums/eyes/net/$k.eye; node test/drums-eyes/pack-weights.mjs
