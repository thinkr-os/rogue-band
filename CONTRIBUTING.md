# Contributing

Bug reports, fixes and new ideas are welcome. For anything big, open an issue first so nobody builds it twice.

**Before a pull request:** `npm test` passes, `npm run build` works, and you have played a song in the build. Say what you changed and how you checked it. Pictures help for anything visible.

**House rules**

- The game is one HTML file that runs from the disk, offline. No servers, no accounts, no tracking. The game never sends anything anywhere. It only fetches something when the player presses a button for it (Better Notes).
- Nothing may stall a frame while a song plays.
- **Never commit music**, stems, lyrics or charts of real songs, and no model files. Tests use made-up songs.
- Only add art, sounds, fonts, data or code you may share under the GPL, and list it in `THIRD-PARTY.md`. No logos, characters or songs from other games.
- Your contribution is under the project's licence, GPL-3.0 or later, and you keep the copyright in it. Sign your commits off with `git commit -s`. That line says you wrote the change or may pass it on under this licence, as set out in the [Developer Certificate of Origin](https://developercertificate.org/).
