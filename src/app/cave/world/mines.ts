import { exitRoom } from '../engine/map';
import { asText } from '../engine/replies';
import { Filters, VerbName } from '../engine/types';
import { isMagicOut } from './antimagic';
import { anySpell, attack, creature, foodFor, hasLostYou, heal, hurt, isFighting, lamplighterIsHere, upTo } from './combat';
import { bareName, byHand } from './hands';
import { CaveCtx, CaveRoom, CaveThing, MINES_ROOMS, MINES_THINGS, MinesFacts } from './ids';
import { lightUp, torchIsLit } from './light';
import { METAL, metalOn, monster } from './monsters';
import { climbOut, escape } from './past';
import { RING, ringIsLost } from './ring';
import { isLooted, treasure } from './treasure';

export const MINES_FACTS: MinesFacts = {
  rust: 'eating',
  armor: 'standing',
  gate: 'shut',
  riddle: 'unasked',
  forge: 'cold',
  letters: false,
  smith: 'still',
  sword: 'notched',
  glowing: false,
  charges: 3,
  ring: 'lost',
  watcher: 'asleep',
  waded: false,
  troll: 'asleep',
  burnt: false
};

const SMITH_FEE = 10;
// out of a hundred
const BEND_BARS = 10;
const BEND_BARS_WITH_CROWBAR = 40;

// what each button leads to on the Items page. "very rare" comes before "rare", which is part of it
export const LIFT_BUTTONS: Readonly<Record<string, Filters>> = {
  weapons: { type: 'weapons', magic: 'no' },
  armor: { type: 'armor', magic: 'no' },
  gear: { type: 'gear', magic: 'no' },
  'very rare': { rarity: 'very rare' },
  rare: { rarity: 'rare' },
  legendary: { rarity: 'legendary' },
  artifact: { rarity: 'artifact' }
};

const SECOND_THOUGHTS = 'You put one leg over, and think better of it.';
const RIDDLE = '"No sooner spoken than broken."';
const LETTERS = '"Say nothing, friend, and enter."';
const INTO_THE_FOREST = 'You walk out into the forest, past a small shrine. A sandal hits the path behind you.';

// the light spells with real daylight in them
const DAYLIGHT: ReadonlySet<string> = new Set(['daylight', 'sunbeam', 'sunburst']);

export const minesRooms = {
  pillars: {
    name: 'Pillared Hall',
    mark: 'H',
    at: [5, 1, -2],
    look: 'Rows of stone pillars go up past the reach of your light, and the iron bands around them have bites taken out. There are dwarven signs over the archways: FORGE to the north, ARMORY to the east and SCRAP to the west. The one to the south is blank. Stairs lead up.',
    exits: { up: { to: 'storeroom', called: ['stairs'] }, north: 'forge', east: 'armory', west: 'scrap', south: 'quietHall' },
    things: ['signs', 'columns'],
    enter: ctx => {
      const { feats, seen, past } = ctx.state;
      const isBack = !feats.includes('mines') && past.died && seen.includes('pillars');
      ctx.earn('mines');
      return isBack ? 'You have no memory of this place.' : null;
    }
  },
  scrap: {
    name: 'Scrap Heap',
    mark: 'x',
    at: [4, 1, -2],
    look: 'Bent pipes and broken tools are piled up to the ceiling, and all of it is rusty. The pillared hall is east, and a door leads north.',
    exits: { east: 'pillars', north: { to: 'records', called: ['door'] } },
    things: ['heap', 'rust'],
    on: { search: digThroughHeap, dig: digThroughHeap },
    enter: ctx => {
      const { state } = ctx;
      if (isFighting(state, 'rust') && ctx.placeOf('rust') === 'scrap') {
        state.facts.struck = state.turns; // it has to put the bucket down first
        ctx.interrupt();
      }
      return null;
    }
  },
  records: {
    name: 'Records Room',
    mark: 'r',
    at: [4, 2, -2],
    look: ctx =>
      `A stone tomb fills the middle of the room, with a journal open on top of it. There's a well in the corner${ctx.placeOf('sitter') === 'records' ? ', and a dwarf skeleton is sitting on the edge of it' : ''}. The scrap heap is south, and the forge is east.`,
    exits: { south: 'scrap', east: 'forge' },
    things: ['journal', 'grave', 'sitter', 'well'],
    on: { jump: ({ words }) => (/well/.test(words) ? SECOND_THOUGHTS : null) }
  },
  armory: {
    name: 'Armory',
    mark: 'a',
    at: [6, 1, -2],
    look: ctx =>
      `Racks of rusty weapons line the walls. ${ctx.placeOf('shirt') === 'armory' ? 'A mithral shirt hangs on a stand in the middle. ' : ''}${GATE_LOOKS[ctx.state.facts.mines.gate]} to the east, and the way back is west.`,
    exits: { west: 'pillars', east: { to: 'strongroom', called: ['gate', 'hole'], blocked: passGate } },
    things: ['racks', 'shirt', 'armor', 'gate']
  },
  strongroom: {
    name: 'Strongroom',
    mark: '#',
    at: [7, 1, -2],
    look: ({ state }) =>
      `Most of the shelves are empty. ${isLooted(state, 'ingot') ? '' : 'There\'s a gold ingot on the top one. '}An iron lift stands in the corner, with daylight coming down the shaft. The armory is west.`,
    exits: { west: 'armory' },
    things: ['ingot', 'wand', 'lift'],
    on: { go: ctx => (ctx.direction === 'up' ? pressButton(ctx) : null) }
  },
  quietHall: {
    name: 'Quiet Hall',
    mark: 'q',
    at: [5, 0, -2],
    look: ({ state }) =>
      `It's very quiet in here. ${state.facts.mines.riddle === 'solved' ? 'A stone door stands open to the south, with a moonlit forest on the other side' : 'There\'s a stone door to the south, with writing on it and four small figures carved over it'}. The pillared hall is north, and a low tunnel leads west.`,
    exits: { north: 'pillars', west: { to: 'pool', called: ['low', 'tunnel'] }, south: { out: 'koan', say: ctx => escape(ctx, INTO_THE_FOREST) } },
    things: ['riddle'],
    silence: ({ facts }) => (facts.mines.riddle === 'asked' ? 'wait' : undefined),
    on: {
      go: ctx => (ctx.direction === 'south' ? askRiddle(ctx) : null),
      say: answerRiddle,
      wait: staySilent,
      rest: staySilent,
      pray: staySilent,
      listen: ctx => staySilent(ctx) ?? 'You hear nothing at all.'
    }
  },
  pool: {
    name: 'Black Pool',
    mark: 'p',
    at: [4, 0, -2],
    look: ({ state }) =>
      `Black water fills most of the cave${state.facts.mines.watcher === 'awake' ? '' : ', and it\'s perfectly still'}. A tiny boat is pulled up on the stones, next to a pile of fish bones. Low tunnels lead east and west.`,
    exits: { east: { to: 'quietHall', called: ['low', 'tunnel'] }, west: { to: 'pit', called: ['low', 'tunnel'] } },
    things: ['lake', 'boat', 'fishbones'],
    enter: ctx => {
      const { state } = ctx;
      if (!state.lit || !ringIsLost(state)) {
        return null;
      }
      const how = torchIsLit(ctx) ? 'Water drips on your torch, and it goes out' : 'Your light goes out';
      const lantern = lamplighterIsHere(ctx) ? ', and so does the Lamplighter\'s lantern' : '';
      state.lit = false;
      ctx.interrupt();
      return `${how}${lantern}. You put a hand down, and feel wet stones.`;
    },
    on: { feel: feelForRing, swim: wade, jump: ctx => (ctx.words ? wade(ctx) : null) }
  },
  forge: {
    name: 'Old Forge',
    mark: 'F',
    at: [5, 2, -2],
    look: ({ state }) => `A forge the size of a house, with an anvil in front of it and a bellows to match. ${COAL_LOOKS[state.facts.mines.forge]} The pillared hall is south, the records room is west, a bridge is north, and rails lead east.`,
    exits: { south: 'pillars', west: 'records', north: 'bridge', east: { to: 'dock', called: ['rails', 'tracks'] } },
    things: ['coals', 'bellows', 'smith']
  },
  dock: {
    name: 'Loading Dock',
    mark: '=',
    at: [6, 2, -2],
    look: ({ state }) =>
      `The rails run into a tunnel to the east, under a sign that says VOL NURIM. An ore cart is hooked to a chain between them${state.facts.mines.forge === 'roaring' ? ', and the chain is moving' : ''}. There's a crate by the wall. The forge is west.`,
    exits: { west: 'forge' },
    things: ['cart', 'tunnel', 'crate'],
    on: { go: ctx => (ctx.direction === 'east' ? walkTunnel(ctx) : null) }
  }
} satisfies Record<(typeof MINES_ROOMS)[number], CaveRoom>;

