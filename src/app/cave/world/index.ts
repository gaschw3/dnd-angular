import { COMBAT_FACTS, COMBAT_VERBS, combatAfter, combatBefore, creature, vitals } from './combat';
import { GEAR_FACTS, gear } from './gear';
import { GRUE, grueWatches } from './grue';
import { CaveWorld } from './ids';
import { OLD_HALLS_FACTS, oldHallsRooms, oldHallsThings } from './old-halls';
import { PACK, readSpellbook } from './pack';
import { BODY, NO_PAST, layOutBody, mendPast } from './past';
import { SPELLS, antimagicHolds } from './spell-replies';
import { UPPER_CAVE_FACTS, upperCaveRooms, upperCaveThings } from './upper-cave';

export const CAVE: CaveWorld = {
  version: 2,
  start: 'cave',
  facts: {
    darkSteps: 0,
    lightFrom: 'torch',
    antimagicUntil: 0,
    looted: [],
    ...COMBAT_FACTS,
    ...GEAR_FACTS,
    upperCave: UPPER_CAVE_FACTS,
    oldHalls: OLD_HALLS_FACTS
  },
  past: NO_PAST,
  begin: layOutBody,
  mendPast,
  vitals,
  carried: ['torch', 'spellbook'],
  everywhere: ['grue'],
  rooms: { ...upperCaveRooms, ...oldHallsRooms },
  things: {
    ...PACK,
    ...gear,
    ...upperCaveThings,
    ...oldHallsThings,
    rat: creature('rat'),
    stirge: creature('stirge'),
    zombie: creature('zombie'),
    grue: GRUE,
    body: BODY
  },
  before: ctx => grueWatches(ctx) ?? antimagicHolds(ctx) ?? combatBefore(ctx),
  after: combatAfter,
  on: COMBAT_VERBS,
  dark: {
    look: 'It is pitch black. You are likely to be eaten by a grue.',
    thing: 'It is too dark to see anything, let alone that.'
  },
  help: [
    'Move around, look at things, take them, open them, use them. Talk, pay, fight, cast spells.',
    'A word or two will work, like "go north". There\'s a map and an inventory, too.',
    'Your place is kept as you go. Type restart to try again.'
  ],
  sayings: {
    spells: readSpellbook,
    grue: ({ state }) => (state.lit ? 'There is likely a grue here.' : 'Something nearby shifts its weight.'),
    hello: 'Your voice echoes back at you.',
    hi: 'Your voice echoes back at you.',
    xyzzy: 'A hollow voice says "Fool."',
    plugh: 'A hollow voice says "Fool."'
  },
  points: { light: 5, carving: 5, gold: 10, hollow: 10, mimic: 15, escape: 5, halls: 5, secret: 10, cube: 10, vault: 10, basilisk: 15 },
  ranks: [
    [90, 'Dungeon Master'],
    [50, 'Adventurer'],
    [15, 'Spelunker'],
    [0, 'Lost Tourist']
  ],
  spells: SPELLS
};
