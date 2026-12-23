import { STILL_DRAINED, attack, creature, heal, hurt, isFighting, isUnhurt, lamplighterIsHere, loseLamplighter, mend, recover, upTo, ward } from './combat';
import { CaveCtx, CaveReply, CaveRoom, CaveState, CaveThing, OLD_HALLS_ROOMS, OLD_HALLS_THINGS, OldHallsFacts } from './ids';
import { die } from './past';
import { Prize, isLooted, loot, treasure } from './treasure';

export const OLD_HALLS_FACTS: OldHallsFacts = {
  hollowDoor: false,
  vaultDoor: false,
  lamplighter: 'waiting',
  pit: 'covered',
  cube: 'hidden',
  basilisk: 'asleep',
  stoning: 0,
  goblin: 'dicing',
  purse: 6,
  door: 'stuck',
  shoves: 0,
  tomb: 'shut',
  coffer: 'trapped',
  balked: false
};

const LAMPLIGHTER_FEE = 3;
const DOOR_FEE = 5;
const OFFERING = 5;
const STAKE = 2;
const SULKING = "The goblin isn't in the mood.";
const BLESSING_TURNS = 20;

// "search the north wall", or the niche that's deeper than the others
const NORTH_WALL = /\b(north|deep|deeper)\b/;

export const oldHallsRooms = {
  landing: {
    name: 'Foot of the Stairs',
    mark: 'L',
    at: [2, 0, -1],
    look: ({ state }) =>
      `Worn stone steps climb back up to the camp. A hall runs east${state.facts.oldHalls.hollowDoor ? ', and a stone door stands open to the west' : ". The passage goes a little ways west before it ends in a wall"}.`,
    exits: { up: { to: 'camp', called: ['steps', 'stairs'] }, east: 'hall', west: { to: 'hollow', called: ['door'], hidden: ({ facts }) => !facts.oldHalls.hollowDoor } },
    things: ['draft', 'lamplighter'],
    enter: ctx => {
      ctx.earn('halls');
      return null;
    },
    on: { search: roomSearch(findHollowDoor) },
    spells: { reveal: findHollowDoor, dig: findHollowDoor, unlock: findHollowDoor }
  },
  hall: {
    name: 'Long Hall',
    mark: 'h',
    at: [3, 0, -1],
    look: ({ state }) =>
      state.facts.oldHalls.pit === 'open'
        ? 'A long hall runs east and west. There\'s a pit in the middle of the floor, with a tiny ledge to edge around.'
        : 'A long hall runs east and west. The floor is thick with dust, except for a clean square in the middle.',
    exits: {
      west: 'landing',
      east: { to: 'crossing', blocked: crossPit },
      down: { to: 'pit', hidden: ({ facts }) => facts.oldHalls.pit === 'covered' }
    },
    things: ['floor'],
    on: { search: roomSearch(findPit) },
    spells: { reveal: findPit }
  },
  pit: {
    name: 'Bottom of a Pit',
    mark: 'u',
    at: [3, 0, -2],
    look: 'Smooth walls lead to a square of light high above. You could climb out. A crawlway leads north, and a low tunnel leads east. There\'s a pile of old bones in the corner.',
    exits: { up: 'hall', north: { to: 'crypt', called: ['crawlway'] }, east: { to: 'pool', called: ['low', 'tunnel'] } },
    things: ['pile']
  },
  crossing: {
    name: 'Crossroads',
    mark: '+',
    at: [4, 0, -1],
    look: 'Four halls meet here. The north one is spotless. The others could use a sweep.',
    exits: { west: { to: 'hall', blocked: crossPit }, north: { to: 'corridor', blocked: meetCube }, south: 'face', east: 'guardroom' },
    things: ['spotless'],
    on: { search: roomSearch(suspectCube) },
    spells: { reveal: findCube }
  },
  corridor: {
    name: 'Spotless Corridor',
    mark: '=',
    at: [4, 1, -1],
    look: 'A clean stone corridor. Not a cobweb or crumb in sight. It runs north and south, with a door to the west.',
    exits: { south: 'crossing', north: 'garden', west: { to: 'chapel', called: ['door'] } },
    things: ['cube']
  },
  garden: {
    name: 'Statue Garden',
    mark: 'S',
    at: [4, 2, -1],
    look: ({ state }) =>
      'Statues crowd the room: knights, thieves, a wizard with one hand up. Most look surprised. ' +
      `${isLooted(state, 'goblet') ? '' : 'One of the knights holds a real silver goblet. '}The only way out is south.`,
    exits: { south: { to: 'corridor', blocked: meetCube } },
    things: ['statues', 'goblet', 'basilisk'],
    on: { use: ctx => (ctx.direct === 'mirror' ? showMirror(ctx) : null) }
  },
  face: {
    name: 'Green Stone Face',
    mark: 'F',
    at: [4, -1, -1],
    look: ({ state }) =>
      'A huge green face is carved into the south wall. Its mouth is wide open and completely dark. ' +
      `${isLooted(state, 'emeralds') ? '' : 'Its eyes are emeralds. '}The only way out is north.`,
    exits: { north: 'crossing' },
    things: ['mouth', 'emeralds']
  },
  guardroom: {
    name: 'Guardroom',
    mark: 'g',
    at: [5, 0, -1],
    look: ({ state }) =>
      `A table, a stool and an empty weapon rack. ${state.facts.oldHalls.door === 'open' ? 'A door stands open to the north' : "There's a heavy door to the north"}, and the hall leads back west.`,
    exits: { west: 'crossing', north: { to: 'storeroom', called: ['door'], blocked: ({ state }) => (state.facts.oldHalls.door === 'open' ? null : 'The door is stuck.') } },
    things: ['goblin', 'door']
  },
  storeroom: {
    name: 'Storeroom',
    mark: 's',
    at: [5, 1, -1],
    look: ({ state }) =>
      `Shelves of rotten rope and burst barrels. ${isLooted(state, 'sack') ? '' : 'A small sack hangs on a hook. '}The guardroom is south, and stairs lead down.`,
    exits: { south: 'guardroom', down: { to: 'pillars', called: ['stairs'] } },
    things: ['potion', 'sack']
  },
  chapel: {
    name: 'Chapel',
    mark: 'c',
    at: [3, 1, -1],
    look: 'Broken pews face a stone altar with a bowl on it. There\'s an inscription around the base. Stairs lead down, and a door leads east.',
    exits: { east: { to: 'corridor', called: ['door'], blocked: meetCube }, down: { to: 'crypt', called: ['stairs'] } },
    things: ['altar', 'inscription'],
    on: {
      use: ctx => (ctx.direct === 'chalk' || ctx.direct === 'inscription' ? rubLetters(ctx) : null),
      pray: `You pray. An offering might help. ${OFFERING} gp should do it.`
    }
  },
  crypt: {
    name: 'Crypt',
    mark: 'c',
    at: [3, 1, -2],
    look: ({ state }) =>
      `Empty niches line the walls. A stone tomb takes up most of the floor. Stairs lead up, and a crawlway leads south${state.facts.oldHalls.vaultDoor ? '. A stone door stands open to the north' : ''}.`,
    exits: { south: { to: 'pit', called: ['crawlway'] }, up: { to: 'chapel', called: ['stairs'] }, north: { to: 'vault', called: ['door'], hidden: ({ facts }) => !facts.oldHalls.vaultDoor } },
    things: ['niches', 'tomb'],
    on: { search: roomSearch(searchNiches) },
    spells: { reveal: findVaultDoor, dig: findVaultDoor }
  },
  vault: {
    name: 'Vault',
    mark: '$',
    at: [3, 2, -2],
    look: 'A small square room. An iron coffer sits on a shelf. The crypt is south.',
    exits: { south: 'crypt' },
    things: ['coffer'],
    on: { search: roomSearch(findNeedle) },
    spells: { reveal: findNeedle }
  }
} satisfies Record<(typeof OLD_HALLS_ROOMS)[number], CaveRoom>;