const GATE_LOOKS: Record<MinesFacts['gate'], string> = {
  shut: 'There\'s an iron gate',
  open: 'An iron gate stands open',
  gone: 'There\'s a hole where the gate was'
};
const COAL_LOOKS: Record<MinesFacts['forge'], string> = {
  cold: 'The coals are cold.',
  lit: 'The coals glow a dull red.',
  roaring: 'The coals are roaring hot.'
};

// what you can't do with a tentacle around your leg
const HELD: ReadonlySet<VerbName> = new Set(['go', 'enter', 'cross', 'swim', 'rest']);

const NOT_IN_THE_MOOD = "The Ancient Dwarf isn't in the mood.";
// only if it's meant for him
function oldSpell({ direct }: CaveCtx): string | null {
  return direct === 'smith' ? 'The spell on the dwarf is a lot older than yours, and it doesn\'t budge.' : null;
}

export const minesThings = {
  // --- the pillared hall ---
  signs: {
    name: 'the signs',
    words: ['sign', 'signs', 'archway', 'archways', 'letters', 'blank'],
    look: 'Neat dwarven letters. Nobody has ever written anything on the blank one.',
    fixed: true,
    on: { enter: ctx => ctx.ask('Which one?', 'go') }
  },
  columns: {
    name: 'the pillars',
    words: ['pillar', 'pillars', 'band', 'bands', 'iron', 'bite', 'bites'],
    look: 'They\'re carved like tree trunks. Something has bitten chunks out of the iron bands, as high up as a pig could reach.',
    fixed: true,
    on: { enter: 'You get a few feet up, and slide back down.' }
  },

  // --- the scrap heap ---
  heap: treasure(
    'heap',
    {
      gold: 15,
      found: gold => `You find a gold buckle in the heap. It's worth ${gold} gp.`,
      gone: 'You only find more junk.',
      by: ['search', 'dig']
    },
    {
      name: 'the scrap heap',
      words: ['heap', 'scrap', 'junk', 'metal', 'tool', 'tools', 'broken', 'rusty', 'pile', 'shovel', 'shovels', 'bucket', 'buckets', 'gears'],
      // there's always another one
      called: ({ places }) => (places.pipe === undefined || places.pipe === 'nowhere' ? ['pipe', 'pipes', 'bent'] : []),
      look: 'Pipes, shovels, buckets and gears, all of it rusty.',
      loot: () => false,
      on: { take: takePipe, enter: 'You climb halfway up, and slide back down with some of the buckets.' }
    }
  ),
  pipe: {
    name: 'a bent pipe',
    words: ['pipe', 'bent'],
    look: 'A piece of iron pipe, bent in the middle.'
  },
  rust: creature('rust', {
    here: ctx => {
      const { state } = ctx;
      const { rust } = state.facts.mines;
      const metal = metalOn(state);
      if (isFighting(state, 'rust')) {
        return metal && !hasLostYou(state, 'rust') ? `A rust monster is coming for your ${bareName(ctx, metal)}.` : `The rust monster is ${upTo(state, 'rust')}.`;
      }
      switch (rust) {
        case 'eating':
          return 'A rust monster is eating a bucket.';
        case 'friend':
          return 'The rust monster is following you around.';
        case 'full':
          return 'The rust monster is asleep on its back.';
        case 'angry':
          return 'The rust monster is ignoring you.';
      }
    },
    sound: ({ state }) => (state.facts.mines.rust === 'eating' ? 'chewing' : state.facts.mines.rust === 'full' ? 'snoring' : null),
    follows: state => state.facts.mines.rust === 'friend',
    after: eatArmory,
    on: { give: feedRust, throw: feedRust, pet: petRust },
    spells: { speak: '"Iron?" says the rust monster.' }
  }),

  // --- the records room ---
  journal: {
    name: 'a journal',
    words: ['journal', 'record', 'records', 'last', 'page', 'pages', 'entry', 'diary', 'ink'],
    look: 'Most of it is about how well the mine is doing. The last page says "We can\'t hold the door. They\'re com" and then a line of ink runs off the edge.',
    fixed: true,
    on: { take: 'It\'s stuck to the tomb. You\'d rather not know with what.', open: ctx => ctx.free('It\'s already open.') }
  },
  grave: {
    name: 'a stone tomb',
    words: ['tomb', 'grave', 'stone', 'lid'],
    look: 'It says HERE LIES THE LAST ONE OF US TO GET A TOMB.',
    fixed: true,
    on: { open: 'You push as hard as you can, and the lid doesn\'t move.' }
  },
  sitter: {
    name: 'a dwarf skeleton',
    words: ['skeleton', 'dwarf', 'bones'],
    look: 'It\'s in full armor, and it\'s leaning back a little. It wouldn\'t take much.',
    here: '', // the room mentions it
    fixed: true,
    on: { take: knockSkeleton, open: knockSkeleton, pull: knockSkeleton, attack: knockSkeleton, search: knockSkeleton, feel: knockSkeleton, pet: knockSkeleton, prod: knockSkeleton },
    spells: { dead: '"Don\'t touch me," says the skeleton. "I\'ll fall."', wind: blowOver, thunder: blowOver }
  },
  well: {
    name: 'a well',
    words: ['well', 'bottom'],
    look: 'You can\'t see the bottom.',
    sound: ({ state }) => (state.facts.mines.troll === 'asleep' ? 'snoring, a long way down' : null),
    fixed: true,
    on: { throw: dropInWell, give: dropInWell, drop: dropInWell, enter: SECOND_THOUGHTS }
  },
  troll: creature('troll', {
    here: ({ state }) => {
      switch (state.facts.mines.troll) {
        case 'climbing':
          return 'Something big is climbing up the well.';
        case 'stone':
          return 'A stone troll stands here, looking annoyed.';
        default:
          return isFighting(state, 'troll') ? `A cave troll is ${upTo(state, 'troll')}.` : 'The cave troll is ignoring you.';
      }
    },
    look: ({ state }) => {
      const { troll, burnt } = state.facts.mines;
      if (troll === 'climbing') {
        return 'You can only see the top of its head.';
      }
      return troll === 'stone' ? 'It\'s solid stone, and it still smells.' : `${monster('troll').look as string}${burnt ? ' The burns aren\'t healing.' : ''}`;
    },
    follows: state => state.facts.mines.troll === 'awake' && isFighting(state, 'troll') && !hasLostYou(state, 'troll'),
    after: ctx => (ctx.state.room === 'strongroom' ? turnTrollToStone(ctx, 'The daylight from the shaft hits the cave troll') : null),
    on: {
      attack: ctx => (ctx.state.facts.mines.troll === 'stone' ? 'You chip a bit off its nose.' : attack(ctx, 'troll')),
      pet: ({ state }) => (state.facts.mines.troll === 'stone' ? 'It\'s cold.' : 'It tries to eat your hand.'),
      light: ctx => (ctx.state.facts.mines.troll === 'stone' || !torchIsLit(ctx) ? null : attack(ctx, 'troll'))
    },
    spells: {
      light: ctx => {
        if (!DAYLIGHT.has(ctx.spell!.id) || !isFighting(ctx.state, 'troll')) {
          return null;
        }
        if (!ctx.state.lit) {
          lightUp(ctx, 'spell', 'Daylight fills the room.');
        }
        return turnTrollToStone(ctx, 'The daylight hits the cave troll');
      }
    }
  }),

  // --- the armory ---
  racks: {
    name: 'the weapon racks',
    words: ['rack', 'racks', 'weapon', 'weapons', 'rusty', 'swords', 'axes', 'spear', 'spears'],
    called: ({ places }) => (places.sword === 'carried' ? [] : ['sword']),
    look: 'Swords, axes and spears, all rusted through.',
    fixed: true,
    on: { take: ({ words }) => (/\b(axes?|spears?)\b/.test(words) ? 'You pick up a spear, and the point falls off.' : 'You pick up a sword, and the blade falls off.') }
  },
  shirt: {
    name: 'a mithral shirt',
    words: ['shirt', 'mithral', 'mithril', 'mail'],
    look: 'It\'s a shirt of tiny silver rings, sized for a dwarf or a tall halfling. It weighs about as much as a real shirt.',
    // the room mentions it while it's still on its stand
    here: ctx => (ctx.state.room === 'armory' ? '' : null),
    on: {
      take: takeShirt,
      wear: ctx => (ctx.placeOf('shirt') === 'carried' ? ctx.free("You're already wearing it.") : takeShirt(ctx)),
      use: ctx => ctx.free('It works as long as you\'re wearing it.')
    }
  },
  armor: creature('armor', {
    here: ({ state }) => {
      if (isFighting(state, 'armor')) {
        return 'The suit of armor is trying to kill you.';
      }
      return state.facts.mines.armor === 'standing' ? 'A suit of armor stands in front of the gate, holding an axe.' : 'The suit of armor has stopped moving.';
    },
    on: { take: ctx => wakeArmor(ctx) ?? "It's far too heavy.", prod: wakeArmor, pet: wakeArmor, feel: wakeArmor },
    spells: {
      detect: 'The suit of armor glows from the inside.',
      dispel: ctx => breakArmor(ctx, 'The magic goes out of the suit of armor.')
    }
  }),
  gate: {
    name: ({ state }) => (state.facts.mines.gate === 'gone' ? 'a hole in the wall' : 'an iron gate'),
    words: ['gate', 'iron', 'bars', 'lock', 'hole'],
    look: ({ state }) => {
      switch (state.facts.mines.gate) {
        case 'shut':
          return 'Iron bars as thick as your wrist, and a lock.';
        case 'open':
          return 'It\'s open.';
        case 'gone':
          return 'There isn\'t much left of the gate.';
      }
    },
    fixed: true,
    on: { open: openGate, attack: openGate, pull: openGate },
    spells: {
      unlock: ctx => (ctx.state.facts.mines.gate === 'shut' ? unlockGate(ctx, 'The lock clicks, and the gate swings open.') : null),
      acid: ctx => {
        if (ctx.direct !== 'gate' || ctx.state.facts.mines.gate !== 'shut') {
          return null;
        }
        ctx.state.facts.mines.gate = 'gone';
        return 'The acid eats through the bars, and the gate falls to pieces.';
      }
    }
  },
  key: {
    name: 'an iron key',
    words: ['key', 'iron'],
    look: 'A heavy iron key.',
    on: {
      use: ctx => (ctx.state.room === 'armory' && (!ctx.indirect || ctx.indirect === 'gate') ? openGate(ctx) : ctx.free("It doesn't fit anything here."))
    }
  },

  // --- the strongroom ---
  ingot: treasure(
    'ingot',
    { gold: 45, found: gold => `You take the ingot. It's worth ${gold} gp, and it weighs a ton.`, gone: 'You already have it.', isGold: () => true },
    {
      name: 'a gold ingot',
      words: ['ingot', 'shelf', 'shelves'],
      look: ({ state, words }) => {
        if (isLooted(state, 'ingot')) {
          return 'The shelves are empty.';
        }
        return /\b(shelf|shelves)\b/.test(words) ? 'The ingot is the only thing left on them.' : 'It\'s solid gold.';
      }
    }
  ),
  wand: {
    name: 'a crooked wand',
    words: ['wand', 'crooked'],
    look: ({ state }) => (state.facts.mines.charges ? 'A crooked wand. The end of it is smoking.' : 'A crooked wand. It\'s gone cold.'),
    needsSpells: true,
    on: { use: waveWand },
    spells: { detect: 'The wand glows in every color there is. It\'s a wand of wonder.' }
  },
  lift: {
    name: 'an iron lift',
    words: ['lift', 'elevator', 'cage', 'shaft', 'daylight', 'button', 'buttons', 'weapon', 'weapons', 'armor', 'gear', 'very', 'rare', 'legendary', 'artifact'],
    look: 'A cage big enough for one. The buttons say WEAPONS, ARMOR, GEAR, RARE, VERY RARE, LEGENDARY and ARTIFACT. The shaft goes all the way up to daylight.',
    fixed: true,
    on: { enter: pressButton, pull: pressButton, open: byHand(pressButton), use: pressButton }
  },

  // --- the quiet hall ---
  riddle: {
    name: 'a stone door',
    words: ['door', 'stone', 'handle', 'figure', 'figures', 'god', 'gods', 'mouth', 'mouths', 'carving', 'carvings', 'line', 'lines', 'letter', 'letters', 'writing', 'forest'],
    look: ctx => {
      const { state, words } = ctx;
      if (/\b(figures?|gods?|mouths?|carvings?)\b/.test(words)) {
        return 'Four small gods of silence. None of them have a mouth.';
      }
      const { riddle, letters } = state.facts.mines;
      const door = riddle === 'solved' ? 'It\'s standing open.' : 'It\'s solid stone, and it doesn\'t have a handle.';
      const silver = letters ? `The silver letters under that say ${LETTERS}` : 'There are thin silver lines under that, too faint to read by this light.';
      const all = `${door} The writing carved in it says ${RIDDLE} ${silver}`;
      return riddle === 'solved' ? all : pose(ctx, all);
    },
    fixed: true,
    on: {
      open: ctx => askRiddle(ctx) ?? ctx.free("It's already open."),
      enter: ctx => askRiddle(ctx) ?? climbOut(ctx, 'koan', INTO_THE_FOREST),
      talk: ctx => askRiddle(ctx, 'It doesn\'t answer.'),
      prod: ctx => askRiddle(ctx),
      attack: ctx => (ctx.state.facts.mines.riddle === 'solved' ? null : 'You hurt your shoulder, and the door stays shut.')
    },
    spells: {
      silence: ctx => solveRiddle(ctx, 'After a long silence, the door swings open.'),
      dig: ctx => solveRiddle(ctx, 'The stone peels back and pulls the door open.'),
      unlock: ({ state, spell }) => {
        if (state.facts.mines.riddle === 'solved') {
          return null;
        }
        return spell?.id === 'knock' ? 'The spell makes a very loud knock, but the door stays shut.' : 'The door doesn\'t have a lock.';
      },
      detect: 'The door glows, and so do the four figures.',
      reveal: readLetters,
      radiant: ctx => (/moon/.test(ctx.spell!.id) ? readLetters(ctx) : null)
    }
  },

  // --- the black pool ---
  lake: {
    name: 'the water',
    words: ['water', 'pool', 'lake', 'stone', 'stones', 'black'],
    look: 'You can\'t see into it. Every stone along the edge is black and wet, and they all look the same.',
    fixed: true,
    on: { throw: disturbWater, give: disturbWater, drop: disturbWater, enter: wade, cross: wade, drink: 'It tastes like fish.', feel: feelForRing, search: 'You can\'t tell one wet black thing from another by looking.' }
  },
  boat: {
    name: 'a tiny boat',
    words: ['boat'],
    look: 'It\'s a tiny boat, just big enough for somebody small and very thin.',
    fixed: true,
    on: { enter: 'You\'d need to be about half your size.' }
  },
  fishbones: {
    name: 'some fish bones',
    words: ['fish', 'bone', 'bones', 'pile'],
    look: 'They\'ve been picked clean. There\'s no sign of a fire.',
    fixed: true,
    on: { take: 'Eww. No.', eat: 'Eww. No.' }
  },
  watcher: creature('watcher', {
    here: ({ state }) => (isFighting(state, 'watcher') ? 'A pale tentacle has you by the leg.' : 'A pale tentacle lies across the stones.'),
    before: ({ state, verb }) => (HELD.has(verb) && isFighting(state, 'watcher') ? 'The tentacle has you by the leg.' : null),
    spells: { teleport: slipAway, flee: slipAway }
  }),
  ring: RING,

  // --- the forge ---
  coals: {
    name: 'the forge',
    words: ['forge', 'coal', 'coals', 'fire', 'furnace'],
    look: ({ state }) => COAL_LOOKS[state.facts.mines.forge],
    fixed: true,
    on: {
      light: lightWithTorch,
      pull: pumpBellows, // "stoke the forge"
      throw: throwOnCoals,
      give: throwOnCoals,
      enter: ctx => {
        if (ctx.state.facts.mines.forge === 'cold') {
          return 'You climb in, get covered in soot, and climb out again.';
        }
        const damage = ctx.roll('4d6');
        hurt(ctx, damage, `You climb into a lit forge. You take ${damage} fire damage.`, 'THE FORGE IS HOT');
        return '';
      }
    },
    spells: {
      // and still catch whatever else is in the room
      fire: ctx => {
        ctx.say(lightForge(ctx) ?? 'The coals burn a little brighter.');
        return null;
      }
    }
  },
  bellows: {
    name: 'the bellows',
    words: ['bellows', 'bellow'],
    look: 'It takes both arms to work them.',
    fixed: true,
    on: { pull: pumpBellows, open: byHand(pumpBellows), use: pumpBellows },
    spells: { wind: pumpBellows }
  },
  smith: creature('smith', {
    name: ({ state }) => (state.facts.mines.smith === 'still' ? 'a stone dwarf' : 'an Ancient Dwarf'),
    here: ({ state }) => {
      if (isFighting(state, 'smith')) {
        return `The Ancient Dwarf is ${upTo(state, 'smith')}.`;
      }
      switch (state.facts.mines.smith) {
        case 'still':
          return 'A stone dwarf stands at the anvil with a hammer raised, covered in dust.';
        case 'working':
          return 'The Ancient Dwarf is hammering at the anvil.';
        case 'angry':
          return 'The Ancient Dwarf is ignoring you.';
      }
    },
    look: ({ state }) => (state.facts.mines.smith === 'still' ? 'It\'s very lifelike, down to the burns on the apron.' : monster('smith').look as string),
    sound: ({ state }) => (state.facts.mines.smith === 'working' ? 'hammering' : null),
    on: {
      attack: ctx => (ctx.state.facts.mines.smith === 'still' ? 'You chip a bit off the beard.' : attack(ctx, 'smith')),
      talk: ctx => {
        const { sword, smith } = ctx.state.facts.mines;
        if (smith === 'still') {
          return null;
        }
        if (smith === 'angry') {
          return NOT_IN_THE_MOOD;
        }
        if (ctx.placeOf('sword') !== 'carried') {
          return '"I fix swords," says the Ancient Dwarf.';
        }
        return sword === 'sharp'
          ? '"Try not to hit rocks with it," says the Ancient Dwarf.'
          : ctx.offer(`"What did you do to that sword?" says the Ancient Dwarf. "${SMITH_FEE} gold and I'll fix it."`, 'pay dwarf');
      },
      pay: ctx => (ctx.state.facts.mines.smith === 'still' ? null : mendSword(ctx)),
      give: ctx => (ctx.direct === 'sword' && ctx.state.facts.mines.smith !== 'still' ? mendSword(ctx) : null),
      take: tossDwarf,
      throw: ctx => (ctx.direct === 'smith' ? tossDwarf(ctx) : null),
      pet: ({ state }) => (isFighting(state, 'smith') ? null : state.facts.mines.smith === 'still' ? 'You wipe some of the dust off.' : '"Mind the beard," says the Ancient Dwarf.')
    },
    spells: {
      heal: oldSpell,
      dispel: oldSpell
    }
  }),

  // --- the loading dock ---
  cart: {
    name: 'an ore cart',
    words: ['cart', 'ore', 'chain', 'brake'],
    look: ({ state }) => (state.facts.mines.forge === 'roaring' ? 'The chain is pulling at it. Only the brake is holding it back.' : 'It\'s big enough to sit in. The chain runs back toward the forge.'),
    fixed: true,
    on: {
      enter: rideCart,
      cross: 'The chain goes into the tunnel one way, and back to the forge the other.',
      use: rideCart,
      open: pushCart,
      pull: pushCart
    }
  },
  tunnel: {
    name: 'a tunnel',
    words: ['tunnel', 'rail', 'rails', 'track', 'tracks', 'sign'],
    look: ({ words }) => (/\bsign\b/.test(words) ? 'It says VOL NURIM, in neat dwarven letters.' : 'It goes a long way, and it\'s all downhill.'),
    fixed: true,
    on: { enter: walkTunnel, cross: walkTunnel }
  },
  crate: treasure(
    'crate',
    { gold: 18, found: gold => `The crate is full of straw, and ${gold} gp.`, gone: 'There\'s only straw left.', by: ['open', 'search', 'take', 'attack'], then: findBottle },
    {
      name: 'a wooden crate',
      words: ['crate', 'box', 'straw'],
      look: ({ state }) => (isLooted(state, 'crate') ? 'There\'s only straw left.' : 'It\'s nailed shut, but not very well.')
    }
  ),
  bottle: {
    name: 'a dusty bottle',
    words: ['bottle', 'spirits', 'liquor', 'booze', 'dusty', 'dwarven', 'label'],
    look: 'It\'s a bottle of dwarven spirits. The label only has a skull on it.',
    use: 'drink',
    on: {
      drink: ctx => {
        ctx.put('bottle', 'nowhere');
        heal(ctx, ctx.roll('1d4'));
        return 'You drink the whole bottle, and can\'t feel your face.';
      },
      open: 'You smell it, and your eyes water.'
    }
  }
} satisfies Record<(typeof MINES_THINGS)[number], CaveThing>;

