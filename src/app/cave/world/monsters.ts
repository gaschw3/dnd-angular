import { isMagicOut } from './antimagic';
import { bareName } from './hands';
import { CaveCtx, CaveReply, CaveState, MonsterId, ThingId } from './ids';
import { turnToStone } from './past';

export interface Monster {
  name: string; // 'a goblin'
  look: string;
  words: readonly string[];
  ac: number;
  hp: number;
  toHit: string;
  damage: string;
  hits: string; // then "for 5 damage."
  misses: string;
  slain: CaveReply;
  gold?: string; // rolled when it dies
  sound?: string; // 'snoring'
  mindless?: boolean; // can't be charmed, scared, fooled or put to sleep
  eyeless?: boolean; // can't be hidden from
  keen?: boolean; // sees you all the better with the ring on
  eats?: boolean; // rations
  peaceful?: boolean; // starts out minding its own business, in plain sight
  // most are after you from the start. these are for the ones that aren't
  hostile?: (state: CaveState) => boolean;
  provoke?: (state: CaveState) => void;
  inert?: (state: CaveState) => boolean; // can't be hurt, or woken up by trying
  grips?: (state: CaveState) => boolean; // has hold of you, and says for itself what you can't do
  burn?: (state: CaveState) => void; // what fire does to it, besides the damage
  // what a hit from it does, besides the damage
  stuns?: boolean; // you may lose a turn
  douses?: boolean; // your light goes out
  drains?: boolean; // the damage comes off your maximum hit points, too
  act?: (ctx: CaveCtx) => boolean; // its turn, unless it returns false and just hits you
}

const TROLL_HEALS = 5;

// what a rust monster goes for
export const METAL: readonly ThingId[] = ['pipe', 'sword', 'pickaxe', 'crowbar', 'spikes', 'key'];

