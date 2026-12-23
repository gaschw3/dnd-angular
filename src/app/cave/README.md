# The cave

The MUD-style text adventure under the 404 page (also at `/cave`). No set goal: you poke around, and leave by whichever way out you can find.

| Where | What |
|---|---|
| `cave.component.*` | The terminal: typing, the log, command history, and the map and pack beside it once you've looked at them |
| `site-link.ts` | The only file that touches the rest of the site: pages, the spell list, spell effects, saving |
| `engine/` | The rules engine without any specific 'game-item' info |
| `world/` | The cave and thing therein: rooms, items, the grue, what spells do |

`engine/` never imports `world/`, or Angular. (lint enforced)

## How a command is handled
1. Anything external that might stop a command goes first (`before`): the world, then things in the room or your pack, then the room.
2. Then the first detected match goes: the 'thing' named, the tool used on it, the room, or the verb's default lastly.
3. If it took time, anything external that needs it gets a turn (`after`).

An answer is text, or a function that returns text. Returning `null` means "no reaction", so processing can go on. Functions get a `ctx` and change `ctx.state` directly; it's a copy until the turn is done.

In the dark only what you carry is in reach, so verbs don't check for light themselves.

## Adding things
- **A room:** add an id to the area's list in `world/ids.ts`, then add the room to the area's file. 
- **A thing:** the same; add an ide to the area's list of things, then add it to the `things` of the room it starts in. Mark it `fixed` if it's part of the room. Every word a player uses has to fit, so give `words` alternate options for the same thing.
- **An area:** a pair of lists in `world/ids.ts`, a file like `upper-cave.ts`, and a line each for rooms and things in `world/index.ts`.
- **A verb:** its name in `VerbName` (`engine/types.ts`) and an entry in one of the files in `engine/verbs/`. Existing things keep working, and can react to it with `on`.
- **What a spell does:** add it to a tag in `world/spell-tags.ts`. Things and rooms react to tags with `spells`; `spell-replies.ts` answers by default. Damage types, and `harm` for any damage at all, come from the spell list JSON.
- **A way out:** add its id in `world/ids.ts` and its address in `world/ways-out.ts`. `link-integrity.spec.ts` checks that it leads to a real page.

Room positions are `[x, y, level]`, with y growing north and levels going 0, -1, -2 on the way down. The map is drawn from them.

Saves survive small changes: facts, feats and things that are gone are dropped, and new facts get their starting value. Raise `version` in `world/index.ts` when a change would confuse a saved game. Those saves start over, but the explored map is kept.

## Testing by hand
Type `new` for a first visit all over again: small terminal, no save, no map. It only works when running locally. (`restart` is the players' version, and keeps the map.)

## Tests
They check what happens (where you end up, what you've earned), not how it's worded, so prose and prizes can change freely. `world.spec.ts` covers every room and thing automatically; give each area a spec like `upper-cave.spec.ts` for what's particular to it.