// your last body might still have it
function findBottle(ctx: CaveCtx): void {
  if (ctx.placeOf('bottle') === 'nowhere' && !ctx.state.past.body?.things.includes('bottle')) {
    ctx.put('bottle', ctx.state.room);
    ctx.say('There\'s a dusty bottle at the bottom.');
  }
}

// --- the rust monster ---

function digThroughHeap(ctx: CaveCtx): string | null {
  return ctx.direct ? null : asText(ctx, ctx.world.things.heap.on!.search!);
}

function takePipe(ctx: CaveCtx): string {
  const { state } = ctx;
  if (/\b(tools?|shovels?|buckets?|gears)\b/.test(ctx.words)) {
    return 'It crumbles to rust in your hands.';
  }
  if (!/\b(pipes?|bent|scrap|metal|junk)\b/.test(ctx.words) || ctx.placeOf('pipe') !== 'nowhere') {
    return "You can't carry all of it.";
  }
  ctx.put('pipe', 'carried');
  const isWatching = ctx.placeOf('rust') === state.room && isFighting(state, 'rust');
  if (isWatching) {
    state.facts.struck = state.turns;
  }
  return `You pull a bent pipe out of the heap.${isWatching ? ' The rust monster looks up.' : ''}`;
}

function feedRust(ctx: CaveCtx): string | null {
  const { mines } = ctx.state.facts;
  const food = foodFor(ctx, 'rust');
  if (!food) {
    return ctx.verb === 'give' ? ctx.ask('Feed it what?', 'feed rust monster with') : null;
  }
  const scrap = food === 'heap' ? /\b(pipe|bucket|shovel|tool)/.exec(ctx.words)?.[1] ?? 'scrap' : '';
  if (!scrap && !METAL.includes(food)) {
    return null;
  }
  if (mines.rust === 'full') {
    return ctx.free("It's asleep.");
  }
  const name = scrap || bareName(ctx, food);
  if (!scrap) {
    ctx.put(food, 'nowhere');
  }
  mines.rust = 'friend';
  ctx.state.facts.calm = ctx.state.facts.calm.filter(id => id !== 'rust');
  ctx.earn('rust');
  return `The rust monster eats the ${name} and wags its tail.`;
}

