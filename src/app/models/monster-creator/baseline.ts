import { CR_STEPS } from 'src/app/shared/monster-filter-bar/monster-filters';
import { abilityModifier } from 'src/app/shared/helpers/format.utils';
import { getProficiencyBonus } from 'src/app/shared/helpers/monster/monster.utils';
import { NumberBasis } from './types';

export interface Baseline {
  hp: number;
  ac: number;
  damage: number; // per round, if every attack hits
  attacks: number;
  mainScore: number;
  con: number;
}

// Medians of the 2,048 Conflux Creatures monsters, smoothed so that nothing drops as CR rises.
// Few monsters above CR 16 deal most of their damage with attacks, so damage there is an estimate.
//             [hp, ac, damage, attacks, main score, con]
const ROWS: Readonly<Record<string, readonly [number, number, number, number, number, number]>> = {
  '0': [3, 12, 3, 1, 14, 10],
  '1/8': [10, 12, 5, 1, 14, 12],
  '1/4': [15, 12, 7, 1, 14, 12],
  '1/2': [23, 13, 8, 1, 15, 12],
  '1': [38, 13, 11, 1, 16, 13],
  '2': [54, 14, 17, 1, 16, 14],
  '3': [75, 14, 21, 2, 16, 15],
  '4': [90, 14, 25, 2, 18, 16],
  '5': [105, 15, 30, 2, 18, 16],
  '6': [120, 15, 35, 2, 18, 16],
  '7': [136, 16, 40, 2, 19, 17],
  '8': [152, 16, 43, 2, 19, 18],
  '9': [168, 16, 46, 2, 20, 18],
  '10': [184, 17, 49, 2, 20, 19],
  '11': [198, 17, 52, 2, 20, 19],
  '12': [212, 17, 55, 2, 21, 19],
  '13': [224, 17, 58, 2, 21, 19],
  '14': [235, 17, 60, 2, 22, 20],
  '15': [246, 17, 63, 2, 22, 20],
  '16': [258, 18, 65, 2, 23, 21],
  '17': [275, 18, 68, 3, 23, 21],
  '18': [292, 18, 70, 3, 23, 22],
  '19': [310, 18, 72, 3, 23, 22],
  '20': [335, 19, 75, 3, 23, 22],
  '21': [365, 19, 79, 3, 24, 22],
  '22': [395, 19, 83, 3, 26, 23],
  '23': [445, 20, 87, 3, 26, 25],
  '24': [500, 20, 90, 3, 27, 25],
  '25': [535, 21, 93, 3, 29, 27],
  '26': [565, 21, 96, 3, 29, 27],
  '27': [610, 22, 99, 3, 29, 28],
  '28': [650, 22, 102, 3, 30, 29],
  '29': [665, 23, 105, 3, 30, 29],
  '30': [680, 23, 108, 3, 30, 30]
};

export function baselineFor(cr: string): Baseline {
  const row = ROWS[cr];
  if (!row) {
    throw new Error(`No baseline for CR "${cr}"`);
  }
  const [hp, ac, damage, attacks, mainScore, con] = row;
  return { hp, ac, damage, attacks, mainScore, con };
}

export const isBaselineCr = (cr: unknown): cr is string => (CR_STEPS as readonly unknown[]).includes(cr);

// the numbers a typical monster of this CR has
export function usualBasis(cr: string): NumberBasis {
  return { cr, mod: abilityModifier(baselineFor(cr).mainScore) };
}

export const attackBonus = (basis: NumberBasis): number => getProficiencyBonus(basis.cr) + basis.mod;
export const saveDc = (basis: NumberBasis): number => 8 + attackBonus(basis);
