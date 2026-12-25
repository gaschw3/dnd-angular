import { Component, computed, inject } from '@angular/core';
import { KeyValuePipe } from '@angular/common';

import { FeatureComponent } from './feature/feature.component';
import { featureType, OtherFeature } from 'src/app/models/other-feature';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { StickyPaneDirective } from 'src/app/shared/list-page/sticky-pane.directive';
import { choiceParam, createQueryFilters, flagParam, textParam } from 'src/app/shared/list-page/query-filters';
import { FilterPanelComponent } from 'src/app/shared/filter-panel/filter-panel.component';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const TYPE_FILTERS = ['all', ...Object.keys(featureType)];

@Component({
  imports: [
    FilterPanelComponent,
    KeyValuePipe,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    ChangeBadgeComponent,
    SearchBarComponent,
    FeatureComponent,
    StickyPaneDirective
  ],
  selector: 'app-other-features',
  templateUrl: './other-features.component.html'
})
export class OtherFeaturesComponent {
  readonly featureType = featureType;

  readonly features = createListDetail({
    data: inject(DndDataService).getOtherFeatures(),
    param: 'feature',
    listTitle: 'Misc. Features',
    basePath: '/other-features'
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

  readonly columns: ReferenceTableColumn<OtherFeature>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '34%',
      value: feature => feature.name
    },
    {
      key: 'type',
      label: 'Type',
      width: '22%',
      value: feature => feature.typeLabel
    },
    {
      key: 'prereq',
      label: 'Prereq',
      width: '24%',
      value: feature => feature.prereqSummary
    },
    {
      key: 'level',
      label: 'Lvl',
      width: '8%',
      align: 'center',
      value: feature => feature.levelPrereq,
      sortValue: feature => (feature.levelPrereq === '—' ? 0 : Number(feature.levelPrereq) || 0)
    },
    {
      key: 'source',
      label: 'Src',
      width: '12%',
      align: 'right',
      value: feature => feature.source || '',
      cellClass: feature => sourceColorClass(feature.source)
    }
  ];

  readonly rowKey = (feature: OtherFeature) => feature.id;
}
