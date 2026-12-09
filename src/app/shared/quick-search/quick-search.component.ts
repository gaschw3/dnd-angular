import { Component, DestroyRef, ElementRef, HostListener, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Observable, catchError, map, merge, of } from 'rxjs';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faSearch, faThumbtack } from '@fortawesome/free-solid-svg-icons';

import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { BookmarkCategory, BookmarksService } from 'src/app/shared/services/bookmarks.service';
import { QuickSearchService } from './quick-search.service';

interface SearchEntry {
  id: string;
  name: string;
  shortName?: string;
  category: BookmarkCategory;
  route: string;
  subtitle: string;
  searchText: string;
}

@Component({
  selector: 'app-quick-search',
  imports: [IconComponent],
  templateUrl: './quick-search.component.html',
  styleUrls: ['./quick-search.component.scss']
})
export class QuickSearchComponent {
  readonly faSearch = faSearch;
  readonly faThumbtack = faThumbtack;
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  private readonly search = inject(QuickSearchService);
  readonly isOpen = this.search.isOpen;
  readonly loading = signal(false);
  readonly failedSources = signal<string[]>([]); // retried the next time search opens
  readonly query = signal('');
  readonly activeCategory = signal<BookmarkCategory | 'All'>('All');
  readonly activeIndex = signal(0);

  private readonly entries = signal<SearchEntry[]>([]);
  private indexLoaded = false;

  readonly categories: (BookmarkCategory | 'All')[] = [
    'All',
    'Spell',
    'Class',
    'Subclass',
    'Monster',
    'Item',
    'Feat',
    'Ancestry',
    'Background',
    'Feature',
    'Condition',
    'Rule'
  ];

  readonly results = computed(() => {
    const q = this.query().trim().toLowerCase();
    const cat = this.activeCategory();
    const all = this.entries();

    const filtered = cat === 'All' ? all : all.filter(entry => entry.category === cat);
    if (!q) {
      return filtered.slice(0, 25);
    }

    const prefixMatches: SearchEntry[] = [];
    const nameMatches: SearchEntry[] = [];
    const otherMatches: SearchEntry[] = [];

    for (const entry of filtered) {
      const nameLower = entry.name.toLowerCase();
      const shortLower = entry.shortName?.toLowerCase();
      if (nameLower.startsWith(q) || shortLower?.startsWith(q)) {
        prefixMatches.push(entry);
      } else if (nameLower.includes(q) || shortLower?.includes(q)) {
        nameMatches.push(entry);
      } else if (entry.searchText.includes(q)) {
        otherMatches.push(entry);
      }
    }

    return [...prefixMatches, ...nameMatches, ...otherMatches].slice(0, 40);
  });

  private dataService = inject(DndDataService);
  public bookmarks = inject(BookmarksService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  constructor() {
    // also covers opens from the navbar or Ctrl+G, including the one that caused this component to load
    effect(() => {
      if (this.isOpen()) {
        untracked(() => this.onOpened());
      }
    });

    // focus the box each time the dialog opens (the input only exists while open)
    afterRenderEffect(() => {
      const input = this.searchInput()?.nativeElement;
      input?.focus();
      input?.select();
    });
  }

  // Ctrl+G is handled by AppComponent, since this component isn't loaded until idle or first use
  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.isOpen()) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      const max = Math.max(0, this.results().length - 1);
      this.activeIndex.set(Math.min(max, this.activeIndex() + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.set(Math.max(0, this.activeIndex() - 1));
    } else if (event.key === 'Enter') {
      if (event.target instanceof HTMLButtonElement) {
        return;
      }
      const list = this.results();
      const chosen = list[this.activeIndex()];
      if (chosen) {
        event.preventDefault();
        this.select(chosen);
      }
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  open(): void {
    this.search.open();
  }

  close(): void {
    this.search.close();
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
  }

  setCategory(cat: BookmarkCategory | 'All'): void {
    this.activeCategory.set(cat);
    this.activeIndex.set(0);
  }

  select(entry: SearchEntry): void {
    this.query.set('');
    this.activeIndex.set(0);
    this.close();
    this.router.navigateByUrl(entry.route);
  }

  toggleBookmark(entry: SearchEntry, event: MouseEvent): void {
    event.stopPropagation();
    this.bookmarks.toggle({
      id: entry.id,
      name: entry.name,
      category: entry.category,
      route: entry.route,
      subtitle: entry.subtitle
    });
  }

  private onOpened(): void {
    this.activeIndex.set(0);
    this.ensureIndexLoaded();
  }

  // Build index one file at a time so search works without waiting on huge bestiary file.
  // Failures get skipped and added to retry signal rather than breaking search or causing 500s
  private ensureIndexLoaded(): void {
    if (this.indexLoaded || this.loading()) {
      return;
    }
    this.loading.set(true);
    this.failedSources.set([]);
    const sources = this.indexSources();
    const loaded = new Map<string, SearchEntry[]>();
    const failed: string[] = [];

    const loads = sources.map(source =>
      source.load().pipe(
        map(entries => ({ key: source.key, entries })),
        catchError(() => {
          failed.push(source.label);
          return of({ key: source.key, entries: [] as SearchEntry[] });
        })
      )
    );

    merge(...loads)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: ({ key, entries }) => {
        loaded.set(key, entries);
        this.entries.set(sources.flatMap(source => loaded.get(source.key) ?? []));
      },
      complete: () => {
        this.failedSources.set(sources.filter(source => failed.includes(source.label)).map(source => source.label));
        this.indexLoaded = failed.length === 0;
        this.loading.set(false);
      }
    });
  }

