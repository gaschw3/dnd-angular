import { AttackKind, RawSpell, SaveAbility, Spell, normalizeSpell, spellSchool } from 'src/app/models/spell';
import { Entry } from 'src/app/models/entry';

// the address of whatever the cave's spell engine made. its filters say which one it is
export const NO_SUCH_SPELL = 'spell-engine';

// what an empty list was filtered by. anything left out gets filled in
export interface Hole {
  school?: string; // lower case, like the filters
  level?: number;
  damage?: string;
}

interface Substance {
  stuff: string; // has to make sense after "Burst of"
  nouns: readonly [string, string, string]; // small -> mid -> grand, matched to spell tier
  save: SaveAbility;
  failed: string; // verb phrase fits both "On a failed save, the creature ..." and "On a hit, the target takes {dmg} and ..."
  lasting?: string; // the same for a high-level spell. left out, it's 'failed' for a minute
  condition?: string;
  material: string;
  rider: string; // environmental side effect on open-area bursts
}

const NEXT_TURN = 'until the start of your next turn';
// from this level, what a spell does to a creature lasts until it saves
const HIGH_LEVEL = 7;

const SUBSTANCES: Readonly<Record<string, Substance>> = {
  Acid: {
    stuff: 'acid', nouns: ['Etching', 'Corrosion', 'Dissolution'], save: 'DEX', material: 'a few drops of vinegar',
    failed: `takes a -2 penalty to {@variantrule Armor Class} ${NEXT_TURN}`,
    rider: 'Nonmagical metal objects in the area that aren\'t being worn or carried are corroded and pitted.'
  },
  Bludgeoning: {
    stuff: 'stone', nouns: ['Impact', 'Concussion', 'Rockfall'], save: 'DEX', material: 'a chip of granite',
    failed: 'has the {@condition Prone} condition', condition: 'prone',
    lasting: 'has the {@condition Prone} condition, and its {@variantrule Speed} is halved for 1 minute',
    rider: 'Unattended fragile objects in the area crack or shatter.'
  },
  Cold: {
    stuff: 'frost', nouns: ['Frost', 'Rime', 'Winter'], save: 'CON', material: 'a small quartz crystal',
    failed: `has its {@variantrule Speed} halved ${NEXT_TURN}`,
    rider: 'Nonmagical liquids in the area that aren\'t being worn or carried freeze solid.'
  },
  Fire: {
    stuff: 'flame', nouns: ['Cinders', 'Blaze', 'Conflagration'], save: 'DEX', material: 'a pinch of ash',
    failed: 'starts burning',
    lasting: 'starts burning, and the flames can\'t be put out for 1 minute',
    rider: 'Flammable objects in the area that aren\'t being worn or carried start burning.'
  },
  Force: {
    stuff: 'magical force', nouns: ['Pressure', 'Rupture', 'Collapse'], save: 'STR', material: 'a glass bead',
    failed: 'is pushed 5 feet in a direction you choose',
    lasting: 'is pushed 15 feet in a direction you choose, and it can\'t willingly move closer to you for 1 minute',
    rider: 'Unsecured objects in the area weighing 10 pounds or less are pushed 10 feet away from the point of origin.'
  },
  Lightning: {
    stuff: 'lightning', nouns: ['Discharge', 'Surge', 'Thunderbolt'], save: 'DEX', material: 'a bit of copper wire',
    failed: `can't take a {@variantrule Reaction} ${NEXT_TURN}`,
    rider: 'Unattended metal objects in the area briefly arc with stray sparks.'
  },
  Necrotic: {
    stuff: 'necrotic energy', nouns: ['Withering', 'Decay', 'Blight'], save: 'CON', material: 'a dead leaf',
    failed: `can't regain {@variantrule Hit Points} ${NEXT_TURN}`,
    rider: 'Nonmagical plants in the area that aren\'t creatures wither and die.'
  },
  Piercing: {
    stuff: 'thorns', nouns: ['Quills', 'Barbs', 'Thorns'], save: 'DEX', material: 'a dried bramble',
    failed: `has the {@condition Restrained} condition ${NEXT_TURN}`, condition: 'restrained',
    rider: 'The ground in the area is briefly littered with fading thorns.'
  },
  Poison: {
    stuff: 'poison', nouns: ['Venom', 'Toxin', 'Miasma'], save: 'CON', material: 'a mushroom cap',
    failed: `has the {@condition Poisoned} condition ${NEXT_TURN}`, condition: 'poisoned',
    rider: 'A foul haze clings to the area for a moment before dispersing.'
  },
  Psychic: {
    stuff: 'psychic energy', nouns: ['Dread', 'Anguish', 'Torment'], save: 'WIS', material: 'a knotted string',
    failed: `has {@variantrule Disadvantage} on attack rolls ${NEXT_TURN}`,
    rider: 'Creatures in the area hear a faint, discordant whisper that no one outside it can hear.'
  },
  Radiant: {
    stuff: 'radiance', nouns: ['Radiance', 'Brilliance', 'Dawn'], save: 'CON', material: 'a polished lens',
    failed: `has the {@condition Blinded} condition ${NEXT_TURN}`, condition: 'blinded',
    rider: 'The area briefly fills with {@variantrule Bright Light}, dispelling any {@variantrule Darkness} created by a spell of equal or lower level.'
  },
  Slashing: {
    stuff: 'spectral blades', nouns: ['Shards', 'Blades', 'Laceration'], save: 'DEX', material: 'a sliver of steel',
    failed: 'drops one object of your choice that it\'s holding',
    lasting: 'drops one object of your choice that it\'s holding, and it takes {@damage 2d6} Slashing damage at the start of each of its turns for 1 minute',
    rider: 'Tapestries, ropes, and other thin unattended objects in the area are cleanly scored.'
  },
  Thunder: {
    stuff: 'thunder', nouns: ['Echo', 'Thunderclap', 'Reverberation'], save: 'CON', material: 'a small bell',
    failed: `has the {@condition Deafened} condition ${NEXT_TURN}`, condition: 'deafened',
    rider: 'The burst emits a thunderous boom audible out to 300 feet.'
  }
};

