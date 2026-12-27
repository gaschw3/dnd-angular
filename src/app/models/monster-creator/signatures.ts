import { Entry } from 'src/app/models/entry';
import { AbilityKind, SELF, defineRecords } from './types';

// numbers a signature ability can use
interface SignatureContext {
  dc: number;
  hit: number;
  damageType: string; // of the monster's usual attack, melee if it has one
  rangedDamageType: string; // the same, but ranged if it has one
  casts: boolean;
  servant: { ac: number; hp: number };
  regained: number; // Hit Points a turn
  escapeDamage: number; // enough to be let out after being swallowed
  // '14 ({@damage 4d6})', as a share of the monster's damage per round
  damage(share: number, sides: number): string;
  // the same for Hit Points given back or added
  healing(share: number, sides: number): string;
}

export interface Signature {
  kind: AbilityKind;
  name: string;
  about: string; // a few words for the menus
  only?: 'weapons' | 'natural';
  needsSpells?: boolean;
  hp?: number; // multiplies the monster's HP while it has this ability
  entries(context: SignatureContext): Entry[];
}

export const SIGNATURES = defineRecords<Signature>()({
  // ---------- bastion ----------
  intercept: {
    kind: 'reaction', name: 'Intercept',
    about: 'takes half the damage for an ally beside it',
    entries: () => [
      `{@actTrigger} An ally the ${SELF} can see within 5 feet of it takes damage from an attack. {@actResponse} The ally takes half the damage, and the ${SELF} takes the rest.`
    ]
  },
  punishingGuard: {
    kind: 'reaction', name: 'Punishing Guard',
    about: 'strikes back when an ally beside it is hit',
    entries: () => [
      `{@actTrigger} A creature within 5 feet of the ${SELF} hits one of the ${SELF}'s allies with an attack roll. {@actResponse} The ${SELF} makes one melee attack against that creature.`
    ]
  },
  holdTheLine: {
    kind: 'trait', name: 'Hold the Line',
    about: 'its Opportunity Attacks stop movement',
    entries: () => [`A creature the ${SELF} hits with an Opportunity Attack has its Speed reduced to 0 until the end of the current turn.`]
  },
  challenge: {
    kind: 'bonus', name: 'Challenge',
    about: 'one enemy is worse at attacking anyone else',
    entries: ({ dc }) => [
      `{@actSave Wisdom} {@dc ${dc}}, one creature within 30 feet that can see the ${SELF}. {@actSaveFail} Until the start of the ${SELF}'s next turn, the target has Disadvantage on attack rolls against creatures other than the ${SELF}.`
    ]
  },
  rage: {
    kind: 'bonus', name: 'Rage (2/Day)',
    about: 'resists weapon damage',
    hp: 0.875, // the resistance makes up for it
    entries: ({ casts }) => [
      `The ${SELF} rages for 1 minute or until it has the {@condition Incapacitated} condition. While raging, it has Resistance to Bludgeoning, Piercing, and Slashing damage${casts ? ", and it can't cast spells or maintain {@status Concentration}" : ''}.`
    ]
  },
  reckless: {
    kind: 'trait', name: 'Reckless',
    about: 'trades Advantage for being easier to hit',
    entries: () => [
      `At the start of its turn, the ${SELF} can gain Advantage on melee attack rolls for that turn. If it does, attack rolls against it have Advantage until the start of its next turn.`
    ]
  },
  bloodiedFury: {
    kind: 'trait', name: 'Bloodied Fury',
    about: 'has Advantage while Bloodied',
    entries: () => [`The ${SELF} has Advantage on attack rolls while it is Bloodied.`]
  },
  crushingHold: {
    kind: 'bonus', name: 'Crushing Hold',
    about: 'hurts and restrains a grappled creature',
    entries: ({ dc, damage }) => [
      `{@actSave Strength} {@dc ${dc}}, one creature {@condition Grappled} by the ${SELF}. {@actSaveFail} ${damage(0.25, 6)} Bludgeoning damage, and the target has the {@condition Restrained} condition until the grapple ends.`
    ]
  },
  livingShield: {
    kind: 'reaction', name: 'Living Shield',
    about: 'a grappled creature takes half of a hit',
    entries: () => [
      `{@actTrigger} The ${SELF} is hit by an attack roll while it is grappling a creature. {@actResponse} The ${SELF} takes half the damage, and the {@condition Grappled} creature takes the rest.`
    ]
  },
  dragAlong: {
    kind: 'trait', name: 'Drag Along',
    about: 'moves at full Speed while grappling',
    entries: () => [`The ${SELF} doesn't spend extra movement to move a creature it is grappling.`]
  },

  // ---------- striker ----------
  windUp: {
    kind: 'action', name: 'Wind Up',
    about: 'spends its action to make the next hit much harder',
    entries: ({ damage, damageType }) => [
      `The ${SELF} prepares a heavy blow. Its next melee attack before the end of its next turn has Advantage and deals an extra ${damage(0.6, 10)} ${damageType} damage on a hit.`
    ]
  },
  allOutAttack: {
    kind: 'action', name: 'All-Out Attack {@recharge 5}',
    about: 'one huge hit that leaves it open',
    entries: ({ dc, damage, damageType }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature within 5 feet. {@actSaveFail} ${damage(1.5, 10)} ${damageType} damage. {@actSaveSuccess} Half damage. {@i Failure or Success:} Attack rolls against the ${SELF} have Advantage until the start of its next turn.`
    ]
  },
  followThrough: {
    kind: 'trait', name: 'Follow Through',
    about: 'moves and attacks again after dropping someone',
    entries: () => [
      `Once per turn, when the ${SELF} reduces a creature to 0 Hit Points with a melee attack, it can move up to half its Speed and make another melee attack.`
    ]
  },
  charge: {
    kind: 'bonus', name: 'Charge',
    about: 'moves toward an enemy as a Bonus Action',
    entries: () => [`The ${SELF} moves up to its Speed straight toward an enemy it can see.`]
  },
  steadyAim: {
    kind: 'bonus', name: 'Steady Aim',
    about: 'extra ranged damage if it stands still',
    entries: ({ damage, rangedDamageType }) => [
      `If the ${SELF} hasn't moved this turn, its next ranged attack this turn deals an extra ${damage(0.25, 6)} ${rangedDamageType} damage on a hit. Its Speed is 0 until the end of the turn.`
    ]
  },
  pinningShot: {
    kind: 'action', name: 'Pinning Shot {@recharge 5}',
    about: 'long-range shot that stops movement',
    entries: ({ dc, damage, rangedDamageType }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature the ${SELF} can see within 150 feet. {@actSaveFail} ${damage(1.1, 8)} ${rangedDamageType} damage, and the target's Speed is 0 until the end of its next turn. {@actSaveSuccess} Half damage only.`
    ]
  },
  hiddenShot: {
    kind: 'trait', name: 'Hidden Shot',
    about: 'missing a shot keeps it hidden',
    entries: () => [`If the ${SELF} makes a ranged attack while hidden and misses, the attack doesn't reveal its location.`]
  },
  findTheGap: {
    kind: 'trait', name: 'Find the Gap',
    about: 'ranged attacks ignore most cover',
    entries: () => [`The ${SELF}'s ranged attacks ignore Half Cover and Three-Quarters Cover.`]
  },
  openingStrike: {
    kind: 'trait', name: 'Opening Strike',
    about: 'extra damage from hiding or before the target acts',
    entries: ({ damage, damageType }) => [
      `Once per turn, when the ${SELF} hits a creature that couldn't see it or hasn't taken a turn in this combat, the target takes an extra ${damage(0.7, 6)} ${damageType} damage.`
    ]
  },
  firstBlood: {
    kind: 'trait', name: 'First Blood',
    about: "Advantage against anyone who hasn't acted yet",
    entries: () => [`The ${SELF} has Advantage on attack rolls against any creature that hasn't taken a turn in this combat.`]
  },
  riposte: {
    kind: 'reaction', name: 'Riposte',
    about: 'attacks when a melee attacker misses',
    entries: () => [
      `{@actTrigger} A creature within 5 feet misses the ${SELF} with an attack roll. {@actResponse} The ${SELF} makes one melee attack against that creature.`
    ]
  },
  parry: {
    kind: 'reaction', name: 'Parry',
    about: '+3 AC against one melee hit',
    entries: () => [
      `{@actTrigger} The ${SELF} is hit by a melee attack roll. {@actResponse} The ${SELF} adds 3 to its AC against that attack, possibly causing it to miss.`
    ]
  },
  singleOut: {
    kind: 'bonus', name: 'Single Out',
    about: 'Advantage against one isolated enemy',
    entries: () => [
      `The ${SELF} chooses one creature it can see within 30 feet. Until the start of its next turn, it has Advantage on attack rolls against that creature while none of its other enemies are within 5 feet of it.`
    ]
  },

  // ---------- skirmisher ----------
  slipAway: {
    kind: 'reaction', name: 'Slip Away',
    about: 'moves off when an enemy ends its turn nearby',
    entries: () => [
      `{@actTrigger} An enemy ends its turn within 5 feet of the ${SELF}. {@actResponse} The ${SELF} moves up to half its Speed without provoking Opportunity Attacks.`
    ]
  },
  quickEscape: {
    kind: 'bonus', name: 'Quick Escape',
    about: 'Disengages or Hides as a Bonus Action',
    entries: () => [`The ${SELF} takes the {@action Disengage} or {@action Hide} action.`]
  },
  hitAndRun: {
    kind: 'trait', name: 'Hit and Run',
    about: 'no Opportunity Attacks from anyone it attacks',
    entries: () => [
      `When the ${SELF} makes a melee attack against a creature, it doesn't provoke Opportunity Attacks from that creature for the rest of the turn.`
    ]
  },
  dirtyTrick: {
    kind: 'bonus', name: 'Dirty Trick',
    about: 'blinds one creature beside it',
    entries: ({ dc }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature within 5 feet. {@actSaveFail} The target has the {@condition Blinded} condition until the start of the ${SELF}'s next turn.`
    ]
  },
  decoy: {
    kind: 'bonus', name: 'Decoy (3/Day)',
    about: 'turns Invisible and leaves an illusion behind',
    entries: () => [
      `The ${SELF} has the {@condition Invisible} condition until the start of its next turn or until it makes an attack roll or casts a spell. An illusion of it stands in its space for the same time and vanishes if it's hit.`
    ]
  },
  swapPlaces: {
    kind: 'bonus', name: 'Swap Places (3/Day)',
    about: 'teleports to switch spots with an enemy',
    entries: ({ dc }) => [
      `{@actSave Charisma} {@dc ${dc}}, one creature the ${SELF} can see within 30 feet. {@actSaveFail} The ${SELF} and the target teleport, swapping places.`
    ]
  },
  misdirect: {
    kind: 'reaction', name: 'Misdirect',
    about: 'turns a missed attack on someone else',
    entries: () => [
      `{@actTrigger} A creature misses the ${SELF} with a melee attack roll. {@actResponse} The attacker makes the attack again against another creature of the ${SELF}'s choice within 5 feet of the ${SELF}.`
    ]
  },
  shootAndMove: {
    kind: 'trait', name: 'Shoot and Move',
    about: 'moves 10 feet after each shot',
    entries: () => [`Immediately after making a ranged attack, the ${SELF} can move up to 10 feet without provoking Opportunity Attacks.`]
  },
  movingTarget: {
    kind: 'trait', name: 'Moving Target',
    about: 'harder to shoot after moving',
    entries: () => [
      `If the ${SELF} moves at least 20 feet on its turn, ranged attack rolls against it have Disadvantage until the start of its next turn.`
    ]
  },
  scatterShot: {
    kind: 'action', name: 'Scatter Shot {@recharge 5}',
    about: 'ranged damage in a small area',
    entries: ({ dc, damage, rangedDamageType }) => [
      `{@actSave Dexterity} {@dc ${dc}}, each creature in a 10-foot-radius Sphere centered on a point within 80 feet. {@actSaveFail} ${damage(0.8, 6)} ${rangedDamageType} damage. {@actSaveSuccess} Half damage.`
    ]
  },

  // ---------- specialist ----------
  snare: {
    kind: 'action', name: 'Snare {@recharge 5}',
    about: 'damages and restrains a small area',
    entries: ({ dc, damage }) => [
      `{@actSave Strength} {@dc ${dc}}, each creature in a 10-foot-radius Sphere centered on a point within 60 feet. {@actSaveFail} ${damage(0.7, 6)} Piercing damage, and the target has the {@condition Restrained} condition until the end of its next turn. {@actSaveSuccess} Half damage only.`
    ]
  },
  roughGround: {
    kind: 'bonus', name: 'Rough Ground',
    about: 'makes a patch of Difficult Terrain',
    entries: () => [
      `A 10-foot square of ground within 30 feet becomes Difficult Terrain for the ${SELF}'s enemies until the start of its next turn.`
    ]
  },
  tripUp: {
    kind: 'reaction', name: 'Trip Up',
    about: 'knocks a moving enemy Prone',
    entries: ({ dc }) => [
      `{@actTrigger} An enemy the ${SELF} can see within 30 feet moves on the ground. {@actResponse} {@actSave Dexterity} {@dc ${dc}}, the triggering creature. {@actSaveFail} The target has the {@condition Prone} condition.`
    ]
  },
  creepingVenom: {
    kind: 'action', name: 'Creeping Venom {@recharge 5}',
    about: 'poisons one target, then may paralyze it',
    entries: ({ dc, damage }) => [
      `{@actSave Constitution} {@dc ${dc}}, one creature within 30 feet. {@actSaveFail} ${damage(0.8, 8)} Poison damage, and the target has the {@condition Poisoned} condition and repeats the save at the end of its next turn. {@i Second Failure:} The target has the {@condition Paralyzed} condition until the end of its next turn, and then both conditions end. {@actSaveSuccess} The effect ends.`
    ]
  },
  chokingCloud: {
    kind: 'action', name: 'Choking Cloud {@recharge 5}',
    about: 'poison damage in an area',
    entries: ({ dc, damage }) => [
      `{@actSave Constitution} {@dc ${dc}}, each creature in a 15-foot-radius Sphere centered on a point within 60 feet. {@actSaveFail} ${damage(0.7, 8)} Poison damage, and the target has the {@condition Poisoned} condition until the end of its next turn. {@actSaveSuccess} Half damage only.`
    ]
  },
  numbingPoison: {
    kind: 'bonus', name: 'Numbing Poison',
    about: 'halves Speed and stops Reactions after a hit',
    entries: ({ dc }) => [
      `{@actSave Constitution} {@dc ${dc}}, one creature the ${SELF} has hit with an attack roll this turn. {@actSaveFail} Until the start of the ${SELF}'s next turn, the target's Speed is halved, and it can't take Reactions.`
    ]
  },
  shockwave: {
    kind: 'action', name: 'Shockwave {@recharge 5}',
    about: 'pushes and knocks down a cone',
    entries: ({ dc, damage }) => [
      `{@actSave Strength} {@dc ${dc}}, each creature in a 30-foot Cone. {@actSaveFail} ${damage(0.7, 8)} Thunder damage, and the target is pushed up to 15 feet straight away from the ${SELF} and has the {@condition Prone} condition. {@actSaveSuccess} Half damage only.`
    ]
  },
  hurl: {
    kind: 'bonus', name: 'Hurl',
    about: 'throws one creature 20 feet',
    entries: ({ dc }) => [
      `{@actSave Strength} {@dc ${dc}}, one Large or smaller creature within 5 feet. {@actSaveFail} The target is pushed up to 20 feet straight away from the ${SELF} and has the {@condition Prone} condition.`
    ]
  },
  reelIn: {
    kind: 'bonus', name: 'Reel In',
    about: 'pulls one creature 20 feet closer',
    entries: ({ dc }) => [
      `{@actSave Strength} {@dc ${dc}}, one Large or smaller creature within 30 feet. {@actSaveFail} The target is pulled up to 20 feet straight toward the ${SELF}.`
    ]
  },
  firebomb: {
    kind: 'action', name: 'Firebomb {@recharge 5}', only: 'weapons',
    about: 'fire damage in an area',
    entries: ({ dc, damage }) => [
      `{@actSave Dexterity} {@dc ${dc}}, each creature in a 15-foot-radius Sphere centered on a point within 60 feet. {@actSaveFail} ${damage(1.1, 6)} Fire damage. {@actSaveSuccess} Half damage.`
    ]
  },
  fireBreath: {
    kind: 'action', name: 'Fire Breath {@recharge 5}', only: 'natural',
    about: 'fire damage in a cone',
    entries: ({ dc, damage }) => [
      `{@actSave Dexterity} {@dc ${dc}}, each creature in a 30-foot Cone. {@actSaveFail} ${damage(1.1, 6)} Fire damage. {@actSaveSuccess} Half damage.`
    ]
  },
  flash: {
    kind: 'action', name: 'Flash {@recharge 5}',
    about: 'damages and blinds a small area',
    entries: ({ dc, damage }) => [
      `{@actSave Constitution} {@dc ${dc}}, each creature in a 10-foot-radius Sphere centered on a point within 60 feet. {@actSaveFail} ${damage(0.7, 6)} Radiant damage, and the target has the {@condition Blinded} condition until the end of its next turn. {@actSaveSuccess} Half damage only.`
    ]
  },
  smokeCloud: {
    kind: 'bonus', name: 'Smoke Cloud (3/Day)',
    about: 'blocks sight in a small area',
    entries: () => [
      `A 10-foot-radius Sphere centered on a point within 60 feet fills with smoke and is Heavily Obscured until the start of the ${SELF}'s next turn.`
    ]
  },
  deathBurst: {
    kind: 'trait', name: 'Death Burst',
    about: 'explodes when it dies',
    entries: ({ dc, damage }) => [
      `The ${SELF} explodes when it dies. {@actSave Dexterity} {@dc ${dc}}, each creature within 10 feet. {@actSaveFail} ${damage(0.6, 6)} Fire damage. {@actSaveSuccess} Half damage.`
    ]
  },

  // ---------- caster ----------
  backlash: {
    kind: 'reaction', name: 'Backlash',
    about: 'damages and pushes a nearby attacker',
    entries: ({ dc, damage }) => [
      `{@actTrigger} A creature within 10 feet of the ${SELF} damages it. {@actResponse} {@actSave Constitution} {@dc ${dc}}, the triggering creature. {@actSaveFail} ${damage(0.35, 8)} Force damage, and the target is pushed up to 10 feet straight away from the ${SELF}.`
    ]
  },
  overcharge: {
    kind: 'trait', name: 'Overcharge', needsSpells: true,
    about: 'extra damage when a save against its spell fails',
    entries: ({ damage }) => [
      `Once per turn, when a creature fails a saving throw against one of the ${SELF}'s spells, it takes an extra ${damage(0.25, 8)} Force damage.`
    ]
  },
  shortStep: {
    kind: 'bonus', name: 'Short Step (3/Day)',
    about: 'teleports 30 feet',
    entries: () => [`The ${SELF} teleports up to 30 feet to an unoccupied space it can see.`]
  },
  ward: {
    kind: 'reaction', name: 'Ward (3/Day)',
    about: '+5 AC against one hit',
    entries: () => [
      `{@actTrigger} The ${SELF} is hit by an attack roll. {@actResponse} The ${SELF} adds 5 to its AC against that attack, possibly causing it to miss.`
    ]
  },
  sharedWard: {
    kind: 'reaction', name: 'Shared Ward (3/Day)',
    about: '+5 AC for itself or an ally against one hit',
    entries: () => [
      `{@actTrigger} The ${SELF} or an ally it can see within 60 feet is hit by an attack roll. {@actResponse} The target of the attack adds 5 to its AC against it, possibly causing it to miss.`
    ]
  },
  protectiveShell: {
    kind: 'bonus', name: 'Protective Shell (3/Day)',
    about: 'gives an ally Temporary Hit Points',
    entries: ({ healing }) => [`One ally the ${SELF} can see within 60 feet gains ${healing(0.5, 6)} Temporary Hit Points.`]
  },
  breakSpell: {
    kind: 'reaction', name: 'Break Spell (2/Day)',
    about: "stops an enemy's spell",
    entries: ({ dc }) => [
      `{@actTrigger} A creature the ${SELF} can see within 60 feet casts a spell. {@actResponse} {@actSave Constitution} {@dc ${dc}}, the triggering creature. {@actSaveFail} The spell has no effect, and the action used to cast it is wasted. If it was cast with a spell slot, the slot isn't expended.`
    ]
  },
  slowingHex: {
    kind: 'bonus', name: 'Slowing Hex',
    about: 'halves Speed and stops Reactions',
    entries: ({ dc }) => [
      `{@actSave Wisdom} {@dc ${dc}}, one creature the ${SELF} can see within 60 feet. {@actSaveFail} Until the start of the ${SELF}'s next turn, the target's Speed is halved, and it can't take Reactions.`
    ]
  },
  curse: {
    kind: 'bonus', name: 'Curse',
    about: "Disadvantage on one enemy's next attack or save",
    entries: ({ dc }) => [
      `{@actSave Charisma} {@dc ${dc}}, one creature the ${SELF} can see within 60 feet. {@actSaveFail} The target has Disadvantage on the next attack roll or saving throw it makes before the start of the ${SELF}'s next turn.`
    ]
  },
  callServant: {
    kind: 'bonus', name: 'Call Servant (2/Day)',
    about: 'summons a weak ally that fights for it',
    entries: ({ hit, damage, servant }) => [
      `A servant appears in an unoccupied space within 30 feet. It is a Medium creature with AC ${servant.ac}, ${servant.hp} Hit Points, a Speed of 30 feet, and the ${SELF}'s saving throw bonuses. It disappears after 1 minute, or when it or the ${SELF} drops to 0 Hit Points.`,
      `The servant acts right after the ${SELF} and can move and make one attack: {@atkr m} {@hit ${hit}}, reach 5 ft. {@h}${damage(0.4, 6)} Slashing damage.`
    ]
  },
  tradePlaces: {
    kind: 'bonus', name: 'Trade Places',
    about: 'teleports to switch spots with an ally',
    entries: () => [`The ${SELF} and one willing ally it can see within 60 feet teleport, swapping places.`]
  },
  sharedPain: {
    kind: 'reaction', name: 'Shared Pain',
    about: 'an ally takes half its damage',
    entries: () => [
      `{@actTrigger} The ${SELF} takes damage. {@actResponse} The ${SELF} takes half the damage, and one ally it can see within 30 feet takes the rest.`
    ]
  },

  // ---------- leader ----------
  rally: {
    kind: 'bonus', name: 'Rally (3/Day)',
    about: 'heals one ally',
    entries: ({ healing }) => [`One ally the ${SELF} can see within 60 feet regains ${healing(0.65, 8)} Hit Points.`]
  },
  stayUp: {
    kind: 'reaction', name: 'Stay Up (1/Day)',
    about: 'keeps an ally from dropping to 0 HP',
    entries: () => [
      `{@actTrigger} An ally the ${SELF} can see within 60 feet drops to 0 Hit Points. {@actResponse} The ally drops to 1 Hit Point instead.`
    ]
  },
  steadyPresence: {
    kind: 'trait', name: 'Steady Presence',
    about: 'Advantage on saves for itself and nearby allies',
    entries: () => [
      `The ${SELF} and its allies within 10 feet of it have Advantage on saving throws while the ${SELF} doesn't have the {@condition Incapacitated} condition.`
    ]
  },
  pressTheAttack: {
    kind: 'bonus', name: 'Press the Attack',
    about: 'an ally makes an extra attack',
    entries: () => [`One ally within 60 feet that can see or hear the ${SELF} can take a Reaction to make one attack.`]
  },
  moveOut: {
    kind: 'bonus', name: 'Move Out',
    about: 'two allies move safely',
    entries: () => [
      `Up to two allies within 60 feet that can see or hear the ${SELF} can move up to half their Speed without provoking Opportunity Attacks.`
    ]
  },
  pickATarget: {
    kind: 'bonus', name: 'Pick a Target',
    about: 'Advantage on the next ally attack against one enemy',
    entries: () => [
      `The ${SELF} chooses one enemy it can see within 60 feet. The next attack roll against that enemy by one of the ${SELF}'s allies before the start of its next turn has Advantage.`
    ]
  },
  warCry: {
    kind: 'bonus', name: 'War Cry (2/Day)',
    about: 'gives nearby allies Temporary Hit Points',
    entries: ({ healing }) => [`Each ally within 30 feet that can hear the ${SELF} gains ${healing(0.3, 6)} Temporary Hit Points.`]
  },
  leadTheCharge: {
    kind: 'trait', name: 'Lead the Charge',
    about: 'its melee hits give the next ally Advantage',
    entries: () => [
      `When the ${SELF} hits a creature with a melee attack, the next attack roll against that creature by one of the ${SELF}'s allies before the start of the ${SELF}'s next turn has Advantage.`
    ]
  },
  dreadfulShout: {
    kind: 'action', name: 'Dreadful Shout {@recharge 5}',
    about: 'damages and frightens a cone',
    entries: ({ dc, damage }) => [
      `{@actSave Wisdom} {@dc ${dc}}, each enemy in a 30-foot Cone. {@actSaveFail} ${damage(0.7, 6)} Psychic damage, and the target has the {@condition Frightened} condition until the end of its next turn. {@actSaveSuccess} Half damage only.`
    ]
  }
});

export type SignatureId = keyof typeof SIGNATURES;
export const SIGNATURE_IDS = Object.keys(SIGNATURES) as SignatureId[];
