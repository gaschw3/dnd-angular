import { asText } from '../engine/replies';
import { SpellInfo } from '../engine/types';
import { joinList } from '../engine/words';
import { creature, foesHere, hurt, isFighting, the } from './combat';
import { byHand } from './hands';
import { CHASM_ROOMS, CHASM_THINGS, CaveCtx, CaveReply, CaveRoom, CaveThing, ChasmFacts, DAMAGE_TAGS } from './ids';
import { monster } from './monsters';
import { climbOut } from './past';
import { isHidden } from './ring';

export const CHASM_FACTS: ChasmFacts = {
  bridge: 'whole',
  digs: 0,
  balrog: 'asleep',
  whipped: -1,
  // Fireball already exists, so the first pull of the lever is safe
  school: 'evocation',
  level: '3',
  damage: 'fire',
  armed: false
};

// every swing pays better than the last
const GEMS: readonly (readonly [gem: string, gold: number, then: string])[] = [
  ['a garnet', 3, ''],
  ['an amethyst', 6, ' The wall is warm.'],
  ['a topaz', 10, ' The wall is getting hot.'],
  ['a ruby', 15, ' Something knocks on the other side of the wall.'],
  ['a sapphire', 25, ' The cracks in the wall are glowing.'],
  ['a diamond', 40, ' You can hear breathing.']
];
// swings that can't wake anything. after that it's one more chance in six each time, and there's nothing past the diamond
const SAFE_DIGS = 3;

export const SCHOOLS = ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'] as const;
const DIALS = ['school', 'level', 'damage'] as const;
type Dial = (typeof DIALS)[number];

const NO_BRIDGE = 'The other half of the bridge is gone.';
// when you're dragged off the bridge
const GOLD_LOST = 0.5;

export const chasmRooms = {
  bridge: {
    name: 'Narrow Bridge',
    mark: 'b',
    at: [5, 3, -2],
    look: ({ state }) =>
      `${isBroken(state) ? 'The bridge stops halfway across the chasm.' : 'A stone bridge crosses a chasm. It\'s one dwarf wide, and doesn\'t have a railing.'} You can't see the bottom. The forge is south, the mine is north, and steps go down the side of the chasm.`,
    exits: {
      south: 'forge',
      north: { to: 'mine', called: ['bridge', 'chasm', 'stone', 'gap', 'rope'], blocked: ({ state }) => (canCross(state) ? null : NO_BRIDGE) },
      down: { to: 'engineRoom', called: ['steps', 'chasm'] }
    },
    things: ['span', 'railing'],
    enter: reachRope,
    on: { jump: ctx => fall(ctx, 'Wheeeeeee!') },
    spells: {
      feather: ctx => {
        ctx.put('whip', 'nowhere');
        ctx.state.room = 'engineRoom';
        return 'You step off the bridge and drift down like a feather. It takes a while.';
      },
      wind: ctx => (foesHere(ctx).length ? knockOff(ctx, foes => `The wind blows ${foes} off the bridge.`) : null),
      dig: collapse,
      thunder: collapse,
      ...acrossTo('mine')
    }
  },
  mine: {
    name: 'Mine',
    mark: 'm',
    at: [5, 4, -2],
    look: ({ state }) => {
      const way = !isBroken(state) ? 'The bridge is south.' : `What's left of the bridge is south${canCross(state) ? '' : '. You could climb down from it'}.`;
      return state.facts.chasm.balrog === 'asleep'
        ? `The tunnel ends at a rock wall with gems in it. Somebody has painted DEEP ENOUGH across it. ${way}`
        : `The end of the tunnel has caved in, and there's a hole in the floor, going down. ${way}`;
    },
    exits: { south: { to: 'bridge', called: ['chasm', 'gap', 'rope'], blocked: climbDown } },
    things: ['seam', 'pickaxe'],
    enter: reachRope,
    on: { dig, jump: enterHole, go: ctx => (ctx.direction === 'down' ? enterHole(ctx) ?? climbDown(ctx) : null) },
    spells: acrossTo('bridge')
  },
  engineRoom: {
    name: 'Spell Engine',
    mark: 'E',
    at: [5, 3, -3],
    look: 'You\'re on a ledge, a long way down the chasm. A brass engine takes up most of it, humming to itself. It has three dials and a lever. You\'re standing on a spell glyph. Steps lead up to the bridge, and more steps lead down.',
    exits: { up: { to: 'bridge', called: ['steps'] }, down: { to: 'arch', called: ['chasm'] } },
    things: ['engine', 'dials', 'lever'],
    enter: disarm,
    on: { turn: turnDials }
  }
} satisfies Record<(typeof CHASM_ROOMS)[number], CaveRoom>;