// by spell level
const DAMAGE = {
  area: ['1d6', '2d6', '4d6', '6d6', '7d6', '8d6', '11d6', '14d6', '17d6', '24d6'],
  one: ['1d10', '2d10', '3d10', '5d10', '6d10', '8d10', '10d10', '13d10', '16d10', '22d10'],
  // hits over multiple turns
  again: ['1d4', '1d6', '2d6', '2d6', '3d6', '3d6', '4d6', '5d6', '7d6', '9d6']
} as const;
const RADIUS = [5, 10, 10, 20, 20, 30, 30, 40, 60, 100];
const CONE = [15, 15, 15, 30, 30, 30, 60, 60, 60, 90];
const LINE = [30, 30, 60, 60, 60, 100, 100, 100, 120, 120];
const CUBE = [10, 15, 15, 20, 20, 30, 30, 40, 40, 60];
const TARGETS = ['one creature', 'one creature', 'one creature', 'up to two creatures', 'up to three creatures', 'up to four creatures', 'up to five creatures', 'up to six creatures', 'up to eight creatures', 'up to ten creatures'];

const SAVES: Readonly<Record<SaveAbility, string>> = {
  STR: 'a Strength', DEX: 'a Dexterity', CON: 'a Constitution', INT: 'an Intelligence', WIS: 'a Wisdom', CHA: 'a Charisma'
};

interface Parts {
  stuff: string;
  level: number;
  radius: number;
  cone: number;
  line: number;
  cube: number;
  targets: string;
  resists: string; // what a ward does for whoever has it, after "For the duration, "
  rider: string;
  sphere: string; // "Each creature in a 20-foot-radius Sphere centered on that point"
  saves(who: string): string;
  hits(target?: string): string;
}

type RangeSpec = number | 'touch' | 'emanation' | 'cone' | 'line';
type ComponentSpec = 'v' | 'vs' | 'vsm' | 'costly';
type NamePattern = (noun: string) => string;

