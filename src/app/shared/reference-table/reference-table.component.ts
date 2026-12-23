import {
  Component,
  DestroyRef,
  Directive,
  OnInit,
  TemplateRef,
  computed,
  contentChildren,
  inject,
  input,
  linkedSignal,
  output,
  untracked
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { IconDefinition } from '@fortawesome/free-solid-svg-icons';

import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';

const SORT_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export interface ReferenceTableAction<T> {
  icon: IconDefinition;
  btnClass?: string;
  ariaLabel: string;
  onClick: (row: T, event: MouseEvent) => void;
}

// filtering happens before rows reach the table (see createQueryFilters); the table sorts and pages
export interface ReferenceTableColumn<T> {
  key: string;
  label: string;
  width?: string;
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
  showFrom?: 'medium' | 'wide'; // left out while the table is narrower; for details the row's page repeats
  isHtml?: boolean;
  value?: (row: T) => string | number;
  sortValue?: (row: T) => string | number;
  cellClass?: (row: T) => string;
  action?: ReferenceTableAction<T>;
}

@Directive({
  selector: 'ng-template[appTableCell]'
})
export class ReferenceTableCellDirective {
  readonly columnKey = input.required<string>({ alias: 'appTableCell' });
  // any: the directive is declared outside the generic table, so the row type is unknown here
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly template = inject(TemplateRef<{ $implicit: any; col: ReferenceTableColumn<any> }>);
}

@Component({
  selector: 'app-reference-table',
  imports: [NgTemplateOutlet, IconComponent, RichTextPipe],
  templateUrl: './reference-table.component.html',
  styleUrls: ['./reference-table.component.scss']
})
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class ReferenceTableComponent<T = any> implements OnInit {
  readonly tableId = input('tbl-reference');
  readonly data = input<T[] | null>([]);
  readonly columns = input<ReferenceTableColumn<T>[]>([]);
  readonly rowKey = input<((row: T) => string) | undefined>(undefined);
  readonly rowLink = input<((row: T) => string | readonly unknown[] | null) | undefined>(undefined);
  readonly primaryKey = input<string | null>(null);
  readonly loading = input(false);
  readonly selectedKey = input<string | null>(null);
  readonly paging = input(true);
  readonly pageSize = input(10);
  readonly pageSizeOptions = input<number[]>([10, 15, 30, 60, -1]);
  readonly itemLabel = input('items');
  readonly defaultSortKey = input<string | null>(null);
  readonly defaultSortDir = input<'asc' | 'desc'>('asc');
  readonly striped = input(false);
  // keep the sort in ?sort=&dir= so it survives reloads and shared links
  readonly syncUrl = input(false);

  readonly rowClick = output<T>();

  private readonly cellDirs = contentChildren(ReferenceTableCellDirective);
  readonly cellTemplates = computed(() => {
    const map = new Map<string, TemplateRef<{ $implicit: T; col: ReferenceTableColumn<T> }>>();
    for (const dir of this.cellDirs()) {
      map.set(dir.columnKey(), dir.template);
    }
    return map;
  });

  readonly primaryColumnKey = computed(() => this.primaryKey() ?? this.columns().find(c => !c.action)?.key ?? null);

  readonly sortKey = linkedSignal<string | null>(() => this.defaultSortKey());
  readonly sortDir = linkedSignal<'asc' | 'desc'>(() => this.defaultSortDir());
  readonly activePageSize = linkedSignal<number>(() => this.pageSize());

  private route = inject(ActivatedRoute, { optional: true });
  private router = inject(Router, { optional: true });
  private location = inject(Location, { optional: true });
  private destroyRef = inject(DestroyRef);

  readonly sortedRows = computed<T[]>(() => {
    const rows = this.data() ?? [];
    const sortCol = this.columns().find(c => c.key === this.sortKey());
    if (!sortCol) {
      return rows;
    }
    const dir = this.sortDir() === 'asc' ? 1 : -1;
    const valueFn = sortCol.sortValue ?? sortCol.value;
    const keyed = rows.map(row => ({ row, val: valueFn?.(row) ?? '' }));
    keyed.sort((a, b) => {
      if (typeof a.val === 'number' && typeof b.val === 'number') {
        return (a.val - b.val) * dir;
      }
      return SORT_COLLATOR.compare(String(a.val), String(b.val)) * dir;
    });
    return keyed.map(entry => entry.row);
  });

  // jump to the page containing selectedKey on first load or when the selection or page size changes
  // any other data change is a filter, which goes back to page 1
  readonly currentPage = linkedSignal<
    {
      data: T[] | null;
      loading: boolean;
      size: number;
      selected: string | null;
      keyFn: ((row: T) => string) | undefined;
      paging: boolean;
    },
    number
  >({
    source: () => ({
      data: this.data(),
      loading: this.loading(),
      size: this.activePageSize(),
      selected: this.selectedKey(),
      keyFn: this.rowKey(),
      paging: this.paging()
    }),
    computation: (src, previous) => {
      const prev = previous?.source;
      const sizeChanged = prev?.size !== src.size;
      const showSelected = !prev || prev.loading || sizeChanged || prev.selected !== src.selected;
      if (showSelected && src.paging && src.size > 0 && src.selected && src.keyFn) {
        const rows = untracked(() => this.sortedRows());
        const idx = rows.findIndex(row => src.keyFn!(row) === src.selected);
        if (idx !== -1) {
          return Math.floor(idx / src.size) + 1;
        }
      }
      return !previous || sizeChanged || prev?.data !== src.data ? 1 : previous.value;
    }
  });

  private readonly pagingActive = computed(() => this.paging() && this.activePageSize() > 0);

  readonly totalPages = computed(() =>
    this.pagingActive() ? Math.max(1, Math.ceil(this.sortedRows().length / this.activePageSize())) : 1
  );

  private readonly page = computed(() => Math.min(this.currentPage(), this.totalPages()));

  readonly pagedRows = computed<T[]>(() => {
    const rows = this.sortedRows();
    if (!this.pagingActive()) {
      return rows;
    }
    const start = (this.page() - 1) * this.activePageSize();
    return rows.slice(start, start + this.activePageSize());
  });

  readonly visiblePages = computed<number[]>(() => {
    const total = this.totalPages();
    const maxButtons = 5;
    if (total <= maxButtons) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    let start = Math.max(1, this.page() - 2);
    const end = Math.min(total, start + maxButtons - 1);
    if (end - start < maxButtons - 1) {
      start = Math.max(1, end - maxButtons + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  readonly startIndex = computed(() => {
    if (this.sortedRows().length === 0) {
      return 0;
    }
    return this.pagingActive() ? (this.page() - 1) * this.activePageSize() + 1 : 1;
  });

  readonly endIndex = computed(() => {
    const len = this.sortedRows().length;
    return this.pagingActive() ? Math.min(this.page() * this.activePageSize(), len) : len;
  });

  ngOnInit(): void {
    if (!this.syncUrl() || !this.route) {
      return;
    }
    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(queryParams => {
      this.applySortParams(queryParams);
    });
  }

  toggleSort(col: ReferenceTableColumn<T>): void {
    if (col.sortable === false || col.action) {
      return;
    }
    if (this.sortKey() === col.key) {
      this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(col.key);
      this.sortDir.set('asc');
    }
    this.syncSortParamsToUrl();
  }

  onPageSizeChange(size: number): void {
    this.activePageSize.set(Number(size));
  }

  trackRow(row: T, index: number): string | number {
    return this.rowKey()?.(row) ?? index;
  }

  goToPage(page: number): void {
    this.currentPage.set(Math.max(1, Math.min(page, this.totalPages())));
  }

  isRowActive(row: T): boolean {
    const keyFn = this.rowKey();
    const selected = this.selectedKey();
    return !!keyFn && selected != null && keyFn(row) === selected;
  }

  getCellValue(col: ReferenceTableColumn<T>, row: T): string {
    const v = col.value?.(row);
    return v === null || v === undefined ? '' : String(v);
  }

  getCellClasses(col: ReferenceTableColumn<T>, row: T): string {
    const classes: string[] = [];
    if (col.align === 'center') {
      classes.push('text-center');
    } else if (col.align === 'right') {
      classes.push('text-end');
    }
    if (col.showFrom) {
      classes.push(`ref-from-${col.showFrom}`);
    }
    const custom = col.cellClass?.(row);
    if (custom) {
      classes.push(custom);
    }
    return classes.join(' ');
  }

  isSortable(col: ReferenceTableColumn<T>): boolean {
    return col.sortable !== false && !col.action;
  }

  getAriaSort(col: ReferenceTableColumn<T>): 'ascending' | 'descending' | 'none' | null {
    if (!this.isSortable(col)) {
      return null;
    }
    if (this.sortKey() !== col.key) {
      return 'none';
    }
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  getRowHref(row: T): string | null {
    const link = this.rowLink()?.(row);
    if (!link) {
      return null;
    }
    const url = typeof link === 'string'
      ? link
      : this.router
        ? this.router.serializeUrl(this.router.createUrlTree([...link]))
        : link.join('/');
    return this.location ? this.location.prepareExternalUrl(url) : url;
  }

  onRowClick(row: T, event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('a, button, input, select, textarea')) {
      return;
    }
    this.rowClick.emit(row);
  }

  onRowLinkClick(row: T, event: MouseEvent): void {
    event.stopPropagation();
    // let modified clicks (new tab/window) follow the native link
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.rowClick.emit(row);
  }

  onRowButtonClick(row: T, event: MouseEvent): void {
    event.stopPropagation();
    this.rowClick.emit(row);
  }

  onActionClick(col: ReferenceTableColumn<T>, row: T, event: MouseEvent): void {
    event.stopPropagation();
    col.action?.onClick(row, event);
  }

  private applySortParams(queryParams: Params): void {
    const rawSort = typeof queryParams['sort'] === 'string' ? queryParams['sort'].trim() : '';
    const rawDir = queryParams['dir'] === 'desc' ? 'desc' : queryParams['dir'] === 'asc' ? 'asc' : null;
    const sortableMatch = rawSort
      ? this.columns().find(c => c.key === rawSort && c.sortable !== false && !c.action)
      : undefined;

    this.sortKey.set(sortableMatch ? sortableMatch.key : this.defaultSortKey());
    this.sortDir.set(sortableMatch ? (rawDir ?? 'asc') : (rawDir ?? this.defaultSortDir()));
  }

  private syncSortParamsToUrl(): void {
    if (!this.syncUrl() || !this.router || !this.route) {
      return;
    }
    const key = this.sortKey();
    const dir = this.sortDir();
    const isDefault = key === this.defaultSortKey() && dir === this.defaultSortDir();
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        sort: isDefault ? null : key,
        dir: isDefault ? null : dir
      },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }
}
