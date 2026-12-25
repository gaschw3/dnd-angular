import { Component, computed, inject } from '@angular/core';

import { RuleComponent } from './rule/rule.component';
import { Rule, RuleTypeCode } from 'src/app/models/rule';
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

const RULE_TYPES: readonly { key: RuleTypeCode; label: string }[] = [
  { key: 'C', label: 'Core' },
  { key: 'A', label: 'Actions' },
  { key: 'SK', label: 'Skills' },
  { key: 'SE', label: 'Senses' },
  { key: 'WM', label: 'Weapon Masteries' },
  { key: 'V', label: 'Variants' }
];
const TYPE_FILTERS: readonly string[] = ['all', ...RULE_TYPES.map(type => type.key)];

@Component({
  imports: [
    FilterPanelComponent,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    ChangeBadgeComponent,
    SearchBarComponent,
    RuleComponent,
    StickyPaneDirective
  ],
  selector: 'app-rules',
  templateUrl: './rules.component.html'
})
export class RulesComponent {
  readonly typeOptions = RULE_TYPES;

  readonly rules = createListDetail({
    data: inject(DndDataService).getRules(),
    param: 'ruleName',
    listTitle: 'Rules',
    basePath: '/rules'
  });

  readonly filters = createQueryFilters({
    type: choiceParam(TYPE_FILTERS, 'all'),
    modified: flagParam(),
    name: textParam(),
    text: textParam()
  });

  readonly shownRules = computed(() => {
    const values = this.filters.values;
    const type = values.type();
    const onlyModified = values.modified();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.rules.all().filter(
      rule =>
        (type === 'all' || rule.ruleType === type) &&
        (!onlyModified || rule.change) &&
        (!nameTerm || rule.name.toLowerCase().includes(nameTerm)) &&
        matchesPhrase(rule.searchText, fullText)
    );
  });

  readonly columns: ReferenceTableColumn<Rule>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '54%',
      value: rule => rule.name
    },
    {
      key: 'ruleType',
      label: 'Type',
      width: '28%',
      value: rule => rule.ruleTypeLabel
    },
    {
      key: 'source',
      label: 'Src',
      width: '18%',
      align: 'right',
      value: rule => rule.source || '',
      cellClass: rule => sourceColorClass(rule.source)
    }
  ];

  readonly rowKey = (rule: Rule) => rule.id;
}