interface Idea {
  names: readonly [NamePattern, NamePattern];
  hurts: keyof typeof DAMAGE;
  save?: SaveAbility; // instead of the one that goes with the damage
  repeats?: true; // the target already saves every turn, so nothing has to last
  attack?: AttackKind; // melee or ranged spell attack instead of a saving throw
  time?: RawSpell['time'][number];
  range: RangeSpec;
  components?: ComponentSpec;
  duration?: RawSpell['duration'][number];
  text(parts: Parts): Entry[];
}

const minutes = (amount: number, concentration = true): Idea['duration'] => ({ type: 'timed', duration: { type: 'minute', amount }, concentration });
const ONE_ROUND: Idea['duration'] = { type: 'timed', duration: { type: 'round', amount: 1 } };
const BONUS_ACTION: Idea['time'] = { number: 1, unit: 'bonus' };

// three ways for each school to create a spell
const IDEAS: Readonly<Record<string, readonly [Idea, Idea, Idea]>> = {
  abjuration: [
    {
      names: [n => `Deferred ${n}`, n => `Ward of ${n}`],
      hurts: 'area', time: BONUS_ACTION, range: 60, duration: minutes(1),
      text: ({ stuff, resists, radius, saves }) => [
        `You place a ward on one willing creature within range. For the duration, ${resists}`,
        `When the spell ends, the ward breaks and releases a burst of ${stuff}. ${saves(`Each creature within ${radius} feet of the target, other than the target,`)}`
      ]
    },
    {
      names: [n => `Vengeful ${n}`, n => `Aegis of ${n}`],
      hurts: 'again', range: 30, duration: minutes(10),
      text: ({ stuff, resists, saves }) => [
        `You surround one willing creature within range with a protective aura of ${stuff}. For the duration, ${resists}`,
        `The first time on each turn that a creature within 5 feet of the target hits it with an attack roll, the aura lashes out. ${saves('The attacker')}`
      ]
    },
    {
      names: [n => `Sealed ${n}`, n => `Barrier of ${n}`],
      hurts: 'again', range: 90, components: 'costly', duration: minutes(10),
      text: ({ stuff, radius, saves }) => [
        `You create a barrier of ${stuff} along the edge of a ${radius}-foot-radius {@variantrule Sphere [Area of Effect]|Sphere} centered on a point you choose within range. The barrier lasts for the duration and doesn't block sight or movement.`,
        saves('A creature that passes through the barrier for the first time on a turn'),
        'When you cast the spell, you can choose any number of creatures you can see. They can pass through the barrier unharmed.'
      ]
    }
  ],
  conjuration: [
    {
      names: [n => `Torrential ${n}`, n => `Cascade of ${n}`],
      hurts: 'area', range: 120,
      text: ({ stuff, radius, rider, saves }) => [
        `You open a rift above a point you choose within range, and a torrent of ${stuff} pours down in a ${radius}-foot-radius, 40-foot-high {@variantrule Cylinder [Area of Effect]|Cylinder} centered on that point. ${saves('Each creature in the Cylinder')}`,
        `The ground in the area is {@variantrule Difficult Terrain} until the start of your next turn. ${rider}`
      ]
    },
    {
      names: [n => `Wandering ${n}`, n => `Mote of ${n}`],
      hurts: 'one', attack: 'Ranged', range: 90,
      text: ({ stuff, hits }) => [
        `You conjure a mote of ${stuff} and hurl it toward one creature you can see within range. ${hits()}`,
        'If the attack misses, the mote leaps toward another creature of your choice that you can see within 30 feet of the first target. Make a new ranged spell attack against that creature with the same effect. The mote can leap only once.'
      ]
    },
    {
      names: [n => `Yawning ${n}`, n => `Rift of ${n}`],
      hurts: 'again', range: 60, duration: minutes(1),
      text: ({ stuff, radius, saves }) => [
        `You open a rift in an unoccupied space you can see within range. It leads to a place filled with ${stuff}, and it stays open for the duration.`,
        `When the rift appears and at the start of each of your turns, it releases a burst of ${stuff}. ${saves(`Each creature within ${radius} feet of the rift`)}`,
        'As a {@variantrule Bonus Action} on your later turns, you can move the rift up to 30 feet to an unoccupied space you can see.'
      ]
    }
  ],
  divination: [
    {
      names: [n => `Foreseen ${n}`, n => `Portent of ${n}`],
      hurts: 'area', range: 120, duration: ONE_ROUND,
      text: ({ stuff, sphere, saves }) => [
        `You glimpse a moment of destruction that hasn't happened yet. Choose a point within range. The air there shimmers visibly until the start of your next turn, when a burst of ${stuff} erupts from that point. ${saves(sphere)}`,
        'When you cast the spell, you can warn up to three creatures of your choice within range. You and those creatures have {@variantrule Advantage} on the save.'
      ]
    },
    {
      names: [n => `Retroactive ${n}`, n => `Reversal of ${n}`],
      hurts: 'one', range: 60, components: 'v',
      time: { number: 1, unit: 'reaction', condition: 'which you take when a creature you can see within 60 feet hits a target with an attack roll' },
      text: ({ stuff, level, saves }) => [
        `You reach a few seconds into the past and alter it, so that a burst of ${stuff} struck the triggering creature just before its attack. ${saves('The triggering creature')}`,
        level
          ? 'If the triggering creature fails the save, the attack misses.'
          : 'If the triggering creature fails the save, subtract {@dice 1d4} from the attack roll, which can turn the hit into a miss.',
        'Because the damage was dealt in the past, it can\'t be reduced or prevented by a {@variantrule Reaction}.'
      ]
    },
    {
      names: [n => `Prescient ${n}`, n => `Omen of ${n}`],
      hurts: 'area', range: 'line', components: 'costly',
      text: ({ stuff, line, saves }) => [
        `You search the possible futures along a ${line}-foot-long, 5-foot-wide {@variantrule Line [Area of Effect]|Line} extending from you and bring about one in which it erupts with ${stuff}. ${saves('Each creature in the Line')}`,
        'When you cast the spell, roll a d20 and note the result. After a creature rolls for this save, you can replace its d20 roll with yours. You can do so only once.'
      ]
    }
  ],
  enchantment: [
    {
      names: [n => `Insidious ${n}`, n => `Whisper of ${n}`],
      hurts: 'again', save: 'WIS', repeats: true, range: 60, components: 'v', duration: minutes(1),
      text: ({ stuff, targets, saves }) => {
        const single = targets === 'one creature';
        return [
          `You overwhelm the senses of ${targets} you can see within range with the belief that a storm of ${stuff} is raging around ${single ? 'it' : 'them'}. ${saves(single ? 'The target' : 'Each target')}`,
          `${single ? 'If the target fails, it' : 'A target that fails'} repeats the save at the end of each of its turns, taking the damage again on a failed save. The spell ends ${single ? 'when it' : 'on a target that'} succeeds.`,
          `A creature within 5 feet of ${single ? 'the' : 'a'} target can take an action to bring it to its senses, which lets the target repeat the save immediately with {@variantrule Advantage}.`
        ];
      }
    },
    {
      names: [n => `Contagious ${n}`, n => `${n} Obsession`],
      hurts: 'area', save: 'WIS', range: 60, components: 'v',
      text: ({ stuff, saves }) => [
        `You plant the thought of ${stuff} in the mind of one creature you can see within range, and the thought becomes harmful. ${saves('The target')}`,
        'When a creature fails the save and takes the full damage, the thought spreads to the nearest creature within 30 feet of it that hasn\'t been affected by this casting, other than you. That creature makes the same save. The thought stops spreading when a creature succeeds or when there\'s no creature for it to spread to.'
      ]
    },
    {
      names: [n => `Forbidden ${n}`, n => `Edict of ${n}`],
      hurts: 'again', save: 'WIS', repeats: true, range: 60, components: 'v', duration: minutes(1),
      text: ({ stuff, saves }) => [
        `You pronounce a binding edict on one creature you can see within range and name one kind of act: moving, making an attack roll, or casting a spell. For the duration, the target's own mind punishes it with ${stuff} when it breaks the edict.`,
        saves('The first time on each of its turns that the target performs the forbidden act, it')
      ]
    }
  ],
  evocation: [
    {
      names: [n => `Radiating ${n}`, n => `Wave of ${n}`],
      hurts: 'area', range: 'emanation', components: 'vs',
      text: ({ stuff, radius, rider, saves }) => [
        `A wave of ${stuff} bursts from you. ${saves(`Each creature in a ${radius}-foot {@variantrule Emanation [Area of Effect]|Emanation} originating from you`)}`,
        `When you cast the spell, choose a direction. Creatures in a 10-foot-wide {@variantrule Line [Area of Effect]|Line} extending from you in that direction are unaffected. ${rider}`
      ]
    },
    {
      names: [n => `Drifting ${n}`, n => `Orb of ${n}`],
      hurts: 'area', range: 60, duration: minutes(1),
      text: ({ stuff, radius, saves }) => [
        `You create a hovering orb of ${stuff} in an unoccupied space you can see within range. At the end of each of your turns, the orb moves up to 20 feet in a direction you choose.`,
        `The orb bursts when it enters a creature's space or when the spell ends. ${saves(`Each creature within ${radius} feet of the orb`)}`
      ]
    },
    {
      names: [n => `Recurring ${n}`, n => `Volley of ${n}`],
      hurts: 'area', range: 'cone', components: 'vs', duration: ONE_ROUND,
      text: ({ stuff, cone, rider, saves }) => [
        `A sweeping blast of ${stuff} erupts from you in a ${cone}-foot {@variantrule Cone [Area of Effect]|Cone}. ${saves('Each creature in the Cone')}`,
        `Then roll {@dice 1d6}. On a 5 or 6, some of the energy remains, and a second burst with the same effect sweeps the same area at the start of your next turn. ${rider}`
      ]
    }
  ],
  illusion: [
    {
      names: [n => `Clinging ${n}`, n => `Shadow of ${n}`],
      hurts: 'again', repeats: true, time: BONUS_ACTION, range: 60, duration: minutes(1),
      text: ({ stuff, saves }) => [
        `You twist the shadow of one creature you can see within range into a lethal illusion of ${stuff}. The shadow clings to the target for the duration.`,
        `${saves('At the start of each of its turns, the target')} The target is unaffected while it's in {@variantrule Darkness}.`
      ]
    },
    {
      names: [n => `Deceptive ${n}`, n => `Figment of ${n}`],
      hurts: 'area', save: 'INT', range: 90, components: 'vs',
      text: ({ stuff, sphere, saves }) => [
        `You create the image of ${stuff} engulfing a point you choose within range. The image includes sound, smell and temperature. ${saves(sphere)}`,
        'Before it rolls, a creature that can see the image can take an {@variantrule Action} to examine it, making an Intelligence ({@skill Investigation}) check against your spell save DC. On a success, it sees through the illusion and is unaffected.'
      ]
    },
    {
      names: [n => `Glamoured ${n}`, n => `Glamour of ${n}`],
      hurts: 'again', range: 60, duration: minutes(10),
      text: ({ stuff, radius, saves }) => [
        `You fill a ${radius}-foot-radius {@variantrule Sphere [Area of Effect]|Sphere} centered on a point you choose within range with ${stuff}, and hide the danger behind an illusion of empty space. The area looks, sounds and smells ordinary for the duration.`,
        saves('A creature that enters the area for the first time on a turn or ends its turn there'),
        'Once a creature takes this damage, it can perceive the area for what it is.'
      ]
    }
  ],
  necromancy: [
    {
      names: [n => `Exhumed ${n}`, n => `Rite of ${n}`],
      hurts: 'area', range: 90,
      text: ({ stuff, radius, rider, saves }) => [
        `You awaken the memory of death at a point you choose within range, and a column of ${stuff} rises in a ${radius}-foot-radius, 20-foot-high {@variantrule Cylinder [Area of Effect]|Cylinder} centered on that point. ${saves('Each creature in the Cylinder')}`,
        `Constructs and Undead have {@variantrule Advantage} on the save. ${rider}`
      ]
    },
    {
      names: [n => `Ancestral ${n}`, n => `Touch of ${n}`],
      hurts: 'one', attack: 'Melee', range: 'touch',
      text: ({ stuff, hits }) => [
        `You call on the death of a distant ancestor and channel it through your hand as a burst of ${stuff} against a creature within your reach. ${hits()}`,
        'You have {@variantrule Advantage} on the attack roll if the target doesn\'t have all its {@variantrule Hit Points}. The spell has no effect on Constructs.'
      ]
    },
    {
      names: [n => `Siphoning ${n}`, n => `Harvest of ${n}`],
      hurts: 'area', range: 60, components: 'costly',
      text: ({ stuff, level, sphere, saves }) => [
        `A burst of ${stuff} erupts from a point you choose within range and tears at the life of everything near it. ${saves(sphere)}`,
        `You then channel the stolen life into one creature you can see within range. That creature ${level ? 'regains {@variantrule Hit Points}' : 'gains {@variantrule Temporary Hit Points}'} equal to half the damage dealt to one creature of your choice in the area.`
      ]
    }
  ],
  transmutation: [
    {
      names: [n => `Transmuted ${n}`, n => `Crucible of ${n}`],
      hurts: 'area', range: 90,
      text: ({ stuff, cube, rider, saves }) => [
        `For an instant, you transform the air inside a ${cube}-foot {@variantrule Cube [Area of Effect]|Cube} within range into ${stuff}. ${saves('Each creature in the Cube')}`,
        `A creature that is holding its breath or doesn't need to breathe has {@variantrule Advantage} on the save. ${rider}`
      ]
    },
    {
      names: [n => `Volatile ${n}`, n => `Turn to ${n}`],
      hurts: 'area', range: 60, duration: ONE_ROUND,
      text: ({ stuff, radius, saves }) => [
        `Choose one nonmagical object you can see within range that is Medium or smaller and isn't being worn or carried. You transform it into a mass of ${stuff}, and it bursts. ${saves(`Each creature within ${radius} feet of the object`)}`,
        'The object re-forms, undamaged, at the start of your next turn.'
      ]
    },
    {
      names: [n => `Seething ${n}`, n => `Alchemy of ${n}`],
      hurts: 'again', range: 60, duration: minutes(1),
      text: ({ stuff, radius, saves }) => [
        `You transmute the ground or floor in a ${radius}-foot-radius circle centered on a point you can see within range into churning ${stuff} for the duration. The area is {@variantrule Difficult Terrain}.`,
        saves('A creature that enters the area for the first time on a turn or ends its turn there')
      ]
    }
  ]
};

