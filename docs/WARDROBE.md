# The wardrobe

Every one of the seven characters can be dressed. Five slots: **body** (outfit), **head** (hat, mask, horns, helmet), **extra** (neck, belt, back), **dye** (colours) and **pattern** (cloth). What they always wore is the default of every slot (`own`, `plain`) and looks exactly as before: `node test/characters.build.mjs --detail=1.12` must keep printing the same fingerprints for all seven.

## How it fits together
| what | where |
|---|---|
| Which pieces exist, their names and words. Pure data, no geometry | `src/render/characters/wardrobe/` (`<who>.js`, `extras.js`, `dyes.js`, `index.js`) |
| The shapes | `cast/<who>.js`, or files beside it called `cast/<who>-<something>.js`; extras for everybody in `cast/extras/` |
| Prices, conditions, who has what on | `src/modes/closet.js` (`TERMS`, `DEEDS`), `Closet` in `src/modes/shop.js` |
| In the save | `v.wardrobe[who] = {body, head, extra, dye, pattern}`; owned pieces are ids in `v.owned` like everything else |
| To the stage | `profile.look().wear = {who: only what differs}` → `createBand({look})`, `createVillain(id, {wear})`; the song request carries it as part of `look` |

- Item ids: `body:vane.surgeon` for a piece made for one character, `extra:scarf`, `dye:moss`, `pattern:tartan` for what fits everybody.
- `buildCharacter(who, {detail, wear})` runs in the worker, sculpts **only what is worn**, and is cached per character, detail and shape (`characterData`). A character reads `S.wear.body`, `S.wear.head`, `S.wear.extra`. When `S.wear.extra` is not one of its own (it is `none` or a shared one), it leaves its own extra away and `cast/extras/` puts the shared one on afterwards. Every body has to look right with every head and every extra.
- Colour never needs sculpting. Every vertex carries a **role** (`ROLE` in `build/mats.js`: main, second, leather, metal, or none for skin, bone, masks, glass, straw) and a **shade** (how light it is against its own material). `build/dye.js` turns those into new colours in milliseconds. Roles come from the material presets; say `tint(M.x, {role: ROLE.second})` where the preset guesses wrong, or set `s.role` (and `s.base`, the luminance of its colour) in a `paint` that draws another cloth. A role never changes how the undyed clothes look.
- The role is also in the fourth number of the tangent (16 per role, 127 = none), so the material can draw patterns on the right cloth.
- `S.outline(y)` tells an extra how far out the clothes already reach at a height, sheets included.

## Rules for a piece
- Different in **silhouette or colour from the back of a stage**, not a shade. `test/wardrobe.<who>.test.mjs` measures it.
- The villain stays who they are: Vane is a doctor with a beak-like menace, Hollow keeps the vow, Static has a visor, Gorehorn is a beast. Horror-poster villainy, everybody clothed, nothing sexualised. No real brands, bands, teams or people.
- **No more triangles than their usual clothes**, no more than 24 extra bones, about the same sculpting time. One mesh, one draw call, no new materials.
- It has to survive playing: guitar in front, strap over the left shoulder, arms up, jumps, drums (Boiler, Gorehorn), singing (Vesper, Static, Vane).
- Names: two to four words, at most 26 characters. Text: one dry, short line, at most 100 characters, no em or en dashes. East Coast Canada and British jokes are welcome.

## Tests and pictures
- `node --test test/wardrobe.<who>.test.mjs`: every piece alone, then full sets while playing. `test/wardrobe.lab.mjs` holds the checks; do not loosen them, say so if one is wrong.
- `node --test test/wardrobe.test.mjs`: owning, earning, wearing, saving, words.
- `node test/wardrobe.shots.mjs <folder> name="f=vane;vane/dye:moss;vane/body:x,head:y&yaw=20"`: the bench. `--stage wide="villain=vane&wear=vane/dye:moss;boiler/dye:royal&t=33&crowd=0"`: a real stage. Look at them yourself, at 3440x1440 and 1512x982.

## Who owns what
Only change files you own. If you need something from a neighbour, say so in your report.

| Team | Files |
|---|---|
| 1 Vane and Stitch | `cast/{vane,stitch}*.js`, `wardrobe/{vane,stitch}.js` |
| 2 Boiler and Gorehorn | `cast/{boiler,gorehorn}*.js`, `wardrobe/{boiler,gorehorn}.js` |
| 3 Hollow, Static, Vesper | `cast/{hollow,static,vesper}*.js`, `wardrobe/{hollow,static,vesper}.js` |
| 4 Colours, patterns, extras for everybody | `wardrobe/{dyes,extras}.js`, `cast/extras/*`, `build/dye.js`, `pattern.js` (new), `material.js`, the constructor of `Figure` |
| 5 Unlocks and the wardrobe screen | `src/modes/{closet,shop,catalog,profile,save,extras,types}.js`, `src/ui/screens/{wardrobe,shop,heist-hub,heist-crew,index}.js`, `src/ui/css/wardrobe.css`, `src/ui/art/goods.js` |
| 6 Live 3D picture, dressing the stage, loading | `src/app.js`, `src/main.js`, `src/render/closet/*` (new), `band.js`, `roster.js`, `characterData` in `figure.js`, `src/modes/heist/heist.js` (only the `look` of a request), `src/render/engine/*` only where there is no other way |
| Lead | `wardrobe/index.js`, `cast/index.js`, `build/{mats,sculpt}.js`, `test/wardrobe.lab.mjs`, this file |

