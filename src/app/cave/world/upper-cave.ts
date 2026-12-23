import { Ctx } from '../engine/types';
import { CaveIds, CaveRoom, CaveThing, UPPER_CAVE_ROOMS, UPPER_CAVE_THINGS } from './ids';

const MIMIC_AC = 12;
const ATTACK_ROLL = '1d20+5';
const BITE = '1d8+4';

type Cave = Ctx<CaveIds>;

export const upperCaveRooms = {
  cave: {
    name: 'Unlighted Cave',
    mark: '.',
    at: [0, 0, 0],
    look: 'A damp cave. Passages lead north and east, and a faint draft spills down from above.',
    exits: {
      north: 'carvings',
      east: 'stream',
      up: {
        out: 'home',
        say: ctx => {
          ctx.earn('escape');
          return 'You climb toward the draft and haul yourself out into daylight.';
        }
      }
    },
    things: ['chimney', 'passages']
  },
  carvings: {
    name: 'Scratched Wall',
    mark: 'f',
    at: [0, 1, 0],
    look: 'A dead end. Something has been scratched into the rock here. The only way out is south.',
    exits: { south: 'cave' },
    things: ['carving'],
    spells: { detect: 'The carving glints faintly, like wet ink reflecting light.' }
  },
  stream: {
    name: 'Underground Stream',
    mark: '~',
    at: [1, 0, 0],
    look: ({ state }) =>
      `An underground stream gurgles out of the rock${state.facts.coins === 'taken' ? '' : ', and something glints in the shallows'}. ` +
      'It pours away down a narrow crack. The cave lies back to the west.',
    exits: {
      west: 'cave',
      down: { to: 'hollow', blocked: 'The crack drops into darkness, too deep to jump. You\'d need to fall very, very gently.' }
    },
    things: ['water', 'coins', 'crack'],
    on: { jump: 'You eye the crack. Too far to jump. You would need to fall like a feather.' },
    spells: {
      feather: ctx => downTheCrack(ctx, 'You step into the crack and drift down like a leaf, landing beside a pool.'),
      fly: ctx => downTheCrack(ctx, 'You float down the crack, bumping gently into the walls, and settle beside the pool.'),
      climb: ctx => downTheCrack(ctx, 'You walk down the inside of the crack on your hands and feet. Eww.')
    }
  },
  hollow: {
    name: 'Low Hollow',
    mark: 'o',
    at: [1, 0, -1],
    look: ctx => `A low hollow where the stream pools before vanishing. ${chestText(ctx)} A knotted root climbs back up.`,
    exits: { up: 'stream' },
    things: ['chest', 'root'],
    enter: ctx => {
      ctx.earn('hollow');
      return null;
    }
  }
} satisfies Record<(typeof UPPER_CAVE_ROOMS)[number], CaveRoom>;