function petRust({ state }: CaveCtx): string | null {
  if (isFighting(state, 'rust')) {
    return null;
  }
  switch (state.facts.mines.rust) {
    case 'eating':
      return 'The rust monster sniffs your hand for metal, and goes back to its bucket.';
    case 'friend':
      return 'The rust monster leans on you until you almost fall over.';
    case 'full':
      return 'The rust monster kicks in its sleep.';
    case 'angry':
      return "The rust monster won't let you near it.";
  }
}

// a tame one makes short work of the armory
function eatArmory(ctx: CaveCtx): string | null {
  const { mines } = ctx.state.facts;
  if (mines.rust !== 'friend' || ctx.state.room !== 'armory') {
    return null;
  }
  if (mines.armor !== 'dead') {
    mines.armor = 'dead';
    ctx.put('armor', 'nowhere');
    ctx.earn('armor');
    return 'The rust monster eats the suit of armor, axe and all.';
  }
  if (mines.gate === 'shut') {
    mines.gate = 'gone';
    mines.rust = 'full';
    return 'The rust monster eats the gate. Then it rolls over and falls asleep.';
  }
  return null;
}

// --- the armory ---

// null if there's nothing left to wake
function wakeArmor(ctx: CaveCtx): string | null {
  const { facts, turns } = ctx.state;
  if (facts.mines.armor !== 'standing' || isMagicOut(ctx.state)) {
    return null;
  }
  facts.mines.armor = 'awake';
  facts.struck = turns;
  ctx.interrupt();
  return 'The suit of armor steps in front of you and raises its axe.';
}

