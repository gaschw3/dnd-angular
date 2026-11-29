import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faFileLines, faSearch } from '@fortawesome/free-solid-svg-icons';

import { FeatureComponent } from './feature/feature.component';
import { featureType, OtherFeature } from 'src/app/models/otherFeature';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { choiceParam, createQueryFilters, flagParam, textParam } from 'src/app/shared/list-page/query-filters';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const TYPE_FILTERS = ['all', ...Object.keys(featureType)];

@Component({
  imports: [
    CommonModule,
    FaIconComponent,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    ChangeBadgeComponent,
    FeatureComponent
  ],
  selector: 'app-other-features',
  templateUrl: './other-features.component.html'
})
export class OtherFeaturesComponent {
  readonly faSearch = faSearch;
  readonly faFileLines = faFileLines;

  readonly featureType = featureType;

  readonly features = createListDetail({
    data: inject(DndDataService).getOtherFeatures(),
    param: 'feature',
    listTitle: pageTitle('Misc. Features'),
    basePath: '/other-features',
    detailPaneId: 'feature-detail-pane'
  });

  readonly filters = createQueryFilters({
    type: choiceParam(TYPE_FILTERS, 'all'),
    modified: flagParam(),
    name: textParam(),
    text: textParam()
  });

  readonly shownFeatures = computed(() => {
    const values = this.filters.values;
    const type = values.type();
    const onlyModified = values.modified();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.features.all().filter(
      feature =>
        (type === 'all' || Boolean(feature.featureType?.includes(type))) &&
        (!onlyModified || feature.change) &&
        (!nameTerm || feature.name.toLowerCase().includes(nameTerm)) &&
        matchesPhrase(feature.searchText, fullText)
    );
  });

  columns: ReferenceTableColumn<OtherFeature>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '34%',
      filterable: false,
      value: feature => feature.name
    },
    {
      key: 'type',
      label: 'Type',
      width: '22%',
      filterable: false,
      value: feature => feature.typeLabel
    },
    {
      key: 'prereq',
      label: 'Prereq',
      width: '24%',
      filterable: false,
      value: feature => feature.prereqSummary
    },
    {
      key: 'level',
      label: 'Lvl',
      width: '8%',
      align: 'center',
      filterable: false,
      value: feature => feature.levelPrereq,
      sortValue: feature => (feature.levelPrereq === '—' ? 0 : Number(feature.levelPrereq) || 0)
    },
    {
      key: 'source',
      label: 'Src',
      width: '12%',
      align: 'right',
      filterable: false,
      value: feature => feature.source || '',
      cellClass: feature => sourceColorClass(feature.source)
    }
  ];

  readonly rowKey = (feature: OtherFeature) => feature.id;

  onInput(key: 'name' | 'text', event: Event): void {
    this.filters.set(key, (event.target as HTMLInputElement).value);
  }
}
