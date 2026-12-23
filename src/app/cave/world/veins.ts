import { DIRECTIONS } from '../engine/types';
import { joinList } from '../engine/words';
import { drain, foesHere, hurt, isRested, lamplighterIsHere, lightsOut, mend, recover, the, vitals } from './combat';
import { BOOTS, grueAtHome, gropeAround, returnRing } from './grue';
import { bareName, handsAreFull } from './hands';
import { CaveCtx, CaveReply, CaveRoom, CaveState, CaveThing, GEAR, RoomId, ThingId, VEINS_ROOMS, VEINS_THINGS, VeinsFacts } from './ids';
import { torchIsLit } from './light';
import { METAL, metalOn, monster } from './monsters';
import { becomeDragon, climbOut, escape, isRooted } from './past';
import { isHidden } from './ring';

export const VEINS_FACTS: VeinsFacts = {
  arch: 'shut',
  toll: '',
  ferry: 'unpaid',
  follower: 'waiting',
  talks: 0,
  asked: false,
  stock: [],
  stocked: false,
  name: 'yours',
  shadow: 'yours',
  fruit: 'whole',
  archaean: 'busy',
  crowd: 0,
  exposed: 0,
  chat: 0,
  door: false,
  read: 0,
  hole: 'tight',
  bath: 'boiling',
  scalded: false,
  handfuls: 0,
  cursed: false,
  greed: 0,
  grue: 'asleep',
  gropes: 0,
  stirred: 0,
  walked: {},
  from: '',
  way: '',
  recent: [],
  visitor: '',
  visitorAfter: ''
};

const FARE = 5;
const NAME_PRICE = 25;
const SHADOW_PRICE = 15;
const STOCK_PRICE = 5;
// turns next to the Archaean before it makes you sick, and before it moves along by itself
const SICKENS = 3;
const MOVES_ON = 7;
const HANDFUL_OF_GOLD = 20;
const MOST_HANDFULS = 6;
const REMEMBERED = 3;
// turns on the shore before the dead notice you, and before they get to you
const DEAD_NOTICE = 2;
const DEAD_CROWD_IN = 4;

// greed grows by a point a turn for every handful, and this is what you notice along the way
const GREED: readonly (readonly [atLeast: number, sign: string])[] = [
  [12, 'You\'re getting sleepy, and your pockets are nice and warm.'],
  [8, 'There are scales on the backs of your hands.'],
  [4, 'Your hands itch.']
];
const DRAGON_AT = 16;

const INTO_THE_BAY = 'You wade out into a steaming bay, in the middle of somebody\'s ceremony.';
const UP_THE_TREE = 'You climb out from under a tree the size of a mountain, with a city lit up below it.';
const UP_THE_HEAP = 'You climb the gold all the way up to a crack in the ceiling, and squeeze out into daylight.';

// the ones that bring somebody all the way back
const REVIVES: ReadonlySet<string> = new Set(['raise-dead', 'reincarnate', 'resurrection', 'revivify', 'true-resurrection']);