function facesArmor(ctx: CaveCtx): string | null {
  return wakeArmor(ctx) ?? (isFighting(ctx.state, 'armor') ? 'The suit of armor is in the way.' : null);
}

function breakArmor(ctx: CaveCtx, how: string): string {
  ctx.state.facts.mines.armor = 'dead';
  ctx.put('armor', 'nowhere');
  ctx.put('key', ctx.state.room);
  ctx.earn('armor');
  return `${how} It falls to pieces, and a key drops out of the helmet.`;
}

function takeShirt(ctx: CaveCtx): string | null {
  if (ctx.placeOf('shirt') === 'carried') {
    return null;
  }
  const stopped = ctx.state.room === 'armory' ? wakeArmor(ctx) : null;
  if (stopped) {
    return stopped;
  }
  ctx.put('shirt', 'carried');
  return 'You put the shirt on under your own. You can hardly feel it.';
}

// "weapon button" is the one that says WEAPONS
function pickLabel(labels: Readonly<Record<string, Filters>>, words: string): string | undefined {
  return Object.keys(labels).find(label => words.includes(label.replace(/s$/, '')));
}

function passGate(ctx: CaveCtx): string | null {
  return ctx.state.facts.mines.gate === 'shut' ? (facesArmor(ctx) ?? 'The gate is locked.') : null;
}