const COFFER: Prize = {
  gold: 40,
  found: gold => `The coffer opens. ${gold} gp!`,
  gone: "It's empty.",
  by: ['take', 'open'],
  stops: springNeedle,
  then: ({ earn }) => earn('vault')
};

export const oldHallsThings = {
  // --- foot of the stairs ---
  draft: {
    name: 'the west wall',
    words: ['wall', 'west', 'passage', 'draft', 'door', 'stone'],
    look: ({ state }) => (state.facts.oldHalls.hollowDoor ? 'The door is a foot thick.' : 'There\'s a gap down one side of it, as thin as a hair. Air comes through.'),
    fixed: true,
    on: { search: findHollowDoor, prod: findHollowDoor, open: findHollowDoor }
  },
  lamplighter: {
    name: 'a Lamplighter',
    words: ['lamplighter', 'lantern', 'bags'],
    here: ({ state }) => (state.facts.oldHalls.lamplighter === 'hired' ? 'The Lamplighter holds up the lantern.' : 'A Lamplighter sits on the bottom step with a lantern.'),
    look: 'Young, nervous, and carrying a few previously owned bags.',
    fixed: true,
    // the hole to the boiling tunnel is only big enough for you
    follows: state => state.facts.oldHalls.lamplighter === 'hired' && state.room !== 'boiling',
    on: {
      talk: ctx =>
        ctx.state.facts.oldHalls.lamplighter === 'hired'
          ? '"After me," says the Lamplighter.'
          : ctx.offer(`"${LAMPLIGHTER_FEE} gold and I'll go first," says the Lamplighter. "That's the deal."`, 'pay lamplighter'),
      pay: ctx => {
        const { state } = ctx;
        if (state.facts.oldHalls.lamplighter === 'hired') {
          return ctx.free('"You already paid me," says the Lamplighter.');
        }
        if (state.gold < LAMPLIGHTER_FEE) {
          return ctx.free(`The Lamplighter wants ${LAMPLIGHTER_FEE} gp. You have ${state.gold}.`);
        }
        state.gold -= LAMPLIGHTER_FEE;
        state.facts.oldHalls.lamplighter = 'hired';
        return `You pay ${LAMPLIGHTER_FEE} gp. The Lamplighter gets up and walks ahead of you.`;
      }
    },
    spells: {
      dark: ({ state }) => {
        if (!state.lit) {
          return null;
        }
        state.lit = false;
        return "Your light is consumed in darkness, and so is the Lamplighter's lantern.";
      }
    }
  },

  // --- the long hall and the pit ---
  floor: {
    name: 'the floor',
    words: ['floor', 'dust', 'square', 'clean', 'middle', 'pit', 'flagstones', 'ledge'],
    look: ({ state }) => (state.facts.oldHalls.pit === 'open' ? 'Ten feet down, with bones at the bottom.' : 'There are no footprints on the clean part.'),
    fixed: true,
    on: { search: findPit, prod: findPit, cross: ctx => ctx.ask('Which way? (west, east)', 'go') }
  },
  pile: treasure(
    'pile',
    {
      gold: 6,
      found: gold => `You take ${gold} gp out of the purse.`,
      gone: 'Just bones now.',
      by: ['take', 'search'],
      isGold: () => true
    },
    {
      name: 'some old bones',
      words: ['pile', 'old', 'bones', 'purse'],
      look: ({ state }) => `Someone who didn't bring a pole.${isLooted(state, 'pile') ? '' : ' Their purse is still here.'}`
    }
  ),

  // --- the gelatinous cube ---
  spotless: {
    name: 'the north corridor',
    words: ['corridor', 'north', 'spotless', 'hall'],
    look: 'Not a speck of dust. The walls are damp, right up to the ceiling.',
    fixed: true,
    on: { prod: ctx => findCube(ctx) ?? 'You poke around in the corridor. Nothing happens.', search: ctx => findCube(ctx) }
  },
  cube: creature('cube', {
    on: { take: "It won't fit in your pack, and the coins are in the middle of it." },
    here: ({ state }) => {
      switch (state.facts.oldHalls.cube) {
        case 'around':
          return 'You are inside a gelatinous cube.';
        case 'loose':
          return 'A gelatinous cube fills the hall, and oozes toward you.';
        default:
          return null;
      }
    },
    before: ctx => {
      const { state, verb } = ctx;
      if (state.facts.oldHalls.cube !== 'around') {
        return null;
      }
      if (verb === 'rest') {
        return "You can't rest now. You're being digested!";
      }
      if (verb !== 'go') {
        return null;
      }
      if (ctx.roll('1d20') < 9) {
        return 'You push, but the cube is too sticky.';
      }
      state.facts.oldHalls.cube = 'loose';
      return 'You claw your way out of the cube.';
    },
    spells: {
      teleport: blinkOut,
      // running isn't blinking
      flee: ctx => (ctx.spell?.id === 'expeditious-retreat' && ctx.state.facts.oldHalls.cube === 'around' ? "Running really fast won't get you out of the cube." : blinkOut(ctx))
    }
  }),

  // --- the statue garden ---
  statues: {
    name: 'the statues',
    words: ['statue', 'statues', 'knight', 'knights', 'thieves', 'wizard'],
    look: 'They\'re very lifelike.',
    fixed: true
  },
  goblet: treasure(
    'goblet',
    {
      gold: 25,
      found: gold => `You snap the goblet out of the stone hand. It's silver, worth ${gold} gp.`,
      gone: 'You already have it.',
      then: wakeBasilisk
    },
    {
      name: 'a silver goblet',
      words: ['goblet', 'silver', 'cup'],
      look: ({ state }) => (isLooted(state, 'goblet') ? 'You already have it.' : 'Looks like real silver.')
    }
  ),
  basilisk: creature('basilisk', {
    // it can't turn you to stone if you can't see it
    inTheDark: state => isFighting(state, 'basilisk'),
    name: ({ state }) => (state.facts.oldHalls.basilisk === 'stone' ? 'a stone basilisk' : 'a basilisk'),
    here: ({ state }) => {
      switch (state.facts.oldHalls.basilisk) {
        case 'asleep':
          return 'Something behind the statues is snoring.';
        case 'stone':
          return 'A stone basilisk stands among the statues. It looks surprised.';
        default:
          return isFighting(state, 'basilisk') ? 'A basilisk is staring at you.' : 'A basilisk lies here with its eyes shut.';
      }
    },
    look: ctx => {
      switch (ctx.state.facts.oldHalls.basilisk) {
        case 'asleep':
          return "Eight legs and a lot of teeth, fast asleep. Luckily, its eyes are shut.";
        case 'stone':
          return 'Eight legs and a lot of teeth, all made of stone.';
        default:
          return "Eight legs and a lot of teeth. Try not to look too closely.";
      }
    },
    sound: ({ state }) => (state.facts.oldHalls.basilisk === 'asleep' ? 'snoring' : null),
    before: ({ state, verb }) => (state.facts.oldHalls.stoning && verb === 'go' ? "Your feet are stone. You're not going anywhere." : null),
    // your feet only stay stone while it's looking
    after: ({ state }) => {
      if (!state.facts.oldHalls.stoning || isFighting(state, 'basilisk')) {
        return null;
      }
      state.facts.oldHalls.stoning = 0;
      return 'Your feet turn back into feet.';
    },
    on: {
      attack: ctx => (ctx.state.facts.oldHalls.basilisk === 'stone' ? 'You chip a tooth off it.' : attack(ctx, 'basilisk'))
    },
    spells: {
      heal: ctx => {
        const cured = unstone(ctx);
        return cured && mend(ctx, cured);
      },
      dispel: unstone
    }
  }),

  // --- the green stone face ---
  mouth: {
    name: 'a green stone face',
    words: ['face', 'mouth', 'green', 'stone', 'dark', 'darkness'],
    look: 'It\'s grinning. The mouth is big enough to climb into.',
    fixed: true,
    on: {
      enter: ctx => {
        // it's only deadly if you meant the mouth
        if (/\bface\b/.test(ctx.words)) {
          return 'You get as far as the chin. The mouth is right above you, and very dark.';
        }
        const { oldHalls } = ctx.state.facts;
        if (lamplighterIsHere(ctx) && !oldHalls.balked) {
          oldHalls.balked = true;
          return 'You wait for the Lamplighter to go first. "No." The Lamplighter refuses flatly.';
        }
        ctx.say('You climb into the mouth. There\'s nothing in there. Nothing at all.');
        return die(ctx, false, "DON'T CLIMB IN THE MOUTH");
      },
      prod: ({ state, put }) => {
        const short = state.facts.poleFeet < 10;
        if (short) {
          put('pole', 'nowhere');
          return 'You put the rest of the pole in the mouth. You no longer have a pole.';
        }
        state.facts.poleFeet = 5;
        return 'You put the 10-foot pole in the mouth, and pull out a 5-foot pole.';
      },
      throw: feedMouth,
      give: feedMouth
    },
    spells: {
      detect: 'The mouth glows so brightly it hurts your eyes. That much magic is never good news.',
      reveal: "There's nothing in the mouth. But really nothing. Not even air.",
      light: ctx => (ctx.state.lit ? 'The light goes into the mouth and stops.' : null)
    }
  },
  emeralds: treasure(
    'emeralds',
    {
      gold: 20,
      found: gold => `You pry the emeralds out with the crowbar. They're worth ${gold} gp.`,
      gone: 'Just sockets now.',
      by: ['take', 'open'],
      stops: ({ placeOf }) => (placeOf('crowbar') === 'carried' ? null : "They won't come out by hand.")
    },
    {
      name: 'the emerald eyes',
      words: ['emerald', 'emeralds', 'eye', 'eyes', 'gems', 'socket', 'sockets'],
      look: ({ state }) => (isLooted(state, 'emeralds') ? 'Two empty sockets.' : 'Two emeralds, each the size of an egg, set deep in the stone.')
    }
  ),

  // --- the guardroom and the storeroom ---
  goblin: creature('goblin', {
    here: ({ state }) => {
      if (isFighting(state, 'goblin')) {
        return `The goblin is ${upTo(state, 'goblin')}.`;
      }
      switch (state.facts.oldHalls.goblin) {
        case 'dicing':
          return "A goblin is playing dice against itself. It's losing.";
        case 'paid':
          return 'The goblin is counting your gold.';
        case 'angry':
          return 'The goblin is ignoring you.';
      }
    },
    sound: ({ state }) => (state.facts.oldHalls.goblin === 'dicing' ? 'dice, and swearing' : null),
    on: {
      talk: ctx => {
        const { door, goblin, purse } = ctx.state.facts.oldHalls;
        if (door === 'stuck' && goblin === 'dicing') {
          return ctx.offer(`"Door's stuck," says the goblin. "${DOOR_FEE} gold and I'll get it open."`, 'pay goblin');
        }
        if (isSulking(ctx.state)) {
          return SULKING;
        }
        return goblin === 'angry' || purse < STAKE ? '"Busy," says the goblin.' : ctx.offer(`"${STAKE} gold a game," says the goblin.`, 'play dice');
      },
      play: playDice,
      throw: ctx => (/\bdice\b/.test(ctx.words) ? playDice(ctx) : null),
      pay: ctx => {
        const { state } = ctx;
        if (isFighting(state, 'goblin')) {
          return 'The goblin would rather take it off your corpse.';
        }
        if (isSulking(state)) {
          return ctx.free(SULKING);
        }
        if (state.facts.oldHalls.door === 'open' || state.facts.oldHalls.goblin === 'paid') {
          return ctx.free('"What for?" says the goblin.');
        }
        if (state.gold < DOOR_FEE) {
          return ctx.free(`"${DOOR_FEE} gold," says the goblin. You have ${state.gold}.`);
        }
        state.gold -= DOOR_FEE;
        state.facts.oldHalls.purse += DOOR_FEE;
        state.facts.oldHalls.goblin = 'paid';
        state.facts.oldHalls.door = 'open';
        return `You pay ${DOOR_FEE} gp. The goblin kicks the door twice, and it swings open.`;
      }
    }
  }),
  door: {
    name: 'a heavy door',
    words: ['door', 'heavy', 'north'],
    look: ({ state }) => (state.facts.oldHalls.door === 'open' ? 'It hangs open.' : 'The wood has swollen in the damp.'),
    fixed: true,
    on: { open: forceDoor, attack: forceDoor, prod: 'It\'s stuck, not trapped.' },
    spells: { unlock: openDoor, dig: openDoor, force: aimedAtDoor, thunder: aimedAtDoor }
  },
  potion: {
    name: 'a red potion',
    words: ['potion', 'red', 'vial'],
    // unless there's a real one around
    called: ({ places, room }) => (['carried', room].includes(places.bottle ?? 'nowhere') ? [] : ['bottle']),
    look: 'It\'s red, and it shimmers when you shake it.',
    use: 'drink',
    on: {
      drink: ctx => {
        if (isUnhurt(ctx.state)) {
          return ctx.free("You aren't hurt. Better save it for later.");
        }
        ctx.put('potion', 'nowhere');
        return `It tastes like cherries. You heal ${heal(ctx, ctx.roll('2d4+6'))}.`;
      }
    },
    spells: { detect: 'The potion glows. Necromancy, by the look of it, but the healing kind.' }
  },
  sack: treasure(
    'sack',
    {
      gold: 12,
      found: gold => `You empty the sack: ${gold} gp.`,
      gone: "It's empty.",
      by: ['take', 'open', 'search'],
      isGold: () => true
    },
    {
      name: 'a small sack',
      words: ['sack', 'small', 'hook', 'bag'],
      look: ({ state }) => (isLooted(state, 'sack') ? 'Empty.' : 'It clinks.')
    }
  ),

  // --- the chapel ---
  altar: {
    name: 'a stone altar',
    words: ['altar', 'bowl', 'stone', 'pews', 'coin', 'copper'],
    look: 'The saint\'s name has worn off. There\'s a coin in the bowl.',
    fixed: true,
    on: {
      take: ctx => ctx.free('It\'s one copper, and stealing from a saint is bad luck.'),
      pay: makeOffering,
      give: ctx => (ctx.direct === 'altar' ? makeOffering(ctx) : null)
    }
  },
  inscription: {
    name: 'an inscription',
    words: ['inscription', 'letters', 'writing', 'words', 'base'],
    look: 'Worn almost flat. You can feel the letters, but you can\'t read them.',
    fixed: true,
    spells: {
      speak: 'The letters rearrange themselves. "HE LIES BELOW. HIS GOLD LIES NORTH OF HIM."',
      reveal: 'The letters darken. "HE LIES BELOW. HIS GOLD LIES NORTH OF HIM."'
    }
  },

  // --- the crypt and the vault ---
  niches: {
    name: 'the niches',
    words: ['niche', 'niches', 'wall', 'walls', 'north', 'south', 'east', 'west', 'deep', 'deeper', 'handle'],
    look: ({ state, words }) => {
      if (state.facts.oldHalls.vaultDoor) {
        return 'All empty, except for the one with the handle.';
      }
      return NORTH_WALL.test(words) ? 'All empty. One is deeper than the others.' : 'All empty. There are dozens of them, on every wall.';
    },
    fixed: true,
    on: { search: searchNiches, prod: findVaultDoor }
  },
  tomb: treasure(
    'tomb',
    {
      gold: 20,
      found: gold => `You scoop up ${gold} gp from the bottom of the tomb.`,
      gone: "It's empty.",
      by: ['take', 'search'],
      isGold: ({ facts }) => facts.oldHalls.tomb === 'open',
      stops: ctx => (ctx.state.facts.oldHalls.tomb === 'shut' ? 'The lid is in the way.' : isGuarded(ctx) ? 'The skeleton is in the way.' : null)
    },
    {
      name: 'a stone tomb',
      words: ['tomb', 'lid', 'stone', 'sarcophagus', 'coffin'],
      called: ({ facts }) => (facts.oldHalls.tomb === 'shut' ? ['king'] : []),
      look: ctx => {
        if (ctx.state.facts.oldHalls.tomb === 'shut') {
          return 'The lid is carved like a king lying down.';
        }
        return isLooted(ctx.state, 'tomb') ? 'Empty.' : `There's gold in the bottom of it.${isGuarded(ctx) ? ' The skeleton is in the way.' : ''}`;
      },
      loot: state => state.facts.oldHalls.tomb === 'open',
      on: {
        open: openTomb,
        prod: 'The lid is solid stone. It doesn\'t budge.',
        talk: ({ state }) => (state.facts.oldHalls.tomb === 'shut' ? 'The king doesn\'t answer. He\'s dead.' : null)
      },
      spells: { unlock: liftLid, dead: speakWithKing }
    }
  ),
  skeleton: creature('skeleton', { spells: { dead: speakWithKing } }),
  coffer: treasure('coffer', COFFER, {
    name: 'an iron coffer',
    words: ['coffer', 'iron', 'chest', 'box', 'lock', 'keyhole', 'needle', 'shelf'],
    look: ({ state }) => (isLooted(state, 'coffer') ? 'Empty.' : 'Small, iron, and shut. It has a big keyhole.'),
    on: { search: findNeedle, prod: ctx => findNeedle(ctx) ?? 'Clunk.' },
    // that gets past the needle, too
    spells: { unlock: ctx => (isLooted(ctx.state, 'coffer') ? null : loot(ctx, 'coffer', COFFER)) }
  })
} satisfies Record<(typeof OLD_HALLS_THINGS)[number], CaveThing>;