export const upperCaveThings = {
  chimney: {
    name: 'a chimney in the rock',
    words: ['draft', 'chimney', 'up', 'above', 'ceiling', 'air', 'faint', 'fresh'],
    look: 'Fresh air spills down a chimney in the rock. You could climb it.',
    fixed: true
  },
  passages: {
    name: 'the passages',
    words: ['passage', 'passages', 'north', 'east'],
    look: 'One passage runs north, another east toward the sound of water.',
    fixed: true
  },
  carving: {
    name: 'a carving',
    words: ['carving', 'carvings', 'scratch', 'scratches', 'scratched', 'rock', 'wall', 'feather', 'mark', 'marks'],
    look: ctx => {
      ctx.earn('carving');
      return 'Scratched deep into the rock: a feather and "C".';
    },
    fixed: true
  },
  water: {
    name: 'the stream',
    words: ['stream', 'water', 'shallows', 'underground', 'cold', 'clear'],
    look: waterText,
    fixed: true
  },
  coins: {
    name: 'some coins',
    words: ['glint', 'coin', 'coins', 'gold', 'gp'],
    look: waterText,
    fixed: true,
    loot: state => state.facts.coins === 'there',
    on: {
      take: ctx => {
        if (ctx.state.facts.coins === 'taken') {
          return ctx.free('You already pocketed it.');
        }
        ctx.state.facts.coins = 'taken';
        ctx.state.gold += 3;
        ctx.earn('gold');
        return 'You fish 3 gp out of the cold water.';
      }
    }
  },
  crack: {
    name: 'a narrow crack',
    words: ['crack', 'hole', 'down'],
    look: 'The stream falls a long way down the crack. Too far to climb.',
    fixed: true
  },
  chest: {
    name: ({ state }) => (state.facts.mimic === 'chest' ? 'an iron-banded chest' : 'a mimic'),
    words: ['chest', 'mimic', 'lid', 'iron-banded', 'sturdy', 'sticky', 'dead', 'remains'],
    look: ctx =>
      ctx.state.facts.mimic === 'chest' ? 'A sturdy iron-banded chest. It looks like a chest. Maybe too much.' : chestText(ctx),
    fixed: true,
    before: ({ state, verb }) => {
      if (state.facts.mimic !== 'awake') {
        return null;
      }
      if (verb === 'go') {
        return 'You strain against the mimic. It is very sticky.';
      }
      return verb === 'wait' ? "You can't rest now. The mimic is licking you!" : null;
    },
    on: { open: openChest, take: openChest, attack: attackChest },
    spells: {
      harm: ctx => {
        if (ctx.state.facts.mimic === 'awake') {
          return slayMimic(ctx, ctx.spell?.id === 'fireball' ? 'The mimic also takes damage.' : 'The spell strikes true.');
        }
        // it keeps up the act unless it's the one being aimed at
        return ctx.direct === 'chest' && ctx.state.facts.mimic === 'chest'
          ? wakeMimic(ctx, "The spell hits the chest. It flinches. It's a mimic!")
          : null;
      },
      unlock: ctx => (ctx.state.facts.mimic === 'chest' ? wakeMimic(ctx, "The lid springs open. It has teeth. It's a mimic!") : null),
      detect: suspectChest,
      reveal: suspectChest,
      flee: stuckToMimic,
      teleport: stuckToMimic
    }
  },
  root: {
    name: 'a knotted root',
    words: ['root', 'knotted'],
    look: 'A thick root, knotted like a ladder, climbs back up toward the stream.',
    fixed: true,
    on: { take: 'It is firmly attached to the wall.' }
  }
} satisfies Record<(typeof UPPER_CAVE_THINGS)[number], CaveThing>;

function downTheCrack({ state }: Cave, how: string): string | null {
  if (!state.lit) {
    return null;
  }
  state.room = 'hollow';
  return how;
}

function waterText({ state }: Cave): string {
  return `Cold, clear water. ${state.facts.coins === 'taken' ? 'Nothing glints any more.' : 'Coins glint in the shallows.'}`;
}

function chestText({ state }: Cave): string {
  switch (state.facts.mimic) {
    case 'chest':
      return 'An iron-banded chest sits invitingly in the corner.';
    case 'awake':
      return 'A mimic grins at you with too many teeth, its sticky tongue holds you fast.';
    case 'dead':
      return 'The remains of a mimic sag in the corner.';
  }
}

function openChest(ctx: Cave): string {
  switch (ctx.state.facts.mimic) {
    case 'chest':
      return wakeMimic(ctx, "The lid splits into a grin full of teeth. It's a mimic!");
    case 'awake':
      return "It's already open, and it's trying to eat you.";
    case 'dead':
      return 'Its mouth hangs open. You already emptied it.';
  }
}

function attackChest(ctx: Cave): string {
  switch (ctx.state.facts.mimic) {
    case 'chest':
      return wakeMimic(ctx, "You whack the chest. It flinches. It's a mimic!");
    case 'dead':
      return 'You beat the dead horse.';
  }
  const roll = ctx.roll(ATTACK_ROLL);
  return roll >= MIMIC_AC
    ? slayMimic(ctx, `You roll ${roll} and your blow lands.`)
    : `You roll ${roll}. Your swing glances off. The mimic bites you for ${ctx.roll(BITE)} damage.`;
}

function wakeMimic(ctx: Cave, how: string): string {
  ctx.state.facts.mimic = 'awake';
  return `${how} It bites you for ${ctx.roll(BITE)} damage, and its sticky tongue holds you fast.`;
}

function slayMimic(ctx: Cave, how: string): string {
  ctx.state.facts.mimic = 'dead';
  ctx.state.gold += 25;
  ctx.earn('mimic');
  return `${how} The mimic shudders, sags, and lets you go. In its gullet: 25 gp!`;
}

function suspectChest({ state }: Cave): string | null {
  return state.facts.mimic === 'chest' ? "Rock, water, and a chest. Chests don't usually glow magically." : null;
}

function stuckToMimic({ state }: Cave): string | null {
  return state.facts.mimic === 'awake' ? 'You try to flee, but the mimic is still stuck to you. It comes too.' : null;
}