function openGate(ctx: CaveCtx): string {
  if (ctx.state.facts.mines.gate !== 'shut') {
    return ctx.free("It's already open.");
  }
  const stopped = facesArmor(ctx);
  if (stopped) {
    return stopped;
  }
  if (ctx.placeOf('key') === 'carried') {
    return unlockGate(ctx, 'The key turns, and the gate swings open.');
  }
  const needed = ctx.placeOf('crowbar') === 'carried' ? BEND_BARS_WITH_CROWBAR : BEND_BARS;
  const roll = ctx.roll('1d100');
  const attempt = `You try to bend bars and lift gates. You need ${needed} or less, and roll ${roll}.`;
  if (roll > needed) {
    return `${attempt} The gate doesn't move.`;
  }
  return unlockGate(ctx, `${attempt} The gate comes loose.`);
}

function unlockGate({ state }: CaveCtx, how: string): string {
  state.facts.mines.gate = 'open';
  return how;
}

// --- the strongroom ---

function waveWand(ctx: CaveCtx): string {
  const { facts } = ctx.state;
  if (isMagicOut(ctx.state)) {
    return 'The wand fizzles in the antimagic field.';
  }
  const spell = anySpell(ctx);
  if (!facts.mines.charges || !spell) {
    return 'Nothing happens.';
  }
  facts.mines.charges--;
  facts.mana += spell.level; // the wand pays for it
  ctx.say(`You wave the wand, and it casts ${spell.name}.`);
  ctx.cast(spell.id, ctx.indirect);
  return '';
}