export const veinsRooms = {
  arch: {
    name: 'Stone Arch',
    mark: 'A',
    at: [5, 3, -4],
    look: ({ state }) =>
      `The steps end at a stone arch with writing over it. Two stone hands stick out of the sides${state.facts.veins.arch === 'open' ? ', folded' : ', palms up'}. A black river runs past on the other side, to the north.`,
    exits: { up: { to: 'engineRoom', called: ['steps', 'stairs'] }, north: { to: 'river', called: ['arch', 'archway'], blocked: passHands } },
    things: ['hands'],
    enter: ctx => {
      ctx.earn('veins');
      return null;
    },
    on: { drop: giveUp, throw: giveUp, give: giveUp },
    spells: {
      unlock: ctx => openArch(ctx, 'The stone hands fold themselves.'),
      dispel: ctx => openArch(ctx, 'The stone hands go limp.'),
      teleport: slipThrough,
      flee: slipThrough
    }
  },
  river: {
    name: 'Black River',
    mark: '~',
    at: [5, 4, -4],
    look: 'The river is black and slow, and too wide to see across. There\'s a post to tie boats to. The arch is south.',
    exits: { south: { to: 'arch', called: ['arch', 'archway'] }, north: { to: 'shore', called: ['river', 'water', 'boat'], blocked: askForBoat } },
    things: ['ferryman', 'blackWater'],
    enter: bringBoat,
    on: { swim: swimAcross, jump: swimAcross, use: crossByRope },
    spells: { ...overTo('shore'), water: hop('shore', 'The river parts for you, and you walk across the bottom.'), cold: hop('shore', 'The river freezes over, and you walk across.'), breathe: hop('shore', 'You walk across the bottom of the river.') }
  },
  shore: {
    name: 'Far Shore',
    mark: 's',
    at: [5, 5, -4],
    look: ({ state }) =>
      `You're on a gray beach, in a crowd of gray people who are all ${isNoticed(state) ? 'looking at you' : 'facing the water'}. There are paper lanterns to the west and pale trees to the east, and a tunnel glows blue-green to the north. The river is south.`,
    exits: {
      south: { to: 'river', called: ['water', 'boat'], blocked: askForBoat },
      west: { to: 'market', called: ['lanterns', 'paper'] },
      east: { to: 'orchard', called: ['trees', 'pale'] },
      north: { to: 'glass', called: ['blue', 'green'] }
    },
    things: ['shades'],
    enter: ctx => {
      bringBoat(ctx);
      const { state } = ctx;
      state.facts.veins.crowd = 0;
      ctx.put('double', state.past.body ? 'shore' : 'nowhere');
      if (state.facts.veins.follower === 'waiting' && state.facts.oldHalls.lamplighter === 'dead') {
        ctx.put('follower', 'shore');
      }
      return null;
    },
    after: crowdIn,
    on: { swim: swimAcross, use: crossByRope },
    spells: overTo('river')
  },
  market: {
    name: 'Night Market',
    mark: '$',
    at: [4, 5, -4],
    look: 'Paper lanterns hang over a row of stalls. Everybody stops talking when you walk in, and then starts again. There\'s a bench if you need to sit down. The beach is east.',
    exits: { east: { to: 'shore', called: ['beach'] } },
    things: ['drow', 'stalls', 'yourName', 'yourShadow'],
    enter: stockStall,
    before: buyFirst,
    on: {
      rest: restOnBench,
      say: answerDrow,
      give: ctx => (ctx.indirect ? null : ctx.free('"This one has no use for that, friend," says the Drow.'))
    }
  },
  orchard: {
    name: 'Pale Orchard',
    mark: 'o',
    at: [6, 5, -4],
    look: 'Mushrooms as tall as trees stand in rows, and all of them are joined at the bottom. Pale fruit hangs under the caps. It smells like bleach in here. The beach is west, and the rows lead north.',
    exits: { west: { to: 'shore', called: ['beach'] }, north: { to: 'roots', called: ['rows'] } },
    things: ['mushrooms', 'fruit'],
    on: { smell: 'It smells like bleach.' }
  },
  glass: {
    name: 'Glowing Tunnel',
    mark: 'g',
    at: [5, 6, -4],
    look: ({ state }) =>
      `${state.facts.veins.archaean === 'busy' ? 'It\'s a narrow tunnel, and everything in it is lit up blue-green.' : 'It\'s a narrow tunnel, and the walls still glow a little.'} The beach is south, and something is clacking to the north.`,
    exits: {
      south: { to: 'shore', called: ['beach'] },
      north: { to: 'loom', called: ['clacking'], blocked: ({ state }) => (state.facts.veins.archaean === 'busy' ? 'The Archaean takes up the whole tunnel.' : null) }
    },
    things: ['archaean'],
    on: {
      drop: showMetal,
      throw: showMetal,
      say: ({ state }) => (state.facts.veins.archaean === 'busy' ? 'The Archaean says it back to you, in your own voice.' : null)
    },
    spells: {
      size: squeezePast,
      teleport: squeezePast,
      flee: squeezePast
    }
  },
  loom: {
    name: 'Clacking Room',
    mark: 'L',
    at: [5, 7, -4],
    look: ({ state }) =>
      `A wooden machine fills most of the room, all barrels and tubes, with a big crank on the side. Paper tape is coming out of it. The glowing tunnel is south, and there's a crack to the west${state.facts.veins.door ? '. Behind the machine, a low doorway leads north' : ''}.`,
    exits: {
      south: 'glass',
      west: { to: 'squeeze', called: ['crack'] },
      north: { to: 'nest', called: ['door', 'doorway', 'low'], hidden: ({ facts }) => !facts.veins.door }
    },
    things: ['machine', 'tape', 'crank', 'suits'],
    on: {
      search: ctx => (ctx.direct ? null : searchMachine(ctx)),
      turn: ctx => (/crank|handle|lever|machine/.test(ctx.words) ? turnCrank(ctx) : null)
    },
    spells: { reveal: searchMachine, path: searchMachine }
  },
  squeeze: {
    name: 'Wall of Holes',
    mark: 'h',
    at: [4, 7, -4],
    look: ({ state }) =>
      `The west wall is full of holes shaped like people. ${state.facts.veins.hole === 'wide' ? 'One of them used to be shaped like you, and it\'s a lot bigger now.' : 'One of them is shaped like you.'} It's warm in there. The clacking room is east.`,
    exits: { east: { to: 'loom', called: ['crack'] }, west: { to: 'boiling', called: ['hole', 'holes', 'wall'], blocked: squeezeIn } },
    things: ['holes'],
    on: { dig: widenHole },
    spells: {
      size: hop('boiling', 'You shrink, along with everything you\'re carrying, and walk through the hole.'),
      teleport: hop('boiling', 'You vanish, and reappear on the other side of the wall.'),
      flee: hop('boiling', 'You vanish, and reappear on the other side of the wall.'),
      dig: widenHole
    }
  },
  boiling: {
    name: 'Boiling Tunnel',
    mark: 'b',
    at: [3, 7, -4],
    look: ({ state }) =>
      `The tunnel slopes down to the west, into ${state.facts.veins.bath === 'cooled' ? 'warm' : 'boiling'} water, and there's daylight at the far end. One wall is covered in scales, and it moves in and out. The hole you came in by is east.`,
    exits: { east: { to: 'squeeze', called: ['hole'] }, west: { out: 'vamasMaw', say: ctx => escape(ctx, INTO_THE_BAY) } },
    things: ['hotWater', 'serpent'],
    on: { go: ctx => (ctx.direction === 'west' ? testWater(ctx) : null), swim: takeBath, jump: takeBath },
    spells: {
      cold: ctx => coolBath(ctx, 'The water stops boiling.'),
      water: ctx => coolBath(ctx, 'The boiling water goes somewhere else, and warmer water takes its place.'),
      fly: ctx => climbOut(ctx, 'vamasMaw', `You fly down the tunnel, just over the water. ${INTO_THE_BAY}`)
    }
  },
  roots: {
    name: 'Great Roots',
    mark: 'r',
    at: [6, 6, -4],
    look: 'Roots as thick as houses come down through the ceiling. Something has been chewing on them. There\'s light a long way up. The orchard is south, and something shines to the east.',
    exits: { south: 'orchard', east: { to: 'hoard', called: ['shine'] }, up: { out: 'worldTree', say: ctx => escape(ctx, UP_THE_TREE) } },
    things: ['greatRoots'],
    on: { go: ctx => (ctx.direction === 'up' ? climbRoots(ctx) : null) },
    spells: {
      fly: ctx => climbOut(ctx, 'worldTree', UP_THE_TREE),
      climb: ctx => climbOut(ctx, 'worldTree', UP_THE_TREE)
    }
  },
  hoard: {
    name: 'Hoard',
    mark: 'H',
    at: [7, 6, -4],
    look: ({ state, placeOf }) =>
      `Gold is heaped up to the ceiling, where there's a crack with daylight in it. ${state.past.body?.dragon && placeOf('body') === 'hoard' ? '' : 'There\'s a dent in the middle of the heap, about the size of a dragon. '}The roots are west.`,
    exits: { west: 'roots', up: { out: 'hoardBuilder', say: ctx => escape(ctx, UP_THE_HEAP) } },
    things: ['heapOfGold', 'dent'],
    before: sneakPastDragon,
    on: { go: ctx => (ctx.direction === 'up' ? climbHeap(ctx) : null) },
    spells: {
      fly: ctx => climbOut(ctx, 'hoardBuilder', UP_THE_HEAP),
      climb: ctx => climbOut(ctx, 'hoardBuilder', UP_THE_HEAP),
      detect: 'The gold glows, and so does the dent.'
    }
  },
  nest: {
    name: 'Nest',
    mark: 'n',
    at: [5, 8, -4],
    // you only ever see it for a moment
    look: 'It\'s a nest made of boots, as high as a throne, and the grue is sitting in it. The doorway is south.',
    exits: { south: { to: 'loom', called: ['door', 'doorway', 'low'] } },
    things: ['boots'],
    enter: ctx => {
      const wasLit = ctx.state.lit;
      ctx.state.lit = false;
      ctx.put('grue', 'nest');
      ctx.interrupt();
      return `${wasLit ? `Your light goes out${lamplighterIsHere(ctx) ? ', and so does the Lamplighter\'s lantern' : ''}. ` : ''}Something in here is breathing. You put a hand down, and feel a boot.`;
    },
    after: grueAtHome,
    on: { feel: gropeAround, drop: ctx => (ctx.direct === 'ring' ? returnRing(ctx) : null), throw: ctx => (ctx.direct === 'ring' ? returnRing(ctx) : null) }
  }
} satisfies Record<(typeof VEINS_ROOMS)[number], CaveRoom>;

