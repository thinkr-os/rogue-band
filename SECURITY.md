# Security

Please report security problems privately: **Security > Report a vulnerability** on this repository. Do not open a public issue for them.

The game is a page that runs on your own computer. It has no server. It goes online in one case only: when the player presses a button under Better Notes (`src/stems/get`) or in `Full band setup.html`, it fetches model files from huggingface.co and checks every one against a known SHA-256 before using it. The drum camera's pictures never leave the page and are never saved. The most interesting places to look are the readers for files from strangers: audio tags, `.chart`, `.mid`, `.sng` and `.zip` in `src/library`.

Download the game only from this repository's releases. Each release lists the SHA-256 of its zip, and the files inside should be the ones `npm run release` makes from the tagged code.
