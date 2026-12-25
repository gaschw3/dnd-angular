import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { FeatComponent } from './feat/feat.component';
import { Feat, featCategory } from 'src/app/models/feat';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { matchesPhrase, sourceColorClass, titlecaseExcept } from 'src/app/shared/helpers/format.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { StickyPaneDirective } from 'src/app/shared/list-page/sticky-pane.directive';
import { createQueryFilters, flagParam, listParam, textParam } from 'src/app/shared/list-page/query-filters';
import { FilterPanelComponent } from 'src/app/shared/filter-panel/filter-panel.component';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const FEAT_CATEGORIES = [
  { key: 'O', label: 'Origin' },
  { key: 'G', label: 'General' }
] as const;

const VALID_CATEGORY_KEYS = new Set<string>(FEAT_CATEGORIES.map(category => category.key));

const parseCategory = (part: string) => {
  const key = part.toUpperCase();
  return VALID_CATEGORY_KEYS.has(key) ? key : null;
};

const ASI_OPTIONS = [
  { key: 'str', label: 'STR' },
  { key: 'dex', label: 'DEX' },
  { key: 'con', label: 'CON' },
  { key: 'int', label: 'INT' },
  { key: 'wis', label: 'WIS' },
  { key: 'cha', label: 'CHA' },
  { key: 'any', label: 'Any' }
] as const;

const VALID_ASI_KEYS = new Set<string>(ASI_OPTIONS.map(option => option.key));

const parseAsi = (part: string) => {
  const key = part.toLowerCase();
  return VALID_ASI_KEYS.has(key) ? key : null;
};

@Component({
  imports: [FilterPanelComponent, ReferenceTableComponent, ReferenceTableCellDirective, ChangeBadgeComponent, SearchBarComponent, FeatComponent, StickyPaneDirective],
  selector: 'app-feats',
  templateUrl: './feats.component.html',
  styleUrls: ['./feats.component.scss']
})
export class FeatsComponent {
  readonly isEpicBoons = inject(ActivatedRoute).snapshot.data['mode'] === 'epic-boons';
  readonly pageHeading = this.isEpicBoons ? 'D&D 5e Epic Boons' : 'D&D 5e Feats';
  readonly itemLabel = this.isEpicBoons ? 'boons' : 'feats';
  readonly emptyTitle = this.isEpicBoons ? 'Select an Epic Boon' : 'Select a Feat';
  readonly emptyDescription = this.isEpicBoons
    ? 'Choose an epic boon from the table to view its prerequisites, ability score bonuses, and benefits.'
    : 'Choose a feat from the table to view its prerequisites, ability score bonuses, and benefits.';

  readonly categoryOptions = FEAT_CATEGORIES;
  readonly asiOptions = ASI_OPTIONS;

  private dataService = inject(DndDataService);

  readonly feats = createListDetail({
    data: this.isEpicBoons ? this.dataService.getEpicBoons() : this.dataService.getFeats(),
    param: 'featName',
    listTitle: this.isEpicBoons ? 'Epic Boons' : 'Feats',
    basePath: this.isEpicBoons ? '/epic-boons' : '/feats'
  });

  readonly filters = createQueryFilters({
    categories: listParam(parseCategory),
    asi: listParam(parseAsi),
    modified: flagParam(),
    name: textParam(),
    text: textParam()
  });

  readonly filteredFeats = computed(() => {
    const values = this.filters.values;
    const categories = values.categories();
    const abilities = values.asi();
    const onlyModified = values.modified();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.feats.all().filter(
      feat =>
        (this.isEpicBoons || categories.length === 0 || categories.includes(feat.category)) &&
        (abilities.length === 0 || feat.asiAbilities.some(ability => ability === 'any' || abilities.includes(ability))) &&
        (!onlyModified || feat.change) &&
        (!nameTerm || feat.name.toLowerCase().includes(nameTerm)) &&
        matchesPhrase(feat.searchText, fullText)
    );
  });

  readonly columns: ReferenceTableColumn<Feat>[] = this.isEpicBoons
    ? [
        {
          key: 'name',
          label: 'Name',
          width: '56%',
          value: feat => feat.name
        },
        {
          key: 'asi',
          label: 'ASI',
          width: '30%',
          value: feat => titlecaseExcept(feat.asi || '') || '—'
        },
        {
          key: 'source',
          label: 'Src',
          width: '14%',
          align: 'right',
          value: feat => feat.source || '',
          cellClass: feat => sourceColorClass(feat.source)
        }
      ]
    : [
        {
          key: 'name',
          label: 'Name',
          width: '44%',
          value: feat => feat.name
        },
        {
          key: 'category',
          label: 'Type',
          width: '14%',
          align: 'center',
          value: feat => featCategory[feat.category] || feat.category || ''
        },
        {
          key: 'asi',
          label: 'ASI',
          width: '28%',
          value: feat => titlecaseExcept(feat.asi || '') || '—'
        },
        {
          key: 'source',
          label: 'Src',
          width: '14%',
          align: 'right',
          value: feat => feat.source || '',
          cellClass: feat => sourceColorClass(feat.source)
        }
      ];

  readonly rowKey = (feat: Feat) => feat.id;
}