// "search" with nothing named. searching a particular thing is up to that thing
function roomSearch(find: (ctx: CaveCtx) => string | null): CaveReply {
  return ctx => (ctx.direct ? null : find(ctx));
}

// --- secret doors ---

export function findHollowDoor({ state, earn }: CaveCtx): string | null {
  if (state.facts.oldHalls.hollowDoor) {
    return null;
  }
  state.facts.oldHalls.hollowDoor = true;
  earn('secret');
  return state.room === 'hollow'
    ? 'Part of the east wall swings open. There\'s a staircase on the other side.'
    : 'Part of the west wall swings open. There\'s a low hollow on the other side.';
}

function findVaultDoor(ctx: CaveCtx): string | null {
  const { oldHalls } = ctx.state.facts;
  if (oldHalls.vaultDoor) {
    return null;
  }
  oldHalls.vaultDoor = true;
  ctx.earn('secret');
  const found = 'One of the niches in the north wall has a handle in it. A stone door swings open.';
  // it's his gold in there
  if (oldHalls.tomb === 'shut' && isFighting(ctx.state, 'skeleton')) {
    wakeKing(ctx);
    return `${found} Behind you, the lid slides off the tomb, and a skeleton in a crown sits up.`;
  }
  return found;
}

// the inscription in the chapel says which wall, and so does the king
function searchNiches(ctx: CaveCtx): string | null {
  if (ctx.state.facts.oldHalls.vaultDoor) {
    return null;
  }
  if (NORTH_WALL.test(ctx.words)) {
    return findVaultDoor(ctx);
  }
  return /\b(south|east|west)\b/.test(ctx.words)
    ? 'You check every niche in that wall. Nothing but dust.'
    : ctx.ask("There are dozens of niches, on every wall. You'd need to know which wall to search.", 'search');
}

