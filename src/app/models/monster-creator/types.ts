import { Entry } from 'src/app/models/entry';
import type { LegendaryId } from './legendary';
import type { OddFeatureId } from './odd-features';
import type { SignatureId } from './signatures';
import type { TraitId } from './traits';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];
export type Scores = Record<Ability, number>;

export const ABILITY_KINDS = ['trait', 'action', 'bonus', 'reaction', 'legendary'] as const;
export type AbilityKind = (typeof ABILITY_KINDS)[number];

export const ABILITY_KIND_LABELS: Readonly<Record<AbilityKind, string>> = {
  trait: 'Trait',
  action: 'Action',
  bonus: 'Bonus Action',
  reaction: 'Reaction',
  legendary: 'Legendary Action'
};

export type RoleId = 'bastion' | 'striker' | 'skirmisher' | 'specialist' | 'caster' | 'leader';
export type RankId = 'minion' | 'normal' | 'elite' | 'boss';
export type SpellListId = 'none' | 'arcane' | 'divine' | 'primal';

export interface MonsterChoices {
  name: string;
  named?: boolean; // goes by its name alone: 'Strahd' instead of 'the strahd'
  role: RoleId;
  style: string; // one of the role's styles
  stylePicked?: boolean; // a kind only brings its usual style until one is picked
  cr: string;
  rank?: RankId; // normal when missing
  size: string; // one sizeMap code
  type: string;
  kind?: string; // goblin, zombie...
  shape?: string; // wolf, spider...
  alignment: string; // alignmentMap codes run together, e.g. 'LE'
  mainAbility: Ability; // used for attacks and save DCs, and for spells when it's a mental one
  natural: boolean; // claws and teeth instead of weapons
  spellList: SpellListId;
  spellTheme?: string; // fire, death...
}

// values typed over the generated ones; they stay put when the CR, role or style changes
export interface MonsterEdits {
  hp?: number;
  ac?: number;
  initiative?: number;
  speed?: string; // '30, fly 60'
  scores?: Partial<Scores>;
  saves?: Ability[];
  skills?: string[];
  senses?: string[];
  languages?: string[];
  resist?: string[];
  immune?: string[];
  vulnerable?: string[];
  conditionImmune?: string[];
}

// How a copied monster differs from the usual one with its choices, so that it keeps its character at any CR
export interface MonsterOrigin extends Required<Pick<MonsterEdits, 'speed' | 'senses' | 'languages' | 'resist' | 'immune' | 'vulnerable' | 'conditionImmune'>> {
  hp: number; // multiplier
  ac: number; // added
  scores: Scores; // added
  initiative: number; // added, in proficiency bonuses
  saves: Partial<Record<Ability, number>>; // in proficiency bonuses, so usually 1
  skills: Record<string, number>; // the same, with 2 for Expertise
  casting?: Ability;
  spellDc: number; // added
}

// what an ability's numbers were written for
export interface NumberBasis {
  cr: string;
  mod: number; // main ability modifier
  damage?: number; // multiplier from the style and rank, 1 when missing
}

// The abilities a style, rank, creature type, kind or shape starts with, and any odd features. They're regenerated for each CR until their text is edited.
export type StarterSlot = 'multiattack' | 'melee' | 'ranged' | 'signature' | 'extra' | 'resistance' | 'legendary' | 'trait' | 'odd';

export interface DraftAbility {
  id: number;
  kind: AbilityKind;
  name: string;
  slot?: StarterSlot;
  signatureId?: SignatureId;
  legendaryId?: LegendaryId;
  traitId?: TraitId;
  oddFeatureId?: OddFeatureId;
  picked?: boolean; // a trait chosen from the list, which stays when the creature changes
  text?: { entries: Entry[]; basis: NumberBasis }; // missing while a starter ability is unedited
  borrowedFrom?: string;
}

export type NewAbility = Omit<DraftAbility, 'id'>;

export const SPELL_BUCKETS = ['At will', '3/day each', '2/day each', '1/day each'] as const;
export type SpellBucket = (typeof SPELL_BUCKETS)[number];

export interface AddedSpell {
  name: string;
  label: SpellBucket;
  note?: string; // '(level 5 version)'
}

// changes to the spells a style would usually have
export interface DraftSpells {
  seed?: number; // set by shuffling
  levels?: Record<number, { order?: string[]; removed: number }>; // set by swapping or removing single spells
  added?: AddedSpell[]; // specific spells added by hand
  onlyAdded?: boolean; // when cloned from a bestiary monster, show only its spells until shuffled or reset
}

export interface MonsterDraft {
  choices: MonsterChoices;
  edits: MonsterEdits;
  origin?: MonsterOrigin; // only for copies of a bestiary monster
  abilities: DraftAbility[];
  spells?: DraftSpells;
}

// stands in for the monster's name in ability text, so renaming it updates every ability
export const SELF = '{self}';

// keeps literal keys while widening every entry to T, so optional fields remain readable through indexed lookups
export const defineRecords =
  <T>() =>
  <Id extends string>(records: Record<Id, T>): Readonly<Record<Id, T>> =>
    records;
