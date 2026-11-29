import { Component, computed, inject } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faFileLines, faSearch } from '@fortawesome/free-solid-svg-icons';

import { Item, ItemCategory } from 'src/app/models/item';
import { ItemComponent } from './item/item.component';
import { SanitizeHtmlPipe } from 'src/app/pipes/sanitize-html.pipe';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { choiceParam, createQueryFilters, listParam, textParam } from 'src/app/shared/list-page/query-filters';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const RARITY_OPTIONS = ['none', 'common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'] as const;

const RARITY_SLUG_MAP: Record<string, string> = {
  common: 'common',
  uncommon: 'uncommon',
  rare: 'rare',
  'very rare': 'very-rare',
  legendary: 'legendary',
  artifact: 'artifact'
};

type ItemCategoryFilter = 'all' | ItemCategory;

const CATEGORY_FILTERS: readonly ItemCategoryFilter[] = ['all', 'magic', 'weapons', 'armor', 'normal', 'treasure'];

@Component({
  imports: [FaIconComponent, ReferenceTableComponent, ReferenceTableCellDirective, SanitizeHtmlPipe, ItemComponent],
  selector: 'app-items',
  templateUrl: './items.component.html'
})
export class ItemsComponent {
  readonly faSearch = faSearch;
  readonly faFileLines = faFileLines;

  readonly rarityOptions = RARITY_OPTIONS;

  readonly items = createListDetail({
    data: inject(DndDataService).getItems(),
    param: 'itemName',
    listTitle: pageTitle('Items'),
    basePath: '/items',
    detailPaneId: 'item-detail-pane',
    titleOf: item => item.plainName
  });

  readonly filters = createQueryFilters({
    cat: choiceParam(CATEGORY_FILTERS, 'all'),
    rarity: listParam(rarity => rarity.toLowerCase()),
    name: textParam(),
    text: textParam()
  });

  readonly filteredItems = computed(() => {
    const values = this.filters.values;
    const category = values.cat();
    const rarities = values.rarity();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.items.all().filter(item => {
      if (category !== 'all' && item.category !== category) {
        return false;
      }
      if (rarities.length > 0) {
        const normalized = !item.rarity || item.rarity.includes('none') ? 'none' : item.rarity;
        if (!rarities.includes(normalized)) {
          return false;
        }
      }
      return (!nameTerm || item.plainName.toLowerCase().includes(nameTerm)) && matchesPhrase(item.searchText, fullText);
    });
  });

  private titleCase = new TitleCasePipe();

  columns: ReferenceTableColumn<Item>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '38%',
      filterable: false,
      value: item => item.plainName
    },
    {
      key: 'type',
      label: 'Type',
      width: '24%',
      filterable: false,
      value: item => this.titleCase.transform(item.typeLabel)
    },
    {
      key: 'value',
      label: 'Value',
      width: '12%',
      filterable: false,
      value: item => item.valueFormatted,
      sortValue: item => item.value || 0,
      cellClass: item => (item.valueUnit ? `text--${item.valueUnit}` : '')
    },
    {
      key: 'rarity',
      label: 'Rarity',
      width: '16%',
      align: 'center',
      filterable: false,
      value: item => item.rarity,
      sortValue: item => item.raritySort
    },
    {
      key: 'source',
      label: 'Src',
      width: '10%',
      align: 'right',
      filterable: false,
      value: item => item.source || '',
      cellClass: item => sourceColorClass(item.source)
    }
  ];

  readonly rowKey = (item: Item) => item.id;

  onInput(key: 'name' | 'text', event: Event): void {
    this.filters.set(key, (event.target as HTMLInputElement).value);
  }

  formatRarityLabel(rarity: string): string {
    return this.titleCase.transform(rarity);
  }

  getRaritySlug(rarity: string): string {
    return RARITY_SLUG_MAP[rarity] || 'other';
  }
}
