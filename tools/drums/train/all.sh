#!/bin/sh
# Everything from the simulator to weights that can be tried. Stop and start as you like; it stands still while the player's game is open (guard.py).
#   TRACKS=j-final INIT=c sh tools/drums/train/all.sh <run>      TRACKS: folder of the .joints inside each set of films, INIT: a run to start from, STRIKE_DATA: folder of the clips (data)
# It never touches src/ and never looks at test1. Choose with its numbers (val1, moveval1), then:
#   export.py <run> --on .. .. --calm ..      writes src/drums/strike/weights.js and the fixture of the tests; only when it beats what is there
#   eval.py films:test/out/drums/sim/test1@$TRACKS      once, at the very end
set -e; R=${1:?name of the run}; J=${TRACKS:-j}; PY=test/out/drums/venv-sim/Scripts/python.exe; T=tools/drums/train; D=test/out/drums/strike/${STRIKE_DATA:-data}; L=test/out/drums/strike/runs; mkdir -p $L
$PY $T/data.py validation 384; $PY $T/data.py test 512 --fps 30 --pan 0 --out $D/test30; $PY $T/data.py test 512 --fps 60 --pan 0 --out $D/test60; $PY $T/data.py test 256 --pan 1 --out $D/testpan; $PY $T/checked.py 96; $PY $T/data.py train 12288
F=$(ls test/out/drums/sim/train1/$J/*.joints 2>/dev/null | head -1); $PY $T/train.py $R --copies 16 --tracks $J ${INIT:+--init $INIT} --films $([ -n "$F" ] && echo train1 || echo -) >> $L/$R.log 2>&1
$PY $T/tune.py $R --shards 2 --tracks $J | tee $L/tune-$R.log
