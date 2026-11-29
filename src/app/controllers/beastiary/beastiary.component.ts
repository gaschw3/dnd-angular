import { Component, computed, inject } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faFileLines, faSearch } from '@fortawesome/free-solid-svg-icons';

import { MonsterComponent } from './monster/monster.component';
import { Monster } from 'src/app/models/monster';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { CR_NOT_APPLICABLE, MonsterHelperService } from 'src/app/shared/helpers/monster/monster-helper.service';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { createQueryFilters, flagParam, listParam, stepParam, textParam } from 'src/app/shared/list-page/query-filters';
import { MultiSelectDropdownComponent } from 'src/app/shared/multi-select-dropdown/multi-select-dropdown.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const CR_STEPS = [
  '0', '1/8', '1/4', '1/2',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10',
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '20',
  '21', '22', '23', '24', '25', '26', '27', '28', '29', '30'
] as const;

const CR_MAX_INDEX = CR_STEPS.length - 1;

const titleCase = new TitleCasePipe();

@Component({
  imports: [FaIconComponent, ReferenceTableComponent, ReferenceTableCellDirective, MultiSelectDropdownComponent, MonsterComponent],
  selector: 'app-beastiary',
  templateUrl: './beastiary.component.html',
  styleUrls: ['./beastiary.component.scss']
})
export class BeastiaryComponent {
  readonly faSearch = faSearch;
  readonly faFileLines = faFileLines;

  private monsterHelper = inject(MonsterHelperService);

  readonly crSteps = CR_STEPS;
  readonly crMaxLimit = CR_MAX_INDEX;

  readonly monsters = createListDetail({
    data: inject(DndDataService).getMonsters(),
    param: 'monsterName',
    listTitle: pageTitle('Bestiary'),
    basePath: '/beastiary',
    detailPaneId: 'monster-detail-pane'
  });

  readonly filters = createQueryFilters(
    {
      crMin: stepParam(CR_STEPS, 0),
      crMax: stepParam(CR_STEPS, CR_MAX_INDEX),
      types: listParam(typeName => titleCase.transform(typeName)),
      leg: flagParam(),
      spell: flagParam(),
      name: textParam(),
      text: textParam()
    },
    { normalize: values => ({ ...values, crMax: Math.max(values.crMax, values.crMin) }) }
  );

  readonly crMinLabel = computed(() => CR_STEPS[this.filters.values.crMin()]);
  readonly crMaxLabel = computed(() => CR_STEPS[this.filters.values.crMax()]);
  readonly crFillLeft = computed(() => (this.filters.values.crMin() / CR_MAX_INDEX) * 100);
  readonly crFillWidth = computed(
    () => ((this.filters.values.crMax() - this.filters.values.crMin()) / CR_MAX_INDEX) * 100
  );

  readonly availableTypes = computed(() => {
    const types = new Set<string>();
    for (const monster of this.monsters.all()) {
      if (monster.baseType) {
        types.add(titleCase.transform(monster.baseType));
      }
    }
    return [...types].sort((left, right) => left.localeCompare(right));
  });

  readonly filteredMonsters = computed(() => {
    const values = this.filters.values;
    const minIndex = values.crMin();
    const maxIndex = values.crMax();
    const crFiltered = minIndex > 0 || maxIndex < CR_MAX_INDEX;
    const minCr = this.monsterHelper.getSortCr(CR_STEPS[minIndex]);
    const maxCr = this.monsterHelper.getSortCr(CR_STEPS[maxIndex]);
    const types = values.types().map(typeName => typeName.toLowerCase());
    const onlyLegendary = values.leg();
    const onlySpellcasters = values.spell();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.monsters.all().filter(monster => {
      if (crFiltered) {
        const cr = this.monsterHelper.getSortCr(monster.cr || 'N/A');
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
  });

  columns: ReferenceTableColumn<Monster>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '40%',
      filterable: false,
      value: monster => monster.name
    },
    {
      key: 'cr',
      label: 'CR',
      width: '13%',
      align: 'center',
      filterable: false,
      value: monster => monster.cr || '',
      sortValue: monster => this.monsterHelper.getSortCr(monster.cr)
    },
    {
      key: 'type',
      label: 'Type',
      width: '25%',
      filterable: false,
      value: monster => titleCase.transform(this.monsterHelper.getType(monster.type))
    },
    {
      key: 'other',
      label: 'Tags',
      width: '14%',
      sortable: false,
      filterable: false,
      value: monster => monster.other || ''
    },
    {
      key: 'source',
      label: 'Src',
      width: '8%',
      align: 'right',
      filterable: false,
      value: monster => monster.source || '',
      cellClass: monster => sourceColorClass(monster.source)
    }
  ];

  readonly rowKey = (monster: Monster) => monster.id;

  onInput(key: 'name' | 'text', event: Event): void {
    this.filters.set(key, (event.target as HTMLInputElement).value);
  }

  onCrMinInput(event: Event): void {
    const index = Number((event.target as HTMLInputElement).value);
    this.filters.set('crMin', Math.min(index, this.filters.values.crMax()));
  }

  onCrMaxInput(event: Event): void {
    const index = Number((event.target as HTMLInputElement).value);
    this.filters.set('crMax', Math.max(index, this.filters.values.crMin()));
  }

  getBaseCr(cr: string): string {
    return cr.includes('(') ? cr.split(' (')[0] : cr;
  }

  getCrTier(cr: string): string {
    const crValue = this.monsterHelper.getSortCr(this.getBaseCr(cr));
    if (crValue >= 23) {
      return 'extreme';
    }
    if (crValue >= 20) {
      return 'deadly';
    }
    if (crValue >= 15) {
      return 'hard';
    }
    if (crValue >= 11) {
      return 'medium';
    }
    if (crValue >= 7) {
      return 'easy';
    }
    if (crValue >= 4) {
      return 'pair';
    }
    if (crValue >= 1) {
      return 'group';
    }
    return 'trivial';
  }
}
