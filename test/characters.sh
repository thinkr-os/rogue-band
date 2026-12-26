#!/bin/bash
# usage: characters.sh <who> <tag> : full + face + torso review shots
export PATH="/c/Program Files/nodejs:$PATH"; cd "$(dirname "$0")/.."
node tools/build.mjs --entry=test/characters.sculpt.js --out=test/out/characters.sculpt.html --dev | grep -v built
B="test/out/characters.sculpt.html?who=$1&gi=${GI:-none}"; O="--until=window.H&&(H.ready||H.errs.length) --wait=900"
node tools/shot.mjs "$B&yaws=0,45,120,180&gap=1.15" --size=1720x900 "$O" --until="window.H&&(H.ready||H.errs.length)" --wait=900 --out=test/out/$2-full.png --eval="({e:H.errs,i:H.info,g:H.gpuMs})" &
node tools/shot.mjs "$B&yaws=${Y1:-18}&key=700&cam=0.1,${HY:-3.25},-0.85,0,${HT:-3.08},-2&fov=36" --size=1000x900 --until="window.H&&(H.ready||H.errs.length)" --wait=900 --out=test/out/$2-face.png &
node tools/shot.mjs "$B&yaws=${Y2:-30}&key=700&cam=0,2.75,0.3,0,2.5,-2&fov=36" --size=1000x900 --until="window.H&&(H.ready||H.errs.length)" --wait=900 --out=test/out/$2-mid.png &
wait
