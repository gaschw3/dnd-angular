import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faFileLines, faSearch } from '@fortawesome/free-solid-svg-icons';

import { FeatComponent } from './feat/feat.component';
import { Feat, featCategory } from 'src/app/models/feat';
import { titlecaseExcept } from 'src/app/pipes/titlecase-except.pipe';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { createQueryFilters, flagParam, listParam, textParam } from 'src/app/shared/list-page/query-filters';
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
  imports: [FaIconComponent, ReferenceTableComponent, ReferenceTableCellDirective, ChangeBadgeComponent, FeatComponent],
  selector: 'app-feats',
  templateUrl: './feats.component.html',
  styleUrls: ['./feats.component.scss']
})
export class FeatsComponent {
  readonly faSearch = faSearch;
  readonly faFileLines = faFileLines;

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
    listTitle: pageTitle(this.isEpicBoons ? 'Epic Boons' : 'Feats'),
    basePath: this.isEpicBoons ? '/epic-boons' : '/feats',
    detailPaneId: 'feat-detail-pane'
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
        (abilities.length === 0 || feat.asiAbilities.some(ability => abilities.includes(ability))) &&
        (!onlyModified || feat.change) &&
        (!nameTerm || feat.name.toLowerCase().includes(nameTerm)) &&
        matchesPhrase(feat.searchText, fullText)
    );
  });

  columns: ReferenceTableColumn<Feat>[] = this.isEpicBoons
    ? [
        {
          key: 'name',
          label: 'Name',
          width: '56%',
          filterable: false,
          value: feat => feat.name
        },
        {
          key: 'asi',
          label: 'ASI',
          width: '30%',
          filterable: false,
          value: feat => titlecaseExcept(feat.asi || '') || '—'
        },
        {
          key: 'source',
          label: 'Src',
          width: '14%',
          align: 'right',
          filterable: false,
          value: feat => feat.source || '',
          cellClass: feat => sourceColorClass(feat.source)
        }
      ]
    : [
        {
          key: 'name',
          label: 'Name',
          width: '44%',
          filterable: false,
          value: feat => feat.name
        },
        {
          key: 'category',
          label: 'Type',
          width: '14%',
          align: 'center',
          filterable: false,
          value: feat => featCategory[feat.category] || feat.category || ''
        },
        {
          key: 'asi',
          label: 'ASI',
          width: '28%',
          filterable: false,
          value: feat => titlecaseExcept(feat.asi || '') || '—'
        },
        {
          key: 'source',
          label: 'Src',
          width: '14%',
          align: 'right',
          filterable: false,
          value: feat => feat.source || '',
          cellClass: feat => sourceColorClass(feat.source)
        }
      ];

  readonly rowKey = (feat: Feat) => feat.id;

  onInput(key: 'name' | 'text', event: Event): void {
    this.filters.set(key, (event.target as HTMLInputElement).value);
  }
}
