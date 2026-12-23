import { attack, hurt, isBloodied, isFighting, isRested, monsterSpells, recover, spellStrikes, vitals } from './combat';
import { CaveCtx, CaveRoom, CaveThing, UPPER_CAVE_ROOMS, UPPER_CAVE_THINGS, UpperCaveFacts } from './ids';
import { monster } from './monsters';
import { findHollowDoor } from './old-halls';
import { climbOut, escape } from './past';
import { isLooted, treasure } from './treasure';
import { glowNearGoblins, mendSword } from './mines';

export const UPPER_CAVE_FACTS: UpperCaveFacts = { mimic: 'chest' };

const UP_THE_ROPE = 'You throw the rope up the chimney until it catches on something, then climb it and haul yourself out into daylight.';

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
        say: ctx => escape(ctx, UP_THE_ROPE)
      }
    },
    things: ['chimney', 'passages'],
    on: {
      go: ctx => (ctx.direction === 'up' && ctx.placeOf('rope') !== 'carried' ? 'The chimney opens in the middle of the ceiling, too high to reach.' : null),
      use: ropeUp,
      throw: ropeUp
    },
    spells: {
      fly: ctx => upTheChimney(ctx, 'You float up the chimney and out into daylight.'),
      climb: ctx => upTheChimney(ctx, 'You walk up the wall, across the ceiling, and up the chimney into daylight. Eww.')
    }
  },
  carvings: {
    name: 'Scratched Wall',
    mark: 'f',
    at: [0, 1, 0],
    look: 'A dead end. The wall is covered in scratches left by whoever came before you. The only way out is south.',
    exits: { south: 'cave' },
    things: ['carving'],
    on: { use: ctx => (ctx.direct === 'chalk' ? markWall(ctx) : null) },
    spells: { detect: 'The carving glints faintly, like wet ink reflecting light.' }
  },
  stream: {
    name: 'Underground Stream',
    mark: '~',
    at: [1, 0, 0],
    look: ({ state }) =>
      `An underground stream gurgles out of the rock${isLooted(state, 'coins') ? '' : ', and something glints in the shallows'}. ` +
      'It pours away down a narrow crack. The cave lies back to the west, and a ledge runs on to the east.',
    exits: {
      west: 'cave',
      east: 'camp',
      down: {
        to: 'hollow',
        blocked: ({ state }) =>
          state.facts.rope === 'tied' ? null : 'The crack drops into darkness, too deep to jump. You\'d need to fall very, very gently.'
      }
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
    look: ctx => `A low hollow where the stream pools before vanishing. ${chestText(ctx)} A knotted root climbs back up.${ctx.state.facts.oldHalls.hollowDoor ? ' A stone door stands open to the east.' : ''}`,
    exits: { up: 'stream', east: { to: 'landing', hidden: ({ facts }) => !facts.oldHalls.hollowDoor } },
    things: ['chest', 'root'],
    enter: ctx => {
      ctx.earn('hollow');
      return null;
    },
    on: { search: ctx => (ctx.direct ? null : findHollowDoor(ctx)) },
    spells: { reveal: findHollowDoor, dig: findHollowDoor }
  },
  camp: {
    name: 'Old Camp',
    mark: 'C',
    at: [2, 0, 0],
    look: 'Somebody camped here, a while ago. There\'s a ring of cold ashes, a bedroll, and a note held in place by a stone. The stream is west, a side cave opens to the north, and worn steps lead down.',
    exits: { west: 'stream', north: 'nook', down: 'landing' },
    things: ['ashes', 'bedroll', 'note', 'sword'],
    on: { rest: sleep }
  },
  nook: {
    name: 'Side Cave',
    mark: 'p',
    at: [2, 1, 0],
    look: 'A dry side cave with a dead end. Somebody left a big pack here. The camp is south.',
    exits: { south: 'camp' },
    things: ['pack', 'pole', 'rope', 'chalk', 'oil', 'spikes', 'mirror', 'rations', 'crowbar']
  }
} satisfies Record<(typeof UPPER_CAVE_ROOMS)[number], CaveRoom>;

const PACK_LOOK = 'The straps have rotted through. You could carry three things in your arms.';