// numbers and wording for everything with hit points. combat.ts turns these into things you can fight,
// and what's special about one of them lives with its room
export const MONSTERS = {
  goblin: {
    name: 'a goblin',
    look: 'A goblin in a dented helmet, with a pair of dice.',
    words: ['goblin', 'dice', 'game', 'helmet'],
    ac: 13,
    hp: 10,
    toHit: '1d20+4',
    damage: '1d6+1',
    hits: 'The goblin stabs you',
    misses: 'The goblin swings and misses.',
    slain: ({ state }) => {
      const { purse } = state.facts.oldHalls;
      state.gold += purse;
      return `The goblin falls over, dead.${purse ? ` You find ${purse} gp.` : ''}`;
    },
    peaceful: true,
    hostile: state => state.facts.oldHalls.goblin === 'angry',
    provoke: state => {
      state.facts.oldHalls.goblin = 'angry';
    }
  },
  skeleton: {
    name: 'a skeleton',
    look: 'An old skeleton in a rusted crown.',
    words: ['skeleton', 'crown', 'king'],
    ac: 13,
    hp: 18,
    toHit: '1d20+4',
    damage: '1d8+2',
    hits: 'The skeleton claws you',
    misses: 'The skeleton claws at you and misses.',
    slain: 'The skeleton falls apart.',
    mindless: true
  },
  rat: {
    name: 'a giant rat',
    look: 'A rat the size of a dog.',
    words: ['rat', 'giant'],
    ac: 12,
    hp: 6,
    toHit: '1d20+3',
    damage: '1d4+1',
    hits: 'The rat bites you',
    misses: 'The rat snaps at your ankles and misses.',
    slain: 'The rat squeaks and dies.',
    eats: true
  },
  stirge: {
    name: 'a stirge',
    look: 'A mosquito the size of a cat.',
    words: ['stirge', 'mosquito'],
    ac: 14,
    hp: 4,
    toHit: '1d20+4',
    damage: '1d4+2',
    hits: 'The stirge sticks its beak in you',
    misses: 'The stirge flaps around your head.',
    slain: 'The stirge pops. Eww.'
  },
  zombie: {
    name: 'a zombie',
    look: 'A dead adventurer with an empty backpack.',
    words: ['zombie', 'adventurer', 'backpack'],
    ac: 8,
    hp: 16,
    toHit: '1d20+3',
    damage: '1d6+1',
    hits: 'The zombie clubs you',
    misses: 'The zombie swings and hits the wall.',
    slain: 'The zombie drops, for good this time.',
    gold: '1d6',
    mindless: true
  },
  crawler: {
    name: 'a carrion crawler',
    look: 'It\'s a green caterpillar as long as a cow, with tentacles around its mouth.',
    words: ['crawler', 'carrion', 'caterpillar'],
    ac: 13,
    hp: 18,
    toHit: '1d20+4',
    damage: '1d6+2',
    hits: 'The carrion crawler stings you',
    misses: 'The carrion crawler waves its tentacles in your face.',
    slain: 'The carrion crawler curls up, dead.',
    eats: true,
    stuns: true
  },
  darkmantle: {
    name: 'a darkmantle',
    look: 'It looks like a stalactite until it opens up.',
    words: ['darkmantle', 'stalactite'],
    ac: 11,
    hp: 12,
    toHit: '1d20+5',
    damage: '1d6+1',
    hits: 'The darkmantle wraps itself around your head',
    misses: 'The darkmantle drops from the ceiling and misses.',
    slain: 'The darkmantle falls off the ceiling, dead.',
    eats: true,
    douses: true
  },
  // only once it's been sold
  shadow: {
    name: 'your shadow',
    look: 'It\'s the same shape as you, and it\'s standing up.',
    words: ['shadow'],
    ac: 12,
    hp: 16,
    toHit: '1d20+4',
    damage: '2d4+2',
    hits: 'Your shadow reaches into your chest',
    misses: 'Your shadow swings when you do, and misses.',
    slain: ({ state }) => {
      state.facts.veins.shadow = 'back';
      return 'Your shadow lies down, and sticks to your feet again.';
    },
    drains: true
  },
  cube: {
    name: 'a gelatinous cube',
    look: 'Ten feet of clear jelly on every side. There are coins floating in it.',
    words: ['cube', 'gelatinous', 'jelly', 'coin', 'coins'],
    ac: 6,
    hp: 24,
    toHit: '1d20+4',
    damage: '2d6',
    hits: 'The cube burns you',
    misses: 'The cube oozes at you. You step back.',
    slain: ({ state, earn }) => {
      state.facts.oldHalls.cube = 'dead';
      state.gold += 10;
      earn('cube');
      return 'The cube collapses into a puddle. You fish out 10 gp.';
    },
    mindless: true,
    eyeless: true,
    hostile: state => state.facts.oldHalls.cube !== 'hidden',
    grips: state => state.facts.oldHalls.cube === 'around'
  },
  basilisk: {
    name: 'a basilisk',
    look: '',
    words: ['basilisk', 'lizard'],
    ac: 14,
    hp: 22,
    toHit: '1d20+5',
    damage: '1d8+2',
    hits: 'The basilisk bites you',
    misses: 'The basilisk\'s jaws snap shut next to your ear.',
    slain: ({ state, earn }) => {
      const { stoning } = state.facts.oldHalls;
      state.facts.oldHalls.basilisk = 'dead';
      state.facts.oldHalls.stoning = 0;
      earn('basilisk');
      return `The basilisk slumps to the floor.${stoning ? ' Your feet turn back into feet.' : ''}`;
    },
    sound: 'snoring',
    hostile: state => state.facts.oldHalls.basilisk === 'awake',
    provoke: state => {
      state.facts.oldHalls.basilisk = 'awake';
    },
    inert: state => state.facts.oldHalls.basilisk === 'stone',
    grips: state => state.facts.oldHalls.stoning > 0,
    act: gaze
  },
  rust: {
    name: 'a rust monster',
    look: 'It\'s the size of a pig, with two long feathery feelers.',
    words: ['rust', 'monster', 'feeler', 'feelers'],
    ac: 14,
    hp: 20,
    toHit: '1d20+3',
    damage: '1d8+1',
    hits: 'The rust monster bites you',
    misses: 'The rust monster snaps at you and misses.',
    slain: 'The rust monster rolls over, dead.',
    peaceful: true,
    hostile: state => state.facts.mines.rust === 'angry' || (state.facts.mines.rust === 'eating' && !!metalOn(state)),
    provoke: state => {
      state.facts.mines.rust = 'angry';
    },
    act: eatMetal
  },
  armor: {
    name: 'a suit of armor',
    look: 'It\'s a full set of plate with red eyes and nothing in it.',
    words: ['armor', 'suit', 'plate', 'helmet', 'axe'],
    ac: 17,
    hp: 20,
    toHit: '1d20+5',
    damage: '1d10+2',
    hits: 'The suit of armor hits you',
    misses: 'The suit of armor swings its axe and hits the floor.',
    slain: ({ state, earn, put }) => {
      state.facts.mines.armor = 'dead';
      earn('armor');
      put('key', state.room);
      return 'The suit of armor falls to pieces. There\'s a key in the helmet.';
    },
    mindless: true,
    eyeless: true,
    // it only moves by magic
    hostile: state => state.facts.mines.armor === 'awake' && !isMagicOut(state),
    provoke: state => {
      state.facts.mines.armor = 'awake';
    }
  },
  smith: {
    name: 'an Ancient Dwarf',
    look: 'An ancient spell turned this dwarf to stone. He still hasn\'t stopped forging.',
    words: ['dwarf', 'ancient', 'smith', 'beard', 'hammer', 'stone', 'statue'],
    ac: 17,
    hp: 24,
    toHit: '1d20+5',
    damage: '1d8+3',
    hits: 'The Ancient Dwarf hits you with a hammer',
    misses: 'The Ancient Dwarf swings and hits the anvil.',
    slain: 'The Ancient Dwarf cracks down the middle and falls in two.',
    gold: '2d6',
    peaceful: true,
    hostile: state => state.facts.mines.smith === 'angry',
    inert: state => state.facts.mines.smith === 'still',
    provoke: state => {
      state.facts.mines.smith = 'angry';
    }
  },
  troll: {
    name: 'a cave troll',
    look: 'It has to stoop to fit in here.',
    words: ['troll', 'cave'],
    ac: 13,
    hp: 36,
    toHit: '1d20+5',
    damage: '2d6+2',
    hits: 'The cave troll clubs you',
    misses: 'The cave troll swings and knocks a piece out of the wall.',
    slain: ({ earn }) => {
      earn('troll');
      return 'The cave troll falls over, dead.';
    },
    gold: '2d10',
    hostile: ({ facts }) => facts.mines.troll === 'climbing' || facts.mines.troll === 'awake',
    inert: state => state.facts.mines.troll === 'stone',
    burn: state => {
      state.facts.mines.burnt = true;
    },
    act: climbOrHeal
  },
  watcher: {
    name: 'a pale tentacle',
    look: 'It\'s as thick as your leg. The rest of the creature is still in the water.',
    words: ['tentacle', 'tentacles', 'watcher'],
    ac: 12,
    hp: 16,
    toHit: '1d20+5',
    damage: '1d6+2',
    hits: 'The tentacle squeezes you',
    misses: 'The tentacle tries to pull you in, but slides off your skin.',
    slain: ({ state }) => {
      state.facts.mines.watcher = 'dead';
      return 'The tentacle lets go and slides back under the water.';
    },
    eyeless: true,
    grips: state => state.facts.mines.watcher === 'awake'
  },
  // too strong to fight. chasm.ts has the ways around it
  balrog: {
    name: 'a legally distinct Balrog',
    look: 'It\'s twenty feet of shadow and fire, with a whip. You can\'t tell whether it has wings.',
    words: ['balrog', 'legally', 'distinct', 'demon', 'shadow', 'wings'],
    ac: 19,
    hp: 150,
    toHit: '1d20+7',
    damage: '2d10+3',
    hits: 'The legally distinct Balrog burns you',
    misses: 'The legally distinct Balrog cracks its whip next to your head.',
    slain: ({ state, earn }) => {
      state.facts.chasm.balrog = 'gone';
      earn('balrog');
      return 'The legally distinct Balrog goes out.';
    },
    keen: true,
    act: ({ state, say }) => {
      if (state.facts.chasm.balrog !== 'climbing') {
        return false;
      }
      state.facts.chasm.balrog = 'awake';
      say('The legally distinct Balrog pulls itself the rest of the way out.');
      return true;
    }
  },
  // it does its own waking up, in upper-cave.ts
  chest: {
    name: 'a mimic',
    look: '',
    words: [],
    ac: 12,
    hp: 12,
    toHit: '1d20+5',
    damage: '1d8+4',
    hits: 'The mimic bites you',
    misses: 'The mimic bites, and gets a mouthful of your sleeve.',
    slain: ({ state, earn }) => {
      state.facts.upperCave.mimic = 'dead';
      state.gold += 25;
      earn('mimic');
      return 'The mimic shudders, sags, and lets you go. In its gullet: 25 gp!';
    },
    hostile: state => state.facts.upperCave.mimic === 'awake',
    grips: state => state.facts.upperCave.mimic === 'awake'
  }
} satisfies Record<MonsterId, Monster>;

