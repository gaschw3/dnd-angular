import { Entry } from 'src/app/models/entry';
import { attackBonus, baselineFor } from './baseline';
import { averageDie, averageRoll, formatDice } from './dice';
import { NumberBasis, SELF } from './types';
import { mapEntryText } from './entry-text';

const SIMPLE_ROLL = /^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?$/;
// '10 ({@damage 2d6 + 3})', the damage tag alone, or healing such as '9 ({@dice 2d8})'
const AMOUNT = /(?:(\d+) \({@(damage|dice)|{@(damage)) ([^}|]+)}(\)?)/g;

function rescaleRoll(formula: string, ratio: number, modShift: number): { formula: string; average: number } | undefined {
  const match = SIMPLE_ROLL.exec(formula.trim());
  if (!match) {
    return undefined;
  }
  const count = Number(match[1]);
  const sides = Number(match[2]);
  const oldMod = match[4] ? Number(match[4]) * (match[3] === '-' ? -1 : 1) : 0;
  // only a roll that had an ability modifier keeps one
  const newMod = oldMod > 0 ? Math.max(1, oldMod + modShift) : oldMod;
  const target = (count * averageDie(sides) + oldMod) * ratio;
  const newCount = Math.max(1, Math.round((target - newMod) / averageDie(sides)));
  return { formula: formatDice(newCount, sides, newMod), average: averageRoll(newCount, sides, newMod) };
}

// attack bonuses, save DCs and damage written for one monster, changed to suit another
export function rescaleText(text: string, from: NumberBasis, to: NumberBasis): string {
  const damageOf = ({ cr, damage = 1 }: NumberBasis) => baselineFor(cr).damage * damage;
  const ratio = damageOf(to) / damageOf(from);
  if (from.cr === to.cr && from.mod === to.mod && ratio === 1) {
    return text;
  }
  const shift = attackBonus(to) - attackBonus(from);
  return text
    .replace(/{@hit \+?(-?\d+)}/g, (_tag, bonus) => `{@hit ${Number(bonus) + shift}}`)
    .replace(/{@dc (\d+)}/g, (_tag, dc) => `{@dc ${Math.max(8, Number(dc) + shift)}}`)
    .replace(AMOUNT, (whole, average: string | undefined, tag: string, bareTag: string, formula: string, close: string) => {
      const roll = rescaleRoll(formula, ratio, to.mod - from.mod);
      if (!roll) {
        return whole;
      }
      return `${average === undefined ? '' : `${roll.average} (`}{@${tag ?? bareTag} ${roll.formula}}${close}`;
    });
}

export const rescaleEntries = (entries: Entry[], from: NumberBasis, to: NumberBasis): Entry[] =>
  entries.map(entry => mapEntryText(entry, text => rescaleText(text, from, to)));

export const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const countThe = (text: string, noun: string): number =>
  text.match(new RegExp(`\\bthe ${escapeRegex(noun)}(?![\\w-])`, 'gi'))?.length ?? 0;

// what a stat block calls its monster: 'bandit captain', or just part of it
export function nounFor(name: string, text: string): string {
  const full = name.toLowerCase().replace(/\s*\(.*\)$/, '');
  const words = full.split(/\s+/);
  const shorter = words.flatMap((_word, i) => (i ? [words.slice(i).join(' '), words.slice(0, i).join(' '), words[i]] : []));
  return [full, ...shorter].reduce((best, noun) => (countThe(text, noun) > countThe(text, best) ? noun : best));
}

export function replaceNoun(text: string, noun: string): string {
  return text
    .replace(new RegExp(`\\b(the) ${escapeRegex(noun)}(?![\\w-])`, 'gi'), `$1 ${SELF}`)
    .replaceAll(`${SELF}' `, `${SELF}'s `); // "the octopus' turn"
}

// generic titles and adjectives that shouldn't be mistaken for a character's first name
const TITLE_WORDS = new Set([
  'a', 'an', 'the', 'adult', 'ancient', 'arch', 'baron', 'baroness', 'black', 'blue', 'brass', 'bronze', 'captain', 'chief', 'commander',
  'copper', 'count', 'countess', 'dark', 'deep', 'dire', 'dread', 'duchess', 'duke', 'elder', 'emperor', 'empress', 'giant', 'gold', 'grand', 'great', 'greater', 'green', 'high', 'iron', 'king',
  'knight', 'lady', 'lesser', 'little', 'lord', 'madam', 'master', 'mighty', 'old', 'prince', 'princess', 'queen', 'red', 'royal', 'shadow',
  'silver', 'sir', 'small', 'swamp', 'white', 'young'
]);

// a named monster goes by its name alone, without "the"; skip {@tags} so links like {@item Wand of Orcus} stay intact
export function replaceProperName(text: string, name: string): string {
  const pattern = new RegExp(`\\{@[^}]+\\}|(?<![\\w-])(${escapeRegex(name)})(?![\\w-])`, 'g');
  return text.replace(pattern, (match, found: string | undefined, offset: number) => {
    if (!found) {
      return match;
    }
    const startsSentence = offset === 0 || /[.:}]\s$/.test(text.slice(0, offset));
    return `${startsSentence ? 'The' : 'the'} ${SELF}`;
  });
}

// for multi-word proper names like "Ivana Boritsi" where the stat block says "Ivana"
export function firstNameOf(name: string): string | undefined {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) {
    return undefined;
  }
  const first = words[0];
  return /^[A-Z][a-zA-Z'-]{2,}$/.test(first) && !TITLE_WORDS.has(first.toLowerCase()) ? first : undefined;
}