Nobody touches `src/render/highway/*`: the neck and the notes stay exactly as they are.

## Between teams 5 and 6: the live picture
`app.previewLook(item | null)` returns `true` when the engine draws the thing in `ui.viewport` (a rectangle in CSS pixels, or null), so the printed picture stays away. `null` ends it. Items:
- `{kind: 'wear', who, wear: {body, head, extra, dye, pattern}, slot}`: that character, dressed like that, turning slowly; `slot` says where to look (head: closer to the face, and so on). Called again on every step of the cursor, also for things not owned; the newest call wins, and the old figure stays until the new one is ready.
- `{kind: 'villain', key}` in their own saved clothes, `{kind: 'guitar', key}` in the hands of whoever is the lead. Anything else returns false.

`app.redress()` puts the band of the menu stage into what the save says now, without rebuilding the place. The app calls it by itself when the player leaves the wardrobe or the shop with something changed.
`look.cast = {lead?, bass?, singer?, drums?}` (villain ids) says who is on stage where, when a crew brought their own; the rest are filled in as always.

## The pieces
Keys are fixed, so prices and screens can be made at the same time as the shapes. Names and words are for the team that sculpts it; the idea may be bent if something better comes out, the key may not. All of this comes on top of `own`.

| who | body | head | extra |
|---|---|---|---|
| vane | `surgeon` bone-white theatre gown, stained rubber apron, no coat tails · `oilskin` long yellow fisherman's oilskin · `consultant` tweed waistcoat, rolled sleeves, narrow trousers | `stovepipe` very tall top hat · `souwester` yellow, drooping at the back · `nightcap` long, with a bobble. The beaked mask stays under all of them | `bag` doctor's bag on the hip or back |
| stitch | `guy` the Guy from Bonfire Night, somebody's Sunday suit, stuffed · `dungarees` checked shirt, potato harvest · `crowcoat` long coat of crow feathers | `pumpkin` a lit pumpkin for a head · `nest` bowler hat with a nest in it · `bucket` tin bucket | `crow` on the right shoulder |
| boiler | `diver` deep-sea diving suit, Halifax Harbour · `hivis` orange site jacket with grey bands · `sunday` waistcoat, sleeve garters, watch chains | `copper` diving helmet with portholes · `kettle` an enormous kettle · `welder` hard hat and welding mask. The fire stays visible, and something smokes | `coal` sack or scuttle on the back |
| gorehorn | `plaid` great kilt, tartan over one shoulder · `iron` black plate armour · `cardigan` his nan's, enormous, elbow patches | `antlers` moose · `crown` iron crown, one horn broken off · `bobble` knitted hat with holes for the horns | `teaspoons` the collection, worn as a bandolier |
| hollow | `cope` bone and gold vestments · `keeper` lighthouse keeper's oilcloth cloak · `pilgrim` short sackcloth tunic, leggings, rope | `mitre` · `bellhelm` an iron bell with slits · `lantern` the face inside an iron lantern | `bell` a great bell on the back |
| static | `duster` long coat, split at the back · `racer` padded white racing suit with stripes · `bomber` huge fur collar, wide sleeves | `television` a television, her visor is the screen · `aviator` leather flying cap, visor as goggles · `spikes` tall crest of cable spikes. The visor always works | `jerrycan` on the back |
| vesper | `mourning` high collar, huge upper sleeves, black · `ringmaster` red and gold, striped tails · `harlequin` diamonds and a pierrot ruff | `ship` tower of a wig with a ship in it · `tricorn` with a veil at the back · `candles` a crown of lit candles | `key` great wind-up key between the shoulder blades |

For everybody. Extras: `none`, `scarf` long knitted football scarf in nobody's colours, `chain` a mayor's chain, `ruff` Elizabethan, `sash` tartan, `lifebuoy` on the back, `lobsterpot` on the back with a tenant, `amp` a small amplifier on the back, `gull` on the right shoulder, eyeing somebody's chips.
Dyes: `own`, `oxblood`, `moss`, `royal`, `bone`, `soot`, `mustard`, `rust`, `harbour` (teal), `plum`, `salmon`, `fog`, `hivis`, `gold`. Patterns: `plain`, `tartan`, `pinstripe`, `houndstooth`, `gingham`, `argyle`, `hazard`, `deckchair`, `polka`.
