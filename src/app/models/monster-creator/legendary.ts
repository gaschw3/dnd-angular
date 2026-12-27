import { Signature } from './signatures';
import { SELF, defineRecords } from './types';

export interface LegendaryAction extends Omit<Signature, 'kind'> {
  needs?: 'melee' | 'ranged' | 'spells';
}

export const LEGENDARY_ACTION_USES = 3;
export const LEGENDARY_ACTIONS_LISTED = 3;

const ONCE = ` The ${SELF} can't take this action again until the start of its next turn.`;

export const LEGENDARY_ACTIONS = defineRecords<LegendaryAction>()({
  strike: {
    name: 'Strike', needs: 'melee',
    about: 'moves and makes one melee attack',
    entries: () => [`The ${SELF} moves up to half its Speed and makes one melee attack.`]
  },
  quickShot: {
    name: 'Quick Shot', needs: 'ranged',
    about: 'makes one ranged attack',
    entries: () => [`The ${SELF} makes one ranged attack.`]
  },
  cantrip: {
    name: 'Cantrip', needs: 'spells',
    about: 'casts an at-will spell',
    entries: () => [`The ${SELF} casts one of its at-will spells.`]
  },

  // ---------- moving ----------
  rush: {
    name: 'Rush',
    about: 'moves toward an enemy',
    entries: () => [`The ${SELF} moves up to its Speed straight toward an enemy it can see.`]
  },
  dartAway: {
    name: 'Dart Away',
    about: 'moves without Opportunity Attacks',
    entries: () => [`The ${SELF} moves up to half its Speed without provoking Opportunity Attacks.`]
  },
  quickTeleport: {
    name: 'Quick Teleport',
    about: 'teleports 30 feet',
    entries: () => [`The ${SELF} teleports up to 30 feet to an unoccupied space it can see.${ONCE}`]
  },
  vanish: {
    name: 'Vanish',
    about: 'turns Invisible',
    entries: () => [
      `The ${SELF} has the {@condition Invisible} condition until the end of its next turn or until it makes an attack roll or casts a spell.${ONCE}`
    ]
  },
  haul: {
    name: 'Haul',
    about: 'moves with whoever it is grappling',
    entries: () => [`The ${SELF} moves up to half its Speed. Bringing along a creature it is grappling doesn't cost it extra movement.`]
  },

  // ---------- hindering enemies ----------
  shoveAside: {
    name: 'Shove Aside',
    about: 'pushes one creature and knocks it Prone',
    entries: ({ dc }) => [
      `{@actSave Strength} {@dc ${dc}}, one creature within 5 feet. {@actSaveFail} The target is pushed up to 10 feet straight away from the ${SELF} and has the {@condition Prone} condition.${ONCE}`
    ]
  },
  pullClose: {
    name: 'Pull Close',
    about: 'pulls one creature 20 feet closer',
    entries: ({ dc }) => [
      `{@actSave Strength} {@dc ${dc}}, one creature the ${SELF} can see within 30 feet. {@actSaveFail} The target is pulled up to 20 feet straight toward the ${SELF}.${ONCE}`
    ]
  },
  roar: {
    name: 'Roar',
    about: 'frightens nearby enemies',
    entries: ({ dc }) => [
      `{@actSave Wisdom} {@dc ${dc}}, each enemy within 30 feet that can hear the ${SELF}. {@actSaveFail} The target has the {@condition Frightened} condition until the end of its next turn.${ONCE}`
    ]
  },
  snatch: {
    name: 'Snatch',
    about: 'pulls in and grapples one creature',
    entries: ({ dc }) => [
      `{@actSave Strength} {@dc ${dc}}, one Large or smaller creature within 10 feet. {@actSaveFail} The target is pulled next to the ${SELF} and has the {@condition Grappled} condition (escape {@dc ${dc}}).${ONCE}`
    ]
  },
  squeeze: {
    name: 'Squeeze',
    about: 'damages a grappled creature',
    entries: ({ damage }) => [`One creature {@condition Grappled} by the ${SELF} takes ${damage(0.25, 6)} Bludgeoning damage.${ONCE}`]
  },
  backhand: {
    name: 'Backhand',
    about: 'damages one creature beside it',
    entries: ({ dc, damage }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature within 5 feet. {@actSaveFail} ${damage(0.3, 8)} Bludgeoning damage. {@actSaveSuccess} Half damage.${ONCE}`
    ]
  },
  feint: {
    name: 'Feint',
    about: 'Advantage on its next attack against one enemy',
    entries: ({ dc }) => [
      `{@actSave Wisdom} {@dc ${dc}}, one creature within 30 feet that can see the ${SELF}. {@actSaveFail} The ${SELF} has Advantage on its next attack roll against the target before the end of its next turn.${ONCE}`
    ]
  },
  tangle: {
    name: 'Tangle',
    about: 'stops one creature from moving',
    entries: ({ dc }) => [
      `{@actSave Dexterity} {@dc ${dc}}, one creature the ${SELF} can see within 60 feet. {@actSaveFail} The target's Speed is 0 until the end of its next turn.${ONCE}`
    ]
  },
  jinx: {
    name: 'Jinx',
    about: "Disadvantage on one enemy's next attack or save",
    entries: ({ dc }) => [
      `{@actSave Charisma} {@dc ${dc}}, one creature the ${SELF} can see within 60 feet. {@actSaveFail} The target has Disadvantage on the next attack roll or saving throw it makes before the end of its next turn.${ONCE}`
    ]
  },
  toxicMist: {
    name: 'Toxic Mist',
    about: 'poisons nearby enemies',
    entries: ({ dc }) => [
      `{@actSave Constitution} {@dc ${dc}}, each enemy within 10 feet. {@actSaveFail} The target has the {@condition Poisoned} condition until the end of its next turn.${ONCE}`
    ]
  },
  blast: {
    name: 'Blast',
    about: 'damage in a small area',
    entries: ({ dc, damage }) => [
      `{@actSave Constitution} {@dc ${dc}}, each creature in a 10-foot-radius Sphere centered on a point within 60 feet. {@actSaveFail} ${damage(0.25, 6)} Thunder damage. {@actSaveSuccess} Half damage.${ONCE}`
    ]
  },

  // ---------- helping itself and its allies ----------
  brace: {
    name: 'Brace',
    about: 'gains Temporary Hit Points',
    entries: ({ healing }) => [`The ${SELF} gains ${healing(0.25, 6)} Temporary Hit Points.${ONCE}`]
  },
  guardAlly: {
    name: 'Guard an Ally',
    about: 'moves and gives an ally +2 AC',
    entries: () => [
      `The ${SELF} moves up to half its Speed. One ally within 5 feet of it then gains a +2 bonus to AC until the start of the ${SELF}'s next turn.${ONCE}`
    ]
  },
  shieldAlly: {
    name: 'Shield an Ally',
    about: 'gives an ally Temporary Hit Points',
    entries: ({ healing }) => [`One ally the ${SELF} can see within 60 feet gains ${healing(0.25, 6)} Temporary Hit Points.${ONCE}`]
  },
  healAlly: {
    name: 'Heal an Ally',
    about: 'heals one ally',
    entries: ({ healing }) => [`One ally the ${SELF} can see within 60 feet regains ${healing(0.25, 8)} Hit Points.${ONCE}`]
  },
  giveOrder: {
    name: 'Give an Order',
    about: 'an ally moves and attacks',
    entries: () => [
      `One ally within 60 feet that can see or hear the ${SELF} can take a Reaction to move up to half its Speed and make one attack.${ONCE}`
    ]
  },
  regroup: {
    name: 'Regroup',
    about: 'allies move 10 feet safely',
    entries: () => [
      `Each ally within 60 feet that can see or hear the ${SELF} can move up to 10 feet without provoking Opportunity Attacks.${ONCE}`
    ]
  },
  callCloser: {
    name: 'Call Closer',
    about: 'teleports an ally to its side',
    entries: () => [`One willing ally the ${SELF} can see within 60 feet teleports to an unoccupied space within 5 feet of the ${SELF}.${ONCE}`]
  }
});