// --- the pit, from either side ---

function findPit({ state }: CaveCtx): string | null {
  if (state.facts.oldHalls.pit === 'open') {
    return null;
  }
  state.facts.oldHalls.pit = 'open';
  return 'The clean square is a trapdoor. It drops open on a pit, ten feet deep.';
}

function crossPit(ctx: CaveCtx): string | null {
  const { state } = ctx;
  if (state.facts.oldHalls.pit === 'open') {
    return null;
  }
  state.facts.oldHalls.pit = 'open';
  ctx.interrupt();
  if (lamplighterIsHere(ctx)) {
    return loseLamplighter(ctx, "The Lamplighter goes first, and falls through the floor. There's a pit in the hall.");
  }
  state.room = 'pit';
  const damage = ctx.roll('2d6');
  hurt(ctx, damage, `The floor drops open under you. You fall ten feet and take ${damage} damage.`, 'BRING A POLE');
  return '';
}

// --- the cube ---

function suspectCube({ state }: CaveCtx): string | null {
  return state.facts.oldHalls.cube === 'hidden' ? 'The dust stops in a straight line at the north corridor. Whatever cleans it is ten feet wide.' : null;
}

function findCube(ctx: CaveCtx): string | null {
  if (ctx.state.facts.oldHalls.cube !== 'hidden') {
    return null;
  }
  letCubeOut(ctx);
  return 'There\'s something in the corridor. It\'s clear, it\'s ten feet wide, and now it\'s coming this way. A gelatinous cube!';
}

