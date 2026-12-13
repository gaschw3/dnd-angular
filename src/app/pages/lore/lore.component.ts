import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, catchError } from 'rxjs';
import {
  faBookOpen,
  faClock,
  faFeatherPointed,
  faScroll,
  faSearch,
  faSun,
  faTag,
  faXmark
} from '@fortawesome/free-solid-svg-icons';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';

import {
  LORE_CATEGORY_LABELS,
  LORE_CATEGORY_SINGULAR,
  LoreCategory,
  LoreSummary
} from 'src/app/models/lore';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { loadStylesheet } from 'src/app/shared/helpers/stylesheet';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const CATEGORY_ORDER: readonly LoreCategory[] = ['deity', 'recap', 'essay', 'in-world'];

@Component({
  selector: 'app-lore',
  imports: [RouterLink, IconComponent],
  templateUrl: './lore.component.html'
})
export class LoreComponent {
  readonly faBookOpen = faBookOpen;
  readonly faClock = faClock;
  readonly faFeatherPointed = faFeatherPointed;
  readonly faScroll = faScroll;
  readonly faSearch = faSearch;
  readonly faSun = faSun;
  readonly faTag = faTag;
  readonly faXmark = faXmark;

  readonly categoryOrder = CATEGORY_ORDER;
  readonly categoryLabels = LORE_CATEGORY_LABELS;
  readonly categorySingular = LORE_CATEGORY_SINGULAR;

  private readonly data = inject(DndDataService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private querySyncTimer: ReturnType<typeof setTimeout> | undefined;

  readonly allEntries = toSignal(this.data.getLoreIndex(), { initialValue: [] as LoreSummary[] });
  readonly selectedCategory = signal<LoreCategory | 'all'>('all');
  readonly selectedTag = signal<string | null>(null);
  readonly query = signal('');

  constructor() {
    loadStylesheet('lore.css').pipe(catchError(() => EMPTY), takeUntilDestroyed()).subscribe();
    this.destroyRef.onDestroy(() => clearTimeout(this.querySyncTimer));
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const cat = params.get('category');
      this.selectedCategory.set(
        cat && CATEGORY_ORDER.includes(cat as LoreCategory) ? (cat as LoreCategory) : 'all'
      );
      this.selectedTag.set(params.get('tag') || null);
      const nextQ = params.get('q') || '';
      if (nextQ !== this.query().trim()) {
        this.query.set(nextQ);
      }
    });
  }

  readonly categoryCounts = computed(() => {
    const counts: Record<LoreCategory, number> = {
      deity: 0,
      recap: 0,
      essay: 0,
      'in-world': 0
    };
    for (const entry of this.allEntries()) {
      counts[entry.category]++;
    }
    return counts;
  });

  readonly allTags = computed(() => {
    const cat = this.selectedCategory();
    const counts = new Map<string, number>();
    for (const entry of this.allEntries()) {
      if (cat !== 'all' && entry.category !== cat) {
        continue;
      }
      for (const tag of entry.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);
  });

  private readonly entryHaystacks = computed(
    () =>
      new Map(
        this.allEntries().map(entry => [
          entry.id,
          [
            entry.title,
            entry.subtitle,
            entry.excerpt,
            entry.author,
            entry.campaign,
            entry.inWorldDate,
            ...entry.tags,
            ...(entry.aliases ?? []),
            ...Object.values(entry.facts ?? {})
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
        ])
      )
  );

  readonly filteredEntries = computed(() => {
    const cat = this.selectedCategory();
    const tag = this.selectedTag()?.toLowerCase() ?? null;
    const q = this.query().trim().toLowerCase();
    const haystacks = q ? this.entryHaystacks() : null;

    return this.allEntries().filter(entry => {
      if (cat !== 'all' && entry.category !== cat) {
        return false;
      }
      if (tag && !entry.tags.some(t => t.toLowerCase() === tag)) {
        return false;
      }
      if (!haystacks) {
        return true;
      }
      return haystacks.get(entry.id)?.includes(q) ?? false;
    });
  });

  readonly hasActiveFilter = computed(
    () => this.selectedCategory() !== 'all' || this.selectedTag() !== null || this.query().trim().length > 0
  );

  // Show the first entry as a wide editorial spotlight when browsing unfiltered with 2+ posts
  readonly featuredEntry = computed<LoreSummary | null>(() => {
    if (this.hasActiveFilter()) {
      return null;
    }
    const list = this.filteredEntries();
    return list.length >= 2 ? list[0] : null;
  });

  readonly gridEntries = computed(() => {
    const featured = this.featuredEntry();
    const list = this.filteredEntries();
    return featured ? list.slice(1) : list;
  });

  setCategory(cat: LoreCategory | 'all'): void {
    this.selectedCategory.set(cat);
    this.syncQuery();
  }

  toggleTag(tag: string): void {
    this.selectedTag.update(cur => (cur === tag ? null : tag));
    this.syncQuery();
  }

  onQueryInput(value: string): void {
    this.query.set(value);
    clearTimeout(this.querySyncTimer);
    this.querySyncTimer = setTimeout(() => this.syncQuery(), 200);
  }

  clearFilters(): void {
    this.selectedCategory.set('all');
    this.selectedTag.set(null);
    this.query.set('');
    this.syncQuery();
  }

  categoryIcon(category: LoreCategory): IconDefinition {
    switch (category) {
      case 'deity':
        return this.faSun;
      case 'recap':
        return this.faScroll;
      case 'in-world':
        return this.faFeatherPointed;
      default:
        return this.faBookOpen;
    }
  }

  private syncQuery(): void {
    clearTimeout(this.querySyncTimer);
    const queryParams: Record<string, string | null> = {
      category: this.selectedCategory() === 'all' ? null : this.selectedCategory(),
      tag: this.selectedTag(),
      q: this.query().trim() || null
    };
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }
}