export type LegendaryId = keyof typeof LEGENDARY_ACTIONS;

// best picks first; the rest are there to be swapped in
export const STYLE_LEGENDARY: Readonly<Record<string, readonly LegendaryId[]>> = {
  guard: ['guardAlly', 'strike', 'shoveAside', 'brace', 'roar'],
  berserker: ['strike', 'roar', 'rush', 'shoveAside', 'brace'],
  grappler: ['snatch', 'squeeze', 'haul', 'strike', 'brace'],
  // without an extra attack, since each of its attacks is a whole turn's damage
  heavy: ['rush', 'backhand', 'roar', 'shoveAside', 'brace'],
  sniper: ['quickShot', 'dartAway', 'vanish', 'tangle', 'feint'],
  ambusher: ['vanish', 'strike', 'dartAway', 'feint', 'tangle'],
  duelist: ['strike', 'feint', 'dartAway', 'backhand', 'brace'],
  'hit-and-run': ['strike', 'dartAway', 'feint', 'vanish', 'tangle'],
  trickster: ['quickTeleport', 'strike', 'feint', 'vanish', 'jinx'],
  harrier: ['quickShot', 'dartAway', 'tangle', 'feint', 'vanish'],
  trapper: ['tangle', 'quickShot', 'dartAway', 'strike', 'pullClose'],
  poisoner: ['toxicMist', 'strike', 'dartAway', 'tangle', 'quickShot'],
  shover: ['shoveAside', 'strike', 'pullClose', 'backhand', 'roar'],
  bombardier: ['blast', 'dartAway', 'quickShot', 'strike', 'tangle'],
  blaster: ['quickShot', 'blast', 'quickTeleport', 'cantrip', 'jinx'],
  warder: ['shieldAlly', 'quickShot', 'quickTeleport', 'cantrip', 'brace'],
  controller: ['tangle', 'jinx', 'quickShot', 'quickTeleport', 'cantrip'],
  summoner: ['giveOrder', 'callCloser', 'quickShot', 'quickTeleport', 'cantrip'],
  healer: ['healAlly', 'strike', 'shieldAlly', 'cantrip', 'regroup'],
  commander: ['giveOrder', 'strike', 'regroup', 'roar', 'shieldAlly'],
  warchief: ['strike', 'giveOrder', 'roar', 'regroup', 'rush']
};