function letCubeOut(ctx: CaveCtx): void {
  ctx.state.facts.oldHalls.cube = 'loose';
  ctx.state.facts.struck = ctx.state.turns; // it's slow
  ctx.put('cube', ctx.state.room);
  ctx.interrupt();
}

function meetCube(ctx: CaveCtx): string | null {
  const { state } = ctx;
  if (state.facts.oldHalls.cube !== 'hidden') {
    return null;
  }
  if (lamplighterIsHere(ctx)) {
    letCubeOut(ctx);
    return loseLamplighter(ctx, 'The Lamplighter goes first, and stops in mid-air. There\'s a gelatinous cube in the corridor. It comes out after you.');
  }
  state.room = 'corridor';
  state.facts.oldHalls.cube = 'around';
  state.facts.struck = state.turns;
  ctx.interrupt();
  const damage = ctx.roll('2d6');
  hurt(ctx, damage, `You walk into something cold and wet. It's a gelatinous cube, and you're inside it. You take ${damage} acid damage.`, 'SPOTLESS MEANS HUNGRY');
  return '';
}

// unlike the mimic, it can't come with you
function blinkOut({ state }: CaveCtx): string | null {
  if (state.facts.oldHalls.cube !== 'around') {
    return null;
  }
  state.facts.oldHalls.cube = 'loose';
  state.facts.struck = state.turns; // it takes a moment to notice
  return 'You vanish, and reappear outside the cube.';
}

