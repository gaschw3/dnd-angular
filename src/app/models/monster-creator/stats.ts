import { MonsterSpeed } from 'src/app/models/monster';
import { abilityModifier } from 'src/app/shared/helpers/format.utils';
import { getProficiencyBonus, getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { attackBonus, baselineFor, saveDc } from './baseline';
import { averageDie, formatDice } from './dice';
import { defaultsFor } from './kinds';
import { rankOf } from './ranks';
import { roleOf, styleOf } from './roles';
import { templateOf } from './templates';
import {
  ABILITIES,
  Ability,
  CREATURE_LIST_KEYS,
  CreatureListKey,
  MonsterChoices,
  MonsterDraft,
  MonsterEdits,
  MonsterOrigin,
  NumberBasis,
  Scores,
  SpellListId
} from './types';

export const HIT_DICE: Readonly<Record<string, number>> = { T: 4, S: 6, M: 8, L: 10, H: 12, G: 20 };

export const SKILL_ABILITIES: Readonly<Record<string, Ability>> = {
  acrobatics: 'dex', 'animal handling': 'wis', arcana: 'int', athletics: 'str', deception: 'cha', history: 'int',
  insight: 'wis', intimidation: 'cha', investigation: 'int', medicine: 'wis', nature: 'int', perception: 'wis',
  performance: 'cha', persuasion: 'cha', religion: 'int', 'sleight of hand': 'dex', stealth: 'dex', survival: 'wis'
};

export const ABILITY_NAMES: Readonly<Record<Ability, string>> = {
  str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma'
};

export const MENTAL: readonly Ability[] = ['int', 'wis', 'cha'];
const LORE_SKILLS: Partial<Record<SpellListId, string>> = { divine: 'religion', primal: 'nature' };

// what the stat block shows for everything that can be typed over
export interface MonsterStats extends Required<Omit<MonsterEdits, 'scores'>> {
  scores: Scores;
}

export interface CombatNumbers {
  basis: NumberBasis;
  hit: number;
  dc: number;
  damagePerRound: number;
  attacks: number;
}

export const castsSpells = ({ spellList, rank }: Pick<MonsterChoices, 'spellList' | 'rank'>): boolean =>
  spellList !== 'none' && rank !== 'minion';

// a list typed with commas, where a note in parentheses can have commas of its own
export const splitList = (text: string): string[] => text.split(/,(?![^(]*\))/).map(part => part.trim()).filter(Boolean);

// what a copied monster cast with, or the main ability if it's a mental one, or else Intelligence for arcane spells, Wisdom for primal ones and the higher of Wisdom and Charisma for divine ones
export function castingAbility({ mainAbility, spellList }: MonsterChoices, scores: Scores, casting?: Ability): Ability {
  if (casting) {
    return casting;
  }
  if (MENTAL.includes(mainAbility)) {
    return mainAbility;
  }
  if (spellList === 'arcane') {
    return 'int';
  }
  return spellList === 'divine' && scores.cha > scores.wis ? 'cha' : 'wis';
}

// casters know Arcana, or the skill that goes with their spells
function usualSkills(choices: MonsterChoices): string[] {
  const lore = LORE_SKILLS[choices.spellList] ?? 'arcana';
  return styleOf(choices).skills.map(skill => (skill === 'arcana' ? lore : skill)).sort();
}

const clampScore = (score: number): number => Math.max(1, Math.min(30, score));

export function usualScores(choices: MonsterChoices, castsWith?: Ability): Scores {
  const style = styleOf(choices);
  const baseline = baselineFor(choices.cr);
  const growth = Math.floor(getSortCr(choices.cr) / 5); // side scores creep up with CR too
  const scores = { con: Math.max(8, Math.min(30, baseline.con + style.con)) } as Scores;
  for (const ability of ABILITIES) {
    if (ability !== 'con') {
      scores[ability] = Math.min(style.otherScores[ability] + growth, baseline.mainScore);
    }
  }
  scores[choices.mainAbility] = baseline.mainScore;
  if (choices.spellList !== 'none') {
    const casting = castingAbility(choices, scores, castsWith);
    scores[casting] = Math.max(scores[casting], baseline.mainScore - 2);
  }
  return scores;
}

function generatedScores(choices: MonsterChoices, origin?: MonsterOrigin): Scores {
  const scores = usualScores(choices, origin?.casting);
  if (origin) {
    for (const ability of ABILITIES) {
      scores[ability] = clampScore(scores[ability] + origin.scores[ability]);
    }
  }
  return scores;
}

// before rounding
export const usualHp = (choices: MonsterChoices): number => baselineFor(choices.cr).hp * styleOf(choices).hp * rankOf(choices).hp;
export const usualAc = (choices: MonsterChoices): number => baselineFor(choices.cr).ac + styleOf(choices).ac;

// 2024 stat blocks add PB for quick or elite foes, and 2×PB for CR 5+ bosses
export function usualInitiative(choices: MonsterChoices, dex: number): number {
  const dexMod = abilityModifier(dex);
  const pb = getProficiencyBonus(choices.cr);
  if (choices.rank === 'boss') {
    return dexMod + (getSortCr(choices.cr) >= 5 ? pb * 2 : pb);
  }
  if (choices.rank === 'elite' || roleOf(choices).id === 'skirmisher' || choices.style === 'ambusher') {
    return dexMod + pb;
  }
  return dexMod;
}

const generatedInitiative = (choices: MonsterChoices, dex: number, origin?: MonsterOrigin): number =>
  usualInitiative(choices, dex) + Math.round((origin?.initiative ?? 0) * getProficiencyBonus(choices.cr));

const copyCreatureLists = (source: Partial<Record<CreatureListKey, readonly string[]>>): Record<CreatureListKey, string[]> =>
  Object.fromEntries(CREATURE_LIST_KEYS.map(key => [key, [...(source[key] ?? [])]])) as Record<CreatureListKey, string[]>;

// the stats before any edits, apart from scores and AC-like values that others build on
function generatedStats(choices: MonsterChoices, origin?: MonsterOrigin): MonsterStats {
  const scores = generatedScores(choices, origin);
  if (origin) {
    return {
      hp: Math.max(1, Math.round(usualHp(choices) * origin.hp)),
      ac: usualAc(choices) + origin.ac,
      initiative: generatedInitiative(choices, scores.dex, origin),
      speed: origin.speed,
      scores,
      saves: ABILITIES.filter(ability => origin.saves[ability] !== undefined),
      skills: Object.keys(origin.skills).sort(),
      ...copyCreatureLists(origin)
    };
  }
  const style = styleOf(choices);
  const defaults = defaultsFor(choices);
  const usesSaves = getSortCr(choices.cr) >= 1;
  return {
    hp: Math.max(1, Math.round(usualHp(choices))),
    ac: usualAc(choices),
    initiative: generatedInitiative(choices, scores.dex),
    speed: [defaults.walk ?? style.walk, defaults.otherSpeeds].filter(Boolean).join(', '),
    scores,
    saves: usesSaves ? [...style.saves] : [],
    skills: usualSkills(choices),
    ...copyCreatureLists(defaults)
  };
}

export function monsterStats({ choices, edits, origin, abilities }: MonsterDraft): MonsterStats {
  const { scores, ...others } = edits;
  const generated = generatedStats(choices, origin);
  const set = Object.fromEntries(Object.entries(others).filter(([, value]) => value !== undefined));
  const stats: MonsterStats = { ...generated, ...set, scores: { ...generated.scores, ...scores } };
  if (edits.initiative === undefined) {
    stats.initiative = generatedInitiative(choices, stats.scores.dex, origin);
  }
  if (edits.hp === undefined) {
    // move to the nearest total that whole hit dice give; rewritten abilities no longer carry their template's HP multiplier
    const forResistances = edits.resist || origin ? 1 : (defaultsFor(choices).hp ?? 1);
    const target = abilities.reduce((hp, ability) => hp * (ability.text ? 1 : (templateOf(ability)?.hp ?? 1)), stats.hp * forResistances);
    const { count, modifier } = hitDice(target, choices.size, stats.scores.con);
    stats.hp = Math.max(1, Math.floor(count * averageDie(HIT_DICE[choices.size])) + modifier);
  }
  return stats;
}

function hitDice(target: number, size: string, con: number): { count: number; modifier: number } {
  const conMod = abilityModifier(con);
  const perDie = Math.max(1, averageDie(HIT_DICE[size]) + conMod);
  const count = Math.max(1, Math.round(target / perDie));
  return { count, modifier: count * conMod };
}

export function hpFormula(hp: number, size: string, con: number): string {
  const { count } = hitDice(hp, size, con);
  // a typed total may fall between hit dice, so the modifier takes up the difference
  return formatDice(count, HIT_DICE[size], hp - Math.floor(count * averageDie(HIT_DICE[size])));
}

// hit bonus, save DC, damage per round and attack count worked out in one place
export function combatNumbers(draft: MonsterDraft, stats = monsterStats(draft)): CombatNumbers {
  const { choices } = draft;
  const style = styleOf(choices);
  const rank = rankOf(choices);
  const baseline = baselineFor(choices.cr);
  const basis: NumberBasis = {
    cr: choices.cr,
    mod: abilityModifier(stats.scores[choices.mainAbility]),
    damage: style.damage * rank.damage
  };
  const attacks = style.oneAttack || rank.oneAttack ? 1 : Math.max(baseline.attacks, rank.fewestAttacks ?? 1);
  return {
    basis,
    hit: attackBonus(basis),
    dc: saveDc(basis) + style.dc,
    damagePerRound: baseline.damage * style.damage * rank.damage,
    attacks
  };
}

export function castingBasis(draft: MonsterDraft, stats = monsterStats(draft)): NumberBasis {
  return { cr: draft.choices.cr, mod: abilityModifier(stats.scores[castingAbility(draft.choices, stats.scores, draft.origin?.casting)]) };
}

// '30, fly 60 (hover)' -> { walk: 30, fly: { number: 60, condition: '(hover)' } }
export function parseSpeed(text: string): MonsterSpeed {
  const speed: MonsterSpeed = {};
  for (const part of splitList(text)) {
    const match = /^\s*([a-z]+(?: or [a-z]+)*)?\s*(\d+)\s*(?:ft\.?|feet)?\s*(\(.+\))?\s*$/i.exec(part);
    if (match) {
      const [, kind = 'walk', number, condition] = match;
      speed[kind.toLowerCase()] = condition ? { number: Number(number), condition } : Number(number);
    }
  }
  return Object.keys(speed).length ? speed : { walk: 0 };
}