// it takes two good looks to turn you to stone, and there has to be light to look by
function gaze(ctx: CaveCtx): boolean {
  const { state } = ctx;
  if (!state.lit) {
    return false;
  }
  if (ctx.roll('1d20') >= 10) {
    ctx.say('The basilisk stares at you. You look away just in time.');
    return true;
  }
  state.facts.oldHalls.stoning++;
  if (state.facts.oldHalls.stoning === 1) {
    ctx.say("You meet the basilisk's eyes. Your feet turn to stone.", 'danger');
  } else {
    ctx.say("You meet the basilisk's eyes again. The rest of you turns to stone.", 'danger');
    turnToStone(ctx);
  }
  return true;
}

export function metalOn({ places }: CaveState): ThingId | undefined {
  return METAL.find(thing => places[thing] === 'carried');
}

// it goes for your things first, and only bites if there aren't any
function eatMetal(ctx: CaveCtx): boolean {
  const item = metalOn(ctx.state);
  if (!item) {
    return false;
  }
  const name = bareName(ctx, item);
  if (ctx.roll('1d20') >= 11) {
    ctx.say(`The rust monster goes for your ${name}. You pull away just in time.`);
    return true;
  }
  ctx.put(item, 'nowhere');
  ctx.say(`The rust monster rusts your ${name} with one touch, and eats what's left.`);
  return true;
}

// it spends a turn getting out of the well. after that it heals, unless it's been burnt
function climbOrHeal(ctx: CaveCtx): boolean {
  const { mines, wounds } = ctx.state.facts;
  if (mines.troll === 'climbing') {
    mines.troll = 'awake';
    ctx.say('A cave troll climbs out of the well.');
    return true;
  }
  if (wounds.troll && !mines.burnt) {
    wounds.troll = Math.max(0, wounds.troll - TROLL_HEALS);
    ctx.say("The cave troll's wounds close up.");
  }
  return false;
}

export const ALL_MONSTERS = Object.keys(MONSTERS) as MonsterId[];

export function monster(id: MonsterId): Monster {
  return MONSTERS[id];
}
