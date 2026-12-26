# Security

Please report security problems privately: **Security > Report a vulnerability** on this repository. Do not open a public issue for them.

The game is a page that runs on your own computer. It has no server and makes no network requests. Only `Full band setup.html` goes online, to huggingface.co, and it checks every file it writes against a known SHA-256. The most interesting places to look are the readers for files from strangers: audio tags, `.chart`, `.mid`, `.sng` and `.zip` in `src/library`.

Download the game only from this repository's releases. Each release lists the SHA-256 of its zip, and the files inside should be the ones `npm run release` makes from the tagged code.
