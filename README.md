<p align="center"><img src="site/media/share.jpg" alt="Rogue Band. Your music. His problem." width="720"></p>

# Rogue Band

Play guitar, drums and vocals to any song you own. There is a roguelike inside.

**[Download the game](../../releases/latest/download/rogue-band.zip)** (11 MB, Windows and Mac; Linux should work but nobody has tried) · unpack it, open `ROGUE BAND.html` in Chrome or Edge, click once, play. Nothing is installed.

**Just want to play? Use the link above**, not the green *Code* button. That one gives you the source code, which has to be built first.

> **There is no music in Rogue Band.** No recordings, lyrics or charts of anybody's songs, only five demo tunes of its own, played by its own code. You bring the rest, and only music you have the right to use.

- **Your own music.** Drop in MP3, M4A, FLAC, OGG or WAV. The game listens to each song and writes the parts on your computer. `.chart`, `.mid` and `.sng` songs work too. Nothing is uploaded.
- **Guitar** with a plastic guitar over USB or the keyboard. **Singing** with any microphone, rap included. **Drums** in the air in front of a webcam, with sticks, pens or nothing in your hands, or on keys. Up to four people at once.
- **Rogue Tour**, the roguelike: three acts through your own library, a route to choose, perks to collect, a Headliner at the end of each act, and mistakes that follow you from song to song.
- **The Come Up**, a story from nobody to the top of the poster, with characters who grow skill trees of their own.
- Five stages, from a foundry to a cabin by the bay. Battles, a practice room that trains what trips you up, and Live Wire, which plays along with whatever your computer is playing.

## The full band

Out of the box, notes are written from the whole mix. Open **Better Notes** in the menu and press the button (100 MB, once), and the game takes songs apart into guitar, bass, drums, keys and voice and charts the real parts. A second button (574 MB) lets it hear the words, so you can sing songs that came without any. Both need a graphics card with WebGPU. `Full band setup.html`, in the zip, does the same into a folder beside the game.

The models come straight from their authors and are not part of this project. Two of them have no clear licence, so they are for your own, non-commercial use: do not pass them on. Details in [THIRD-PARTY.md](THIRD-PARTY.md).

## Build it

Node 22.2 or newer.

```sh
npm ci
npm run build      # → index.html, the whole game in one file. Open it.
npm run watch      # builds again when something changes
npm test
npm run release    # → dist/rogue-band.zip and its SHA-256
npm run site:dev   # the download page (React) at http://localhost:8000
```

**Check your download:** every [release](../../releases/latest) lists the SHA-256 of its zip. `Get-FileHash rogue-band.zip` in PowerShell or `shasum -a 256 rogue-band.zip` on a Mac should show the same one.

The full band works the same way in your own checkout. Or rebuild the packs the long way with `node tools/packs/build.mjs` (needs Python with PyTorch).

## Find your way around

| Where | What |
|---|---|
| `src/analysis`, `src/drums/chart`, `src/vocals/chart` | listening to a song and writing its parts |
| `src/stems` | taking songs apart, in WebGPU, and fetching what that needs |
| `src/drums/eyes`, `src/drums/strike` | the drum camera: where the hands are, and when they hit |
| `src/game`, `src/modes` | rules, scoring, Rogue Tour (`heist` in code), the story. No drawing, runs in Node |
| `src/dungeon` | a deeper tour where songs become dungeons. Unfinished: open the game with `?dungeon` |
| `src/render`, `src/ui` | everything you see. All of it is drawn by code, there are no image or model files |
| `tools`, `site` | build, release, training scripts, the download page |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) is the place to start reading, and [docs/THEME.md](docs/THEME.md) says which words the player reads and which old ones the code still uses. Pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

Copyright (C) 2026 thinkr-os and contributors. [GPL-3.0 or later](LICENSE): use it, change it, share it, and share your changes the same way. It comes without any warranty. Other people's parts are listed in [THIRD-PARTY.md](THIRD-PARTY.md).

Rogue Band is not connected with the makers of any other music game or instrument. Flashing lights, your songs and everything else a lawyer would ask about: [LEGAL.md](LEGAL.md).
