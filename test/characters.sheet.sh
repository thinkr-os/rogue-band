#!/bin/bash
# usage: characters.sheet.sh "<query>" <tag> ["<query>" <tag> ...]   (NOBUILD=1 to skip the bundle, SIZE=WxH)
export PATH="/c/Program Files/nodejs:$PATH"; cd "$(dirname "$0")/.."
[ -z "$NOBUILD" ] && node tools/build.mjs --entry=test/characters.sheet.js --out=test/out/characters.sheet.html --dev | grep -v built
while [ $# -gt 0 ]; do node tools/shot.mjs "test/out/characters.sheet.html?gi=${GI:-none}&$1" --size=${SIZE:-2400x700} --until="window.H&&(H.ready||H.errs.length)" --wait=${W:-700} --out=test/out/$2.png --eval="JSON.stringify({e:H.errs,i:H.info})" 2>&1 | grep -v "waited\|^$\|^shot" & shift 2; done; wait
