# The cave

The MUD-style text adventure under the 404 page (also at `/cave`). No set goal: you poke around, and leave by whichever way out you can find.

| Where | What |
|---|---|
| `cave.component.*` | The terminal: typing, the log, command history, and the map and pack beside it once you've looked at them |
| `site-link.ts` | The only file that touches the rest of the site: pages, the spell list, spell effects, saving |
| `engine/` | The rules engine without any specific 'game-item' info |
| `world/` | The cave and things therein: rooms, items, monsters, combat, the grue, what spells do |

`engine/` never imports `world/`, or Angular. (lint enforced)

## How a command is handled
1. Anything external that might stop a command goes first (`before`): the world, then things in the room or your pack, then the room.
2. Then the first detected match goes: the 'thing' named, the tool used on it, the room, or the verb's default lastly.
3. If it took time, anything external that needs it gets a turn (`after`).

An answer is text, or a function that returns text. Returning `null` means "no reaction", so processing can go on. Functions get a `ctx` and change `ctx.state` directly; it's a copy until the turn is done.

In the dark only what you carry is in reach, plus anything that says otherwise with `inTheDark`, so verbs don't check for light themselves. A verb can also turn into another one there (`blind`), like searching into feeling around.

Anything the game asks should take a bare answer. `ctx.ask` is for a question ("Throw it at what?"), and `ctx.offer` for something you can say yes to ("3 gold and I go first"). If saying nothing is an answer too, give the room a `silence`: the command that pressing Enter stands for while the question is open. It stays open while you look around.

No command leaves the page, since the navbar's always there. `leave` and `exit` mean walking out of the room or putting something down. Only a way out or a spell navigate you away, and a way out waits for Enter first.

## Adding things
- **A room:** add an id to the area's list in `world/ids.ts`, then add the room to the area's file. An exit goes by the name of the room it leads to, and anything else its description calls it goes in `called`, like a tunnel or stairs.
- **A thing:** the same; add an id to the area's list of things, then add it to the `things` of the room it starts in. Mark it `fixed` if it's part of the room. Every word a player uses has to fit, so give `words` alternate options for the same thing. That includes whatever its own description says is there to grab, like a purse. Words that only fit at times go in `called`. Anything else a description mentions gets "There's nothing special about" it.
- **Treasure:** wrap the thing in `treasure()` (`world/treasure.ts`) if it turns into gold when you take it. That keeps track of whether you've had it, and `isLooted()` is there for descriptions that change once it's gone. It can have something in the way (`stops`) or something come of it (`then`).
- **A fact:** add it to its area's facts in `world/ids.ts`, and its starting value to the area's file. It's kept under the area's name (`facts.oldHalls.door`), so another area can have a `door` too. Only what every area shares goes straight in `facts`.
- **A secret door:** give the exit a `hidden` that checks a fact. Until it's found, the exit isn't on the map or in any list, and walking that way is a wall. A `blocked` exit is one you can see but can't use yet, and it can also drop you somewhere else, like a pit.
- **A monster:** its numbers and wording go in `world/monsters.ts`, and `creature('goblin')` turns them into a thing you can fight. Add its id to `MonsterId`. The ones in `WANDERERS` turn up on their own below the upper cave, or wherever you rest outside of camp, and `VEINS_WANDERERS` in the Veins. Mark it `peaceful` if it starts out minding its own business, `inert` for as long as it's only a statue, and `eyeless` if the ring shouldn't hide you from it. `stuns`, `douses` and `drains` are for what a hit does besides the damage.
- **An area:** a pair of lists and an interface for its facts in `world/ids.ts`, a file like `upper-cave.ts`, and a line each for facts, rooms and things in `world/index.ts`.
- **A verb:** its name in `VerbName` (`engine/types.ts`) and an entry in one of the files in `engine/verbs/`. Existing things keep working, and can react to it with `on`. If a spell's name starts with the word, add the spell to `likeCommands` in `world/spell-replies.ts`, or typing just its name won't cast it. (`world.spec.ts` checks.)
- **What a spell does:** add it to a tag in `world/spell-tags.ts`. Things and rooms react to tags with `spells`; a thing gets asked about spells that aren't aimed at anything too, so check `ctx.direct` if it should only answer for itself. `spell-replies.ts` answers by default. Damage types, and `harm` for any damage at all, come from the spell list JSON. A spell's name works without `cast`, with or without a target after it, as long as it doesn't read as a command first. The list only loads once someone goes to cast something, so a thing that looks through it itself needs `needsSpells`.
- **A feat:** add its id in `world/ids.ts`, and its points and its name for the journal in `world/index.ts`. Then call `ctx.earn()`.
- **A way out:** add its id in `world/ids.ts`, and its address and its name for the journal in `world/ways-out.ts`. `link-integrity.spec.ts` checks that it leads to a real page. A room's exit can lead to it with `out`; anything else, like a lift, uses `climbOut()` (`world/past.ts`), which can also say what a list page should be filtered by. If you add filters, add them to the link check too.