const NO_RAILING = 'There isn\'t one.';

export const chasmThings = {
  // --- the bridge ---
  span: {
    name: 'the bridge',
    words: ['bridge', 'chasm', 'stone', 'steps', 'edge', 'crack', 'gap'],
    look: ({ state, words }) => {
      if (/chasm|edge|gap/.test(words)) {
        return 'You can\'t see the bottom.';
      }
      if (/step/.test(words)) {
        return 'They\'re narrow, and they go down to a ledge.';
      }
      return isBroken(state) ? 'There\'s half of it left.' : 'It\'s old, and there\'s a crack across the middle.';
    },
    fixed: true,
    on: {
      attack: collapse,
      throw: ctx => (ctx.direct === 'rope' ? stringRope(ctx) : null),
      give: ctx => (ctx.direct === 'rope' ? stringRope(ctx) : null)
    }
  },
  railing: {
    name: 'the railing',
    words: ['railing', 'rail'],
    look: NO_RAILING,
    fixed: true,
    on: { enter: NO_RAILING, cross: NO_RAILING, take: NO_RAILING, feel: NO_RAILING }
  },
  whip: {
    name: 'a whip made of fire',
    words: ['whip', 'fire', 'ankle'],
    here: 'A whip made of fire is wrapped around your ankle.',
    look: 'It goes over the edge, and there\'s something very heavy on the other end.',
    fixed: true,
    threat: () => true,
    before: ({ verb }) => (verb === 'go' || verb === 'rest' ? 'The whip is wrapped around your ankle. You\'re not going anywhere.' : null),
    after: ctx => {
      const { state } = ctx;
      if (state.turns <= state.facts.chasm.whipped) {
        return null;
      }
      const lost = Math.ceil(state.gold * GOLD_LOST);
      state.gold -= lost;
      fall(ctx, `The whip pulls you over the edge${lost ? `, and ${lost} gp falls out of your pockets on the way down` : ''}.`);
      if (state.facts.hp) {
        ctx.describe();
      }
      return '';
    },
    on: {
      attack: ctx =>
        ctx.placeOf('sword') === 'carried' || ctx.roll('1d20') >= 11 ? slipFree(ctx, 'You cut through the whip, and the end of it goes over the edge.') : 'You hit the whip as hard as you can, but it holds.',
      take: struggle,
      pull: struggle,
      open: struggle,
      feel: 'Ow.'
    },
    spells: {
      harm: ctx => slipFree(ctx, 'The spell burns through the whip, and the end of it goes over the edge.'),
      teleport: ctx => slipFree(ctx, 'You vanish, and the whip closes on nothing.'),
      flee: ctx => slipFree(ctx, 'You vanish, and the whip closes on nothing.'),
      fly: ctx => slipFree(ctx, 'You fly straight up, and the whip slips off your foot.')
    }
  },

  // --- the mine ---
  seam: {
    name: ({ state }) => (state.facts.chasm.balrog === 'asleep' ? 'a wall full of gems' : 'a hole'),
    words: ['wall', 'rock', 'seam', 'gem', 'gems', 'hole', 'paint', 'sign', 'crack', 'cracks'],
    look: ({ state, words }) => {
      const { balrog, digs } = state.facts.chasm;
      if (/sign|paint/.test(words)) {
        return balrog === 'asleep' ? 'It says DEEP ENOUGH.' : 'It went down the hole with the rest of the wall.';
      }
      if (balrog !== 'asleep') {
        return 'It\'s about the size of a legally distinct Balrog.';
      }
      return digs ? `There are bigger ones further in.${GEMS[digs - 1][2]}` : 'There are little ones near the front, and bigger ones further in.';
    },
    sound: ({ state }) => (state.facts.chasm.balrog === 'asleep' && state.facts.chasm.digs > SAFE_DIGS ? 'knocking' : null),
    fixed: true,
    on: {
      dig,
      attack: dig,
      take: ({ state }) => (state.facts.chasm.balrog === 'asleep' ? 'They\'re stuck in the rock. You\'d have to dig them out.' : null),
      feel: ({ state }) => (state.facts.chasm.balrog !== 'asleep' ? null : GEMS[state.facts.chasm.digs - 1]?.[2].trim() || 'It\'s cold.'),
      enter: enterHole
    }
  },
  pickaxe: {
    name: 'a pickaxe',
    words: ['pickaxe', 'pick'],
    look: 'It\'s a good dwarven pickaxe, sized for a dwarf.',
    use: 'dig'
  },
  balrog: creature('balrog', {
    here: ({ state }) =>
      state.facts.chasm.balrog === 'climbing' ? 'A legally distinct Balrog is climbing out of the hole.' : 'A legally distinct Balrog is coming for you.',
    look: ctx => `${monster('balrog').look as string}${isHidden(ctx.state) ? ' It\'s looking right at your ring.' : ''}`,
    follows: state => state.facts.chasm.balrog === 'awake' && isFighting(state, 'balrog'),
    on: {
      talk: '"I\'ve never heard of him," says the legally distinct Balrog.',
      pet: 'You burn your hand.'
    },
    spells: {
      fire: 'The legally distinct Balrog seems to enjoy that.',
      ...Object.fromEntries((['sleep', 'charm', 'fear', 'hide', 'fog', 'illusion'] as const).map(tag => [tag, 'The legally distinct Balrog keeps coming.']))
    }
  }),

  // --- the spell engine ---
  engine: {
    name: 'a spell engine',
    words: ['engine', 'spell', 'brass', 'machine', 'glyph'],
    look: ({ words }) =>
      words.includes('glyph') ? 'It\'s right under your feet.' : 'A brass machine the size of a wagon, with a dial for school, a dial for level and a dial for damage. There\'s a lever on the side.',
    sound: 'humming',
    fixed: true,
    needsSpells: true,
    on: { use: ctx => ctx.free('There are three dials and a lever.'), open: 'It\'s bolted shut.', enter: 'It\'s bolted shut.' },
    spells: { detect: 'It glows in eight colors, one for each school.' }
  },
  dials: {
    name: 'the dials',
    words: ['dial', 'dials', 'setting', 'settings', ...DIALS, ...SCHOOLS, ...DAMAGE_TAGS],
    look: ({ state, words }) => {
      const dial = DIALS.find(name => words.includes(name));
      return `${dial ? `${DIAL_LOOKS[dial]} ` : ''}The dials are set to ${settings(state.facts.chasm)}.`;
    },
    fixed: true,
    on: { use: ctx => ctx.ask('Turn it to what?', 'turn dial to') }
  },
  lever: {
    name: 'a brass lever',
    words: ['lever', 'handle'],
    look: 'It\'s marked EJECT.',
    fixed: true,
    on: { pull: pullLever, open: byHand(pullLever), use: pullLever }
  },
} satisfies Record<(typeof CHASM_THINGS)[number], CaveThing>;