function pressButton(ctx: CaveCtx): string {
  const label = pickLabel(LIFT_BUTTONS, ctx.words);
  if (!label) {
    return ctx.ask('You get in. The buttons say WEAPONS, ARMOR, GEAR, RARE, VERY RARE, LEGENDARY and ARTIFACT.', 'press');
  }
  return climbOut(ctx, 'items', `The lift rattles all the way up to daylight, and opens on a shelf marked ${label.toUpperCase()}.`, LIFT_BUTTONS[label]);
}

// --- the records room ---

function knockSkeleton(ctx: CaveCtx): string {
  ctx.put('sitter', 'nowhere');
  const how = 'The skeleton tips over backward and goes down the well, hitting the sides on the way.';
  return ctx.state.facts.mines.troll === 'asleep' ? wakeTroll(ctx, how) : how;
}

// and whatever else is in the room gets its share
function blowOver(ctx: CaveCtx): null {
  ctx.say(knockSkeleton(ctx));
  return null;
}

function dropInWell(ctx: CaveCtx): string | null {
  const { direct } = ctx;
  if (!direct || ctx.placeOf(direct) !== 'carried') {
    return null;
  }
  if (ctx.state.facts.mines.troll !== 'asleep') {
    return ctx.free("You'd never get it back.");
  }
  ctx.put(direct, 'records');
  return wakeTroll(ctx, 'It falls for a long time. Something at the bottom roars, and throws it back up.');
}

function wakeTroll(ctx: CaveCtx, how: string): string {
  const { facts, turns } = ctx.state;
  facts.mines.troll = 'climbing';
  facts.struck = turns;
  ctx.put('troll', 'records');
  ctx.interrupt();
  return `${how} The snoring stops. Something big starts climbing.`;
}

function turnTrollToStone(ctx: CaveCtx, how: string): string | null {
  const { mines } = ctx.state.facts;
  if (mines.troll === 'stone') {
    return null;
  }
  mines.troll = 'stone';
  ctx.earn('troll');
  return `${how}, and it turns to stone.`;
}

// --- the black pool ---

function feelForRing(ctx: CaveCtx): string | null {
  const { state } = ctx;
  if (ctx.direct && ctx.direct !== 'lake') {
    return null;
  }
  if (!ringIsLost(state)) {
    return 'You feel nothing but wet stones.';
  }
  state.facts.mines.ring = 'found';
  ctx.put('ring', 'carried');
  ctx.earn('ring');
  return 'You feel around on the stones, and your hand closes on a ring.';
}

function wade(ctx: CaveCtx): string {
  const { mines } = ctx.state.facts;
  if (mines.watcher !== 'asleep' || mines.waded) {
    return mines.watcher === 'asleep' ? wakeWatcher(ctx, 'You wade in up to your waist.') : 'You wade in, and wade out again. It\'s freezing.';
  }
  mines.waded = true;
  return 'You wade in up to your knees. It\'s freezing. Something brushes against your leg, and you get out again.';
}

function disturbWater(ctx: CaveCtx): string | null {
  const { direct } = ctx;
  const isStone = direct === 'lake';
  if (!direct || !(isStone || ctx.placeOf(direct) === 'carried')) {
    return null;
  }
  if (!isStone) {
    ctx.put(direct, 'pool');
  }
  const how = isStone ? 'You throw a stone in the water.' : 'It lands in the shallows, and you leave it there.';
  return ctx.state.facts.mines.watcher === 'asleep' ? wakeWatcher(ctx, how) : how;
}

function wakeWatcher(ctx: CaveCtx, how: string): string {
  const { facts, turns } = ctx.state;
  facts.mines.watcher = 'awake';
  facts.struck = turns;
  ctx.put('watcher', 'pool');
  ctx.interrupt();
  return `${how} The ripples keep going for longer than they should. Then a pale tentacle comes out and grabs your leg.`;
}

function slipAway(ctx: CaveCtx): string | null {
  if (!isFighting(ctx.state, 'watcher')) {
    return null;
  }
  ctx.state.facts.mines.watcher = 'asleep';
  ctx.put('watcher', 'nowhere');
  return 'You vanish, and reappear a few steps from the water. The tentacle feels around for you, and goes back under.';
}

// --- the quiet hall ---

function readLetters(ctx: CaveCtx): string {
  const { mines } = ctx.state.facts;
  mines.letters = true;
  return `The silver lines on the door light up. They're letters: ${LETTERS}`;
}

// from here on, saying nothing is an answer
function pose(ctx: CaveCtx, how: string): string {
  ctx.state.facts.mines.riddle = 'asked';
  return ctx.ask(how, 'answer');
}

// null once it's open
function askRiddle(ctx: CaveCtx, how = 'It doesn\'t budge.'): string | null {
  return ctx.state.facts.mines.riddle === 'solved' ? null : pose(ctx, `${how} The writing carved in it says ${RIDDLE}`);
}

function answerRiddle(ctx: CaveCtx): string | null {
  const { riddle } = ctx.state.facts.mines;
  if (riddle === 'solved') {
    return null;
  }
  const reply = /\b(silence|quiet|hush|shh+)\b/.test(ctx.words)
    ? 'You break the silence, and the door stays shut.'
    : /\b(friend|mellon)\b/.test(ctx.words)
      ? 'That must be for some other door. This one stays shut.'
      : 'The door stays shut.';
  return riddle === 'asked' ? ctx.ask(reply, 'answer') : reply;
}

