import { CaveCtx, CaveReply, CaveState, MonsterId } from './ids';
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
  eats?: boolean;
  // most are after you from the start. these are for the ones that aren't
  hostile?: (state: CaveState) => boolean;
  provoke?: (state: CaveState) => void;
  inert?: (state: CaveState) => boolean; // can't be hurt, or woken up by trying
  grips?: (state: CaveState) => boolean; // has hold of you, and says for itself what you can't do
  act?: (ctx: CaveCtx) => boolean; // its turn, unless it returns false and just hits you
}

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
    ctx.say("You meet the basilisk's eyes. Your feet turn to stone.");
  } else {
    ctx.say("You meet the basilisk's eyes again. The rest of you turns to stone.");
    turnToStone(ctx);
  }
  return true;
}

export const ALL_MONSTERS = Object.keys(MONSTERS) as MonsterId[];

export function monster(id: MonsterId): Monster {
  return MONSTERS[id];
}