const DIAL_LOOKS: Record<Dial, string> = {
  school: 'It has all eight schools on it, and ANY.',
  level: 'It goes from 0 to 9, and ANY.',
  damage: 'It has every type of damage on it, and ANY.'
};

// --- the bridge ---

function isBroken({ facts }: CaveCtx['state']): boolean {
  return facts.chasm.bridge === 'broken';
}

function canCross(state: CaveCtx['state']): boolean {
  return !isBroken(state) || state.facts.rope === 'strung';
}

// it has an end on each side
function reachRope(ctx: CaveCtx): null {
  if (ctx.state.facts.rope === 'strung') {
    ctx.put('rope', ctx.state.room);
  }
  return null;
}

// across the gap, from either side. null when there's no gap, or no rope in your hands
export function stringRope(ctx: CaveCtx): string | null {
  const { room, facts } = ctx.state;
  if (!(room === 'bridge' || room === 'mine') || !isBroken(ctx.state) || ctx.placeOf('rope') !== 'carried') {
    return null;
  }
  ctx.put('rope', room);
  facts.rope = 'strung';
  return 'You throw one end of the rope across the gap until it catches on something, and tie down the other end.';
}

// ways over the gap, once there is one
function acrossTo(room: 'bridge' | 'mine'): NonNullable<CaveRoom['spells']> {
  const cross: CaveReply = ({ state, spell }) => {
    if (!isBroken(state) || spell?.id === 'expeditious-retreat') {
      return null;
    }
    state.room = room;
    return 'You cross the gap where the bridge used to be.';
  };
  return { fly: cross, climb: cross, teleport: cross, flee: cross };
}

