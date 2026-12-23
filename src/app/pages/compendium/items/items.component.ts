import { Component, computed, inject } from '@angular/core';

import { ItemComponent } from './item/item.component';
import { ITEM_RARITIES, Item, ItemCategory, raritySlug } from 'src/app/models/item';
import { matchesPhrase, sourceColorClass, titleCase } from 'src/app/shared/helpers/format.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { choiceParam, createQueryFilters, listParam, textParam } from 'src/app/shared/list-page/query-filters';
import { FilterPanelComponent } from 'src/app/shared/filter-panel/filter-panel.component';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

type ItemCategoryFilter = 'all' | ItemCategory;

const CATEGORY_OPTIONS: readonly { key: ItemCategoryFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'magic', label: 'Magic Items' },
  { key: 'weapons', label: 'Weapons' },
  { key: 'armor', label: 'Armor' },
  { key: 'normal', label: 'Adventuring Supplies' },
  { key: 'treasure', label: 'Treasure' }
];

// slug is null for 'none' so that chip keeps the plain styling
const RARITY_OPTIONS = ITEM_RARITIES.map(rarity => ({
  key: rarity,
  label: titleCase(rarity),
  slug: rarity === 'none' ? null : raritySlug(rarity)
}));

@Component({
  imports: [FilterPanelComponent, ReferenceTableComponent, ReferenceTableCellDirective, SearchBarComponent, ItemComponent],
  selector: 'app-items',
  templateUrl: './items.component.html'
})
export class ItemsComponent {
  readonly categoryOptions = CATEGORY_OPTIONS;
  readonly rarityOptions = RARITY_OPTIONS;

  readonly items = createListDetail({
    data: inject(DndDataService).getItems(),
    param: 'itemName',
    listTitle: 'Items',
    basePath: '/items',
    titleOf: item => item.plainName
  });

  readonly filters = createQueryFilters({
    cat: choiceParam(CATEGORY_OPTIONS.map(option => option.key), 'all'),
    rarity: listParam(rarity => rarity.toLowerCase()),
    name: textParam(),
    text: textParam()
  });

  // hidden items still open but aren't in the table
  private readonly listed = computed(() => this.items.all().filter(item => !item.hidden));

  readonly filteredItems = computed(() => {
    const values = this.filters.values;
    const category = values.cat();
    const rarities = values.rarity();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.listed().filter(item => {
      if (category !== 'all' && item.category !== category) {
        return false;
      }
      if (rarities.length > 0) {
        const normalized = item.rarity.includes('none') ? 'none' : item.rarity;
        if (!rarities.includes(normalized)) {
          return false;
        }
      }
      return (!nameTerm || item.plainName.toLowerCase().includes(nameTerm)) && matchesPhrase(item.searchText, fullText);
    });
  });

  readonly columns: ReferenceTableColumn<Item>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '38%',
      value: item => item.plainName
    },
    {
      key: 'type',
      label: 'Type',
      width: '24%',
      value: item => titleCase(item.typeLabel)
    },
    {
      key: 'value',
      label: 'Value',
      width: '12%',
      value: item => item.valueFormatted || '—',
      sortValue: item => item.valueSort,
      cellClass: item => item.valueClass
    },
    {
      key: 'rarity',
      label: 'Rarity',
      width: '16%',
      align: 'center',
      value: item => item.rarity,
      sortValue: item => item.raritySort
    },
    {
      key: 'source',
      label: 'Src',
      width: '10%',
      align: 'right',
      value: item => item.source || '',
      cellClass: item => sourceColorClass(item.source)
    }
  ];

  readonly rowKey = (item: Item) => item.id;
}
