#!/bin/bash
# build + shot helper: test/engine.sh "<query>" <name> [size] [extra shot args...]
export PATH="/c/Program Files/nodejs:$PATH"; cd "$(dirname "$0")/.."
q="$1"; n="$2"; sz="${3:-1290x540}"; shift 3 2>/dev/null
DEF='(()=>{const e=H.engine,p=e?e.profiler.report():undefined;return JSON.stringify({errs:H.errs.slice(0,6),s:e&&Object.fromEntries(Object.entries(e.stats).map(([k,v])=>[k,+(+v).toFixed(2)])),gi:H.gi&&[H.gi.triangles,H.gi.voxels,Math.round(H.gi.ms)],compileMs:Math.round(H.compileMs),passes:p})})()'
[ -z "$EVAL" ] && EVAL="$DEF"
node tools/shot.mjs "test/out/${PAGE:-engine}.html?$q" --size=$sz --wait=${WAIT:-1500} --until="window.H&&(H.ready||H.errs.length)" --out=test/out/engine-$n.png --eval="$EVAL" "$@" 2>&1 | grep -v "powerPreference option" | cut -c1-${CUT:-700} | head -${LINES_MAX:-40}
