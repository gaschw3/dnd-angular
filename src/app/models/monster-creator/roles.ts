import { LegendaryId } from './legendary';
import { SignatureId } from './signatures';
import { SpellUse } from './spell-lists';
import { Ability, MonsterChoices, RoleId, Scores, SpellListId, StyleId } from './types';

export interface RoleAttack {
  name: string;
  codes: 'm' | 'r' | 'm,r'; // {@atkr} codes
  range: string;
  die: number;
  damageType: string;
  share?: number; // of the usual damage per attack
  plus?: string; // half the damage is this type instead
  effect?: (dc: number) => string; // follows the damage
  isSpell?: boolean; // uses the spellcasting ability
}

export interface RoleAttacks {
  melee?: RoleAttack;
  ranged?: RoleAttack;
}

export interface Style {
  id: StyleId;
  name: string;
  summary: string;
  hp: number; // multiplier
  ac: number; // added
  damage: number; // multiplier
  dc: number; // added
  con: number; // added
  walk: number;
  oneAttack?: boolean; // puts all its damage in one attack at any CR
  mainAbilities: readonly Ability[]; // the usual choices, default first
  otherScores: Readonly<Omit<Scores, 'con'>>; // at low CR; the main ability is replaced
  saves: readonly Ability[];
  skills: readonly string[];
  spellList: SpellListId; // default
  spells: SpellUse;
  fullCaster: boolean;
  spellAttack?: boolean; // its ranged attack is magic; otherwise only spells change it
  weapons: RoleAttacks;
  natural: RoleAttacks;
  signatures: readonly SignatureId[]; // default first
  legendary: readonly LegendaryId[]; // best picks first; the rest are there to be swapped in
  suits: RegExp; // ability text that fits the style, for the picker
}

export interface Role {
  id: RoleId;
  name: string;
  summary: string;
  styles: readonly Style[]; // default first
}

export const melee = (name: string, die: number, damageType: string, more: Partial<RoleAttack> = {}): RoleAttack => ({
  name, codes: 'm', range: 'reach 5 ft.', die, damageType, ...more
});
const ranged = (name: string, die: number, damageType: string, range: string, more: Partial<RoleAttack> = {}): RoleAttack => ({
  name, codes: 'r', range: `range ${range} ft.`, die, damageType, ...more
});

const JAVELIN: RoleAttack = { name: 'Javelin', codes: 'm,r', range: 'reach 5 ft. or range 30/120 ft.', die: 6, damageType: 'Piercing' };
export const SPELL_ATTACKS: Readonly<Record<SpellListId, RoleAttack>> = {
  none: { name: 'Arcane Burst', codes: 'm,r', range: 'reach 5 ft. or range 120 ft.', die: 8, damageType: 'Force', isSpell: true },
  arcane: { name: 'Arcane Burst', codes: 'm,r', range: 'reach 5 ft. or range 120 ft.', die: 8, damageType: 'Force', isSpell: true },
  divine: { name: 'Radiant Flame', codes: 'm,r', range: 'reach 5 ft. or range 60 ft.', die: 8, damageType: 'Radiant', isSpell: true },
  primal: { name: 'Thorn Volley', codes: 'm,r', range: 'reach 5 ft. or range 60 ft.', die: 8, damageType: 'Piercing', isSpell: true }
};

export const REACH_10 = { range: 'reach 10 ft.' };
export const GRAPPLES = {
  effect: (dc: number) => `If the target is a Large or smaller creature, it has the {@condition Grappled} condition (escape {@dc ${dc}}).`
};
export const KNOCKS_PRONE = {
  effect: () => 'If the target is a Large or smaller creature, it has the {@condition Prone} condition.'
};
const PUSHES = {
  effect: () => 'If the target is a Large or smaller creature, it is pushed up to 5 feet straight away.'
};

// ---------- what a role's styles share ----------

