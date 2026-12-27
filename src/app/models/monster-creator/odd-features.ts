import type { Signature } from './signatures';
import { SELF, defineRecords } from './types';

// the one strange thing about a monster
export const ODD_FEATURES = defineRecords<Signature>()({
  acidBlood: {
    kind: 'trait', name: 'Acid Blood',
    about: 'burns anyone who hits it in melee',
    entries: ({ damage }) => [
      `A creature within 5 feet that hits the ${SELF} with a melee attack roll takes ${damage(0.15, 6)} Acid damage.`
    ]
  },
  camouflage: {
    kind: 'trait', name: 'Camouflage',
    about: 'looks like its surroundings while still',
    entries: ({ dc }) => [
      `While it stays still, the ${SELF} looks like part of its surroundings. A creature that hasn't seen it move can tell what it is with a {@dc ${dc}} Intelligence (Investigation) check. If combat starts while it is unnoticed, the ${SELF} has Advantage on its Initiative roll.`
    ]
  },
  extraHeads: {
    kind: 'trait', name: 'Extra Heads',
    about: 'three heads, better saves and an extra Reaction',
    entries: () => [
      `The ${SELF} has three heads. It has Advantage on saving throws against the {@condition Blinded}, {@condition Charmed}, {@condition Deafened}, {@condition Frightened}, {@condition Stunned}, and {@condition Unconscious} conditions, and it gets one extra Reaction each round that it can use only for an Opportunity Attack.`
    ]
  },
  frighteningGaze: {
    kind: 'bonus', name: 'Frightening Gaze',
    about: 'frightens one creature',
    entries: ({ dc }) => [
      `{@actSave Wisdom} {@dc ${dc}}, one creature within 30 feet that can see the ${SELF}. {@actSaveFail} The target has the {@condition Frightened} condition until the start of the ${SELF}'s next turn.`
    ]
  },
  petrifyingGaze: {
    kind: 'action', name: 'Petrifying Gaze {@recharge 5}',
    about: 'may turn a cone of creatures to stone',
    entries: ({ dc }) => [
      `{@actSave Constitution} {@dc ${dc}}, each creature in a 30-foot Cone that can see the ${SELF}'s eyes. {@actSaveFail} The target has the {@condition Restrained} condition and repeats the save at the end of its next turn, ending the effect on itself on a success. {@i Second Failure:} The target has the {@condition Petrified} condition for 24 hours instead of the {@condition Restrained} condition.`
    ]
  },
  regrowingLimbs: {
    kind: 'trait', name: 'Regeneration',
    about: 'heals each turn while Bloodied',
    hp: 0.92, // it regains the rest
    entries: ({ regained }) => [
      `If the ${SELF} has at least 1 Hit Point at the start of its turn, it regains ${regained} Hit Points. This doesn't work if it has taken Acid or Fire damage since its last turn.`
    ]
  },
  spineBurst: {
    kind: 'reaction', name: 'Thorns Burst',
    about: 'damages everyone nearby when hurt',
    entries: ({ dc, damage }) => [
      `{@actTrigger} A creature within 10 feet damages the ${SELF}. {@actResponse} {@actSave Dexterity} {@dc ${dc}}, each creature within 10 feet of the ${SELF}. {@actSaveFail} ${damage(0.25, 6)} Piercing damage. {@actSaveSuccess} Half damage.`
    ]
  },
  stickyBody: {
    kind: 'trait', name: 'Sticky',
    about: 'grapples anyone who touches it',
    entries: ({ dc }) => [
      `A Large or smaller creature that touches the ${SELF} or hits it with a melee attack roll while within 5 feet of it has the {@condition Grappled} condition (escape {@dc ${dc}}). Ability checks made to escape this grapple have Disadvantage.`
    ]
  },
  stunningScreech: {
    kind: 'action', name: 'Stunning Screech {@recharge}',
    about: 'damages and stuns nearby enemies',
    entries: ({ dc, damage }) => [
      `{@actSave Constitution} {@dc ${dc}}, each enemy within 30 feet that can hear the ${SELF}. {@actSaveFail} ${damage(0.5, 6)} Thunder damage, and the target has the {@condition Stunned} condition until the start of the ${SELF}'s next turn. {@actSaveSuccess} Half damage only.`
    ]
  },
  swallow: {
    kind: 'action', name: 'Swallow {@recharge 5}',
    about: 'swallows one smaller creature',
    entries: ({ dc, damage, escapeDamage }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature within 5 feet that is smaller than the ${SELF}. {@actSaveFail} The ${SELF} swallows the target. While swallowed, the target has the {@condition Blinded} and {@condition Restrained} conditions, has Total Cover against anything outside, and takes ${damage(0.4, 6)} Acid damage at the start of each of the ${SELF}'s turns.`,
      `The ${SELF} can hold one creature at a time. If it dies or takes ${escapeDamage} damage or more in one turn from the swallowed creature, that creature escapes and has the {@condition Prone} condition in a space within 5 feet.`
    ]
  }
});

export type OddFeatureId = keyof typeof ODD_FEATURES;
export const ODD_FEATURE_IDS = Object.keys(ODD_FEATURES) as OddFeatureId[];
