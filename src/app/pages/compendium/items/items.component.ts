import { Component, computed, inject } from '@angular/core';

import { ATTUNEMENT_OPTIONS, KIND_OPTIONS, MAGIC_OPTIONS, RARITY_OPTIONS, RarityChoice, createItemFilters } from './item-filters';
import { ItemComponent } from './item/item.component';
import { Item } from 'src/app/models/item';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { StickyPaneDirective } from 'src/app/shared/list-page/sticky-pane.directive';
import { FilterPanelComponent } from 'src/app/shared/filter-panel/filter-panel.component';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [FilterPanelComponent, ReferenceTableComponent, ReferenceTableCellDirective, SearchBarComponent, ItemComponent, StickyPaneDirective],
  selector: 'app-items',
  templateUrl: './items.component.html'
})
export class ItemsComponent {
  readonly kindOptions = KIND_OPTIONS;
  readonly magicOptions = MAGIC_OPTIONS;
  readonly rarityOptions = RARITY_OPTIONS;
  readonly attunementOptions = ATTUNEMENT_OPTIONS;

  readonly items = createListDetail({
    data: inject(DndDataService).getItems(),
    param: 'itemName',
    listTitle: 'Items',
    basePath: '/items',
    titleOf: item => item.plainName
  });

  private readonly filterSet = createItemFilters();
  readonly filters = this.filterSet.filters;

  // hidden items still open but aren't in the table
  private readonly listed = computed(() => this.items.all().filter(item => !item.hidden));

  readonly filteredItems = computed(() => this.filterSet.apply(this.listed()));

  readonly columns: ReferenceTableColumn<Item>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '42%',
      value: item => item.plainName
    },
    {
      key: 'type',
      label: 'Type',
      width: '23%',
      showFrom: 'medium',
      value: item => item.tableType
    },
    {
      key: 'value',
      label: 'Value',
      width: '12%',
      value: item => item.valueFormatted || '—',
      sortValue: item => item.valueSort,
      cellClass: item => `text-nowrap ${item.valueClass}`
    },
    {
      key: 'rarity',
      label: 'Rarity',
      width: '14%',
      align: 'center',
      value: item => item.rarity,
      sortValue: item => item.raritySort
    },
    {
      key: 'source',
      label: 'Src',
      width: '9%',
      align: 'right',
      showFrom: 'wide',
      value: item => item.source || '',
      cellClass: item => sourceColorClass(item.source)
    }
  ];

  readonly rowKey = (item: Item) => item.id;

  // choosing a rarity while on Mundane switches that off
  toggleRarity(key: RarityChoice): void {
    if (this.filters.values.magic() === 'no') {
      this.filters.patch({ magic: 'any', rarity: [key] });
      return;
    }
    this.filters.toggle('rarity', key);
  }
}
