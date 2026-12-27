#!/bin/bash
# Turns what capture.mjs filmed (sixty pictures a second) into the clips of the download page.   bash tools/site/encode.sh [scene …]
# The end of each clip fades into its beginning, picture and sound, so the loop has no jump.
set -e; cd "$(dirname "$0")/../.."; IN=test/out/site; OUT=site/media; mkdir -p "$OUT"
clip() { # scene width quality fade
  local s=$1 w=$2 q=$3 x=$4 n len snd=() map=() af=""; n=$(ls "$IN/$s"/*.jpg | wc -l); len=$(awk "BEGIN{print $n/60-$x}")
  local vf="[0:v]scale=$w:-2:flags=lanczos,format=yuv420p,split[a][b];[a]trim=start=$x,setpts=PTS-STARTPTS[a];[b]trim=end=$x,setpts=PTS-STARTPTS[b];[a][b]xfade=duration=$x:offset=$(awk "BEGIN{print $len-$x}"),format=yuv420p[v]"
  if [ -f "$IN/$s/song.wav" ]; then snd=(-ss "$(cat "$IN/$s/from.txt")" -t "$(awk "BEGIN{print $n/60}")" -i "$IN/$s/song.wav"); map=(-map "[s]" -c:a aac -b:a 160k); af=";[1:a]asplit[c][d];[c]atrim=start=$x,asetpts=PTS-STARTPTS[c];[d]atrim=end=$x,asetpts=PTS-STARTPTS[d];[c][d]acrossfade=d=$x[s]"; fi
  ffmpeg -hide_banner -loglevel error -y -framerate 60 -i "$IN/$s/%05d.jpg" "${snd[@]}" -filter_complex "$vf$af" -map "[v]" "${map[@]}" -r 60 -c:v libx264 -crf "$q" -preset slow -profile:v high -movflags +faststart "$OUT/$s.mp4"
  ffmpeg -hide_banner -loglevel error -y -i "$OUT/$s.mp4" -frames:v 1 -c:v libwebp -quality 78 "$OUT/$s.webp"
}
three() { # the film behind the title is three shots on three stages, 4.2 s each:
  # node tools/site/capture.mjs hero --size=1600x900 --film=4.2 --at=22   --out=test/out/site/hero-1 --venue=cabin   --shot=lead
  # node tools/site/capture.mjs hero --size=1600x900 --film=4.2 --at=26.2 --out=test/out/site/hero-2 --venue=lookout --shot=singer --hours=6.5
  # node tools/site/capture.mjs hero --size=1600x900 --film=4.2 --at=30.4 --out=test/out/site/hero-3 --venue=foundry --shot=drums
  local n=0 f; mkdir -p "$IN/hero"; rm -f "$IN"/hero/*.jpg; for f in "$IN"/hero-1/hero/*.jpg "$IN"/hero-2/hero/*.jpg "$IN"/hero-3/hero/*.jpg; do n=$((n + 1)); cp "$f" "$IN/hero/$(printf %05d $n).jpg"; done
}
back() { # the band behind the playable riff: it follows the riff, so it neither loops nor makes a sound
  ffmpeg -hide_banner -loglevel error -y -framerate 60 -i "$IN/back/%05d.jpg" -vf "scale=1280:-2:flags=lanczos,format=yuv420p" -c:v libx264 -crf 31 -preset slow -profile:v high -g 60 -movflags +faststart "$OUT/back.mp4"
  ffmpeg -hide_banner -loglevel error -y -i "$OUT/back.mp4" -frames:v 1 -c:v libwebp -quality 76 "$OUT/back.webp"
}
for s in ${@:-hero guitar sing drums back}; do case $s in
  back) back;;
  hero) three; clip hero 1600 27 0.6; ffmpeg -hide_banner -loglevel error -y -i "$IN/hero/00037.jpg" -vf "crop=675:900:790:0,scale=780:-2:flags=lanczos" -c:v libwebp -quality 80 "$OUT/stage-phone.webp";;
  guitar) clip guitar 1600 29 0.4;;
  drums) clip drums 1280 30 0.4;;
  *) clip "$s" 1280 27 0.4;;
esac; done
# the still pictures: how each one is taken stands at the top of stills.mjs
for p in tour quick come band shed skills better cabin lookout pad; do [ ! -f "$IN/$p.png" ] || ffmpeg -hide_banner -loglevel error -y -i "$IN/$p.png" -c:v libwebp -quality 80 "$OUT/$p.webp"; done
ls -la "$OUT"
