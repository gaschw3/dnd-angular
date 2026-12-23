import { GRUE, grueWatches } from './grue';
import { CaveWorld } from './ids';
import { PACK } from './pack';
import { SPELLS, antimagicHolds } from './spell-replies';
import { upperCaveRooms, upperCaveThings } from './upper-cave';

export const CAVE: CaveWorld = {
  version: 1,
  start: 'cave',
  facts: { darkSteps: 0, lightFrom: 'torch', antimagicUntil: 0, mimic: 'chest', coins: 'there' },
  carried: ['torch', 'spellbook'],
  everywhere: ['grue'],
  rooms: { ...upperCaveRooms },
  things: { ...PACK, ...upperCaveThings, grue: GRUE },
  before: ctx => grueWatches(ctx) ?? antimagicHolds(ctx),
  dark: {
    look: 'It is pitch black. You are likely to be eaten by a grue.',
    thing: 'It is too dark to see anything, let alone that.'
  },
  help: [
    'Things you might try: look, examine, take, move, inventory, cast, map, score.',
    'Your place is kept as you go. Type restart to start again.'
  ],
  sayings: {
    grue: ({ state }) => (state.lit ? 'There is likely a grue here.' : 'Something nearby shifts its weight.'),
    hello: 'Your voice echoes back at you.',
    hi: 'Your voice echoes back at you.',
    xyzzy: 'A hollow voice says "Fool."',
    plugh: 'A hollow voice says "Fool."'
  },
  quit: { to: 'home', say: 'You feel your way back toward the light...' },
  points: { light: 5, carving: 5, gold: 10, hollow: 10, mimic: 15, escape: 5 },
  ranks: [
    [50, 'Dungeon Master'],
    [30, 'Adventurer'],
    [10, 'Spelunker'],
    [0, 'Lost Tourist']
  ],
  spells: SPELLS
};
