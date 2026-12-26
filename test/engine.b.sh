# test/engine.b.sh [entry] [--min]   builds test/<entry>.js (default engine) to test/out/<entry>.html. Leaves the highway out while its sources are mid-edit.
export PATH="/c/Program Files/nodejs:$PATH"; cd "$(dirname "$0")/.."; n="${1:-engine}"; d="--dev"; [ "$2" = "--min" ] && d=""
echo "export { createHighway } from '../../src/render/highway/index.js';" > test/out/engine.hw.js
for i in 1 2 3 4; do o=$(node tools/build.mjs --entry=test/$n.js --out=test/out/$n.html $d 2>&1 | grep -iE "error|^ +[0-9]+ |Could not" | head -8); [ -z "$o" ] && exit 0; echo "$o" | grep -q "render/engine\|test/engine" && break; [ $i = 2 ] && { echo "building without the highway"; echo "export const createHighway = null;" > test/out/engine.hw.js; }; sleep 3; done; echo "$o"