// --- the statue garden ---

function wakeBasilisk(ctx: CaveCtx): void {
  const { facts, turns } = ctx.state;
  if (facts.oldHalls.basilisk === 'asleep') {
    facts.oldHalls.basilisk = 'awake';
    facts.struck = turns; // it needs a moment
    ctx.say('The snoring stops. A basilisk climbs out from behind the statues.');
    ctx.interrupt();
  }
}

function showMirror(ctx: CaveCtx): string {
  const { state } = ctx;
  if (ctx.indirect === 'basilisk' && state.facts.oldHalls.basilisk === 'asleep') {
    return 'Its eyes are shut.';
  }
  if (!state.lit || !isFighting(state, 'basilisk')) {
    return 'You check your teeth.';
  }
  state.facts.oldHalls.basilisk = 'stone';
  ctx.earn('basilisk');
  return 'You hold up the mirror. The basilisk looks itself in the eye and turns to stone.';
}

function unstone({ state }: CaveCtx): string | null {
  if (!state.facts.oldHalls.stoning) {
    return null;
  }
  state.facts.oldHalls.stoning = 0;
  return 'Your feet turn back into feet.';
}

// --- the green stone face ---

function feedMouth(ctx: CaveCtx): string | null {
  const { direct, indirect } = ctx;
  if (indirect !== 'mouth' || !direct) {
    return null;
  }
  if (ctx.placeOf(direct) !== 'carried') {
    return ctx.free("You aren't carrying that.");
  }
  ctx.put(direct, 'nowhere');
  return 'It goes into the mouth without a sound. It\'s gone.';
}

