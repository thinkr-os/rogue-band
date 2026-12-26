# THE HIGHWAY

**The original guitar neck stays.** A round redesign was built, played and rejected, because it made the spacing inconsistent. Do not change the neck's shape, perspective, spacing, note size, speed or strike line. Every guitar may bring its own artwork (`src/modes/rigs.js` → `render/highway/looks.js`), on the same neck.

Ideas from that version may only come back one at a time, as a setting that is off by default, after the player has seen a picture and said yes: quieter fret buttons, rounder notes, thinner rails.

What must hold: the highway is drawn at every refresh of the display (`engine.present`), notes are placed for the refresh's own timestamp (`show.draw`), and nothing on the neck outranks the next notes.