function staySilent(ctx: CaveCtx): string | null {
  return ctx.state.facts.mines.riddle === 'asked' ? solveRiddle(ctx, 'You stand quietly. After a long silence, the door swings open.') : null;
}

function solveRiddle(ctx: CaveCtx, how: string): string | null {
  const { mines } = ctx.state.facts;
  if (mines.riddle === 'solved') {
    return null;
  }
  mines.riddle = 'solved';
  ctx.earn('riddle');
  return how;
}

// --- the forge and the loading dock ---

function lightForge({ state }: CaveCtx): string | null {
  if (state.facts.mines.forge !== 'cold') {
    return null;
  }
  state.facts.mines.forge = 'lit';
  return 'The coals catch and glow a dull red.';
}

function lightWithTorch(ctx: CaveCtx): string | null {
  if (ctx.state.facts.mines.forge !== 'cold') {
    return ctx.free("It's already lit.");
  }
  return torchIsLit(ctx) ? lightForge(ctx) : ctx.free("You don't have a flame to light it with.");
}

function pumpBellows(ctx: CaveCtx): string {
  switch (ctx.state.facts.mines.forge) {
    case 'cold':
      return 'Whoosh. You get a face full of ash.';
    case 'lit':
      return stokeForge(ctx, 'Whoosh. The coals flare up');
    case 'roaring':
      return 'Whoosh. It gets even hotter.';
  }
}

function stokeForge(ctx: CaveCtx, how: string): string {
  const { mines } = ctx.state.facts;
  mines.forge = 'roaring';
  mines.smith = 'working';
  ctx.earn('forge');
  ctx.interrupt();
  return `${how}, and the dust slides off the stone dwarf at the anvil. "About time," says the Ancient Dwarf. Somewhere to the east, a chain starts to rattle.`;
}

function tossDwarf({ state }: CaveCtx): string {
  return state.facts.mines.smith === 'still' ? 'It\'s solid stone. You can\'t even lift the beard.' : '"Nobody tosses a dwarf," says the Ancient Dwarf.';
}

function throwRing(ctx: CaveCtx): string {
  if (ctx.state.facts.mines.forge === 'cold') {
    return 'The ring lands in the cold ashes. You dig it out again.';
  }
  const writing = 'Writing lights up on the ring: PROPERTY OF THE GRUE, PLEASE RETURN.';
  if (ctx.state.facts.mines.forge === 'lit') {
    return `${writing} The coals aren't hot enough to hurt it, so you fish it out.`;
  }
  ctx.state.facts.mines.ring = 'found';
  ctx.put('ring', 'nowhere');
  return `${writing} Then it melts. Somewhere in the dark, you hear a scream.`;
}

// it takes a proper smith to make one that does this
export function glowNearGoblins(ctx: CaveCtx): string | null {
  const { facts, room } = ctx.state;
  const nearby = [room, ...Object.values(ctx.exits()).map(exitRoom)];
  const isNear = facts.mines.sword === 'sharp' && ctx.placeOf('sword') === 'carried' && nearby.some(where => where === ctx.placeOf('goblin'));
  if (isNear === facts.mines.glowing) {
    return null;
  }
  facts.mines.glowing = isNear;
  return isNear ? 'Your sword starts to glow blue.' : 'Your sword stops glowing.';
}

function throwOnCoals(ctx: CaveCtx): string | null {
  if (ctx.direct === 'torch') {
    return lightWithTorch(ctx);
  }
  if (ctx.direct === 'ring' && ctx.placeOf('ring') === 'carried') {
    return throwRing(ctx);
  }
  const { mines } = ctx.state.facts;
  if (ctx.direct !== 'oil' || ctx.placeOf('oil') !== 'carried' || mines.forge === 'roaring') {
    return null;
  }
  if (mines.forge === 'cold' && !torchIsLit(ctx)) {
    return ctx.free("You don't have a flame to light it with.");
  }
  ctx.put('oil', 'nowhere');
  return stokeForge(ctx, 'The flask smashes. The coals go up all at once');
}

export function mendSword(ctx: CaveCtx): string {
  const { state } = ctx;
  const { mines } = state.facts;
  if (isFighting(state, 'smith')) {
    return 'The Ancient Dwarf is too busy trying to kill you.';
  }
  if (mines.smith === 'angry') {
    return ctx.free(NOT_IN_THE_MOOD);
  }
  if (ctx.placeOf('sword') !== 'carried') {
    return ctx.free('"I\'m a swordsmith," says the Ancient Dwarf. "and you don\'t have one."');
  }
  if (mines.sword === 'sharp') {
    return ctx.free('"It can\'t get any sharper," says the Ancient Dwarf.');
  }
  if (state.gold < SMITH_FEE) {
    return ctx.free(`"${SMITH_FEE} gold," says the Ancient Dwarf. You have ${state.gold}.`);
  }
  state.gold -= SMITH_FEE;
  mines.sword = 'sharp';
  return `You pay ${SMITH_FEE} gp. The Ancient Dwarf hammers the notches out of your sword and hands it back, gleaming.`;
}

function rideCart(ctx: CaveCtx): string {
  return ctx.state.facts.mines.forge === 'roaring'
    ? climbOut(ctx, 'ironHowl', 'You get in and let go of the brake. The chain drags you down the tunnel, then a long way up, and out onto a dock full of warships.')
    : 'You sit in the cart for a while. It doesn\'t go anywhere.';
}

function pushCart(ctx: CaveCtx): string {
  if (ctx.state.facts.mines.forge !== 'roaring') {
    return 'It rolls to the end of its chain, and rolls back.';
  }
  return /\bbrake\b/.test(ctx.words) ? rideCart(ctx) : 'The brake is on, and it doesn\'t move.';
}

function walkTunnel(ctx: CaveCtx): string {
  return ctx.state.lit ? 'You walk for an hour, and the tunnel doesn\'t change, so you walk back.' : ctx.free(ctx.world.dark.thing);
}