export const upperCaveThings = {
  chimney: {
    name: 'a chimney in the rock',
    words: ['draft', 'chimney', 'up', 'above', 'ceiling', 'air', 'faint', 'fresh'],
    look: 'Fresh air spills down a chimney in the rock. It opens in the middle of the ceiling, too high to reach.',
    fixed: true,
    on: { smell: 'It smells like grass.' }
  },
  passages: {
    name: 'the passages',
    words: ['passage', 'passages', 'north', 'east'],
    look: 'One passage runs north, another east toward the sound of water.',
    fixed: true
  },
  carving: {
    name: 'the scratched wall',
    words: ['carving', 'carvings', 'scratch', 'scratches', 'scratched', 'rock', 'wall', 'feather', 'mark', 'marks', 'graffiti', 'writing'],
    called: ({ past }) => (past.chalked ? ['glyph'] : []),
    look: readWall,
    fixed: true,
    on: {
      pet: ({ state }) => {
        if (!state.past.chalked) {
          return "They're carved into the rock. They aren't going anywhere.";
        }
        state.past.chalked = false;
        return "You wipe your chalk mark off the wall. The scratches in the rock aren't going anywhere.";
      }
    }
  },
  water: {
    name: 'the stream',
    words: ['stream', 'water', 'shallows', 'underground', 'cold', 'clear'],
    look: waterText,
    sound: 'running water',
    fixed: true
  },
  coins: treasure(
    'coins',
    {
      gold: 3,
      found: gold => `You fish ${gold} gp out of the cold water.`,
      gone: 'You already pocketed it.',
      isGold: () => true,
      then: ({ earn }) => earn('gold')
    },
    {
      name: 'some coins',
      words: ['glint'],
      look: waterText
    }
  ),
  crack: {
    name: 'a narrow crack',
    words: ['crack', 'hole', 'down', 'rock'],
    look: 'The stream falls a long way down the crack. Too far to climb.',
    fixed: true
  },
  chest: {
    name: ({ state }) => (state.facts.upperCave.mimic === 'chest' ? 'an iron-banded chest' : 'a mimic'),
    words: ['chest', 'mimic', 'lid', 'iron-banded', 'sturdy', 'sticky', 'dead', 'remains', 'tongue', 'teeth'],
    look: ctx =>
      ctx.state.facts.upperCave.mimic === 'chest' ? 'A sturdy iron-banded chest. It looks like a chest. Maybe too much.' : `${chestText(ctx)}${isBloodied(ctx.state, 'chest') ? " It's bloodied." : ''}`,
    fixed: true,
    threat: state => isFighting(state, 'chest'),
    before: ({ state, verb }) => {
      if (state.facts.upperCave.mimic !== 'awake' || state.facts.calm.includes('chest')) {
        return null;
      }
      if (verb === 'go') {
        return 'You strain against the mimic. It is very sticky.';
      }
      return verb === 'wait' || verb === 'rest' ? "You can't rest now. The mimic is licking you!" : null;
    },
    on: {
      open: openChest,
      take: openChest,
      attack: attackChest,
      prod: ctx => (ctx.state.facts.upperCave.mimic === 'chest' ? wakeMimic(ctx, "The chest bites the pole. It's a mimic!", false) : null)
    },
    spells: {
      ...monsterSpells('chest'),
      harm: ctx => {
        if (ctx.state.facts.upperCave.mimic === 'awake') {
          return spellStrikes(ctx, 'chest');
        }
        // it keeps up the act unless it's the one being aimed at
        return ctx.direct === 'chest' && ctx.state.facts.upperCave.mimic === 'chest'
          ? wakeMimic(ctx, "The spell hits the chest. It flinches. It's a mimic!")
          : null;
      },
      unlock: ctx => (ctx.state.facts.upperCave.mimic === 'chest' ? wakeMimic(ctx, "The lid springs open. It has teeth. It's a mimic!") : null),
      detect: suspectChest,
      // and still leave the room a chance to show its secret door
      reveal: ctx => {
        const suspicion = suspectChest(ctx);
        if (suspicion) {
          ctx.say(suspicion);
        }
        return null;
      },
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
  },
  ashes: {
    name: 'some cold ashes',
    words: ['ash', 'ashes', 'white', 'cold', 'ring', 'fire', 'campfire'],
    look: 'White ashes from a long dead fire.',
    fixed: true
  },
  bedroll: {
    name: 'a bedroll',
    words: ['bedroll', 'bed', 'blanket'],
    look: 'Damp, but it beats the floor. You could rest here and nothing would bother you.',
    fixed: true,
    use: 'rest'
  },
  note: {
    name: 'a note',
    words: ['note', 'letter', 'stone', 'paper'],
    look: '"Watch out for the chest. It bites. ~Caius"',
    fixed: true
  },
  sword: {
    // there's a smith in the mines, and a sword made by one ought to know about goblins
    name: ({ state }) => `a ${state.facts.mines.sword} sword${state.facts.mines.glowing ? ' (glowing blue)' : ''}`,
    words: ['sword', 'blade'],
    look: ({ state }) => (state.facts.mines.sword === 'sharp' ? `It could cut a rock in half.${state.facts.mines.glowing ? ' It\'s glowing blue.' : ''}` : 'It\'s seen better days, but it\'s better than kicking.'),
    use: 'attack',
    after: glowNearGoblins,
    on: { mend: ctx => (ctx.placeOf('smith') === ctx.state.room && ctx.state.facts.mines.smith !== 'still' ? mendSword(ctx) : null) }
  },
  pack: {
    name: 'an abandoned pack',
    words: ['pack', 'abandoned', 'big', 'backpack', 'straps'],
    look: PACK_LOOK,
    fixed: true,
    on: { take: 'The straps come off in your hands.', open: PACK_LOOK }
  }
} satisfies Record<(typeof UPPER_CAVE_THINGS)[number], CaveThing>;

function readWall(ctx: CaveCtx): string {
  const { wall, chalked } = ctx.state.past;
  ctx.earn('carving');
  const parts = [
    'Scratched deep into the rock: a feather and "C".'
  ];
  if (wall.length) {
    parts.push(`Below those, in handwriting that looks a lot like yours: ${wall.map(line => `"${line}"`).join(', ')}.`);
  }
  if (chalked) {
    parts.push('Your own chalk mark sits in the corner.');
  }
  return parts.join(' ');
}

function markWall(ctx: CaveCtx): string {
  if (ctx.state.past.chalked) {
    return ctx.free('Your chalk mark is already up there.');
  }
  ctx.state.past.chalked = true;
  return 'You draw your mark in white chalk on the wall. It should still be here next time.';
}

// it's a walk back up here, so once is enough
function sleep(ctx: CaveCtx): string | null {
  if (isRested(ctx.state)) {
    return null;
  }
  recover(ctx);
  return `You sleep until you feel better. ${vitals(ctx.state).text}`;
}

// you have to be able to see where it is
function upTheChimney(ctx: CaveCtx, how: string): string | null {
  return ctx.state.lit ? climbOut(ctx, 'home', how) : null;
}

// the same as going up with it
function ropeUp(ctx: CaveCtx): string | null {
  const isAimed = ctx.direct === 'rope' && (!ctx.indirect || ctx.indirect === 'chimney');
  return isAimed && ctx.placeOf('rope') === 'carried' ? upTheChimney(ctx, UP_THE_ROPE) : null;
}

function downTheCrack({ state }: CaveCtx, how: string): string | null {
  if (!state.lit) {
    return null;
  }
  state.room = 'hollow';
  return how;
}

function waterText({ state }: CaveCtx): string {
  return `Cold, clear water. ${isLooted(state, 'coins') ? 'Nothing glints any more.' : 'Coins glint in the shallows.'}`;
}

function chestText({ state }: CaveCtx): string {
  switch (state.facts.upperCave.mimic) {
    case 'chest':
      return 'An iron-banded chest sits invitingly in the corner.';
    case 'awake':
      return isFighting(state, 'chest')
        ? 'A mimic grins at you with too many teeth, its sticky tongue holds you fast.'
        : "A mimic sits in the corner. It's let go of you.";
    case 'dead':
      return 'The remains of a mimic sag in the corner.';
  }
}

function openChest(ctx: CaveCtx): string {
  switch (ctx.state.facts.upperCave.mimic) {
    case 'chest':
      return wakeMimic(ctx, "The lid splits into a grin full of teeth. It's a mimic!");
    case 'awake':
      return isFighting(ctx.state, 'chest') ? "It's already open, and it's trying to eat you." : "It's already open. Best keep your hands to yourself.";
    case 'dead':
      return 'Its mouth hangs open. You already emptied it.';
  }
}

function attackChest(ctx: CaveCtx): string {
  switch (ctx.state.facts.upperCave.mimic) {
    case 'chest':
      return wakeMimic(ctx, "You whack the chest. It flinches. It's a mimic!");
    case 'dead':
      return 'You beat the dead horse.';
  }
  return attack(ctx, 'chest');
}

// prodded from ten feet away, it doesn't get a bite in
function wakeMimic(ctx: CaveCtx, how: string, bites = true): string {
  const { state } = ctx;
  state.facts.upperCave.mimic = 'awake';
  state.facts.struck = state.turns;
  ctx.interrupt();
  if (!bites) {
    return `${how} Its sticky tongue grabs you and holds you fast.`;
  }
  const damage = ctx.roll(monster('chest').damage);
  hurt(ctx, damage, `${how} It bites you for ${damage} damage, and its sticky tongue holds you fast.`, 'THE CHEST BITES');
  return '';
}

function suspectChest({ state }: CaveCtx): string | null {
  return state.facts.upperCave.mimic === 'chest' ? "Rock, water, and a chest. Chests don't usually glow magically." : null;
}

function stuckToMimic({ state }: CaveCtx): string | null {
  return isFighting(state, 'chest') ? 'You try to flee, but the mimic is still stuck to you. It comes too.' : null;
}