export const veinsThings = {
  // --- the arch ---
  hands: {
    name: 'the stone hands',
    words: ['hand', 'hands', 'stone', 'arch', 'archway', 'writing', 'palm', 'palms', 'letters'],
    look: ({ state, words }) => {
      if (!/\b(hands?|palms?)\b/.test(words)) {
        return 'It says ABANDON SOMETHING, ALL WHO ENTER HERE.';
      }
      return state.facts.veins.arch === 'open' ? 'They\'re folded.' : 'They\'re as big as shovels, and they\'re waiting for something.';
    },
    fixed: true,
    on: {
      give: ctx => (ctx.direct === 'hands' ? null : giveUp(ctx)),
      throw: ctx => (ctx.direct === 'hands' ? null : giveUp(ctx)),
      pay: ctx => ctx.free('The coins slide off the stone hands and back into your pocket.'),
      attack: 'You hurt your own hand.',
      open: 'They\'re a lot stronger than you.',
      take: 'You shake one of the stone hands. It\'s a firm handshake.',
      pet: 'You shake one of the stone hands. It\'s a firm handshake.'
    }
  },

  // --- the river ---
  ferryman: {
    name: 'a Talpid ferryman',
    words: ['ferryman', 'talpid', 'boat', 'ferry', 'mole', 'boatman'],
    here: 'A Talpid ferryman is waiting in a flat boat.',
    look: 'The ferryman looks like a mole the size of a dwarf, with a leather apron and a long pole.',
    fixed: true,
    on: {
      talk: ctx => (hasPaid(ctx.state) ? '"Get in," says the ferryman.' : nameFare(ctx)),
      pay: payFerryman,
      give: ctx => (ctx.direct === 'bottle' ? treatFerryman(ctx) : ctx.direct === 'ferryman' ? null : ctx.free('"I can\'t drink that," says the ferryman.')),
      enter: rideBoat,
      take: '"It\'s my boat," says the ferryman.',
      attack: 'The ferryman pushes the boat out of reach, and waits there until you calm down.',
      pet: 'The ferryman\'s fur is wet.'
    },
    spells: { charm: ctx => (hasPaid(ctx.state) ? null : settleFare(ctx, '"This one\'s free," says the ferryman. "I like your face."')) }
  },
  blackWater: {
    name: 'the river',
    words: ['river', 'water', 'black', 'post'],
    look: ({ words }) => (/post/.test(words) ? 'It\'s a wooden post, worn smooth by ropes.' : 'It\'s so black that you can\'t see your hand in it.'),
    sound: 'a river',
    fixed: true,
    on: {
      enter: swimAcross,
      drink: 'You drink some, and forget what you came over here for.',
      feel: 'It\'s freezing.'
    }
  },

  // --- the shore ---
  shades: {
    name: 'the gray people',
    words: ['people', 'gray', 'grey', 'crowd', 'shades', 'shade', 'dead', 'ghosts'],
    look: ({ state }) => (isNoticed(state) ? 'They\'re all looking at you.' : 'They\'re all looking at the river, and you can see it through them.'),
    sound: 'whispering',
    fixed: true,
    on: { talk: ({ state }) => (isNoticed(state) ? 'They don\'t answer.' : 'They don\'t notice you.'), attack: 'It goes right through them.', pet: 'Your hand goes right through.', feel: 'Your hand goes right through.' },
    spells: {
      dead: ({ state }) => {
        state.facts.veins.crowd = Math.max(state.facts.veins.crowd, DEAD_NOTICE);
        return 'They all turn around at once and tell you how they died. A lot of them say it was the chest.';
      },
      radiant: ({ state }) => {
        state.facts.veins.crowd = 0;
        return 'The gray people back away from the light.';
      }
    }
  },
  double: {
    name: 'you',
    words: ['double', 'yourself', 'myself', 'me', 'you', 'one'],
    here: 'One of the gray people is you.',
    look: 'You look a little gray.',
    fixed: true,
    on: { talk: askYourself, attack: 'It goes right through you.', pet: 'Your hand goes right through.', feel: 'Your hand goes right through.' }
  },
  follower: {
    name: 'the Lamplighter\'s shade',
    words: ['shade', 'lamplighter', 'lantern', 'footsteps'],
    here: ({ state }) => (state.facts.veins.follower === 'waiting' ? 'The Lamplighter is in the crowd, holding up a lantern with no light in it.' : ''),
    look: ctx => (ctx.state.facts.veins.follower === 'following' ? lookBack(ctx) : 'Young, gray, and carrying a few previously owned bags.'),
    fixed: true,
    follows: state => state.facts.veins.follower === 'following',
    after: leadOut,
    on: { talk: offerToLead, take: offerToLead, pay: offerToLead, pet: 'Your hand goes right through.' },
    spells: { dead: ctx => (REVIVES.has(ctx.spell!.id) ? bringBack(ctx, 'The Lamplighter takes a breath and drops the bags.') : null) }
  },

  // --- the market ---
  drow: {
    name: 'a Drow',
    words: ['drow', 'elf', 'merchant', 'friend', 'silk'],
    here: ({ state }) => `A Drow in white silk is sitting behind the nearest stall${state.facts.veins.stock.length ? ', with some things you\'ve seen before' : ''}.`,
    look: 'The Drow is very beautiful, and has been smiling at you since you came in.',
    fixed: true,
    on: {
      talk: talkToDrow,
      pay: ctx => (ctx.state.facts.veins.stock.length ? ctx.ask('"For which, friend?" says the Drow.', 'buy') : ctx.free('"There is nothing left to buy, friend," says the Drow.')),
      give: ctx => (ctx.direct === 'drow' ? null : ctx.free('"This one has no use for that, friend," says the Drow.')),
      attack: 'You swing at the Drow, who isn\'t there any more. "Are you finished, friend?" says the Drow, from the other side of the stall.',
      take: '"No, friend," says the Drow.',
      pet: '"No, friend," says the Drow.'
    },
    spells: {
      harm: '"That is a very small spell, friend," says the Drow.',
      charm: '"This one already likes you, friend," says the Drow.'
    }
  },
  stalls: {
    name: 'the stalls',
    words: ['stall', 'stalls', 'lantern', 'lanterns', 'paper', 'bench', 'teeth', 'candles', 'jars', 'jar'],
    look: ({ words }) => (/bench/.test(words) ? 'It\'s an ordinary bench.' : 'They\'re selling teeth, used candles, and jars with nothing in them.'),
    fixed: true,
    on: {
      enter: ctx => restOnBench(ctx) ?? 'You sit down for a while.',
      take: '"That one has been sold, friend," says the Drow.',
      open: 'You open a jar, and somebody inside it finishes a sentence.'
    }
  },
  yourName: {
    name: 'your name',
    words: ['name'],
    look: ({ state }) => (state.facts.veins.name === 'sold' ? 'You can\'t remember it.' : 'You\'ve had it for as long as you can remember.'),
    here: '',
    fixed: true,
    on: { give: sellName }
  },
  yourShadow: {
    name: 'your shadow',
    words: ['shadow'],
    look: ({ state }) => (state.facts.veins.shadow === 'sold' ? 'You don\'t have one.' : 'It\'s on the floor behind you.'),
    here: '',
    fixed: true,
    on: { give: sellShadow }
  },

  // --- the orchard ---
  mushrooms: {
    name: 'the mushrooms',
    words: ['mushroom', 'mushrooms', 'tree', 'trees', 'cap', 'caps', 'fungus', 'shimmerling', 'rows'],
    look: 'There\'s only one of them, really. It goes down through the floor.',
    fixed: true,
    on: {
      attack: 'You cut a piece off, and it grows back while you watch.',
      eat: 'You take a bite, and it tastes like soap.',
      take: 'It\'s all one piece, and it\'s a lot bigger than you.',
      light: 'The nearest one shrivels, and the rest of them lean away from you.'
    },
    spells: {
      speak: '"EAT," say all of the mushrooms.',
      fire: ctx => {
        ctx.say('The nearest mushrooms shrivel, and the rest of them lean away from you.');
        return null;
      }
    }
  },
  fruit: {
    name: 'the pale fruit',
    words: ['fruit', 'pale', 'fruits'],
    look: 'It\'s soft and white, and about the size of a fist.',
    fixed: true,
    on: { eat: eatFruit, take: 'It turns to slush as soon as it\'s off the stalk.', feel: 'It\'s warm.', smell: 'It smells like honey and bleach.' },
    spells: { detect: 'The fruit glows green. It\'s Necromancy, but the healing kind.' }
  },
  threads: {
    name: 'some white threads',
    words: ['thread', 'threads', 'white', 'arm', 'arms'],
    here: 'White threads are growing out of your arms.',
    look: 'They\'re as thin as hairs, and all of them are pointing back toward the orchard.',
    fixed: true,
    follows: () => true,
    on: {
      take: 'They come out easily, and grow straight back.',
      attack: 'You cut them off, and they grow straight back.',
      eat: 'They taste like soap.',
      light: burnThreads
    },
    spells: {
      // and still catch whatever else is in the room
      fire: ctx => {
        ctx.say(pullThreads(ctx, 'The white threads burn away.'));
        return null;
      },
      dispel: ctx => pullThreads(ctx, 'The white threads shrivel up and fall off.'),
      heal: ctx => (/restoration/.test(ctx.spell!.id) ? mend(ctx, pullThreads(ctx, 'The white threads shrivel up and fall off.')) : null)
    }
  },

  // --- the glowing tunnel ---
  archaean: {
    name: 'an Archaean',
    words: ['archaean', 'glass', 'person', 'sculpture'],
    here: ({ state }) =>
      state.facts.veins.archaean === 'busy'
        ? 'An Archaean is brushing dust off the wall, one inch at a time.'
        : 'An Archaean is standing to one side, looking at something very small.',
    look: ctx => {
      const metal = metalOn(ctx.state);
      return `It looks like a person made of glass, with a light inside it.${metal && ctx.state.facts.veins.archaean === 'busy' ? ` Its head is turned toward your ${bareName(ctx, metal)}.` : ''}`;
    },
    sound: 'hissing',
    fixed: true,
    after: standNearArchaean,
    on: {
      talk: ({ state }) => {
        const { veins } = state.facts;
        if (veins.archaean === 'aside' || veins.chat) {
          return 'It\'s still thinking.';
        }
        veins.chat = 1;
        return 'The Archaean starts to turn its head.';
      },
      give: ctx => (ctx.direct === 'archaean' ? null : showMetal(ctx) ?? ctx.free('The Archaean doesn\'t seem to see it.')),
      use: showMetal,
      throw: ctx => (ctx.direct === 'archaean' ? null : showMetal(ctx)),
      pay: ctx => {
        const { state } = ctx;
        if (!state.gold || state.facts.veins.archaean === 'aside') {
          return null;
        }
        state.gold--;
        return stepAside(ctx, 'You put a gold coin on the floor');
      },
      attack: 'It\'s like hitting an anvil. The Archaean doesn\'t notice.',
      open: 'It\'s a lot heavier than it looks.',
      pet: 'It\'s warm, and your hand comes away gray.',
      feel: 'It\'s warm, and your hand comes away gray.'
    },
    spells: {
      thunder: ctx => (ctx.state.facts.veins.archaean === 'busy' ? moveAside(ctx, 'The Archaean rings like a bell, and flattens itself against the wall.') : null)
    }
  },

  // --- the clacking room ---
  machine: {
    name: 'a wooden machine',
    words: ['machine', 'wooden', 'loom', 'barrel', 'barrels', 'tube', 'tubes'],
    look: ({ state }) => `The barrels are labeled, but only with numbers. ${state.facts.veins.door ? 'There\'s a doorway behind it.' : 'It isn\'t quite flush with the north wall.'}`,
    sound: 'clacking',
    fixed: true,
    on: { search: searchMachine, open: searchMachine, use: turnCrank, pull: turnCrank, attack: 'You kick a barrel loose. One of the men in suits writes that down, and puts it back.' },
    spells: { detect: 'The machine isn\'t magic at all.' }
  },
  tape: {
    name: 'the paper tape',
    words: ['tape', 'paper', 'printing'],
    look: readTape,
    fixed: true,
    on: { take: readTape, pull: readTape, search: readTape, feel: 'It\'s still warm.' }
  },
  crank: {
    name: 'the crank',
    words: ['crank', 'handle', 'lever'],
    look: 'It\'s worn smooth.',
    fixed: true,
    on: { pull: turnCrank, use: turnCrank }
  },
  suits: {
    name: 'some men in suits',
    words: ['man', 'men', 'suit', 'suits', 'derro'],
    here: 'Some men in suits are working the machine. None of them look at you.',
    look: 'They all have the same face, and it\'s hard to remember it when you look away.',
    fixed: true,
    on: {
      talk: '"We\'re not here," says one of the men in suits.',
      attack: 'You hit one of the suits, and there\'s nobody in it. The others keep working.',
      pay: '"You already did," says one of the men in suits.',
      take: 'The men in suits write that down.',
      pet: 'The men in suits write that down.'
    },
    spells: { charm: 'The men in suits write that down.', harm: 'The men in suits write that down.', speak: 'They\'re all saying numbers.' }
  },

  // --- the wall of holes ---
  holes: {
    name: 'the holes',
    words: ['hole', 'holes', 'wall', 'west'],
    look: ({ state }) => (state.facts.veins.hole === 'wide' ? 'You could get a cart through it.' : 'Yours is exactly your size, down to the ears.'),
    // it's coming from the other side
    sound: ({ state }) => (state.room === 'boiling' ? '' : 'breathing'),
    fixed: true,
    on: {
      enter: ctx => {
        const stopped = squeezeIn(ctx);
        if (stopped === null) {
          ctx.state.room = 'boiling';
        }
        return stopped ?? '';
      },
      feel: 'The edges are smooth, and a little warm.',
      dig: widenHole,
      attack: ctx => (ctx.indirect === 'pickaxe' ? widenHole(ctx) : 'Tiny cracks appear around the hole.')
    }
  },

  // --- the boiling tunnel ---
  hotWater: {
    name: 'the water',
    words: ['water', 'boiling', 'bath', 'daylight'],
    look: ({ state }) => (state.facts.veins.bath === 'cooled' ? 'It\'s about as warm as a bath.' : 'It\'s boiling.'),
    sound: 'bubbling',
    fixed: true,
    on: { enter: takeBath, cross: takeBath, feel: ({ state }) => (state.facts.veins.bath === 'cooled' ? 'It\'s warm.' : 'Ow.'), drink: 'You\'d need some tea.' }
  },
  serpent: {
    name: 'the wall',
    words: ['wall', 'scale', 'scales', 'serpent', 'snake', 'eye'],
    look: 'The scales are as big as shields, and they\'re moving in and out. It looks a lot like breathing.',
    sound: 'very slow breathing',
    fixed: true,
    on: { attack: disturbSerpent, prod: disturbSerpent, talk: disturbSerpent, open: disturbSerpent, take: disturbSerpent, pet: 'It\'s hot, and it\'s breathing.', feel: 'It\'s hot, and it\'s breathing.' },
    spells: { harm: ctx => (ctx.direct === 'serpent' ? disturbSerpent(ctx) : null), speak: '"Five more minutes," says the wall.' }
  },

  // --- the roots ---
  greatRoots: {
    name: 'the roots',
    words: ['root', 'roots', 'great', 'tooth', 'teeth', 'marks', 'bark'],
    look: 'The tooth marks are as long as your arm, and none of them are fresh.',
    fixed: true,
    on: { enter: climbRoots, attack: 'It would take you about a year.', eat: 'Something beat you to it.', take: 'They\'re holding up a tree.' },
    spells: { speak: '"Is it gone?" say the roots.' }
  },

  // --- the hoard ---
  heapOfGold: {
    name: 'a heap of gold',
    words: ['gold', 'heap', 'hoard', 'coin', 'coins', 'treasure', 'money', 'handful', 'crack'],
    look: 'It\'s mostly coins, sorted by size. All of it is warm.',
    fixed: true,
    loot: () => true,
    on: { take: takeGold, dig: takeGold, search: takeGold, drop: putGoldBack, give: putGoldBack, enter: climbHeap, feel: 'It\'s warm.' }
  },
  dent: {
    name: 'the dent',
    words: ['dent', 'middle'],
    look: 'It\'s still warm, and it looks comfortable.',
    fixed: true,
    on: { enter: lieDown }
  },
  scales: {
    name: 'some scales',
    words: ['scale', 'scales', 'skin', 'claws'],
    // the heap and the stone hands go by these too
    called: ({ room }) => [...(room === 'hoard' ? [] : ['gold', 'coins', 'handful']), ...(room === 'arch' ? [] : ['hand', 'hands'])],
    here: '',
    look: ({ state }) => (state.facts.veins.greed >= 8 ? 'They go all the way up to your elbows.' : 'Your skin is dry, and a little bit gold.'),
    fixed: true,
    inTheDark: () => true,
    follows: () => true,
    on: {
      take: ctx => (/gold|coin|handful/.test(ctx.words) ? ctx.free('You already have that.') : 'They\'re stuck on.'),
      attack: 'Ow.',
      feel: 'They\'re warm.',
      drop: putGoldBack,
      throw: putGoldBack
    },
    spells: { dispel: ctx => liftCurse(ctx, 'The scales fall off your hands, and the gold in your pockets goes cold.') }
  },

  // --- the nest ---
  boots: BOOTS
} satisfies Record<(typeof VEINS_THINGS)[number], CaveThing>;

