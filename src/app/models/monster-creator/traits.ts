import type { Signature } from './signatures';
import { SELF, defineRecords } from './types';

// the abilities that come with a creature type, kind or shape
export const TRAITS = defineRecords<Signature>()({
  aggressive: {
    kind: 'bonus', name: 'Aggressive',
    about: 'moves toward an enemy as a Bonus Action',
    entries: () => [`The ${SELF} moves up to its Speed toward an enemy it can see.`]
  },
  amorphous: {
    kind: 'trait', name: 'Amorphous',
    about: 'squeezes through 1-inch gaps',
    entries: () => [`The ${SELF} can move through a space as narrow as 1 inch without expending extra movement to do so.`]
  },
  amphibious: {
    kind: 'trait', name: 'Amphibious',
    about: 'breathes air and water',
    entries: () => [`The ${SELF} can breathe air and water.`]
  },
  bloodFrenzy: {
    kind: 'trait', name: 'Blood Frenzy',
    about: 'Advantage against hurt creatures',
    entries: () => [`The ${SELF} has Advantage on attack rolls against any creature that doesn't have all its Hit Points.`]
  },
  duergarResilience: {
    kind: 'trait', name: 'Duergar Resilience',
    about: 'Advantage on saves against spells and poison',
    entries: () => [
      `The ${SELF} has Advantage on saving throws against spells and against the {@condition Charmed}, {@condition Paralyzed}, and {@condition Poisoned} conditions.`
    ]
  },
  feyAncestry: {
    kind: 'trait', name: 'Fey Ancestry',
    about: 'resists being charmed or put to sleep',
    entries: () => [
      `The ${SELF} has Advantage on saving throws it makes to avoid or end the {@condition Charmed} condition, and magic can't put the ${SELF} to sleep.`
    ]
  },
  flyby: {
    kind: 'trait', name: 'Flyby',
    about: 'no Opportunity Attacks while flying',
    entries: () => [`The ${SELF} doesn't provoke Opportunity Attacks when it flies out of an enemy's reach.`]
  },
  holdBreath: {
    kind: 'trait', name: 'Hold Breath',
    about: 'holds its breath for 15 minutes',
    entries: () => [`The ${SELF} can hold its breath for 15 minutes.`]
  },
  incorporealMovement: {
    kind: 'trait', name: 'Incorporeal Movement',
    about: 'moves through creatures and objects',
    entries: () => [
      `The ${SELF} can move through other creatures and objects as if they were Difficult Terrain. It takes 5 ({@dice 1d10}) Force damage if it ends its turn inside an object.`
    ]
  },
  magicResistance: {
    kind: 'trait', name: 'Magic Resistance',
    about: 'Advantage on saves against magic',
    entries: () => [`The ${SELF} has Advantage on saving throws against spells and other magical effects.`]
  },
  nimbleEscape: {
    kind: 'bonus', name: 'Nimble Escape',
    about: 'Disengages or Hides as a Bonus Action',
    entries: () => [`The ${SELF} takes the {@action Disengage} or {@action Hide} action.`]
  },
  packTactics: {
    kind: 'trait', name: 'Pack Tactics',
    about: 'Advantage when an ally is beside the target',
    entries: () => [
      `The ${SELF} has Advantage on an attack roll against a creature if at least one of the ${SELF}'s allies is within 5 feet of the creature and the ally doesn't have the {@condition Incapacitated} condition.`
    ]
  },
  pounce: {
    kind: 'trait', name: 'Pounce',
    about: 'knocks a target Prone after a run, then attacks again',
    entries: () => [
      `If the ${SELF} moves at least 20 feet straight toward a Large or smaller creature and then hits it with a melee attack on the same turn, the target has the {@condition Prone} condition, and the ${SELF} can make one more melee attack against it as a Bonus Action.`
    ]
  },
  rampage: {
    kind: 'trait', name: 'Rampage (1/Day)',
    about: 'moves and attacks after hurting a Bloodied creature',
    entries: () => [
      `Immediately after dealing damage to a creature that was already Bloodied, the ${SELF} can move up to half its Speed and make one melee attack.`
    ]
  },
  regeneration: {
    kind: 'trait', name: 'Regeneration',
    about: 'heals each turn unless hurt by acid or fire',
    hp: 0.85, // it regains the rest
    entries: ({ regained }) => [
      `The ${SELF} regains ${regained} Hit Points at the start of each of its turns. If it takes Acid or Fire damage, this trait doesn't work on its next turn. The ${SELF} dies only if it starts its turn with 0 Hit Points and doesn't regenerate.`
    ]
  },
  shapeShift: {
    kind: 'bonus', name: 'Shape-Shift',
    about: 'turns into a beast or a hybrid',
    entries: () => [
      `The ${SELF} shape-shifts into a beast, a hybrid of beast and Humanoid, or its Humanoid form. Its statistics, other than its size, are the same in each form, and anything it is wearing or carrying isn't transformed.`
    ]
  },
  spiderClimb: {
    kind: 'trait', name: 'Spider Climb',
    about: 'climbs walls and ceilings',
    entries: () => [`The ${SELF} can climb difficult surfaces, including along ceilings, without needing to make an ability check.`]
  },
  sunlightSensitivity: {
    kind: 'trait', name: 'Sunlight Sensitivity',
    about: 'worse at attacks and checks in sunlight',
    entries: () => [`While in sunlight, the ${SELF} has Disadvantage on ability checks and attack rolls.`]
  },
  surpriseAttack: {
    kind: 'trait', name: 'Surprise Attack',
    about: 'extra damage before the target acts',
    entries: ({ damage, damageType }) => [
      `If the ${SELF} hits a creature that hasn't taken a turn in this combat, the target takes an extra ${damage(0.3, 6)} ${damageType} damage. This works once per turn.`
    ]
  },
  tramplingCharge: {
    kind: 'trait', name: 'Trampling Charge',
    about: 'extra damage and Prone after a run',
    entries: ({ damage, damageType }) => [
      `If the ${SELF} moves at least 20 feet straight toward a creature and then hits it with a melee attack on the same turn, the target takes an extra ${damage(0.2, 6)} ${damageType} damage. If the target is Large or smaller, it also has the {@condition Prone} condition.`
    ]
  },
  tunneler: {
    kind: 'trait', name: 'Tunneler',
    about: 'burrows through solid rock',
    entries: () => [`The ${SELF} can burrow through solid rock at half its Burrow Speed and leaves a tunnel as wide as itself.`]
  },
  undeadFortitude: {
    kind: 'trait', name: 'Undead Fortitude',
    about: 'may stay at 1 HP instead of dropping',
    entries: () => [
      `If damage reduces the ${SELF} to 0 Hit Points, it makes a Constitution saving throw (DC 5 plus the damage taken) unless the damage is Radiant or from a Critical Hit. On a successful save, the ${SELF} drops to 1 Hit Point instead.`
    ]
  },
  waterBreathing: {
    kind: 'trait', name: 'Water Breathing',
    about: 'breathes only underwater',
    entries: () => [`The ${SELF} can breathe only underwater.`]
  },
  web: {
    kind: 'action', name: 'Web {@recharge 5}',
    about: 'restrains one creature',
    entries: ({ dc }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature the ${SELF} can see within 60 feet. {@actSaveFail} The target has the {@condition Restrained} condition until the web is destroyed (AC 10; 5 Hit Points; Vulnerability to Fire damage; Immunity to Poison and Psychic damage).`
    ]
  },
  webWalker: {
    kind: 'trait', name: 'Web Walker',
    about: 'moves freely through webs',
    entries: () => [`The ${SELF} ignores movement restrictions caused by webs and knows the location of any other creature touching the same web.`]
  }
});

export type TraitId = keyof typeof TRAITS;
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
