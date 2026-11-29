import { DestroyRef, Signal, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationExtras, Router } from '@angular/router';
import { Observable, combineLatest } from 'rxjs';

export const SITE_TITLE = 'EotCC 5e';

export function pageTitle(name: string): string {
  return `${name} — ${SITE_TITLE}`;
}

const STACKED_LAYOUT_MAX_WIDTH = 1200; // below this the detail pane stacks under the table

export interface ListDetailOptions<T> {
  data: Observable<T[]>;
  param: string; // e.g. 'spellName' for /spells/:spellName
  listTitle: string; // browser title when nothing is selected
  basePath: string; // e.g. '/spells'
  detailPaneId?: string; // scrolled into view on narrow screens
  titleOf?: (entry: T) => string; // defaults to name
}

export interface ListDetail<T> {
  readonly all: Signal<T[]>;
  readonly selected: Signal<T | undefined>;
  // also scrolls to the detail pane on narrow screens
  select(entry: T, commands?: unknown[], extras?: NavigationExtras): void;
}

// shared table + detail pane behaviour for compendium pages; call in an injection context
export function createListDetail<T extends { id: string; name: string }>(options: ListDetailOptions<T>): ListDetail<T> {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const title = inject(Title);
  const titleOf = options.titleOf ?? ((entry: T) => entry.name);

  const all = signal<T[]>([]);
  const selected = signal<T | undefined>(undefined);

  combineLatest([options.data, route.paramMap])
    .pipe(takeUntilDestroyed(inject(DestroyRef)))
    .subscribe({
      next: ([entries, params]) => {
        all.set(entries);
        const id = params.get(options.param);
        const found = id ? entries.find(entry => entry.id === id) : undefined;
        selected.set(found);
        title.setTitle(found ? pageTitle(titleOf(found)) : options.listTitle);
      },
      // this page can't work without its data; keep the URL so a refresh retries it
      error: () => showServerError(router)
    });

  return {
    all: all.asReadonly(),
    selected: selected.asReadonly(),
    select(entry, commands = [options.basePath, entry.id], extras = { queryParamsHandling: 'preserve' }) {
      selected.set(entry);
      title.setTitle(pageTitle(titleOf(entry)));
      router.navigate(commands, extras);
      if (options.detailPaneId) {
        scrollToDetailPane(options.detailPaneId);
      }
    }
  };
}

// keeps the URL so a refresh retries
export function showServerError(router: Router): void {
  router.navigate(['/500'], { skipLocationChange: true });
}

export function scrollToDetailPane(paneId: string): void {
  if (window.innerWidth >= STACKED_LAYOUT_MAX_WIDTH) {
    return;
  }
  setTimeout(() => {
    document.getElementById(paneId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 0);
}
