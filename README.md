# MH Tri Equipment Set Finder

Pick the armor skills you want; the app searches every combination of Monster Hunter Tri armor, talismans
and decorations for sets that activate them. Built on the MH3U Equipment Set Finder.

Game data was extracted from the Wii disc for the US version.

Every set is totalled a second time by separate code (`docs/engine.js`, through `docs/guard.js`) before it is shown.
A set that fails that check is dropped, counted in the status line and logged to the console.

## Rules read from the game

- At most 8 skills are active. The game walks the skill trees in order and keeps the first 8; a tree whose step
  has no skill (Handicraft at 10) takes no place.
- Torso Up multiplies the chest's points, its decorations included, by 1 + the worn pieces that carry it.
- A Blademaster weapon has 0-3 slots. A bowgun is a frame, a barrel and a stock: the stock has 0-2 slots and the
  barrel 0-1, each on its own, so a decoration cannot span the two.

## Talismans

The talisman is the sixth part of a set. **Talismans** chooses which a search may use:

- **None** no talisman;
- **Slotted** any talisman, for its slots alone (shown as "Any Talisman" with 1, 2 or 3 slots);
- **1-Skill** also talismans with one skill;
- **2-Skill** every talisman;
- **User** only the talismans you enter (Add a talisman), whatever they are.

The game seeds its charm generator with one fixed value, so there is one table and nothing to choose.
`docs/talisman-engine.js` is the MH Tri Charm Tables app's generator; `docs/talismans.js` turns its rows into parts.
Each armor combination is listed once, with the talisman given by the most charm rolls that completes it, or with
none when none is needed. Pin a talisman to search with your own.

A talisman is searched only once a charm that can turn into it can be got at the chosen quest levels (Mystery
Charm: Village 2 stars or City 1 star; Shining Charm: Village 4 or City 2; Timeworn Charm: City 4). A talisman you
enter or pin is yours at any level.

## Run

    node scripts/dev-server.mjs 8145

Plain JavaScript, no build step, served from `docs/`.

## Data

    node scripts/build-data.mjs       # docs/data/*.js from mh-rom-tools/out/tri and the Charm Tables app's data.js

The bundle in `mh-rom-tools/out/tri` is a copy of what `MHTri-Extract/tools/build_tri_equip.py`,
`build_tri_quests.py` and `build_tri_drops.py` read from the game's own tables. `docs/data/build-report.txt` lists what is assumed or not known.

## Tests

    node scripts/test-engine.mjs        # the checker
    node scripts/test-search.mjs        # solver vs brute force on small tables, then real requests

## Known limits

- Quest-level limits (Village 1-6 stars, City 1-6 stars) are worked out per piece and per decoration from the
  game's quest, monster and gathering data by `scripts/ranks.mjs`. The assumptions are listed at the top of that
  file and in the build report.
- A piece with a material that has no source there (Arena coins, trade and farm items) is uncertain. It opens no
  earlier than its sourced materials allow and no earlier than its name's suffix does: a name ending "+" (the
  High Rank version of a set) from City 4 stars, at any Village level; any other name from Village 1 star or
  City 1 star. A piece whose materials all have a source keeps the level worked out. The build report lists the
  uncertain pieces whose level this changed.
- 15 pieces have no smithy recipe (the game gives them another way); they are searched at any level and their
  materials show as N/A. **Uncraftable armor** set to No leaves them out of a search, unless one is pinned.
- The top defense shown is the higher of the two top upgrade levels the game has.
- "Given by the most charm rolls" counts every charm alike.
