# THE WOODSHED — training on riffs, not songs

The player's request: a training mode that is not full songs but **riffs**: train for a particular song, or play riffs generated from your own weaknesses. Read `docs/ARCHITECTURE.md` first. New code lives in `src/training/`.
`src/modes/practice.js` (loop a section of a song, slow it down, drill last misses) stays and is one tool inside this mode.

## What makes it good
- **Straight in, never stops.** Riffs of 1-4 bars flow into each other on the beat with a backing groove. No loading, menus or results screens between riffs; the coach talks in one short line between bars.
- **Every riff is music.** You hear the exact notes you play, on a real-sounding guitar over drums and bass. Miss one and it is missing from the sound. Lanes follow pitch, riffs have a key, a shape, a question and an answer. Never random finger exercises.
- **It rides your edge.** Aim for about 85% success: tempo and density move in small steps after every repetition, up faster than down, and never both at once.
- **It knows you.** Honest, specific and kind: "Blue to orange is costing you. Four bars of that, slower." Never a grade out of nothing: say when there is not enough data yet.

## Ways to train
1. **Tonight's Set**: 5, 10 or 20 minutes, planned for you: warm-up, two or three weaknesses mixed with things you are good at (interleaved, spaced over days), one riff just out of reach, cool-down with a before/after comparison.
2. **Train for a song**: pick any song. It finds the few riffs that decide that song for *you* (repeated material counted once, weighted by how hard it is for your profile), and ladders each: generated stepping stones with the same finger pattern, then the real passage from the real recording, slow to full speed, then joined with its neighbours. Shows a readiness estimate for the song and what is holding it back.
3. **Endless Riff**: generated forever at your edge. Three strikes version with a high score table.
4. **Call and Response**: the game plays a riff, you play it back. Later rounds hide the notes and leave only the sound.
5. **Riff Book**: hand-written named riffs per technique (gallops, trills, pull-off runs, chugs, octave jumps, chord stabs, triplet shuffles, syncopated trap hats, shred rolls, sustain and whammy phrasing…), each with a tempo record and medals. Plus riffs you save from any song.

## Combinations: the core of this mode
The player asked for exactly this: *learn which combinations of notes I am bad at, and let me train them.* Facets (below) describe a player in general. **Combinations are the thing that is measured, shown, chosen and trained.**

A **combo** is 2 to 5 consecutive notes or chords with their kinds (strum, HOPO, tap), what is held through them, and the real time between them. "Green, blue, orange pulled off at 120 ms a note" is a combo. So is "red+yellow to yellow+blue on the off-beat".

- **Learn the combination, not only its parts.** Track combos at several levels: exact, same fingers at another speed, same shape moved along the neck, rhythm only. Predict how often a combo should go wrong from what is known about its parts; it is a *problem combo* when it goes wrong clearly more often than that. So these three are told apart: "you cannot reach orange", "green-blue-orange falls apart although each step is fine", and "fine up to 5 notes a second, gone at 7".
- **Know how it breaks**: which note of the combo fails, and in what way: wrong fret held (and which one was played instead, for example red+yellow where it wanted yellow+blue), early, late, strum missing, pull-off not caught, finger left down, sustain cut short. Different failures get different drills.
- **Know the speed it breaks at**: the fastest pace that still holds about 90%, and the pace the player's songs ask for. The gap between the two is the training goal.
- **Little evidence is not a verdict.** Borrow strength from related combos, show how sure it is, and let old evidence fade so that a beaten combo leaves the list.
- **Bounded**: thousands of combos seen, compact storage, a few microseconds a note.

**Your Nemeses** is what the player sees: their worst combos, worst first, by how much each really costs (how badly it fails × how often it turns up in their songs). Each is drawn as notes, with one plain sentence ("You catch blue but orange arrives late, above 5 notes a second"), current speed against needed speed, trend, the songs it hurts most, and **Train this**.

The player chooses how to train, always:
1. **Fix my worst**: the coach picks and orders the combos.
2. **Pick from the list**: one or several.
3. **Play it in**: play any combination on the guitar and the game captures it, confirms it on screen and trains it.
4. **From a song or a run**: "the combos this song will beat you with", and after a failed song or a lost Heist, the combo that did it, one press away from training it.

How a combo is trained: alone and slow, just under the speed it breaks at → up in small steps → with a note added before and after → moved to neighbouring frets → inside a riff that is real music → in real passages from the player's own songs that contain it → a surprise check another day, unannounced, inside a normal riff. It counts as **beaten** when it holds at the speed the songs need, on two different days, in context. Then it says so, and shows the before and after.

## The skill profile
Learned from **every note played in every mode** (songs, Heist, battles, training), not from a test. Facets at least: each lane; every lane-to-lane move; hand shifts; chord shapes and chord changes; strumming speed; HOPO up, down and trills; taps; sustains, overlaps and releases; whammy; 8ths, 16ths, triplets, swing, off-beats, rests and re-entries; rolls; open notes; staying power on long streams; recovery after a miss; timing bias (rushing or dragging) and spread.
Each facet has a level relative to tempo/density, a confidence that grows with evidence and fades with time, and a trend. A single miss is blamed on the right facets (compare with what was hit around it), never on everything at once.
Training gives no stat power anywhere else, so it is never a chore for the roguelike. It may show the player how ready they are for a scouted Heist song.

## Contract (`src/training/index.js`)
```
Riff { id, name, bpm, bars, beatsPerBar, swing, key, style, techniques:[facetId], level,
       notes: Note[]        // t in seconds from the riff's first beat at `bpm`
       pitches: number[][]  // MIDI notes sounding for notes[i], same length as notes
       source: 'generated'|'book'|'song', song?: {songId, start, end} }
Combo { id, notes:[{lanes, kind, gapMs, dur}], problem 0..1, sure 0..1, expected, actual, breaksAt (notes/s), needed (notes/s), fails:{index, how, instead?}, cost, trend, songs:[{songId, count, missed}], text, state:'new'|'working'|'beaten' }
Combos:   nemeses(n, {songId?}) → Combo[] · get(id) · capture() → records what is played on the guitar until a pause, → Combo · inChart(chart, difficulty) → where each problem combo occurs · blame(session) → the combo behind a failed song · drill(comboIds) → plan for Coach
Skills:   observe(session, {songId, mode}) attaches to any GameSession · profile() → view-model · weakest(n) · estimate(chart, difficulty) → {ready 0..1, holdingBack:[…]} · plain JSON state
Generator: makeRiff({facets, level, bpm, style, key, seed, difficulty}) → Riff · variations(riff, n) · steppingStones(passage, skills) → Riff[] · songRiffs(chart, difficulty, skills) → ranked passages
Coach:    plans and adapts: new Coach({skills, library, profile}) .start({kind:'combos'|'set'|'song'|'endless'|'echo'|'book', …}) · next(lastResult) → Riff + coach line · finish() → summary
Player:   createRiffPlayer({audio}) → same clock interface as AudioEngine (songTime, songTimeAt, bands, setGuitarMuted, whammy, pause, resume, stop) · queue(riff, {bpm, listenFirst}) renders the parts and schedules them gapless on the bar · chart (growing, Chart-shaped, live) · on('riff'|'bar'|'needRiff')
Trainer:  createTrainer({audio, library, profile, analyzeSong}) ties it together for the app: start(plan) → {clock, chart}; on('riff'|'coach'|'summary'|'state'); attach(session)
```
Ownership: `src/training/brain/` (combos, skills, generator, coach, riff book) and `src/training/sound/` (arranging, rendering, gapless player). `src/training/index.js` and `trainer.js` belong to the brain engineer.