// "you shall not pass"
export function standOnBridge(ctx: CaveCtx): string {
  const { room } = ctx.state;
  if (room === 'bridge' && foesHere(ctx).length && !isBroken(ctx.state)) {
    return collapse(ctx);
  }
  return foesHere(ctx).length ? 'It passes.' : 'Nobody was trying to.';
}

function collapse(ctx: CaveCtx): string {
  const { chasm } = ctx.state.facts;
  if (chasm.bridge === 'broken') {
    return ctx.free('There isn\'t enough of it left to break.');
  }
  chasm.bridge = 'broken';
  return foesHere(ctx).length
    ? knockOff(ctx, foes => `The bridge breaks in the middle, and ${foes} goes down with it.`)
    : 'The bridge breaks in the middle, and half of it goes down.';
}

// everything here that's after you goes over the side
function knockOff(ctx: CaveCtx, how: (foes: string) => string): string {
  const { state } = ctx;
  const foes = foesHere(ctx);
  foes.forEach(id => {
    ctx.put(id, 'nowhere');
    delete state.facts.wounds[id];
  });
  ctx.say(how(joinList(foes.map(id => the(asText(ctx, monster(id).name)).replace(/^The/, 'the')))));
  if (foes.includes('troll')) {
    ctx.earn('troll');
  }
  if (foes.includes('balrog')) {
    state.facts.chasm.balrog = 'gone';
    state.facts.chasm.whipped = state.turns;
    ctx.earn('balrog');
    ctx.put('whip', 'bridge');
    ctx.interrupt();
    return 'You have just enough time to feel happy before its whip comes up and wraps around your ankle.';
  }
  return '';
}

function slipFree(ctx: CaveCtx, how: string): string {
  ctx.put('whip', 'nowhere');
  return how;
}

function struggle(ctx: CaveCtx): string {
  return ctx.roll('1d20') >= 11 ? slipFree(ctx, 'You get your foot out of the whip, but not your boot.') : 'You pull at the whip but it pulls harder.';
}

function fall(ctx: CaveCtx, how: string): string {
  const damage = ctx.roll('3d6');
  ctx.put('whip', 'nowhere');
  ctx.state.room = 'engineRoom';
  hurt(ctx, damage, `${how} You land on a ledge a long way down, and take ${damage} damage.`, 'MIND THE EDGE');
  return '';
}

// there's always a way back from the mine
function climbDown({ state }: CaveCtx): string | null {
  if (canCross(state)) {
    return null;
  }
  state.room = 'engineRoom';
  return 'You climb down from the broken end of the bridge. It\'s a long way to the first ledge.';
}

// --- the mine ---

