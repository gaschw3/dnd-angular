import { Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterModule } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faWandSparkles } from '@fortawesome/free-solid-svg-icons';

import { SubclassPickerComponent } from './subclass-picker/subclass-picker.component';
import { ClassComponent } from './class/class.component';
import { LevelTableComponent } from './level-table/level-table.component';
import { DetailHeaderComponent } from 'src/app/shared/detail-header/detail-header.component';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { sourceColorClass } from 'src/app/shared/helpers/format.utils';
import { whenIdle } from 'src/app/shared/helpers/idle';
import { showServerError } from 'src/app/shared/helpers/navigation';
import { classSvgMask } from 'src/app/shared/helpers/svg-icons';
import { ListDetail, createListDetail } from 'src/app/shared/list-page/list-detail';
import { createQueryFilters, flagParam, listParam } from 'src/app/shared/list-page/query-filters';
import { StickyPaneDirective } from 'src/app/shared/list-page/sticky-pane.directive';
import { ClassSummary, DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ReferenceTableColumn, ReferenceTableComponent } from 'src/app/shared/reference-table/reference-table.component';

@Component({
  imports: [RouterModule, IconComponent, ReferenceTableComponent, DetailHeaderComponent, EntryRendererComponent, SubclassPickerComponent, LevelTableComponent, ClassComponent, StickyPaneDirective],
  selector: 'app-classes',
  templateUrl: './classes.component.html',
  styleUrls: ['./classes.component.scss']
})
export class ClassesComponent {
  readonly faWandSparkles = faWandSparkles;
  readonly classSvgMask = classSvgMask;

  private readonly data = inject(DndDataService);
  private readonly router = inject(Router);

  // the list only needs the index; the full class file loads once one is picked
  readonly classes: ListDetail<ClassSummary> = createListDetail({
    data: this.data.getClassIndex(),
    param: 'className',
    listTitle: 'Classes',
    basePath: '/classes',
    detailReady: () => this.settled()
  });

  // the previous class stays up while the next one loads, so the page doesn't flash
  readonly selectedClass = toSignal(
    toObservable(computed(() => this.classes.selected()?.id)).pipe(
      switchMap(id =>
        id
          ? this.data.getClass(id).pipe(
              catchError(() => {
                showServerError(this.router);
                return of(undefined);
              })
            )
          : of(undefined)
      )
    ),
    { initialValue: undefined }
  );

  // a new class is picked but the old one is still showing
  readonly classLoading = computed(() => {
    const picked = this.classes.selected();
    const shown = this.selectedClass();
    return !!picked && !!shown && picked.id !== shown.id;
  });

  // the list and whichever class is picked are on screen
  private readonly settled = computed(
    () => this.classes.all().length > 0 && this.classes.selected()?.id === this.selectedClass()?.id
  );

  // ?subclass=Thief,Assassin&subclassOnly=1
  private readonly query = createQueryFilters({ subclass: listParam(), subclassOnly: flagParam() });

  // only subclasses that belong to the selected class
  readonly selectedSubclasses = computed(() => {
    const valid = new Set(this.selectedClass()?.subclass.map(subclass => subclass.shortName));
    return this.query.values.subclass().filter(shortName => valid.has(shortName));
  });

  // hides class features that aren't subclass placeholders; only means something with a subclass picked
  readonly subclassOnly = computed(() => this.query.values.subclassOnly() && this.selectedSubclasses().length > 0);

  readonly columns: ReferenceTableColumn<ClassSummary>[] = [
    {
      key: 'name',
      label: 'Name',
      sortable: false,
      value: entry => entry.name
    },
    {
      key: 'source',
      label: 'Src',
      align: 'right',
      sortable: false,
      value: entry => entry.source || '',
      cellClass: entry => sourceColorClass(entry.source)
    }
  ];

  readonly rowKey = (entry: ClassSummary) => entry.id;

  private shakeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => clearTimeout(this.shakeTimer));

    // once the page loads, load the other jsons during idle time so switching doesn't cause a content flash
    const prefetch = effect(() => {
      if (!this.settled()) {
        return;
      }
      prefetch.destroy();
      const cancel = whenIdle(() => this.data.getClasses().subscribe({ error: () => undefined }));
      destroyRef.onDestroy(cancel);
    });
  }

  selectClass(clicked: ClassSummary): void {
    // a new class starts with no subclasses picked
    this.classes.select(clicked, undefined, { queryParams: { subclass: null, subclassOnly: null }, queryParamsHandling: 'merge' });
  }

  onSubclassesChange(next: string[]): void {
    this.query.set('subclass', next);
  }

  onSubclassOnlyChange(next: boolean): void {
    this.query.set('subclassOnly', next);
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
