import { Entry } from 'src/app/models/entry';
import { attackBonus, baselineFor } from './baseline';
import { averageDie, averageRoll, formatDice } from './dice';
import { mapEntryText } from './entry-text';
import { NumberBasis } from './types';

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