// --- the arch ---

// whatever you're carrying that you could do without
function belongings({ world, placeOf }: CaveCtx): ThingId[] {
  return (Object.keys(world.things) as ThingId[]).filter(thing => placeOf(thing) === 'carried' && !world.carried.includes(thing));
}

function passHands(ctx: CaveCtx): string | null {
  const { veins } = ctx.state.facts;
  if (veins.arch === 'open') {
    return null;
  }
  if (belongings(ctx).length) {
    return 'The stone hands close in front of you, and open again when you step back.';
  }
  // just this once
  ctx.say('The stone hands go through your pockets, don\'t find anything they want, and let you by.');
  return null;
}

function giveUp(ctx: CaveCtx): string | null {
  const { direct } = ctx;
  const { veins, mines } = ctx.state.facts;
  if (veins.arch === 'open' || !direct || ctx.placeOf(direct) !== 'carried' || ctx.world.carried.includes(direct)) {
    return null;
  }
  if (direct === 'ring') {
    mines.ring = 'found';
  }
  veins.toll = direct;
  ctx.put(direct, 'nest');
  return openArch(ctx, `The stone hands close around your ${bareName(ctx, direct)} and sink into the arch with it. They come back empty, and fold themselves.`);
}

function openArch({ state }: CaveCtx, how: string): string | null {
  if (state.facts.veins.arch === 'open') {
    return null;
  }
  state.facts.veins.arch = 'open';
  return how;
}

