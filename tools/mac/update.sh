#!/bin/bash
# ROGUE BAND on the Mac: fetch the newest version, build it, put it in place. If anything goes wrong the game stays exactly as it is.
#   bash update.sh            everything lives in ~/code/rogue-band-player: index.html (the game), packs/ and chrome/ (never touched), source/ (this script's own copy)
#   back:  bash update.sh back     the version before
# It also puts "Update ROGUE BAND.command" on the Desktop, so next time a double click is enough.
G="${RB_PLAYER:-$HOME/code/rogue-band-player}"; S="$G/source"; URL="${RB_FROM:-$(git -C "$(dirname "$0")" remote get-url origin 2>/dev/null)}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin" GIT_TERMINAL_PROMPT=0
say() { printf '\n%s\n' "$1"; }; stay() { say "$1 Nothing was changed, the game you have still works."; rm -f "$G/index.new.html"; exit 1; }
main() {
  [ -f "$G/index.html" ] || stay "I cannot find the game in $G."
  if [ "$1" = back ]; then [ -f "$G/index.before.html" ] || stay "There is no older version."; cp "$G/index.html" "$G/index.new.html" && mv "$G/index.before.html" "$G/index.html" && mv "$G/index.new.html" "$G/index.before.html" && rm -f "$G/version.txt"; say "The version before is back. Press Command+R in the game."; return; fi
  command -v node >/dev/null || PATH="$PATH:$(dirname "$(zsh -lic 'command -v node' 2>/dev/null | tail -1)")"; command -v node >/dev/null || stay "Node is missing, so I cannot build."
  say "Looking for a newer version..."
  if [ ! -d "$S/.git" ]; then rm -rf "$S.tmp"; git clone -q --branch main "$URL" "$S.tmp" && mv "$S.tmp" "$S" || { rm -rf "$S.tmp"; stay "The server did not answer. Is there internet?"; }; fi
  git -C "$S" fetch -q origin main || stay "The server did not answer. Is there internet?"
  new=$(git -C "$S" rev-parse --short origin/main); [ "$(cat "$G/version.txt" 2>/dev/null)" = "$new" ] && { say "You already have the newest version ($new)."; return; }
  git -C "$S" checkout -q --detach -f origin/main || stay "The new version could not be unpacked."
  lock=$(cksum < "$S/package-lock.json"); if [ ! -e "$S/node_modules" ] || [ "$(cat "$S/.git/rb-lock" 2>/dev/null)" != "$lock" ]; then say "Fetching the building blocks..."; (cd "$S" && npm ci --silent --no-audit --no-fund) || stay "The building blocks could not be fetched."; echo "$lock" > "$S/.git/rb-lock"; fi
  say "Building..."; (cd "$S" && node tools/build.mjs --out="${RB_OUT:-$G}/index.new.html" >/dev/null) || stay "The new version did not build."
  [ "$(wc -c < "$G/index.new.html")" -gt 8000000 ] && tail -c 200 "$G/index.new.html" | grep -qi '</html>' || stay "The new version came out broken."
  cp "$G/index.html" "$G/index.before.html" && mv "$G/index.new.html" "$G/index.html" && echo "$new" > "$G/version.txt" || stay "The new version could not be put in place."
  D="$HOME/Desktop"; if [ -d "$D" ]; then printf '#!/bin/bash\nbash "%s/tools/mac/update.sh"\necho; read -n 1 -s -r -p "Press any key to close."\n' "$S" > "$D/Update ROGUE BAND.command" && chmod +x "$D/Update ROGUE BAND.command"; fi
  say "Done: version $new, $(git -C "$S" log -1 --format=%cr). Press Command+R in the game, or start it."
}
main "$@"; exit $?
