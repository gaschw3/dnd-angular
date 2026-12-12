import { DestroyRef, Injector, Signal, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, NavigationExtras, Router } from '@angular/router';
import { Observable, combineLatest, filter } from 'rxjs';

import { pageTitle, showServerError } from 'src/app/shared/helpers/navigation';

const ROW_TAP = 'row-tap'; // navigation info marking select()'s own navigations

export interface ListDetailOptions<T> {
  data: Observable<T[]>;
  param: string; // e.g. 'spellName' for /spells/:spellName
  listTitle: string; // page title when nothing is selected, e.g. 'Spells'
  basePath: string; // e.g. '/spells'
  titleOf?: (entry: T) => string; // defaults to name
}

export interface ListDetail<T> {
  readonly all: Signal<T[]>;
  readonly selected: Signal<T | undefined>;
  // also scrolls to the entry
  select(entry: T, commands?: unknown[], extras?: NavigationExtras): void;
}

// shared table + detail pane behaviour for compendium pages; call in an injection context
export function createListDetail<T extends { id: string; name: string }>(options: ListDetailOptions<T>): ListDetail<T> {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const title = inject(Title);
  const destroyRef = inject(DestroyRef);
  const injector = inject(Injector);
  const titleOf = options.titleOf ?? ((entry: T) => entry.name);

  const all = signal<T[]>([]);
  const selected = signal<T | undefined>(undefined);

  combineLatest([options.data, route.paramMap])
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe({
      next: ([entries, params]) => {
        all.set(entries);
        const id = params.get(options.param);
        const found = id ? entries.find(entry => entry.id === id) : undefined;
        // opened by a link, search or pin rather than select(), which has already set it and scrolled
        const arrived = !!found && found !== selected();
        selected.set(found);
        title.setTitle(pageTitle(found ? titleOf(found) : options.listTitle));
        if (arrived) {
          scrollToEntry('instant', injector);
        }
      },
      // this page can't work without its data; keep the URL so a refresh retries it
      error: () => showServerError(router)
    });

  // a link, search or pin for the entry that's already open changes no params, so the subscription above misses it
  // filters and sorting also navigate, but always with replaceUrl
  router.events
    .pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe(() => {
      const extras = router.currentNavigation()?.extras;
      if (selected() && !extras?.replaceUrl && extras?.info !== ROW_TAP) {
        scrollToEntry('instant', injector);
      }
    });

  return {
    all: all.asReadonly(),
    selected: selected.asReadonly(),
    select(entry, commands = [options.basePath, entry.id], extras = { queryParamsHandling: 'preserve' }) {
      selected.set(entry);
      title.setTitle(pageTitle(titleOf(entry)));
      router.navigate(commands, { ...extras, info: ROW_TAP });
      scrollToEntry('smooth', injector);
    }
  };
}

// CSS hides the anchor when cards are side-by-side, which makes this do nothing
function scrollToEntry(behavior: ScrollBehavior, injector: Injector): void {
  afterNextRender(() => document.querySelector('.display-detail-anchor')?.scrollIntoView({ behavior, block: 'start' }), { injector });
}
