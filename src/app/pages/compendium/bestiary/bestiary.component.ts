import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MonsterComponent } from './monster/monster.component';
import { Monster } from 'src/app/models/monster';
import { sourceColorClass, titleCase } from 'src/app/shared/helpers/format.utils';
import { getMonsterType, getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { StickyPaneDirective } from 'src/app/shared/list-page/sticky-pane.directive';
import { createMonsterFilters } from 'src/app/shared/monster-filter-bar/monster-filters';
import { MonsterFilterBarComponent } from 'src/app/shared/monster-filter-bar/monster-filter-bar.component';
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
    MonsterComponent,
    RouterLink,
    StickyPaneDirective
  ],
  selector: 'app-bestiary',
  templateUrl: './bestiary.component.html'
})
export class BestiaryComponent {
  readonly monsters = createListDetail({
    data: inject(DndDataService).getMonsters(),
    param: 'monsterName',
    listTitle: 'Bestiary',
    basePath: '/bestiary'
  });

  private readonly monsterFilters = createMonsterFilters();
  readonly filters = this.monsterFilters.filters;

  readonly filteredMonsters = computed(() => this.monsterFilters.apply(this.monsters.all()));

  readonly columns: ReferenceTableColumn<Monster>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '44%',
      value: monster => monster.name
    },
    {
      key: 'cr',
      label: 'CR',
      width: '13%',
      align: 'center',
      value: monster => monster.cr,
      sortValue: monster => getSortCr(monster.cr)
    },
    {
      key: 'type',
      label: 'Type',
      width: '34%',
      value: monster => titleCase(getMonsterType(monster.type))
    },
    {
      key: 'source',
      label: 'Src',
      width: '9%',
      align: 'right',
      value: monster => monster.source,
      cellClass: monster => sourceColorClass(monster.source)
    }
  ];

  readonly rowKey = (monster: Monster) => monster.id;

  // colour bands by absolute CR (no party here; the encounter builder colours relative to the party)
  getCrTier(cr: string): string {
    const crValue = getSortCr(cr);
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
