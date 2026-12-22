import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError } from 'rxjs';
import {
  faBookOpen,
  faCalendarDays,
  faEyeSlash,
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
  LorePublishedDate,
  LoreSummary,
  formatLoreDate
} from 'src/app/models/lore';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { showServerError } from 'src/app/shared/helpers/navigation';
import { loadStylesheet } from 'src/app/shared/helpers/stylesheet';
import { choiceParam, createQueryFilters, textParam } from 'src/app/shared/list-page/query-filters';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const CATEGORY_ORDER: readonly LoreCategory[] = ['deity', 'recap', 'essay', 'in-world'];

@Component({
  selector: 'app-lore',
  imports: [RouterLink, IconComponent],
  templateUrl: './lore.component.html'
})
export class LoreComponent {
  readonly faBookOpen = faBookOpen;
  readonly faCalendarDays = faCalendarDays;
  readonly faEyeSlash = faEyeSlash;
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
  private readonly router = inject(Router);

  readonly allEntries = toSignal(
    this.data.getLoreIndex().pipe(
      catchError(() => {
        showServerError(this.router);
        return EMPTY;
      })
    ),
    { initialValue: [] as LoreSummary[] }
  );
  readonly filters = createQueryFilters({
    category: choiceParam<LoreCategory | 'all'>(['all', ...CATEGORY_ORDER], 'all'),
    tag: textParam(),
    q: textParam()
  });
  readonly selectedCategory = this.filters.values.category;
  readonly selectedTag = computed(() => this.filters.values.tag() || null);
  readonly query = this.filters.values.q;
  readonly hasActiveFilter = this.filters.active;

  constructor() {
    loadStylesheet('lore.css').pipe(catchError(() => EMPTY), takeUntilDestroyed()).subscribe();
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
            entry.draft ? 'draft' : '',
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
    this.filters.set('category', cat);
  }

  toggleTag(tag: string): void {
    this.filters.set('tag', this.selectedTag() === tag ? '' : tag);
  }

  onQueryInput(value: string): void {
    this.filters.set('q', value);
  }

  clearFilters(): void {
    this.filters.reset();
  }

  private readonly publishedDates = computed(
    () => new Map(this.allEntries().map(entry => [entry.id, formatLoreDate(entry.date)]))
  );

  publishedDate(entry: LoreSummary): LorePublishedDate | null {
    return this.publishedDates().get(entry.id) ?? null;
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
}