  private indexSources(): { key: string; label: string; load: () => Observable<SearchEntry[]> }[] {
    const data = this.dataService;
    return [
      {
        key: 'spells',
        label: 'Spells',
        load: () =>
          data.getSpells().pipe(
            map(spells =>
              spells.map(spell => {
                const levelText = Number(spell.level) === 0 ? 'Cantrip' : `Level ${spell.level}`;
                const subtitle = withSource(`${levelText} ${spell.school?.name || ''}`.trim(), spell.source);
                return searchEntry('Spell', `spell:${spell.id}`, spell.name, `/spells/${spell.id}`, subtitle, spell.classes.join(' '));
              })
            )
          )
      },
      {
        key: 'classes',
        label: 'Classes',
        load: () =>
          data.getClasses().pipe(
            map(classes =>
              classes.flatMap(dndClass => [
                searchEntry('Class', `class:${dndClass.id}`, dndClass.name, `/classes/${dndClass.id}`, withSource('Class', dndClass.source)),
                ...(dndClass.subclass || []).map(subclass => ({
                  ...searchEntry(
                    'Subclass',
                    `subclass:${dndClass.id}:${subclass.shortName}`,
                    subclass.name || subclass.shortName,
                    `/classes/${dndClass.id}?subclass=${encodeURIComponent(subclass.shortName)}`,
                    subclass.source ? `${dndClass.name} · ${subclass.source}` : dndClass.name,
                    `${subclass.shortName} ${dndClass.subclassTitle || ''}`
                  ),
                  shortName: subclass.shortName
                }))
              ])
            )
          )
      },
      {
        key: 'monsters',
        label: 'Monsters',
        load: () =>
          data.getMonsters().pipe(
            map(monsters =>
              monsters.map(monster =>
                searchEntry(
                  'Monster',
                  `monster:${monster.id}`,
                  monster.name,
                  `/bestiary/${monster.id}`,
                  withSource(`CR ${monster.cr}`, monster.source),
                  `cr ${monster.cr}`
                )
              )
            )
          )
      },
      {
        key: 'items',
        label: 'Items',
        load: () =>
          data.getItems().pipe(
            map(items =>
              items.map(item =>
                searchEntry('Item', `item:${item.id}`, item.plainName, `/items/${item.id}`, withSource(item.rarity || 'item', item.source))
              )
            )
          )
      },
      {
        key: 'feats',
        label: 'Feats',
        load: () =>
          data.getFeats().pipe(
            map(feats =>
              feats.map(feat =>
                searchEntry('Feat', `feat:${feat.id}`, feat.name, `/feats/${feat.id}`, withSource(feat.category || 'Feat', feat.source))
              )
            )
          )
      },
      {
        key: 'epic-boons',
        label: 'Epic Boons',
        load: () =>
          data.getEpicBoons().pipe(
            map(boons =>
              boons.map(boon =>
                searchEntry('Feat', `epic-boon:${boon.id}`, boon.name, `/epic-boons/${boon.id}`, withSource('Epic Boon', boon.source))
              )
            )
          )
      },
      {
        key: 'ancestries',
        label: 'Ancestries',
        load: () =>
          data.getAncestries().pipe(
            map(ancestries =>
              ancestries.map(ancestry =>
                searchEntry('Ancestry', `ancestry:${ancestry.id}`, ancestry.name, `/ancestries/${ancestry.id}`, withSource('Ancestry', ancestry.source))
              )
            )
          )
      },
      {
        key: 'backgrounds',
        label: 'Backgrounds',
        load: () =>
          data.getBackgrounds().pipe(
            map(backgrounds =>
              backgrounds.map(background =>
                searchEntry(
                  'Background',
                  `bg:${background.id}`,
                  background.name,
                  `/backgrounds/${background.id}`,
                  withSource(background.skill || 'Background', background.source)
                )
              )
            )
          )
      },
      {
        key: 'features',
        label: 'Misc. Features',
        load: () =>
          data.getOtherFeatures().pipe(
            map(features =>
              features.map(feature =>
                searchEntry('Feature', `feature:${feature.id}`, feature.name, `/other-features/${feature.id}`, withSource('Feature', feature.source))
              )
            )
          )
      },
      {
        key: 'conditions',
        label: 'Conditions',
        load: () =>
          data.getConditions().pipe(
            map(conditions =>
              conditions.map(condition =>
                searchEntry(
                  'Condition',
                  `condition:${condition.id}`,
                  condition.name,
                  `/conditions/${condition.id}`,
                  withSource(condition.typeLabel, condition.source)
                )
              )
            )
          )
      },
      {
        key: 'rules',
        label: 'Rules',
        load: () =>
          data.getRules().pipe(
            map(rules =>
              rules.map(rule =>
                searchEntry(
                  'Rule',
                  `rule:${rule.id}`,
                  rule.name,
                  `/rules/${rule.id}`,
                  withSource(`${rule.ruleTypeLabel} Rule`, rule.source)
                )
              )
            )
          )
      }
    ];
  }
}

function searchEntry(
  category: BookmarkCategory,
  id: string,
  name: string,
  route: string,
  subtitle: string,
  extraSearchText = ''
): SearchEntry {
  return {
    id,
    name,
    category,
    route,
    subtitle,
    searchText: `${name} ${subtitle} ${extraSearchText}`.toLowerCase()
  };
}

// "Label · Source", or just the label when there is no source
function withSource(label: string, source: string | undefined): string {
  return source ? `${label} · ${source}` : label;
}