const BASTION = {
  dc: 0, walk: 30,
  mainAbilities: ['str', 'con'],
  otherScores: { str: 14, dex: 10, int: 8, wis: 12, cha: 10 },
  saves: ['str', 'con'],
  skills: ['athletics'],
  spellList: 'none', spells: 'close', fullCaster: false
} as const;

const STRIKER = {
  dc: 0, con: 0, walk: 30,
  otherScores: { str: 12, dex: 14, int: 8, wis: 12, cha: 10 },
  saves: ['str', 'dex'],
  spellList: 'none', fullCaster: false
} as const;

const SKIRMISHER = {
  dc: 0, con: 0,
  mainAbilities: ['dex', 'str'],
  otherScores: { str: 10, dex: 14, int: 10, wis: 12, cha: 12 },
  saves: ['dex', 'wis'],
  skills: ['acrobatics', 'stealth'],
  spellList: 'none', spells: 'mobile', fullCaster: false
} as const;

const SPECIALIST = {
  dc: 1, con: 0, walk: 30,
  otherScores: { str: 10, dex: 14, int: 12, wis: 14, cha: 10 },
  saves: ['con', 'wis'],
  skills: ['perception'],
  spellList: 'none', spells: 'control', fullCaster: false
} as const;

const CASTER = {
  dc: 0, con: -2, walk: 30,
  mainAbilities: ['int', 'wis', 'cha'],
  otherScores: { str: 8, dex: 14, int: 12, wis: 12, cha: 12 },
  saves: ['int', 'wis'],
  skills: ['arcana', 'perception'],
  spellList: 'arcane', fullCaster: true, spellAttack: true,
  weapons: {},
  natural: { melee: melee('Claw', 6, 'Slashing', { share: 0.75 }) }
} as const;

const LEADER = {
  dc: 0, con: 0, walk: 30,
  otherScores: { str: 12, dex: 12, int: 12, wis: 14, cha: 14 },
  saves: ['wis', 'cha'],
  spells: 'support', fullCaster: true
} as const;

