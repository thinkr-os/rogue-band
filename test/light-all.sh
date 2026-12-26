#!/bin/sh
# test/light-all.sh <folder under test/out/polish/light> [venue ...]   every moment and shot at 3440x1440 in one browser, one sheet per venue. Build first: test/engine.b.sh engine.venue
cd "$(dirname "$0")/.." && export PATH="/c/Program Files/nodejs:$PATH"; F="$1"; O="test/out/polish/light/$F"; mkdir -p "$O"; shift; [ "$1" ] || set -- foundry cathedral coast
SP="${SP:-2:master;9:pit_track;9:lead_low;13:singer_close;20:wide_left;24.6:master;27:crowd_pov;27:drums_front;34:lead_orbit;42:over_crowd;42:bass_low;50:lead_low_l;50:lead_tele;50:lead_low:.5:star}"; Z="${SIZE:-3440x1440}"
node test/light-shots.mjs "v=$(echo "$@" | tr ' ' ,)&tier=${TIER:-high}&scale=.6" "$O" "$Z" "$SP" > "$O/log.txt" 2>&1; grep -v "warning\|raid icons" "$O/log.txt"
for v in "$@"; do python test/light-sheet.py "test/out/polish/light/sheet-$F-$v.jpg" "${COLS:-3}" "${TILE:-1140}" $(echo "$SP" | tr ';' '\n' | awk -F: -v p="$O/$v-${Z%%x*}-" '{print p $1 "-" $2 ($4 ? "-" $4 : "") ".jpg"}') & done; wait