// --- the guardroom and the storeroom ---

function forceDoor(ctx: CaveCtx): string {
  const { oldHalls } = ctx.state.facts;
  if (oldHalls.door === 'open') {
    return ctx.free("It's already open.");
  }
  if (ctx.placeOf('crowbar') === 'carried') {
    openDoor(ctx);
    return 'You put the crowbar to it, and the door pops open.';
  }
  if (ctx.roll('1d20') < 15) {
    // the first one's free
    if (!oldHalls.shoves++) {
      return 'You throw your shoulder at the door and the door wins.';
    }
    const damage = ctx.roll('1d2');
    hurt(ctx, damage, `You throw your shoulder at the door again, and take ${damage} damage.`);
    return '';
  }
  openDoor(ctx);
  return 'You throw your shoulder at the door and it bursts open.';
}

// you had a fight, and then a spell put a stop to it
function isSulking(state: CaveState): boolean {
  return state.facts.oldHalls.goblin === 'angry' && !isFighting(state, 'goblin');
}

// it only has so much to lose
function playDice(ctx: CaveCtx): string {
  const { state } = ctx;
  const { oldHalls } = state.facts;
  if (oldHalls.goblin === 'angry') {
    return SULKING;
  }
  if (oldHalls.purse < STAKE) {
    return ctx.free('"I\'m broke," says the goblin.');
  }
  if (state.gold < STAKE) {
    return ctx.free(`"${STAKE} gold a game," says the goblin. You have ${state.gold}.`);
  }
  const yours = ctx.roll('2d6');
  const its = ctx.roll('2d6');
  const rolls = `You roll ${yours}. The goblin rolls ${its}.`;
  if (yours === its) {
    return `${rolls} Nobody wins.`;
  }
  const winnings = yours > its ? STAKE : -STAKE;
  state.gold += winnings;
  oldHalls.purse -= winnings;
  return `${rolls} ${winnings > 0 ? 'You win' : 'You lose'} ${STAKE} gp.`;
}