export const ROLES: readonly Role[] = [
  {
    id: 'bastion',
    name: 'Bastion',
    summary: 'Hard to bring down or get past',
    styles: [
      {
        ...BASTION, id: 'guard', name: 'Guard',
        summary: 'High AC and protects allies beside it',
        hp: 1.25, ac: 2, damage: 0.8, con: 2,
        weapons: { melee: melee('Warhammer', 8, 'Bludgeoning') },
        natural: { melee: melee('Slam', 8, 'Bludgeoning') },
        signatures: ['intercept', 'punishingGuard', 'holdTheLine', 'challenge'],
        legendary: ['guardAlly', 'strike', 'shoveAside', 'brace', 'roar'],
        suits: /instead of (?:the|its) (?:ally|target)|allies? within|adds? \d+ to its ac|opportunity attack|speed (?:becomes|is reduced to|is) 0|temporary hit points|attack rolls against (?:creatures|targets) other than/
      },
      {
        ...BASTION, id: 'berserker', name: 'Berserker',
        summary: 'Easy to hit, with a lot of HP',
        hp: 1.6, ac: -1, damage: 1, con: 4, // HP before Rage lowers it
        weapons: { melee: melee('Greataxe', 12, 'Slashing') },
        natural: { melee: melee('Claw', 10, 'Slashing') },
        signatures: ['rage', 'reckless', 'bloodiedFury', 'allOutAttack'],
        legendary: ['strike', 'roar', 'rush', 'shoveAside', 'brace'],
        suits: /\brages?\b|reckless|bloodied|below half|half its hit points|resistance to (?:all|bludgeoning)|regains? .*hit points|advantage on (?:melee |the )?attack rolls?/
      },
      {
        ...BASTION, id: 'grappler', name: 'Grappler',
        summary: 'Grabs one enemy and keeps it there',
        hp: 1.35, ac: 0, damage: 0.8, con: 2,
        weapons: { melee: melee('Hooked Chain', 8, 'Piercing', { ...REACH_10, ...GRAPPLES }) },
        natural: { melee: melee('Grab', 8, 'Bludgeoning', GRAPPLES) },
        signatures: ['crushingHold', 'livingShield', 'dragAlong', 'holdTheLine'],
        legendary: ['snatch', 'squeeze', 'haul', 'strike', 'brace'],
        suits: /grappled|grappling|restrained|swallow|pulled/
      }
    ]
  },
  {
    id: 'striker',
    name: 'Striker',
    summary: 'Deals damage to one target',
    styles: [
      {
        ...STRIKER, id: 'heavy', name: 'Heavy Hitter',
        summary: 'Makes one devastating attack',
        hp: 0.95, ac: 0, damage: 1.3, oneAttack: true,
        mainAbilities: ['str', 'dex'],
        skills: ['athletics'], spells: 'close',
        weapons: { melee: melee('Maul', 6, 'Bludgeoning'), ranged: { ...JAVELIN, share: 0.5 } },
        natural: { melee: melee('Bite', 12, 'Piercing') },
        signatures: ['windUp', 'allOutAttack', 'followThrough', 'charge', 'bloodiedFury'],
        // without an extra attack, since each of its attacks is a whole turn's damage
        legendary: ['rush', 'backhand', 'roar', 'shoveAside', 'brace'],
        suits: /extra \d|additional \d|critical hit|moves? at least \d+ feet|straight toward|reduces? a creature to 0/
      },
      {
        ...STRIKER, id: 'sniper', name: 'Sniper',
        summary: 'Deadly from far away',
        hp: 0.75, ac: 0, damage: 1.25,
        mainAbilities: ['dex', 'str'],
        skills: ['perception', 'stealth'], spells: 'ranged',
        weapons: { melee: melee('Dagger', 4, 'Piercing', { share: 0.5 }), ranged: ranged('Longbow', 8, 'Piercing', '150/600') },
        natural: { melee: melee('Claw', 6, 'Slashing', { share: 0.5 }), ranged: ranged('Spine', 8, 'Piercing', '150/600') },
        signatures: ['steadyAim', 'pinningShot', 'hiddenShot', 'findTheGap'],
        legendary: ['quickShot', 'dartAway', 'vanish', 'tangle', 'feint'],
        suits: /ranged (?:weapon |spell )?attack|\brange \d+|\bcover\b|within (?:1[02]0|150|[23]00|600) feet/
      },
      {
        ...STRIKER, id: 'ambusher', name: 'Ambusher',
        summary: 'Hits harder from hiding',
        hp: 0.85, ac: 1, damage: 1.1,
        mainAbilities: ['dex', 'str'],
        skills: ['perception', 'stealth'], spells: 'mobile',
        weapons: { melee: melee('Shortsword', 6, 'Piercing'), ranged: ranged('Hand Crossbow', 6, 'Piercing', '30/120') },
        natural: { melee: melee('Bite', 6, 'Piercing') },
        signatures: ['openingStrike', 'firstBlood', 'quickEscape', 'charge'],
        legendary: ['vanish', 'strike', 'dartAway', 'feint', 'tangle'],
        suits: /surprise|first round|\bhide\b|\bhidden\b|invisible|hasn't taken a turn|stealth|sneak attack|if (?:it|the monster) had advantage/
      },
      {
        ...STRIKER, id: 'duelist', name: 'Duelist',
        summary: 'Parries and strikes back, and is hard to beat one on one',
        hp: 0.9, ac: 2, damage: 0.95,
        mainAbilities: ['dex', 'str'],
        skills: ['acrobatics', 'athletics'], spells: 'close',
        weapons: { melee: melee('Longsword', 8, 'Slashing') },
        natural: { melee: melee('Claw', 8, 'Slashing') },
        signatures: ['riposte', 'parry', 'singleOut', 'followThrough'],
        legendary: ['strike', 'feint', 'dartAway', 'backhand', 'brace'],
        suits: /parry|riposte|adds? \d+ to its ac|misses (?:it|the monster)|missed by|disarm|makes? (?:one|a) melee attack against/
      }
    ]
  },
  {
    id: 'skirmisher',
    name: 'Skirmisher',
    summary: 'Fast and tricky, and rarely stays where it can be hit',
    styles: [
      {
        ...SKIRMISHER, id: 'hit-and-run', name: 'Hit and Run',
        summary: 'Darts in, attacks and gets away',
        hp: 0.85, ac: 1, damage: 1, walk: 40,
        weapons: { melee: melee('Shortsword', 6, 'Piercing'), ranged: ranged('Shortbow', 6, 'Piercing', '80/320') },
        natural: { melee: melee('Claw', 6, 'Slashing') },
        signatures: ['slipAway', 'quickEscape', 'hitAndRun', 'dirtyTrick'],
        legendary: ['strike', 'dartAway', 'feint', 'vanish', 'tangle'],
        suits: /disengage|\bdash\b|without provoking|doesn't provoke|moves? up to (?:half )?its/
      },
      {
        ...SKIRMISHER, id: 'trickster', name: 'Trickster',
        summary: 'Fights with decoys, swapped places and dirty tricks',
        hp: 0.8, ac: 1, damage: 0.9, walk: 30,
        weapons: { melee: melee('Dagger', 4, 'Piercing', { codes: 'm,r', range: 'reach 5 ft. or range 20/60 ft.' }) },
        natural: { melee: melee('Claw', 6, 'Slashing') },
        signatures: ['decoy', 'swapPlaces', 'misdirect', 'dirtyTrick'],
        legendary: ['quickTeleport', 'strike', 'feint', 'vanish', 'jinx'],
        suits: /illusion|illusory|invisible|teleports?|swap|duplicate|disguise|\bshape(?:-shifts|changer)|charmed/
      },
      {
        ...SKIRMISHER, id: 'harrier', name: 'Harrier',
        summary: 'Shoots on the move and keeps its distance',
        hp: 0.8, ac: 1, damage: 0.95, walk: 40,
        weapons: { ranged: ranged('Shortbow', 6, 'Piercing', '80/320') },
        natural: { ranged: ranged('Spine', 6, 'Piercing', '80/320') },
        signatures: ['shootAndMove', 'movingTarget', 'scatterShot', 'slipAway'],
        legendary: ['quickShot', 'dartAway', 'tangle', 'feint', 'vanish'],
        suits: /\brange \d+|ranged (?:weapon )?attack|flyby|\bfly\b|flies|without provoking|doesn't provoke/
      }
    ]
  },
  {
    id: 'specialist',
    name: 'Specialist',
    summary: 'Controls the fight with conditions, movement or area damage',
    styles: [
      {
        ...SPECIALIST, id: 'trapper', name: 'Trapper',
        summary: 'Pins groups down with nets, traps and rough ground',
        hp: 1, ac: 0, damage: 0.8,
        mainAbilities: ['dex', 'wis', 'con'],
        weapons: { melee: melee('Barbed Whip', 6, 'Slashing', REACH_10), ranged: ranged('Hand Crossbow', 6, 'Piercing', '30/120') },
        natural: { melee: melee('Tentacle', 6, 'Bludgeoning', REACH_10), ranged: ranged('Spit', 6, 'Acid', '60') },
        signatures: ['snare', 'roughGround', 'tripUp'],
        legendary: ['tangle', 'quickShot', 'dartAway', 'strike', 'pullClose'],
        suits: /restrained|difficult terrain|\bwebs?\b|\bnets?\b|\btraps?\b|speed (?:becomes|is reduced to|is) (?:0|halved)/
      },
      {
        ...SPECIALIST, id: 'poisoner', name: 'Poisoner',
        summary: 'Wears one enemy down with conditions that get worse',
        hp: 1, ac: 0, damage: 0.85,
        mainAbilities: ['dex', 'wis', 'con'],
        weapons: { melee: melee('Poisoned Blade', 6, 'Piercing', { plus: 'Poison' }), ranged: ranged('Poisoned Dart', 4, 'Piercing', '20/60', { plus: 'Poison' }) },
        natural: { melee: melee('Stinger', 6, 'Piercing', { plus: 'Poison' }) },
        signatures: ['creepingVenom', 'chokingCloud', 'numbingPoison'],
        legendary: ['toxicMist', 'strike', 'dartAway', 'tangle', 'quickShot'],
        suits: /poison|disease|paralyzed|exhaustion|petrified|hit point maximum/
      },
      {
        ...SPECIALIST, id: 'shover', name: 'Shover',
        summary: 'Throws enemies around the battlefield',
        hp: 1.1, ac: 0, damage: 0.8,
        mainAbilities: ['str', 'con'],
        weapons: { melee: melee('Heavy Flail', 8, 'Bludgeoning', PUSHES) },
        natural: { melee: melee('Tail', 8, 'Bludgeoning', { ...REACH_10, ...PUSHES }) },
        signatures: ['shockwave', 'hurl', 'reelIn'],
        legendary: ['shoveAside', 'strike', 'pullClose', 'backhand', 'roar'],
        suits: /pushed|pulled|knocked prone|\bprone\b|\bhurls?\b|\bthrown?\b (?:up to )?\d+ feet/
      },
      {
        ...SPECIALIST, id: 'bombardier', name: 'Bombardier',
        summary: 'Hits whole groups with bombs or a breath weapon',
        hp: 0.9, ac: 0, damage: 0.85, spells: 'ranged',
        mainAbilities: ['dex', 'con', 'int'],
        weapons: { melee: melee('Dagger', 4, 'Piercing', { share: 0.75 }), ranged: ranged('Small Bomb', 6, 'Fire', '30/90') },
        natural: { melee: melee('Bite', 6, 'Piercing'), ranged: ranged('Fire Spit', 6, 'Fire', '60') },
        signatures: ['firebomb', 'fireBreath', 'flash', 'smokeCloud', 'deathBurst'],
        legendary: ['blast', 'dartAway', 'quickShot', 'strike', 'tangle'],
        suits: /each creature (?:in|within)|-foot-radius|-foot[- ](?:cone|line|cube)|foot (?:cone|line|cube)|\bexplodes?\b/
      }
    ]
  },
  {
    id: 'caster',
    name: 'Caster',
    summary: 'Fragile, with a full spell list and a strong ranged attack',
    styles: [
      {
        ...CASTER, id: 'blaster', name: 'Blaster',
        summary: 'Puts everything into damage',
        hp: 0.7, ac: -1, damage: 1.1, spells: 'ranged',
        signatures: ['backlash', 'overcharge', 'shortStep', 'ward'],
        legendary: ['quickShot', 'blast', 'quickTeleport', 'cantrip', 'jinx'],
        suits: /(?:force|fire|cold|lightning|thunder|necrotic|radiant|psychic|acid) damage/
      },
      {
        ...CASTER, id: 'warder', name: 'Warder',
        summary: 'Shields its allies and stops enemy spells',
        hp: 0.85, ac: 1, damage: 0.7, spells: 'support',
        signatures: ['sharedWard', 'protectiveShell', 'breakSpell', 'ward'],
        legendary: ['shieldAlly', 'quickShot', 'quickTeleport', 'cantrip', 'brace'],
        suits: /casts? a spell|against spells|spell (?:fails|has no effect|ends)|temporary hit points|allies? within|adds? \d+ to its ac|resistance to/
      },
      {
        ...CASTER, id: 'controller', name: 'Controller',
        summary: 'Splits up the party and slows it down',
        hp: 0.75, ac: -1, damage: 0.75, spells: 'control',
        signatures: ['shortStep', 'slowingHex', 'curse', 'backlash'],
        legendary: ['tangle', 'jinx', 'quickShot', 'quickTeleport', 'cantrip'],
        suits: /saving throw.*(?:blinded|charmed|frightened|paralyzed|petrified|restrained|stunned|incapacitated|speed)|\bcursed?\b|disadvantage on/
      },
      {
        ...CASTER, id: 'summoner', name: 'Summoner',
        summary: 'Weak alone, but brings help',
        hp: 0.8, ac: -1, damage: 0.6, spells: 'summon',
        signatures: ['callServant', 'tradePlaces', 'sharedPain', 'shortStep'],
        legendary: ['giveOrder', 'callCloser', 'quickShot', 'quickTeleport', 'cantrip'],
        suits: /\bsummons?\b|\bconjures?\b|\bservants?\b|\bminions?\b|raises?\b.*(?:dead|corpse|zombie|skeleton)|appears? in (?:an )?unoccupied/
      }
    ]
  },
  {
    id: 'leader',
    name: 'Leader',
    summary: 'Makes the rest of its group better',
    styles: [
      {
        ...LEADER, id: 'healer', name: 'Healer',
        summary: 'Keeps its allies standing',
        hp: 1, ac: 1, damage: 0.7, spellList: 'divine',
        mainAbilities: ['wis', 'cha'],
        skills: ['insight', 'medicine'],
        weapons: { melee: melee('Mace', 6, 'Bludgeoning'), ranged: JAVELIN },
        natural: { melee: melee('Bite', 6, 'Piercing') },
        signatures: ['rally', 'stayUp', 'steadyPresence'],
        legendary: ['healAlly', 'strike', 'shieldAlly', 'cantrip', 'regroup'],
        suits: /regains? .*hit points|temporary hit points|\bheals?\b|ends? (?:one|the|any) .*condition/
      },
      {
        ...LEADER, id: 'commander', name: 'Commander',
        summary: 'Gives its allies extra attacks and movement',
        hp: 1, ac: 1, damage: 0.75, spellList: 'none',
        mainAbilities: ['cha', 'wis', 'str'],
        skills: ['insight', 'persuasion'],
        weapons: { melee: melee('Longsword', 8, 'Slashing'), ranged: JAVELIN },
        natural: { melee: melee('Claw', 6, 'Slashing') },
        signatures: ['pressTheAttack', 'moveOut', 'pickATarget', 'steadyPresence'],
        legendary: ['giveOrder', 'strike', 'regroup', 'roar', 'shieldAlly'],
        suits: /\b(?:all(?:y|ies)|friendly creatures?)\b.*(?:\battacks?\b|\bmoves?\b|advantage|reaction)/
      },
      {
        ...LEADER, id: 'warchief', name: 'Warchief',
        summary: 'Leads from the front and gets the pack going',
        hp: 1.15, ac: 0, damage: 1, con: 2, spellList: 'none', spells: 'close', fullCaster: false,
        mainAbilities: ['str', 'cha'],
        saves: ['str', 'cha'],
        skills: ['athletics', 'intimidation'],
        weapons: { melee: melee('Greatsword', 6, 'Slashing'), ranged: JAVELIN },
        natural: { melee: melee('Bite', 10, 'Piercing') },
        signatures: ['warCry', 'leadTheCharge', 'dreadfulShout', 'pressTheAttack'],
        legendary: ['strike', 'giveOrder', 'roar', 'regroup', 'rush'],
        suits: /\ball(?:y|ies)\b|frightened|pack tactics|temporary hit points/
      }
    ]
  }
];

export const ALL_STYLES: readonly Style[] = ROLES.flatMap(role => role.styles);

const STYLE_BY_ID = new Map<StyleId, Style>(ALL_STYLES.map(style => [style.id, style]));
const ROLE_BY_STYLE = new Map<StyleId, Role>(ROLES.flatMap(role => role.styles.map(style => [style.id, role] as const)));

export const isStyleId = (id: unknown): id is StyleId => typeof id === 'string' && STYLE_BY_ID.has(id as StyleId);
export const roleById = (id: RoleId): Role => ROLES.find(role => role.id === id) ?? ROLES[0];
export const styleOf = ({ style }: Pick<MonsterChoices, 'style'>): Style => STYLE_BY_ID.get(style) ?? ROLES[0].styles[0];
export const roleOf = ({ style }: Pick<MonsterChoices, 'style'>): Role => ROLE_BY_STYLE.get(style) ?? ROLES[0];
