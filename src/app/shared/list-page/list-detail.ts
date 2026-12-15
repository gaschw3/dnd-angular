import { ViewportScroller } from '@angular/common';
import { DestroyRef, Injector, Signal, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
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
  detailReady?: () => boolean; // for a detail pane that loads its own data; reads signals, and scrolling waits for it
}

export interface ListDetail<T> {
  readonly all: Signal<T[]>;
  readonly loading: Signal<boolean>; // true until the first dataset arrives
  readonly hasChanges: Signal<boolean>; // any entry tagged as a buff, nerf or change
  readonly selected: Signal<T | undefined>;
  readonly linkOf: (entry: T) => string[];
  // also scrolls to the entry
  select(entry: T, commands?: unknown[], extras?: NavigationExtras): void;
}

// shared table + detail pane behaviour for compendium pages; call in an injection context
export function createListDetail<T extends { id: string; name: string; change?: unknown }>(options: ListDetailOptions<T>): ListDetail<T> {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const title = inject(Title);
  const destroyRef = inject(DestroyRef);
  const injector = inject(Injector);
  const viewport = inject(ViewportScroller);
  const titleOf = options.titleOf ?? ((entry: T) => entry.name);

  const all = signal<T[]>([]);
  const loading = signal(true);
  const selected = signal<T | undefined>(undefined);
  const pendingScroll = signal<ScrollBehavior | null>(null);

  // scrolls once the entry is on the page
  effect(() => {
    const behavior = pendingScroll();
    if (!behavior || !(options.detailReady?.() ?? true)) {
      return;
    }
    untracked(() => pendingScroll.set(null));
    afterNextRender(
      () => {
        // a link to a class feature goes there instead; the router's own attempt can trigger too early
        // table selections don't have a fragment, but the last entry's might still be in the route
        const fragment = behavior === 'instant' ? route.snapshot.fragment : null;
        if (fragment && document.getElementById(fragment)) {
          viewport.scrollToAnchor(fragment, { behavior });
        } else {
          scrollToEntry(behavior);
        }
      },
      { injector }
    );
  });

  combineLatest([options.data, route.paramMap])
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe({
      next: ([entries, params]) => {
        all.set(entries);
        loading.set(false);
        const id = params.get(options.param);
        const found = id ? entries.find(entry => entry.id === id) : undefined;
        // opened by a link, search or pin rather than select(), which has already set it and scrolled
        const arrived = !!found && found !== selected();
        selected.set(found);
        title.setTitle(pageTitle(found ? titleOf(found) : options.listTitle));
        if (arrived) {
          pendingScroll.set('instant');
        }
      },
      // this page can't work without its data; keep the URL so a refresh retries it
      error: () => showServerError(router)
    });

  // a link, search or pin for the entry that's already open changes no params, so the subscription above misses it
  // filters and sorting also navigate and the router scrolls to fragments
  router.events
    .pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe(() => {
      const extras = router.currentNavigation()?.extras;
      if (selected() && !extras?.replaceUrl && extras?.info !== ROW_TAP && !route.snapshot.fragment) {
        pendingScroll.set('instant');
      }
    });

  return {
    all: all.asReadonly(),
    loading: loading.asReadonly(),
    hasChanges: computed(() => all().some(entry => entry.change)),
    selected: selected.asReadonly(),
    linkOf: entry => [options.basePath, entry.id],
    select(entry, commands = [options.basePath, entry.id], extras = { queryParamsHandling: 'preserve' }) {
      selected.set(entry);
      title.setTitle(pageTitle(titleOf(entry)));
      router.navigate(commands, { ...extras, info: ROW_TAP });
      pendingScroll.set('smooth');
    }
  };
}

// CSS hides the anchor when cards are side-by-side, which makes this do nothing
function scrollToEntry(behavior: ScrollBehavior): void {
  document.querySelector('.display-detail-anchor')?.scrollIntoView({ behavior, block: 'start' });
}
