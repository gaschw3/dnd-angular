import { ASIDES } from '../engine/verbs/asides';
import { antimagicHolds } from './antimagic';
import { CHASM_FACTS, chasmRooms, chasmThings, standOnBridge } from './chasm';
import { COMBAT_FACTS, COMBAT_VERBS, combatAfter, combatBefore, creature, vitals } from './combat';
import { GEAR_FACTS, gear } from './gear';
import { GRUE, grueWatches } from './grue';
import { CaveWorld } from './ids';
import { OLD_HALLS_FACTS, oldHallsRooms, oldHallsThings } from './old-halls';
import { PACK, readSpellbook } from './pack';
import { BODY, NO_PAST, layOutBody, mendPast, threadsHold } from './past';
import { isHidden } from './ring';
import { SPELLS } from './spell-replies';
import { UPPER_CAVE_FACTS, upperCaveRooms, upperCaveThings } from './upper-cave';
import { WAYS_OUT_NAMES } from './ways-out';
import { MINES_FACTS, minesRooms, minesThings } from './mines';
import { VEINS_FACTS, greedGrows, lookBack, noteWalk, takeNotes, veinsRooms, veinsThings } from './veins';
import { YOU } from './you';

const SWEARS = ['fuck', 'fuck you', 'fuck this', 'fuck off', 'shit', 'damn', 'damn it', 'dammit', 'goddamn it', 'crap', 'bullshit', 'hell', 'bastard', 'asshole', 'bitch', 'swear', 'curse'];

// the line of help about the keyboard, and what a touch screen says instead
export const KEYS_HELP = 'Tab autocompletes, and Up brings back the previous command.';
export const TOUCH_HELP = 'Tap an exit or earlier command to put it in the prompt, and [tab] to autocomplete.';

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
    oldHalls: OLD_HALLS_FACTS,
    mines: MINES_FACTS,
    chasm: CHASM_FACTS,
    veins: VEINS_FACTS
  },
  past: NO_PAST,
  begin: layOutBody,
  mendPast,
  vitals,
  carried: ['torch', 'spellbook'],
  everywhere: ['grue', 'you'],
  rooms: { ...upperCaveRooms, ...oldHallsRooms, ...minesRooms, ...chasmRooms, ...veinsRooms },
  levels: { 0: 'The Upper Cave', [-1]: 'The Old Halls', [-2]: 'The Mines', [-3]: 'The Chasm', [-4]: 'The Veins' },
  things: {
    ...PACK,
    ...gear,
    ...upperCaveThings,
    ...oldHallsThings,
    ...minesThings,
    ...chasmThings,
    ...veinsThings,
    rat: creature('rat'),
    stirge: creature('stirge'),
    zombie: creature('zombie'),
    crawler: creature('crawler'),
    darkmantle: creature('darkmantle', { inTheDark: () => true }),
    shadow: creature('shadow'),
    grue: GRUE,
    body: BODY,
    you: YOU
  },
  before: ctx => takeNotes(ctx) ?? threadsHold(ctx) ?? grueWatches(ctx) ?? antimagicHolds(ctx) ?? combatBefore(ctx),
  after: ctx => noteWalk(ctx) ?? greedGrows(ctx) ?? combatAfter(ctx),
  on: {
    ...COMBAT_VERBS,
    hide: ctx => (isHidden(ctx.state) ? ctx.free("You're already invisible.") : null)
  },
  dark: {
    look: 'It is pitch black. You are likely to be eaten by a grue.',
    thing: 'It is too dark to see anything, let alone that.'
  },
  help: [
    "Move, 'look' at things, and 'take', 'open', or 'use' them. 'Talk', 'fight', or 'cast'.",
    "Multiple words also work, like 'go north' or 'check cave'. There's also a 'map' and 'inventory'.",
    KEYS_HELP,
    "Your place is kept as you go. 'restart' to try again."
  ],
  sayings: {
    spells: readSpellbook,
    grue: ({ state }) => (state.lit ? 'There is likely a grue here.' : 'Something nearby shifts its weight.'),
    hello: 'Your voice echoes back at you.',
    hi: 'Your voice echoes back at you.',
    xyzzy: 'A hollow voice says "Fool."',
    plugh: 'A hollow voice says "Fool."',
    ...Object.fromEntries(SWEARS.map(swear => [swear, 'The grue has heard worse.'])),
    'turn undead': "You aren't a cleric.",
    'you shall not pass': standOnBridge,
    'you cannot pass': standOnBridge,
    'look back': lookBack,
    'look behind': lookBack,
    'look behind me': lookBack,
    'turn around': lookBack,
    'what have i got in my pocket': ASIDES.inventory.run,
    'what have i got in my pockets': ASIDES.inventory.run,
    'what has it got in its pockets': ASIDES.inventory.run
  },
  points: {
    light: 5, carving: 5, gold: 10, hollow: 10, mimic: 15, escape: 5, halls: 5, secret: 10, cube: 10, vault: 10, basilisk: 15,
    mines: 5, rust: 10, armor: 10, riddle: 10, forge: 10, ring: 5, troll: 10, balrog: 20, engine: 10,
    veins: 5, shade: 15, bargain: 5, archaean: 10, tape: 10, dragon: 10, nest: 15, grue: 10
  },
  // what the journal calls each one, once you've earned it
  feats: {
    light: 'Lightbringer', carving: 'Writing on the Wall', gold: 'Loose Change', hollow: 'Soft Landing', mimic: 'Chest Pain', escape: 'Daylight',
    halls: 'Down the Stairs', secret: 'Secret Door', cube: 'Cube Cleaner', vault: 'Grave Robber', basilisk: 'Stare Down',
    mines: 'Too Deep', rust: 'Pet Monster', armor: 'Empty Suit', riddle: 'Quiet, Friend', forge: 'Old Flame', ring: 'My Precious',
    troll: 'Troll Slayer', balrog: 'Shadow and Flame', engine: 'Patent Pending', veins: 'Abandon Something', shade: "Don't Look Back", bargain: 'Friend Price',
    archaean: 'Excuse Me', tape: 'Fine Print', dragon: 'Dragon Sickness', nest: 'Likely to Be Eaten', grue: "Grue's Best Friend"
  },
  waysOut: WAYS_OUT_NAMES,
  ranks: [
    [240, 'Dungeon Master'],
    [210, 'Champion'],
    [180, 'Hero'],
    [150, 'Veteran'],
    [120, 'Adventurer'],
    [90, 'Dungeon Crawler'],
    [60, 'Treasure Hunter'],
    [30, 'Spelunker'],
    [10, 'Hireling'],
    [0, 'Lost Tourist']
  ],
  spells: SPELLS
};
