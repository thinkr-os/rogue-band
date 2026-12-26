#!/bin/bash
# usage: characters.stage.sh "<query>" <tag> ["<query>" <tag> ...]   (NOBUILD=1, SIZE=WxH, EX=--exclusive)
export PATH="/c/Program Files/nodejs:$PATH"; cd "$(dirname "$0")/.."
[ -z "$NOBUILD" ] && node tools/build.mjs --entry=test/characters.stage.js --out=test/out/characters.stage.html --dev | grep -v built
while [ $# -gt 0 ]; do node tools/shot.mjs "test/out/characters.stage.html?$1" --size=${SIZE:-1720x720} --until="window.H&&(H.ready||H.errs.length)" --wait=${W:-600} $EX --out=test/out/$2.png --eval="H.stat?H.stat():JSON.stringify(H.errs)" 2>&1 | grep -v "waited\|^$\|^shot" & shift 2; done; wait
