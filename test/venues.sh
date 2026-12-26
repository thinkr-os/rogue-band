#!/bin/sh
# test/venues.sh <query> <prefix> <size> <specs>   build + shots. REAL=1 uses the real engine page.
cd "$(dirname "$0")/.." && export PATH="/c/Program Files/nodejs:$PATH"; P=venues; [ "$REAL" ] && P=venues-real
[ "$NOBUILD" ] || node tools/build.mjs --entry=test/$P.js --out=test/out/$P.html --dev 2>&1 | grep -v built
node test/venues-shots.mjs "$1" "$2" "$3" "$4" "test/out/$P.html" 2>&1 | sed 's#file:///[^ )]*venues[^:]*html[^:]*:##g' | sed 's/,"missing":\[[^]]*\]//' | cut -c1-${COLS:-900} | head -${LINES_MAX:-22}
