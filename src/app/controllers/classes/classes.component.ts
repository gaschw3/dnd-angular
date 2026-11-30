import { Component, DestroyRef, computed, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faWandSparkles } from '@fortawesome/free-solid-svg-icons';

import { ArchetypesComponent } from './archetypes/archetypes.component';
import { ClassComponent } from './class/class.component';
import { LevelTableComponent } from './level-table/level-table.component';
import { DndClass } from 'src/app/models/dnd-class';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { createListDetail, pageTitle } from 'src/app/shared/list-page/list-detail';
import { createQueryFilters, listParam } from 'src/app/shared/list-page/query-filters';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ReferenceTableColumn, ReferenceTableComponent } from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [RouterModule, FaIconComponent, ReferenceTableComponent, DetailHeaderComponent, EntryRendererComponent, ArchetypesComponent, LevelTableComponent, ClassComponent],
  selector: 'app-classes',
  templateUrl: './classes.component.html'
})
export class ClassesComponent {
  readonly faWandSparkles = faWandSparkles;

  readonly classes = createListDetail({
    data: inject(DndDataService).getClasses(),
    param: 'className',
    listTitle: pageTitle('Classes'),
    basePath: '/classes'
  });

  // ?subclass=Thief,Assassin
  private readonly query = createQueryFilters({ subclass: listParam() });

  // only subclasses that belong to the selected class
  readonly selectedArchetypes = computed(() => {
    const valid = new Set(this.classes.selected()?.subclass.map(subclass => subclass.shortName));
    return this.query.values.subclass().filter(shortName => valid.has(shortName));
  });

  readonly columns: ReferenceTableColumn<DndClass>[] = [
    {
      key: 'name',
      label: 'Name',
      sortable: false,
      value: dndClass => dndClass.name
    },
    {
      key: 'source',
      label: 'Src',
      align: 'right',
      sortable: false,
      value: dndClass => dndClass.source || '',
      cellClass: dndClass => sourceColorClass(dndClass.source)
    }
  ];

  readonly rowKey = (cls: DndClass) => cls.id;

  private shakeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.shakeTimer));
  }

  selectClass(clicked: DndClass): void {
    // a new class starts with no subclasses picked
    this.classes.select(clicked, undefined, { queryParams: { subclass: null }, queryParamsHandling: 'merge' });
  }

  onArchetypesChange(next: string[]): void {
    this.query.set('subclass', next);
  }

  // nudges the feature the level table / outline just jumped to
  shake(id: string): void {
    clearTimeout(this.shakeTimer);
    this.shakeTimer = setTimeout(() => {
      const el = document.getElementById(id);
      if (el && typeof el.animate === 'function') {
        el.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-4px)' },
            { transform: 'translateX(4px)' },
            { transform: 'translateX(-3px)' },
            { transform: 'translateX(3px)' },
            { transform: 'translateX(0)' }
          ],
          { duration: 750, easing: 'ease-in-out' }
        );
      }
    }, 500);
  }
}