function dig(ctx: CaveCtx): string {
  const { state } = ctx;
  const { chasm } = state.facts;
  if (chasm.balrog !== 'asleep') {
    return 'You\'ve dug enough.';
  }
  if (ctx.placeOf('pickaxe') !== 'carried') {
    return ctx.free('You can\'t dig with your hands. You\'d need a pickaxe.');
  }
  const gem = GEMS[chasm.digs];
  if (!gem || (chasm.digs >= SAFE_DIGS && ctx.roll('1d6') <= chasm.digs - SAFE_DIGS + 1)) {
    chasm.balrog = 'climbing';
    state.facts.struck = state.turns;
    ctx.put('balrog', 'mine');
    ctx.interrupt();
    return 'You\'ve delved too greedily and too deep. The wall caves in, and a legally distinct Balrog starts climbing out of the hole behind it.';
  }
  const [name, gold, then] = gem;
  chasm.digs++;
  state.gold += gold;
  return `You dig out ${name}, worth ${gold} gp.${then}`;
}

function enterHole({ state }: CaveCtx): string | null {
  if (state.facts.chasm.balrog === 'asleep') {
    return null;
  }
  if (state.facts.chasm.balrog === 'climbing') {
    return 'There\'s a legally distinct Balrog in it.';
  }
  state.room = 'engineRoom';
  return 'You climb down the hole. It goes on for a long time, and lets you out on a ledge.';
}

// --- the spell engine ---

type Settings = Pick<ChasmFacts, Dial>;

function settings({ school, level, damage }: Settings): string {
  return [
    school === 'any' ? 'any school' : school,
    level === 'any' ? 'any level' : level === '0' ? 'cantrips' : `level ${level}`,
    damage === 'any' ? 'any damage' : `${damage} damage`
  ].join(', ');
}

function isMade({ school, level, damage }: Settings, spell: SpellInfo): boolean {
  return (
    !spell.hidden &&
    (school === 'any' || spell.school === school) &&
    (level === 'any' || spell.level === Number(level)) &&
    (damage === 'any' || spell.damage.includes(damage))
  );
}

function disarm({ state }: CaveCtx): null {
  state.facts.chasm.armed = false;
  return null;
}

// "turn the school dial to evocation", or just "set evocation, 3 and fire"
function turnDials(ctx: CaveCtx): string | null {
  const { state } = ctx;
  // "the first dial" is the school one, not a level
  const words = ctx.words.replace(/\b(first|1st|second|2nd|third|3rd)(?= dial\b)/g, place => DIALS[/^(f|1)/.test(place) ? 0 : /^(s|2)/.test(place) ? 1 : 2]);
  if (/\blever\b/.test(words)) {
    return pullLever(ctx);
  }
  if (!state.lit) {
    return ctx.free(ctx.world.dark.thing);
  }
  const wanted = readSettings(words);
  if (Object.keys(wanted).length) {
    Object.assign(state.facts.chasm, wanted, { armed: false });
    return `Click. The dials are set to ${settings(state.facts.chasm)}.`;
  }
  if (/ to \S/.test(words)) {
    return ctx.free("The dial doesn't go to that.");
  }
  const dial = DIALS.find(name => words.includes(name));
  return dial || /\bdials?\b/.test(words) ? ctx.ask('Turn it to what?', `turn ${dial ? `${dial} dial` : 'dial'} to`) : null;
}

// a dial that's named takes the next value after it, and any other value finds its own dial. "any" with no dial named
// is for all the ones that aren't set to something else: "any school and level 3", "evocation and any damage", "any"
function readSettings(words: string): Partial<Settings> {
  const typed = words.split(/[^a-z0-9]+/).filter(Boolean);
  const wanted: Partial<Settings> = {};
  let named: Dial[] = [];
  let theRest = false;
  typed.forEach((word, at) => {
    const dial = DIALS.find(name => name === word);
    if (dial) {
      // in "evocation school", it's had its value already
      if (!(dial in wanted)) {
        named.push(dial);
      }
    } else if (/^(any|all|none)$/.test(word)) {
      const next = DIALS.find(name => name === typed[at + 1]);
      const dials = named.length ? named : next ? [next] : [];
      theRest ||= !dials.length;
      dials.forEach(name => (wanted[name] = 'any'));
      named = [];
    } else {
      const value = readValue(word, named.at(-1));
      if (value) {
        Object.assign(wanted, value);
        named = [];
      }
    }
  });
  return theRest ? { school: 'any', level: 'any', damage: 'any', ...wanted } : wanted;
}