## The terminal
Tab completion is `engine/completion.ts`. It only offers things the game has mentioned this delve, so it can't give away what you haven't found.

A line's `kind` sets how it looks. Anything that hurts or threatens you is `danger`, and gaining gold or points is `reward`. A reply that adds to your gold is marked by itself, and so is what a spell does (`magic`). 

`highlight.ts` picks out parts of a line, like speech in double quotes, writing in capitals, gold and a room's exits, so none of that needs markup in prose.

On a touch screen the game covers the page when you tap the prompt, sized to whatever the keyboard leaves (`fillScreen()`). A reply that's still too long shows from with a `--more--` beside the prompt. Earlier commands, bold exits and help commands can be tapped to fill the prompt, and `[map]` / `[pack]` buttons show once you've looked at them.

`score` is for this delve. `journal` counts the feats and ways out from every delve, which are saved with the explored map.

## Danger
`world/combat.ts` has hit points, mana, fighting, resting and wandering monsters. Anything that hurts you goes through `hurt()`, and running out of hit points calls `die()`. Anything that hurts a monster goes through `wound()`, which is told when the damage is fire.

Spells that do damage go by the book: `check` in the spellbook says whether you roll to hit or the monster saves, from the spell list JSON. Saves get harder for monsters every two spell levels, against damage and mind spells alike. A save halves a leveled spell and stops a cantrip, and a spell with no `check` always lands. That's only for monsters. Anything else reacts to every spell cast at it.

`drain()` is a hit that also comes off your maximum hit points. That lasts for the rest of the delve, or until a Greater Restoration. `vitals()` is the line in the title bar, with a tag for anything that's on you for now.

`world/past.ts` is what one delve leaves for the next: your best haul, and your body with everything that was on it, in the condition you left it. There's only ever one body. It's saved apart from the game like the explored map.

## Good to know
Room positions are `[x, y, level]`, with y growing north and levels going 0 to -4 on the way down. The map is drawn from them.

Saves survive small changes: facts, feats and things that are gone are dropped, and new facts get their starting value, inside an area's facts too. Raise `version` in `world/index.ts` when a change would confuse a saved game. Those saves start over, but the explored map, your body and your best haul are kept. Anything new in `Past` that names a room or thing needs checking in `mendPast`, in case that's gone.

## Testing by hand
Type `new` for a first visit all over again. It only works when running locally. (`restart` is the player version, which keeps the map.)

## Tests
They check what happens, not wording/rewards, so most stuff can change can change freely. `world.spec.ts` covers every room and thing. Each area has a spec like `veins.spec.ts` for interactions particular to it. 

`cave.testing.ts` has shared setup: `dropIn` puts you in a room with needed things, and `untilSeed` tries repeatedly until rolls go your way.
