import { inject } from '@angular/core';

import { Monster } from 'src/app/models/monster';
import { matchesPhrase, titleCase } from 'src/app/shared/helpers/format.utils';
import { CR_NOT_APPLICABLE, MonsterHelperService } from 'src/app/shared/helpers/monster/monster-helper.service';
import { QueryFilters, createQueryFilters, flagParam, listParam, stepParam, textParam } from 'src/app/shared/list-page/query-filters';

export const CR_STEPS = [
  '0', '1/8', '1/4', '1/2',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30'
] as const;

export const CR_MAX_INDEX = CR_STEPS.length - 1;

function monsterFilterDefinitions() {
  return {
    crMin: stepParam(CR_STEPS, 0),
    crMax: stepParam(CR_STEPS, CR_MAX_INDEX),
    types: listParam(titleCase),
    leg: flagParam(),
    spell: flagParam(),
    name: textParam(),
    text: textParam()
  };
}

export type MonsterFilters = QueryFilters<ReturnType<typeof monsterFilterDefinitions>>;

export interface MonsterFilterSet {
  readonly filters: MonsterFilters;
  // reads the filter signals, so call it inside a computed
  apply(monsters: readonly Monster[]): Monster[];
}

// CR range, creature type, legendary/spellcaster and text filters, kept in the URL; call in an injection context
export function createMonsterFilters(): MonsterFilterSet {
  const monsterHelper = inject(MonsterHelperService);
  const filters = createQueryFilters(monsterFilterDefinitions(), {
    normalize: values => ({ ...values, crMax: Math.max(values.crMax, values.crMin) })
  });

  return {
    filters,
    apply(monsters) {
      const values = filters.values;
      const minIndex = values.crMin();
      const maxIndex = values.crMax();
      const crFiltered = minIndex > 0 || maxIndex < CR_MAX_INDEX;
      const minCr = monsterHelper.getSortCr(CR_STEPS[minIndex]);
      const maxCr = monsterHelper.getSortCr(CR_STEPS[maxIndex]);
      const types = values.types().map(typeName => typeName.toLowerCase());
      const onlyLegendary = values.leg();
      const onlySpellcasters = values.spell();
      const nameTerm = values.name().trim().toLowerCase();
      const fullText = values.text();

      return monsters.filter(monster => {
        if (crFiltered) {
          const cr = monsterHelper.getSortCr(monster.cr || 'N/A');
          if (cr < 0 || cr >= CR_NOT_APPLICABLE || cr < minCr || cr > maxCr) {
            return false;
          }
        }
        return (
          (types.length === 0 || types.includes(monster.baseType)) &&
          (!onlyLegendary || monster.isLegendary) &&
          (!onlySpellcasters || monster.isSpellcaster) &&
          (!nameTerm || monster.name.toLowerCase().includes(nameTerm)) &&
          matchesPhrase(monster.searchText, fullText)
        );
      });
    }
  };
}