const SCHOOLS = Object.keys(IDEAS);
const SUBSTANCE_NAMES = Object.keys(SUBSTANCES);

// no spells share a name
export function inventSpell(hole: Hole): Spell {
  const { school, level, damage } = fillIn(hole);
  const { stuff, nouns, save: usualSave, failed, lasting, condition, material, rider } = SUBSTANCES[damage];
  // 3 tiers pick small/mid/grand nouns
  const tier = level < 3 ? 0 : level < 6 ? 1 : 2;
  const slot = (level * 5 + SUBSTANCE_NAMES.indexOf(damage)) % 6;
  const idea = IDEAS[school][slot % 3];
  const name = idea.names[Math.floor(slot / 3)](nouns[tier]);
  const save = idea.save ?? usualSave;
  const radius = RADIUS[level];
  const cone = CONE[level];
  const line = LINE[level];
  const cube = CUBE[level];
  const dice = DAMAGE[idea.hurts][level];

  const lasts = level >= HIGH_LEVEL && !idea.repeats;
  const effect = lasts ? lasting ?? failed.replace(NEXT_TURN, 'for 1 minute') : failed;

  const saves = (who: string) => {
    const result = `${who} makes ${SAVES[save]} saving throw, taking {@damage ${dice}} ${damage} damage on a failed save`;
    return level ? `${result} or half as much damage on a successful one. On a failed save, the creature ${effect}.${lasts ? ' It repeats the save at the end of each of its turns, ending the lasting effect on itself on a success.' : ''}` : `${result}.`;
  };

  const hits = (target = 'the target') => {
    const kind = idea.attack === 'Melee' ? 'melee' : 'ranged';
    const base = `Make a ${kind} spell attack against ${target}. On a hit, ${target} takes {@damage ${dice}} ${damage} damage`;
    return level ? `${base} and ${effect}.${lasts ? ` The target makes ${SAVES[save]} saving throw at the end of each of its turns, ending the lasting effect on itself on a success.` : ''}` : `${base}.`;
  };

  const spell = normalizeSpell({
    name,
    source: 'SpM',
    level,
    school: Object.keys(spellSchool).find(code => spellSchool[code].name.toLowerCase() === school) ?? '',
    time: [idea.time ?? { number: 1, unit: 'action' }],
    range: buildRange(idea.range, radius, cone, line),
    components: buildComponents(idea.components ?? 'vsm', material, level),
    duration: [idea.duration ?? { type: 'instant' }],
    entries: idea.text({
      stuff,
      level,
      radius,
      cone,
      line,
      cube,
      targets: TARGETS[level],
      resists: level
        ? `the target has {@variantrule Resistance} to ${damage} damage.`
        : `the target reduces any ${damage} damage it takes by {@dice 1d4}, no more than once per turn.`,
      rider,
      sphere: `Each creature in a ${radius}-foot-radius {@variantrule Sphere [Area of Effect]|Sphere} centered on that point`,
      saves,
      hits
    }),
    entriesHigherLevel: higherLevels(level, idea.hurts),
    damageInflict: [damage.toLowerCase()],
    ...(idea.attack ? { spellAttack: [idea.attack.charAt(0)] } : {}),
    ...(!idea.attack || lasts ? { savingThrow: [SAVES[save].split(' ')[1].toLowerCase()] } : {}),
    conditionInflict: level && condition ? [condition] : []
  });
  return { ...spell, id: NO_SUCH_SPELL };
}

