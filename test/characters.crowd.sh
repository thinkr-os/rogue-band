#!/bin/bash
# usage: characters.crowd.sh "<query>" <tag> ["<query>" <tag> ...]   (NOBUILD=1, SIZE=WxH)
export PATH="/c/Program Files/nodejs:$PATH"; cd "$(dirname "$0")/.."
[ -z "$NOBUILD" ] && node tools/build.mjs --entry=test/characters.crowd.js --out=test/out/characters.crowd.html --dev | grep -v built
while [ $# -gt 0 ]; do node tools/shot.mjs "test/out/characters.crowd.html?gi=${GI:-none}&$1" --size=${SIZE:-1900x1000} --until="window.H&&(H.ready||H.errs.length)" --wait=${W:-700} --out=test/out/$2.png --eval="JSON.stringify({e:H.errs,i:H.info,s:H.stats})" 2>&1 | grep -v "waited\|^$\|^shot\|warning" & shift 2; done; wait
