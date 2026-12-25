import { Component, computed, inject } from '@angular/core';

import { ConditionComponent } from './condition/condition.component';
import { Condition, conditionKindLabel } from 'src/app/models/condition';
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

const CONDITION_TYPES = Object.entries(conditionKindLabel).map(([key, label]) => ({ key, label }));
const TYPE_FILTERS = ['all', ...CONDITION_TYPES.map(type => type.key)];

@Component({
  imports: [
    FilterPanelComponent,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    ChangeBadgeComponent,
    SearchBarComponent,
    ConditionComponent,
    StickyPaneDirective
  ],
  selector: 'app-conditions',
  templateUrl: './conditions.component.html'
})
export class ConditionsComponent {
  readonly typeOptions = CONDITION_TYPES;

  readonly conditions = createListDetail({
    data: inject(DndDataService).getConditions(),
    param: 'conditionName',
    listTitle: 'Conditions',
    basePath: '/conditions'
  });

  readonly filters = createQueryFilters({
    type: choiceParam(TYPE_FILTERS, 'all'),
    modified: flagParam(),
    name: textParam(),
    text: textParam()
  });

  readonly shownConditions = computed(() => {
    const values = this.filters.values;
    const type = values.type();
    const onlyModified = values.modified();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.conditions.all().filter(
      condition =>
        (type === 'all' || condition.type === type) &&
        (!onlyModified || condition.change) &&
        (!nameTerm || condition.name.toLowerCase().includes(nameTerm)) &&
        matchesPhrase(condition.searchText, fullText)
    );
  });

  readonly columns: ReferenceTableColumn<Condition>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '52%',
      value: condition => condition.name
    },
    {
      key: 'type',
      label: 'Type',
      width: '28%',
      value: condition => condition.typeLabel
    },
    {
      key: 'source',
      label: 'Src',
      width: '20%',
      align: 'right',
      value: condition => condition.source || '',
      cellClass: condition => sourceColorClass(condition.source)
    }
  ];

  readonly rowKey = (condition: Condition) => condition.id;
}