function slipThrough(ctx: CaveCtx): string | null {
  if (ctx.state.facts.veins.arch === 'open' || isOnlyRunning(ctx)) {
    return null;
  }
  ctx.state.room = 'river';
  return 'You vanish, and reappear on the other side of the arch.';
}

// --- the river ---

// it's always on your side
function bringBoat(ctx: CaveCtx): null {
  ctx.put('ferryman', ctx.state.room);
  ctx.put('blackWater', ctx.state.room);
  return null;
}

function hasPaid({ facts }: CaveState): boolean {
  return facts.veins.ferry === 'paid';
}

function otherBank({ room }: CaveState): RoomId {
  return room === 'river' ? 'shore' : 'river';
}

function nameFare(ctx: CaveCtx): string {
  return ctx.offer(ctx.free(`"${FARE} gold," says the ferryman. "Or something to drink."`), 'pay ferryman');
}

function askForBoat(ctx: CaveCtx): string | null {
  if (!hasPaid(ctx.state)) {
    return nameFare(ctx);
  }
  ctx.say('The ferryman takes you across. It\'s a long way, and neither of you says anything.');
  return null;
}

function rideBoat(ctx: CaveCtx): string {
  const stopped = askForBoat(ctx);
  if (stopped === null) {
    ctx.state.room = otherBank(ctx.state);
  }
  return stopped ?? '';
}

function payFerryman(ctx: CaveCtx): string {
  const { state } = ctx;
  if (hasPaid(state)) {
    return ctx.free('"You\'re good both ways," says the ferryman.');
  }
  if (state.gold < FARE) {
    return ctx.free(`The ferryman wants ${FARE} gp. You have ${state.gold}.`);
  }
  state.gold -= FARE;
  return settleFare(ctx, `You pay ${FARE} gp. "Both ways," says the ferryman, and makes room in the boat.`);
}

function treatFerryman(ctx: CaveCtx): string {
  const { state } = ctx;
  const refund = hasPaid(state) ? FARE : 0;
  ctx.put('bottle', 'nowhere');
  state.gold += refund;
  return settleFare(
    ctx,
    `The ferryman drinks the whole bottle${refund ? ', gives you your gold back,' : ''} and makes room in the boat. "Don't stand next to the glass ones for long," says the ferryman. "And whatever the hands take, it ends up behind the machine."`
  );
}

function settleFare({ state }: CaveCtx, how: string): string {
  state.facts.veins.ferry = 'paid';
  return how;
}

function swimAcross(ctx: CaveCtx): string {
  const { state } = ctx;
  const to = otherBank(state);
  if (ctx.placeOf('rope') === 'carried') {
    state.room = to;
    return 'You loop your rope around the post, wade across with both ends in your hands, and pull it over after you.';
  }
  const damage = ctx.roll('2d6');
  const doused = state.lit ? `, and ${lightsOut(ctx)}` : '';
  hurt(ctx, damage, `You swim for it. The water is freezing${doused}. You take ${damage} damage.`, 'PAY THE FERRYMAN');
  if (state.facts.hp) {
    state.lit = false;
    state.room = to;
  }
  return '';
}

function crossByRope(ctx: CaveCtx): string | null {
  return ctx.direct === 'rope' && ctx.placeOf('rope') === 'carried' ? swimAcross(ctx) : null;
}

// Expeditious Retreat isn't blinking
function isOnlyRunning({ spell }: CaveCtx): boolean {
  return spell?.id === 'expeditious-retreat';
}

// a spell that takes you next door. in a fight, it's for the fight
function hop(to: RoomId, how: string): CaveReply {
  return ctx => {
    if (isOnlyRunning(ctx) || foesHere(ctx).length || ctx.direct) {
      return null;
    }
    ctx.state.room = to;
    return how;
  };
}