const LEVEL_WORDS: Readonly<Record<string, string>> = {
  cantrip: '0', cantrips: '0', zero: '0',
  one: '1', first: '1', two: '2', second: '2', three: '3', third: '3',
  four: '4', fourth: '4', five: '5', fifth: '5', six: '6', sixth: '6',
  seven: '7', seventh: '7', eight: '8', eighth: '8', nine: '9', ninth: '9'
};

function readValue(word: string, hint?: Dial): Partial<Settings> | undefined {
  // "evo" is as good as "evocation", and "necro" follows the dial named before it
  const school = word.length > 2 && SCHOOLS.find(name => name.startsWith(word));
  const level = LEVEL_WORDS[word] ?? (/^\d(st|nd|rd|th)?$/.test(word) ? word[0] : undefined);
  const exactDamage = DAMAGE_TAGS.find(type => type === word);
  // 4+ chars for damage prefixes so "for" doesn't match "force"
  const damage = exactDamage ?? (word.length > 3 && DAMAGE_TAGS.find(type => type.startsWith(word)));
  if (hint === 'damage' && damage) {
    return { damage };
  }
  if (hint === 'school' && school) {
    return { school };
  }
  if (hint === 'level' && level) {
    return { level };
  }
  return exactDamage ? { damage: exactDamage } : school ? { school } : damage ? { damage } : level ? { level } : undefined;
}

// a spell cast at the engine sets the dials to itself. null leaves the spell to go off as usual
export function feedEngine({ state, direct, spell }: CaveCtx): string | null {
  if (!spell || !(direct === 'engine' || direct === 'dials' || direct === 'lever') || (direct === 'engine' && spell.tags.includes('detect'))) {
    return null;
  }
  Object.assign(state.facts.chasm, { school: spell.school || 'any', level: String(spell.level), damage: spell.damage[0] ?? 'any', armed: false } satisfies Partial<ChasmFacts>);
  return `The engine swallows the spell, and the dials spin to ${settings(state.facts.chasm)}.`;
}

// it only makes spells that nobody has. the Spells page works out what this one is, from the same settings
function pullLever(ctx: CaveCtx): string {
  const { chasm } = ctx.state.facts;
  const spells = [...ctx.spells.values()];
  // the list didn't load, so there's no telling what exists
  if (!spells.some(spell => spell.school)) {
    return 'The engine shudders, but nothing comes out. Maybe it needs a minute.';
  }
  const existing = spells.filter(spell => isMade(chasm, spell));
  if (existing.length) {
    const example =
      (chasm.school === 'evocation' && chasm.level === '3' && chasm.damage === 'fire' && existing.find(spell => spell.id === 'fireball')) ||
      ctx.pick(existing);
    return `The engine grinds, and prints out a card that says ALREADY EXISTS: ${example.name.toUpperCase()}.`;
  }
  // it's the end of the delve, so it says so first
  if (!chasm.armed) {
    chasm.armed = true;
    ctx.earn('engine');
    ctx.interrupt();
    return ctx.offer(ctx.free('The engine grinds, and prints out a card that says NO SUCH SPELL. PULL AGAIN TO CREATE AND EJECT.'), 'pull lever');
  }
  const filters = { schools: chasm.school, levels: chasm.level, damage: chasm.damage };
  return climbOut(
    ctx,
    'spells',
    'The engine shakes, and the glyph under your feet glows. You reappear in daylight, holding a scroll for a spell that doesn\'t exist.',
    Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== 'any'))
  );
}