function buildRange(spec: RangeSpec, radius: number, cone: number, line: number): RawSpell['range'] {
  if (typeof spec === 'number') {
    return { type: 'point', distance: { type: 'feet', amount: spec } };
  }
  if (spec === 'touch') {
    return { type: 'point', distance: { type: 'touch' } };
  }
  const amount = spec === 'cone' ? cone : spec === 'line' ? line : radius;
  return { type: spec, distance: { type: 'feet', amount } };
}

function buildComponents(spec: ComponentSpec, material: string, level: number): RawSpell['components'] {
  if (spec === 'v') {
    return { v: true };
  }
  if (spec === 'vs') {
    return { v: true, s: true };
  }
  if (spec === 'costly' && level >= 5) {
    return { v: true, s: true, m: { text: `a brass focus worth ${level * 50}+ GP`, cost: level * 5000 } };
  }
  return { v: true, s: true, m: material };
}

function fillIn({ school, level, damage }: Hole): Required<Hole> {
  const type = SUBSTANCE_NAMES.find(name => name.toLowerCase() === damage?.toLowerCase());
  const seed = SCHOOLS.indexOf(school ?? '') + 1 + (level ?? 0) * 3 + SUBSTANCE_NAMES.indexOf(type ?? '') + 1;
  return {
    school: school && school in IDEAS ? school : SCHOOLS[seed % SCHOOLS.length],
    level: level ?? seed % RADIUS.length,
    damage: type ?? SUBSTANCE_NAMES[seed % SUBSTANCE_NAMES.length]
  };
}

function higherLevels(level: number, hurts: Idea['hurts']): RawSpell['entriesHigherLevel'] {
  if (level === 9 || (level === 8 && hurts === 'again')) {
    return undefined;
  }
  if (!level) {
    const die = DAMAGE[hurts][0].slice(1);
    return [{
      type: 'entries',
      name: 'Cantrip Upgrade',
      entries: [`The damage increases by {@dice 1${die}} when you reach levels 5 ({@damage 2${die}}), 11 ({@damage 3${die}}), and 17 ({@damage 4${die}}).`]
    }];
  }
  const increase = { area: '{@damage 1d6} for each spell slot level', one: '{@damage 1d10} for each spell slot level', again: '{@damage 1d6} for every two spell slot levels' }[hurts];
  return [{ type: 'entries', name: 'Using a Higher-Level Spell Slot', entries: [`The damage increases by ${increase} above ${level}.`] }];
}