function overTo(to: RoomId): NonNullable<CaveRoom['spells']> {
  const blink = hop(to, 'You vanish, and reappear on the other side of the river.');
  return {
    fly: hop(to, 'You fly across the river. It takes a while.'),
    climb: hop(to, 'You walk across the river on the ceiling. Eww.'),
    teleport: blink,
    flee: blink
  };
}

// --- the shore ---

function isNoticed({ facts }: CaveState): boolean {
  return facts.veins.crowd >= DEAD_NOTICE;
}

// they only want the warmth, but there are a lot of them
function crowdIn(ctx: CaveCtx): null {
  const { state } = ctx;
  const { veins } = state.facts;
  if (isHidden(state)) {
    return null;
  }
  veins.crowd++;
  if (veins.crowd === DEAD_NOTICE) {
    ctx.say('Some of the gray people have turned around.');
  } else if (veins.crowd >= DEAD_CROWD_IN) {
    ctx.interrupt();
    drain(ctx, ctx.roll('1d6'), 'One of the gray people puts a cold hand on you', "DON'T LINGER ON THE SHORE");
  }
  return null;
}

function askYourself({ state, world }: CaveCtx): string {
  const { body } = state.past;
  if (!body) {
    return 'You don\'t notice you.';
  }
  if (body.dragon) {
    return '"I\'m fine where I am," you say.';
  }
  const where = world.rooms[body.room].name;
  return body.stone ? `"I can't feel my legs," you say. "They're in the ${where}."` : `"I'm still in the ${where}," you say. "Go and get my things."`;
}

function offerToLead(ctx: CaveCtx): string {
  const { veins } = ctx.state.facts;
  if (veins.follower === 'following') {
    return 'Nobody answers.';
  }
  veins.follower = 'following';
  return '"Is the deal still on?" says the Lamplighter. "You go first this time, all the way up the steps. Don\'t look back."';
}

export function lookBack(ctx: CaveCtx): string {
  const { veins } = ctx.state.facts;
  if (veins.follower !== 'following') {
    const [foe] = foesHere(ctx);
    if (foe) {
      return `${the(monster(foe).name)} is right behind you.`;
    }
    return `There's nobody behind you${lamplighterIsHere(ctx) ? ', since the Lamplighter goes first' : ''}.`;
  }
  veins.follower = 'lost';
  ctx.put('follower', 'nowhere');
  return 'You look back. The Lamplighter is right behind you, and then there\'s nobody there.';
}

const BEHIND_YOU = [
  'You can hear footsteps behind you.',
  'You can\'t hear any footsteps behind you.',
  'Somebody behind you says your name.',
  'Something behind you falls over.'
];

function leadOut(ctx: CaveCtx): string | null {
  const { state } = ctx;
  if (state.facts.veins.follower !== 'following') {
    return null;
  }
  if (state.room === 'engineRoom') {
    return bringBack(ctx, 'The Lamplighter walks out from behind you, and lights the lantern.');
  }
  return ctx.verb === 'go' ? ctx.pick(BEHIND_YOU) : null;
}

function bringBack(ctx: CaveCtx, how: string): string {
  const { facts, room } = ctx.state;
  facts.veins.follower = 'back';
  facts.oldHalls.lamplighter = 'hired';
  ctx.put('follower', 'nowhere');
  ctx.put('lamplighter', room);
  ctx.earn('shade');
  return how;
}

// --- the market ---

// whatever you didn't take from the pack
function stockStall(ctx: CaveCtx): null {
  const { veins } = ctx.state.facts;
  if (!veins.stocked) {
    veins.stocked = true;
    veins.stock = GEAR.filter(thing => ctx.placeOf(thing) === 'nook');
    veins.stock.forEach(thing => ctx.put(thing, 'market'));
  }
  return null;
}

function buyFirst(ctx: CaveCtx): string | null {
  const { state, verb, direct } = ctx;
  const { stock } = state.facts.veins;
  // it's all still the Drow's until it's in your hands
  if (!direct || !stock.includes(direct) || verb === 'examine') {
    return null;
  }
  if (verb !== 'take') {
    return ctx.free('"You have not bought that yet, friend," says the Drow.');
  }
  if (/^(all|everything)$/.test(ctx.words)) {
    ctx.interrupt();
    return ctx.free('"One at a time, friend," says the Drow.');
  }
  if (handsAreFull(ctx)) {
    return null;
  }
  if (state.gold < STOCK_PRICE) {
    return ctx.free(`"That is ${STOCK_PRICE} gold, friend," says the Drow. You have ${state.gold}.`);
  }
  state.gold -= STOCK_PRICE;
  state.facts.veins.stock = stock.filter(thing => thing !== direct);
  ctx.put(direct, 'carried');
  return `You pay ${STOCK_PRICE} gp for your ${bareName(ctx, direct)}.`;
}

function restOnBench(ctx: CaveCtx): string | null {
  if (isRested(ctx.state)) {
    return null;
  }
  recover(ctx);
  return `You sleep on the bench until you feel better. ${vitals(ctx.state).text}`;
}

function talkToDrow(ctx: CaveCtx): string {
  const { veins } = ctx.state.facts;
  veins.talks++;
  if (veins.talks === 2) {
    veins.asked = true;
    return ctx.ask('"And do you find the dark agreeable, friend?" says the Drow.', 'answer');
  }
  if (veins.talks === 3) {
    return '"You should visit the City, friend," says the Drow. "You would be such a surprise."';
  }
  const wanted = [
    ...(veins.name === 'yours' ? [`${NAME_PRICE} gold for your name`] : []),
    ...(veins.shadow === 'yours' ? [`${SHADOW_PRICE} gold for your shadow`] : [])
  ];
  const offers = [
    ...(wanted.length ? [`This one will pay ${wanted.join(', or ')}.`] : []),
    ...(veins.stock.length ? [`These are ${STOCK_PRICE} gold each.`] : [])
  ];
  return `"Good evening, friend," says the Drow.${offers.length ? ` "${offers.join(' ')}"` : ''}`;
}

// there's no wrong answer, or at least nobody says so
function answerDrow(ctx: CaveCtx): string | null {
  const { veins } = ctx.state.facts;
  if (!veins.asked) {
    return null;
  }
  veins.asked = false;
  return '"I see," says the Drow, and the next stall over goes quiet.';
}

function sellName(ctx: CaveCtx): string {
  const { state } = ctx;
  if (state.facts.veins.name === 'sold') {
    return ctx.free('"You have already sold it, friend," says the Drow.');
  }
  state.facts.veins.name = 'sold';
  state.gold += NAME_PRICE;
  ctx.earn('bargain');
  return `"Thank you, friend," says the Drow. You get ${NAME_PRICE} gp, and can't remember what you sold.`;
}

function sellShadow(ctx: CaveCtx): string {
  const { state } = ctx;
  if (state.facts.veins.shadow === 'sold') {
    return ctx.free('"You have already sold it, friend," says the Drow.');
  }
  if (state.facts.veins.shadow === 'back') {
    return ctx.free('"This one does not buy the same thing twice, friend," says the Drow.');
  }
  state.facts.veins.shadow = 'sold';
  state.gold += SHADOW_PRICE;
  ctx.earn('bargain');
  return `"Thank you, friend," says the Drow, and rolls your shadow up like a rug. You get ${SHADOW_PRICE} gp.`;
}

// --- the orchard ---