function openDoor({ state }: CaveCtx): string | null {
  if (state.facts.oldHalls.door === 'open') {
    return null;
  }
  state.facts.oldHalls.door = 'open';
  return 'The door creaks open.';
}

// magic missiles meant for the goblin don't count
function aimedAtDoor(ctx: CaveCtx): string | null {
  return ctx.direct === 'door' ? openDoor(ctx) : null;
}

// --- the chapel ---

function makeOffering(ctx: CaveCtx): string {
  const { state } = ctx;
  if (state.gold < OFFERING) {
    return ctx.free(`You feel you should leave at least ${OFFERING} gp. You have ${state.gold}.`);
  }
  state.gold -= OFFERING;
  recover(ctx);
  ward(ctx, BLESSING_TURNS);
  return `You drop ${OFFERING} gp in the bowl. Your wounds close, and your head clears. You'll be harder to hit for a while.${state.facts.drained ? ` ${STILL_DRAINED}` : ''}`;
}

function rubLetters({ placeOf }: CaveCtx): string {
  return placeOf('chalk') === 'carried'
    ? 'You rub chalk over the letters. "HE LIES BELOW. HIS GOLD LIES NORTH OF HIM."'
    : "You rub the letters. They're still too worn to read.";
}

// --- the crypt and the vault ---

function openTomb(ctx: CaveCtx): string {
  if (ctx.state.facts.oldHalls.tomb !== 'shut') {
    return ctx.free("It's already open.");
  }
  if (ctx.placeOf('crowbar') !== 'carried' && ctx.roll('1d20') < 11) {
    return 'You heave at the lid but it only moves an inch.';
  }
  return liftLid(ctx)!;
}

function liftLid(ctx: CaveCtx): string | null {
  if (ctx.state.facts.oldHalls.tomb !== 'shut') {
    return null;
  }
  wakeKing(ctx);
  return `The lid grinds aside. There's gold in the bottom, and a skeleton wearing a crown.${isGuarded(ctx) ? ' The skeleton sits up.' : ''}`;
}

function wakeKing(ctx: CaveCtx): void {
  const { facts, turns } = ctx.state;
  facts.oldHalls.tomb = 'open';
  facts.struck = turns; // it's been a while since it got up
  ctx.put('skeleton', 'crypt');
  ctx.interrupt();
}

// it can't stop you if it's lost sight of you
function isGuarded({ state, placeOf }: CaveCtx): boolean {
  return placeOf('skeleton') === 'crypt' && isFighting(state, 'skeleton');
}

// and he means it
function speakWithKing({ state: { facts } }: CaveCtx): string {
  if (!facts.calm.includes('skeleton')) {
    facts.calm.push('skeleton');
  }
  return 'A dry voice says, "North wall. Help yourself. I can\'t spend it."';
}

function findNeedle({ state }: CaveCtx): string | null {
  if (state.facts.oldHalls.coffer === 'safe' || isLooted(state, 'coffer')) {
    return null;
  }
  state.facts.oldHalls.coffer = 'safe';
  return 'There\'s a needle in the lock, with something green on it. You snap it off.';
}

function springNeedle(ctx: CaveCtx): string | null {
  const { state } = ctx;
  if (state.facts.oldHalls.coffer === 'safe') {
    return null;
  }
  state.facts.oldHalls.coffer = 'safe';
  ctx.interrupt();
  if (lamplighterIsHere(ctx)) {
    return loseLamplighter(ctx, 'The Lamplighter goes first. A needle springs out of the lock, and that\'s the end of the Lamplighter.');
  }
  const damage = ctx.roll('2d6');
  hurt(ctx, damage, `A needle springs out of the lock. You take ${damage} poison damage.`, 'CHECK THE LOCK FIRST');
  return '';
}
