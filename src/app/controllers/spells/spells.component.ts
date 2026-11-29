import { Component, computed, inject } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faFeatherPointed, faFileLines, faSearch } from '@fortawesome/free-solid-svg-icons';

import { SpellComponent } from './spell/spell.component';
import { Spell, spellSchool } from 'src/app/models/spell';
import { ChangeBadgeComponent } from 'src/app/shared/change-badge/change-badge.component';
import { matchesPhrase, sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { createQueryFilters, flagParam, listParam, textParam } from 'src/app/shared/list-page/query-filters';
import { MultiSelectDropdownComponent } from 'src/app/shared/multi-select-dropdown/multi-select-dropdown.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import {
  ReferenceTableCellDirective,
  ReferenceTableColumn,
  ReferenceTableComponent
} from 'src/app/shared/reference-table/reference-table.component';

const SPELL_LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const SPELL_SCHOOLS = Object.values(spellSchool).map(school => ({
  name: school.name,
  key: school.name.toLowerCase(),
  abbrev: school.abbrev
}));

const VALID_SCHOOL_KEYS = new Set(SPELL_SCHOOLS.map(school => school.key));

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const parseLevel = (part: string) => {
  const level = Number(part);
  return Number.isInteger(level) && level >= 0 && level <= 9 ? level : null;
};

const parseSchool = (part: string) => {
  const key = part.toLowerCase();
  return VALID_SCHOOL_KEYS.has(key) ? key : null;
};

@Component({
  imports: [
    FaIconComponent,
    ReferenceTableComponent,
    ReferenceTableCellDirective,
    ChangeBadgeComponent,
    MultiSelectDropdownComponent,
    SpellComponent
  ],
  selector: 'app-spells',
  templateUrl: './spells.component.html',
  styleUrls: ['./spells.component.scss']
})
export class SpellsComponent {
  readonly faFeatherPointed = faFeatherPointed;
  readonly faSearch = faSearch;
  readonly faFileLines = faFileLines;

  readonly spellLevels = SPELL_LEVELS;
  readonly schoolOptions = SPELL_SCHOOLS;

  readonly spells = createListDetail({
    data: inject(DndDataService).getSpells(),
    param: 'spellName',
    listTitle: pageTitle('Spells'),
    basePath: '/spells',
    detailPaneId: 'spell-detail-pane'
  });

  readonly filters = createQueryFilters({
    classes: listParam(capitalize),
    levels: listParam(parseLevel, { sort: (left, right) => left - right }),
    schools: listParam(parseSchool),
    conc: flagParam(),
    ritual: flagParam(),
    modified: flagParam(),
    caius: flagParam(),
    name: textParam(),
    text: textParam()
  });

  readonly availableClasses = computed(() => {
    const namesByKey = new Map<string, string>();
    for (const spell of this.spells.all()) {
      for (const rawClass of spell.classes) {
        const className = rawClass.trim();
        if (className && !namesByKey.has(className.toLowerCase())) {
          namesByKey.set(className.toLowerCase(), capitalize(className));
        }
      }
    }
    return [...namesByKey.values()].sort((left, right) => left.localeCompare(right));
  });

  readonly filteredSpells = computed(() => {
    const values = this.filters.values;
    const levels = values.levels();
    const schools = values.schools();
    const classes = values.classes().map(className => className.toLowerCase());
    const onlyConcentration = values.conc();
    const onlyRitual = values.ritual();
    const onlyModified = values.modified();
    const onlyCaius = values.caius();
    const nameTerm = values.name().trim().toLowerCase();
    const fullText = values.text();

    return this.spells.all().filter(
      spell =>
        (levels.length === 0 || levels.includes(Number(spell.level))) &&
        (schools.length === 0 || schools.includes((spell.school?.name || '').toLowerCase())) &&
        (classes.length === 0 || spell.classes.some(className => classes.includes(className.trim().toLowerCase()))) &&
        (!onlyConcentration || spell.concentration) &&
        (!onlyRitual || spell.ritual) &&
        (!onlyModified || spell.change) &&
        (!onlyCaius || spell.hasCaiusNotes) &&
        (!nameTerm || spell.name.toLowerCase().includes(nameTerm)) &&
        matchesPhrase(spell.searchText, fullText)
    );
  });

  private titleCase = new TitleCasePipe();

  columns: ReferenceTableColumn<Spell>[] = [
    {
      key: 'name',
      label: 'Name',
      width: '46%',
      filterable: false,
      value: spell => spell.name
    },
    {
      key: 'level',
      label: 'Lvl',
      width: '9%',
      align: 'center',
      filterable: false,
      value: spell => spell.level,
      sortValue: spell => Number(spell.level) || 0
    },
    {
      key: 'time',
      label: 'Time',
      width: '16%',
      align: 'center',
      filterable: false,
      value: spell => this.titleCase.transform(spell.tableTime || '')
    },
    {
      key: 'school',
      label: 'School',
      width: '17%',
      align: 'center',
      filterable: false,
      value: spell => spell.school?.abbrev || spell.school?.name || '',
      sortValue: spell => spell.school?.name || ''
    },
    {
      key: 'source',
      label: 'Src',
      width: '12%',
      align: 'right',
      filterable: false,
      value: spell => spell.source || '',
      cellClass: spell => sourceColorClass(spell.source)
    }
  ];

  readonly rowKey = (spell: Spell) => spell.id;

  onInput(key: 'name' | 'text', event: Event): void {
    this.filters.set(key, (event.target as HTMLInputElement).value);
  }
}