function eatFruit(ctx: CaveCtx): string {
  const { veins } = ctx.state.facts;
  const isFirst = veins.fruit === 'whole';
  recover(ctx);
  veins.fruit = 'eaten';
  ctx.put('threads', ctx.state.room);
  return `It tastes like honey and bleach, and you've never felt better. ${isFirst ? 'White threads start growing out of your arms.' : 'The white threads get longer.'} ${vitals(ctx.state).text}`;
}

function pullThreads(ctx: CaveCtx, how: string): string {
  ctx.state.facts.veins.fruit = 'whole';
  ctx.put('threads', 'nowhere');
  return how;
}

function burnThreads(ctx: CaveCtx): string {
  if (!torchIsLit(ctx)) {
    return ctx.free('You don\'t have a flame to light them with.');
  }
  const damage = ctx.roll('1d6');
  hurt(ctx, damage, `You hold your arms over the torch until the white threads burn away, and take ${damage} fire damage.`);
  return ctx.state.facts.hp ? pullThreads(ctx, '') : '';
}

// --- the glowing tunnel ---

function moveAside(ctx: CaveCtx, how: string): string {
  ctx.state.facts.veins.archaean = 'aside';
  ctx.earn('archaean');
  return how;
}

function stepAside(ctx: CaveCtx, how: string): string {
  return moveAside(ctx, `${how}. The Archaean bends down to look at it, very slowly, and there's room to get past.`);
}

// dropped, thrown or held out, it comes to the same thing
function showMetal(ctx: CaveCtx): string | null {
  const { direct } = ctx;
  if (ctx.state.facts.veins.archaean === 'aside' || !direct || !(METAL.includes(direct) || direct === 'shirt') || ctx.placeOf(direct) !== 'carried') {
    return null;
  }
  ctx.put(direct, ctx.state.room);
  return stepAside(ctx, `You put your ${bareName(ctx, direct)} on the floor`);
}

function squeezePast(ctx: CaveCtx): string | null {
  if (ctx.state.facts.veins.archaean === 'aside' || isOnlyRunning(ctx)) {
    return null;
  }
  ctx.state.room = 'loom';
  ctx.earn('archaean');
  return 'You get past without touching it.';
}

// one line a turn, for as long as you can stand it
const CHAT: readonly ((ctx: CaveCtx) => string)[] = [
  () => '"Hello," says the Archaean, in your voice. "All of you."',
  ctx => ctx.offer('"We are asking the heart," says the Archaean. "Is it well?"', 'say yes'),
  () => '"The hands may bring us something," says the Archaean. "Something that rusts."',
  ctx => moveAside(ctx, '"The feet want to go," says the Archaean, and it takes one long step to the side.')
];

function standNearArchaean(ctx: CaveCtx): string | null {
  const { facts } = ctx.state;
  const { veins } = facts;
  if (veins.archaean === 'aside') {
    return null;
  }
  veins.exposed++;
  if (veins.exposed === SICKENS - 1) {
    ctx.say('There\'s a taste of metal in your mouth.');
  } else if (veins.exposed >= SICKENS) {
    const damage = ctx.roll('1d3');
    hurt(ctx, damage, `Your gums bleed, and you take ${damage} poison damage.`, "DON'T STAND BY THE GLASS");
    if (!facts.hp) {
      return '';
    }
  }
  if (veins.chat) {
    // it takes a turn to get going
    return veins.chat++ === 1 ? null : CHAT[veins.chat - 3](ctx);
  }
  return veins.exposed >= MOVES_ON ? moveAside(ctx, 'The Archaean finishes with that part of the wall, and takes one long step to the side.') : null;
}

// --- the clacking room ---

function searchMachine(ctx: CaveCtx): string | null {
  const { veins } = ctx.state.facts;
  if (veins.door) {
    return null;
  }
  veins.door = true;
  return 'You look behind the machine, and find a low doorway going north. There isn\'t any light in it.';
}

// what the machine has on you. all of it's true, whatever it seems to mean
const TAPE: readonly ((ctx: CaveCtx) => string | null)[] = [
  ({ state }) => (state.facts.veins.recent.length ? `${state.facts.veins.recent.join('. ')}.` : null),
  ({ state }) => {
    const { walked } = state.facts.veins;
    const [most] = DIRECTIONS.filter(way => walked[way]).sort((a, b) => walked[b]! - walked[a]!);
    return most ? `SUBJECT HAS GONE ${most.toUpperCase()} ${times(walked[most]!)}.` : null;
  },
  ({ state }) => {
    const { visitor, visitorAfter } = state.facts.veins;
    return visitor && visitorAfter ? `${the(monster(visitor).name).toUpperCase()} CAME AFTER SUBJECT WENT ${visitorAfter.toUpperCase()}.` : null;
  },
  ({ state, world }) => {
    const { body } = state.past;
    return body ? `SUBJECT IS ALSO IN THE ${world.rooms[body.room].name.toUpperCase()}.` : null;
  },
  ctx => {
    const { veins } = ctx.state.facts;
    const hadNoticed = veins.door;
    veins.door = true;
    ctx.earn('tape');
    return veins.toll && ctx.placeOf(veins.toll) === 'nest'
      ? `SUBJECT GAVE AWAY THE ${bareName(ctx, veins.toll).toUpperCase()}. IT IS BEHIND THIS MACHINE, THROUGH THE DOOR.`
      : `SUBJECT HAS ${hadNoticed ? '' : 'NOT '}NOTICED THE DOOR BEHIND THIS MACHINE.`;
  },
  ({ state }) => (state.facts.veins.name === 'sold' ? 'SUBJECT HAS NO NAME.' : null),
  ({ state }) => (state.facts.veins.follower === 'following' ? 'SUBJECT IS BEING FOLLOWED.' : null),
  ({ state }) => `SUBJECT IS CARRYING ${state.gold} GP.`,
  ({ state }) => `SUBJECT HAS BEEN DOWN HERE FOR ${state.turns} MOVES.`
];

function times(count: number): string {
  return count === 1 ? 'ONCE' : count === 2 ? 'TWICE' : `${count} TIMES`;
}

// the next line with anything to say, and around again after the last
function readTape(ctx: CaveCtx): string {
  const { veins } = ctx.state.facts;
  for (const line of [...TAPE.slice(veins.read), ...TAPE]) {
    veins.read = (veins.read + 1) % TAPE.length;
    const printed = line(ctx);
    if (printed) {
      return printed;
    }
  }
  return 'It\'s blank.';
}

// for the tape. never stops anything
export function takeNotes({ state, verb, words, direction }: CaveCtx): null {
  const { veins } = state.facts;
  veins.from = state.room;
  const did = `${verb} ${(verb === 'go' && direction) || words}`.trim().toUpperCase();
  veins.recent = [...veins.recent, did].slice(-REMEMBERED);
  return null;
}

// only the steps you really took
export function noteWalk({ state, verb, direction }: CaveCtx): null {
  const { veins } = state.facts;
  if (verb === 'go' && direction && state.room !== veins.from) {
    veins.walked[direction] = (veins.walked[direction] ?? 0) + 1;
    veins.way = direction;
  }
  return null;
}

