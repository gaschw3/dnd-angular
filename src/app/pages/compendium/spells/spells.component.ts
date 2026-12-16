import { Component, computed, inject, linkedSignal } from '@angular/core';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faChevronDown, faFeatherPointed } from '@fortawesome/free-solid-svg-icons';

import { CASTING_OPTIONS, COMPONENT_OPTIONS, DAMAGE_TYPES, SCHOOL_OPTIONS, VERSUS_OPTIONS, createSpellFilters, subclassGroup, subclassParent } from './spell-filters';
import { SpellComponent } from './spell/spell.component';
import { Spell } from 'src/app/models/spell';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { sourceColorClass, titleCase } from 'src/app/shared/helpers/format.utils';
import { createListDetail } from 'src/app/shared/list-page/list-detail';
import { MultiSelectDropdownComponent } from 'src/app/shared/multi-select-dropdown/multi-select-dropdown.component';
import { FilterPanelComponent } from 'src/app/shared/filter-panel/filter-panel.component';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const SPELL_LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const distinctSorted = (names: string[]) => [...new Set(names)].sort((left, right) => left.localeCompare(right));

@Component({
  imports: [
    FilterPanelComponent,
    IconComponent,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    ChangeBadgeComponent,
    MultiSelectDropdownComponent,
    SearchBarComponent,
    SpellComponent
  ],
  selector: 'app-spells',
  templateUrl: './spells.component.html',
  styleUrls: ['./spells.component.scss']
})
export class SpellsComponent {
  readonly faChevronDown = faChevronDown;
  readonly faFeatherPointed = faFeatherPointed;

  readonly spellLevels = SPELL_LEVELS;
  readonly schoolOptions = SCHOOL_OPTIONS;
  readonly castingOptions = CASTING_OPTIONS;
  readonly damageTypes = DAMAGE_TYPES;
  readonly versusOptions = VERSUS_OPTIONS;
  readonly componentOptions = COMPONENT_OPTIONS;
  readonly subclassGroup = subclassGroup;

  readonly spells = createListDetail({
    data: inject(DndDataService).getSpells(),
    param: 'spellName',
    listTitle: 'Spells',
    basePath: '/spells'
  });

  private readonly filterSet = createSpellFilters();
  readonly filters = this.filterSet.filters;
  readonly moreCount = this.filterSet.moreCount;
  // starts open (and re-opens on reused-route navigation) when the URL has one of its filters
  readonly moreOpen = linkedSignal<boolean, boolean>({
    source: () => this.moreCount() > 0,
    computation: (hasMore, prev) => (hasMore ? true : (prev?.value ?? false))
  });

  // hidden spells still open from their link, they just never show in the table or its filters
  private readonly listed = computed(() => this.spells.all().filter(spell => !spell.hidden));

  readonly availableClasses = computed(() => distinctSorted(this.listed().flatMap(spell => spell.classes)));
  readonly availableSources = computed(() => distinctSorted(this.listed().map(spell => spell.source)));
  readonly availableConditions = computed(() => distinctSorted(this.listed().flatMap(spell => spell.conditions)));
  private readonly allSubclasses = computed(() => distinctSorted(this.listed().flatMap(spell => spell.subclasses)));

  // narrowed to the chosen classes
  readonly availableSubclasses = computed(() => {
    const classes = this.filters.values.classes();
    const subclasses = this.allSubclasses();
    return classes.length ? subclasses.filter(subclass => classes.includes(subclassParent(subclass))) : subclasses;
  });

  readonly filteredSpells = computed(() => this.filterSet.apply(this.listed()));

  readonly columns: ReferenceTableColumn<Spell>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '52%',
      value: spell => spell.name
    },
    {
      key: 'level',
      label: 'Lvl',
      width: '10%',
      align: 'center',
      value: spell => spell.level,
      sortValue: spell => Number(spell.level) || 0
    },
    {
      key: 'time',
      label: 'Time',
      width: '17%',
      align: 'center',
      value: spell => titleCase(spell.tableTime || ''),
      sortValue: spell => spell.timeSortValue
    },
    {
      key: 'school',
      label: 'School',
      width: '10%',
      align: 'center',
      value: spell => spell.school?.abbrev || spell.school?.name || '',
      sortValue: spell => spell.school?.name || ''
    },
    {
      key: 'source',
      label: 'Src',
      width: '10%',
      align: 'right',
      value: spell => spell.source || '',
      cellClass: spell => sourceColorClass(spell.source)
    }
  ];

  readonly rowKey = (spell: Spell) => spell.id;
}
