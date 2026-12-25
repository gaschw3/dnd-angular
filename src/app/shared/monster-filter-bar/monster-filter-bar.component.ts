import { Component, computed, input } from '@angular/core';

import { Monster } from 'src/app/models/monster';
import { titleCase } from 'src/app/shared/helpers/format.utils';
import { CR_MAX_INDEX, CR_STEPS, MonsterFilters } from './monster-filters';
import { FilterPanelComponent } from 'src/app/shared/filter-panel/filter-panel.component';
import { MultiSelectDropdownComponent } from 'src/app/shared/multi-select-dropdown/multi-select-dropdown.component';

// CR slider, type dropdown and flag chips for the bestiary and encounter builder
@Component({
  selector: 'app-monster-filter-bar',
  imports: [FilterPanelComponent, MultiSelectDropdownComponent],
  templateUrl: './monster-filter-bar.component.html',
  styleUrls: ['./monster-filter-bar.component.scss']
})
export class MonsterFilterBarComponent {
  readonly filters = input.required<MonsterFilters>();
  readonly monsters = input<readonly Monster[]>([]); // source of the type options

  readonly crMaxLimit = CR_MAX_INDEX;

  readonly crMinLabel = computed(() => CR_STEPS[this.filters().values.crMin()]);
  readonly crMaxLabel = computed(() => CR_STEPS[this.filters().values.crMax()]);
  readonly crFillLeft = computed(() => (this.filters().values.crMin() / CR_MAX_INDEX) * 100);
  readonly crFillWidth = computed(() => {
    const values = this.filters().values;
    return ((values.crMax() - values.crMin()) / CR_MAX_INDEX) * 100;
  });

  readonly availableTypes = computed(() => {
    const types = new Set<string>();
    for (const monster of this.monsters()) {
      for (const type of monster.baseTypes) {
        types.add(titleCase(type));
      }
    }
    return [...types].sort((left, right) => left.localeCompare(right));
  });

  onCrMinInput(event: Event): void {
    const filters = this.filters();
    const index = Number((event.target as HTMLInputElement).value);
    filters.set('crMin', Math.min(index, filters.values.crMax()));
  }

  onCrMaxInput(event: Event): void {
    const filters = this.filters();
    const index = Number((event.target as HTMLInputElement).value);
    filters.set('crMax', Math.max(index, filters.values.crMin()));
  }
}
