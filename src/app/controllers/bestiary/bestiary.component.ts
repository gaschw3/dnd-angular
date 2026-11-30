import { Component, computed, inject } from '@angular/core';

import { MonsterComponent } from './monster/monster.component';
import { createMonsterFilters } from './monster-filter-bar/monster-filters';
import { MonsterFilterBarComponent } from './monster-filter-bar/monster-filter-bar.component';
import { Monster } from 'src/app/models/monster';
import { sourceColorClass, titleCase } from 'src/app/shared/helpers/format.utils';
import { MonsterHelperService } from 'src/app/shared/helpers/monster/monster-helper.service';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    MonsterFilterBarComponent,
    SearchBarComponent,
    MonsterComponent
  ],
  selector: 'app-bestiary',
  templateUrl: './bestiary.component.html'
})
export class BestiaryComponent {
  private monsterHelper = inject(MonsterHelperService);

  readonly monsters = createListDetail({
    data: inject(DndDataService).getMonsters(),
    param: 'monsterName',
    listTitle: pageTitle('Bestiary'),
    basePath: '/bestiary',
    detailPaneId: 'monster-detail-pane'
  });

  private readonly monsterFilters = createMonsterFilters();
  readonly filters = this.monsterFilters.filters;

  readonly filteredMonsters = computed(() => this.monsterFilters.apply(this.monsters.all()));

  readonly columns: ReferenceTableColumn<Monster>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '40%',
      value: monster => monster.name
    },
    {
      key: 'cr',
      label: 'CR',
      width: '13%',
      align: 'center',
      value: monster => monster.cr || '',
      sortValue: monster => this.monsterHelper.getSortCr(monster.cr)
    },
    {
      key: 'type',
      label: 'Type',
      width: '25%',
      value: monster => titleCase(this.monsterHelper.getType(monster.type))
    },
    {
      key: 'other',
      label: 'Tags',
      width: '14%',
      sortable: false,
      value: monster => monster.other || ''
    },
    {
      key: 'source',
      label: 'Src',
      width: '8%',
      align: 'right',
      value: monster => monster.source || '',
      cellClass: monster => sourceColorClass(monster.source)
    }
  ];

  readonly rowKey = (monster: Monster) => monster.id;

  getBaseCr(cr: string): string {
    return cr.includes('(') ? cr.split(' (')[0] : cr;
  }

  // colour bands by absolute CR (no party here; the encounter builder colours relative to the party)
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