function turnCrank(ctx: CaveCtx): string {
  const { state } = ctx;
  switch (ctx.roll('1d3')) {
    case 1: {
      const to = ctx.pick(['glass', 'squeeze'] as const);
      state.room = to;
      return `The barrels turn. Your legs get up and walk you ${to === 'glass' ? 'south' : 'west'}.`;
    }
    case 2:
      return 'The barrels turn. You say "thank you," and you don\'t know why.';
    default: {
      const damage = ctx.roll('1d4');
      hurt(ctx, damage, `The barrels turn. You get a sudden headache, and take ${damage} psychic damage.`);
      return '';
    }
  }
}

// --- the wall of holes ---

// null once you're through
function squeezeIn(ctx: CaveCtx): string | null {
  if (ctx.state.facts.veins.hole === 'wide') {
    return null;
  }
  // you're wearing these
  const loose = belongings(ctx).filter(thing => thing !== 'shirt' && !(thing === 'ring' && isHidden(ctx.state)));
  if (loose.length) {
    return `You fit perfectly, but there isn't room for your ${joinList(loose.map(thing => bareName(ctx, thing)))}.`;
  }
  ctx.say(`You push your torch and your spellbook in ahead of you, and squeeze through after them.${lamplighterIsHere(ctx) ? ' "I\'ll wait here," says the Lamplighter.' : ''}`);
  return null;
}

function widenHole(ctx: CaveCtx): string | null {
  const { veins } = ctx.state.facts;
  if (veins.hole === 'wide' || !(ctx.spell || ctx.placeOf('pickaxe') === 'carried')) {
    return null;
  }
  veins.hole = 'wide';
  return 'The hole gets a lot bigger, and it isn\'t shaped like you any more.';
}

// --- the boiling tunnel ---

function coolBath({ state }: CaveCtx, how: string): string | null {
  if (state.facts.veins.bath === 'cooled') {
    return null;
  }
  state.facts.veins.bath = 'cooled';
  return how;
}

// null if you make it
function testWater(ctx: CaveCtx): string | null {
  const { facts, turns } = ctx.state;
  if (facts.veins.bath === 'cooled' || turns <= facts.wardedUntil) {
    return null;
  }
  if (!facts.veins.scalded) {
    facts.veins.scalded = true;
    const damage = ctx.roll('1d4');
    hurt(ctx, damage, `You put one foot in the boiling water, and take ${damage} fire damage.`, 'COOL THE WATER FIRST');
    return '';
  }
  const damage = ctx.roll('5d6');
  hurt(ctx, damage, `You run for it through the boiling water, and take ${damage} fire damage.`, 'COOL THE WATER FIRST');
  return facts.hp ? null : '';
}

function takeBath(ctx: CaveCtx): string {
  // no use getting scalded if you can't leave
  return (isRooted(ctx.state) ? null : testWater(ctx)) ?? climbOut(ctx, 'vamasMaw', INTO_THE_BAY);
}

function disturbSerpent(ctx: CaveCtx): string {
  const { state } = ctx;
  const damage = ctx.roll('3d6');
  hurt(ctx, damage, `An eye the size of a door opens in the wall, and shuts again. Boiling water washes you back out of the hole, and you take ${damage} fire damage.`, "DON'T POKE THE WALL");
  if (state.facts.hp) {
    state.room = 'squeeze';
  }
  return '';
}

// --- the roots and the hoard ---

// all that gold weighs you down
function climbs(ctx: CaveCtx, base: number): boolean {
  return ctx.roll('1d20') >= base + 2 * ctx.state.facts.veins.handfuls;
}

function climbRoots(ctx: CaveCtx): string {
  if (!isRooted(ctx.state) && ctx.placeOf('rope') !== 'carried' && !climbs(ctx, 8)) {
    const damage = ctx.roll('1d6');
    hurt(ctx, damage, `You get about halfway up, slip, and take ${damage} damage.`, 'BRING A ROPE');
    return '';
  }
  return climbOut(ctx, 'worldTree', UP_THE_TREE);
}

function climbHeap(ctx: CaveCtx): string {
  return isRooted(ctx.state) || climbs(ctx, 5) ? climbOut(ctx, 'hoardBuilder', UP_THE_HEAP) : 'You climb the heap, and the gold slides out from under you.';
}

function takeGold(ctx: CaveCtx): string {
  const { state } = ctx;
  const { veins } = state.facts;
  if (veins.handfuls >= MOST_HANDFULS) {
    return ctx.free('Your pockets are full.');
  }
  veins.handfuls++;
  veins.cursed = true;
  state.gold += HANDFUL_OF_GOLD;
  // from here on there's something to look at, and gold to drop, wherever you go
  ctx.put('scales', state.room);
  ctx.earn('dragon');
  return `You take a big handful of gold, about ${HANDFUL_OF_GOLD} gp. ${veins.handfuls === 1 ? 'It\'s warm.' : 'Your pockets are getting heavy.'}`;
}

function putGoldBack(ctx: CaveCtx): string {
  const { state } = ctx;
  const { veins } = state.facts;
  if (!veins.handfuls) {
    return ctx.free('None of it\'s yours.');
  }
  state.gold = Math.max(0, state.gold - veins.handfuls * HANDFUL_OF_GOLD);
  veins.handfuls = 0;
  return liftCurse(ctx, 'You empty the dragon\'s gold out of your pockets, and your hands stop itching.');
}

function liftCurse(ctx: CaveCtx, how: string): string {
  const { veins } = ctx.state.facts;
  veins.cursed = false;
  veins.greed = 0;
  ctx.put('scales', 'nowhere');
  return how;
}

function lieDown(ctx: CaveCtx): string {
  const { veins } = ctx.state.facts;
  if (veins.cursed) {
    ctx.say('You lie down in the dent, and it fits you better than it should.');
    return becomeDragon(ctx);
  }
  return 'You lie down in the dent. It\'s much too big for you.';
}

// the end of the world's turn, wherever you've taken the gold. null lets the rest of it go ahead
export function greedGrows(ctx: CaveCtx): string | null {
  const { state } = ctx;
  const { veins } = state.facts;
  if (!veins.cursed) {
    return null;
  }
  const before = veins.greed;
  veins.greed += veins.handfuls;
  if (veins.greed >= DRAGON_AT) {
    ctx.say('You lie down for a minute. Your tail gets comfortable.');
    return becomeDragon(ctx);
  }
  const sign = GREED.find(([atLeast]) => veins.greed >= atLeast);
  if (sign && before < sign[0]) {
    ctx.say(sign[1]);
  }
  return null;
}

const DISTURBS: ReadonlySet<string> = new Set(['take', 'search', 'open', 'attack', 'prod', 'dig', 'pet', 'talk']);

// your last body, if that's what became of it. null leaves you to it
function sneakPastDragon(ctx: CaveCtx): string | null {
  const { state, verb, direct } = ctx;
  if (!state.past.body?.dragon || ctx.placeOf('body') !== 'hoard' || !DISTURBS.has(verb) || !(direct === 'body' || direct === 'heapOfGold')) {
    return null;
  }
  const isRude = verb === 'attack' || verb === 'prod' || verb === 'talk';
  if (!isRude && (isHidden(state) || ctx.roll('1d20') >= 8)) {
    return null;
  }
  const damage = ctx.roll('4d6');
  hurt(ctx, damage, `The dragon opens one eye and breathes on you. You take ${damage} fire damage, and get out of there.`, "DON'T WAKE THE DRAGON");
  ctx.interrupt();
  if (state.facts.hp) {
    state.room = 'roots';
  }
  return '';
}
