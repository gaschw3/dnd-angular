import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Observable, catchError, map, merge, of } from 'rxjs';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faSearch, faThumbtack } from '@fortawesome/free-solid-svg-icons';

import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { BookmarkCategory, BookmarksService } from 'src/app/shared/services/bookmarks.service';
import { ClassFeature, DndClass } from 'src/app/models/dnd-class';
import { featCategory } from 'src/app/models/feat';
import { Item } from 'src/app/models/item';
import { loreSubtitle } from 'src/app/models/lore';
import { titleCase } from 'src/app/shared/helpers/format.utils';
import { getMonsterType } from 'src/app/shared/helpers/monster/monster.utils';
import { QuickSearchService } from './quick-search.service';
import { SearchKeys, buildSearchKeys, searchEntries } from './search-match';

interface SearchEntry {
  id: string;
  name: string;
  category: BookmarkCategory;
  route: string;
  subtitle: string;
  keys: SearchKeys;
  alias?: string; // the other name it was found by
  unpinnable?: boolean; // pins ignore #anchors, so a class feature would pin its whole class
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
  private readonly dialogEl = viewChild<ElementRef<HTMLDialogElement>>('dialogEl');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly resultsEl = viewChild<ElementRef<HTMLElement>>('resultsEl');
  private readonly resultRows = viewChildren<ElementRef<HTMLElement>>('resultRow');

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
    'Rule',
    'Lore'
  ];

  readonly results = computed(() => {
    const cat = this.activeCategory();
    const all = this.entries();

    const filtered = cat === 'All' ? all : all.filter(entry => entry.category === cat);
    if (!this.query().trim()) {
      return filtered.slice(0, 25);
    }
    return searchEntries(filtered, this.query()).slice(0, 40);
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

    // promote to the top layer and focus the input each time the dialog mounts
    afterRenderEffect(() => {
      const dialog = this.dialogEl()?.nativeElement;
      if (dialog && !dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
      const input = this.searchInput()?.nativeElement;
      input?.focus();
      input?.select();
    });
  }

  // Ctrl+G is handled by AppComponent, since this component isn't loaded until idle or first use
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveActive(-1);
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
    this.backToFirstResult();
  }

  setCategory(cat: BookmarkCategory | 'All'): void {
    this.activeCategory.set(cat);
    this.backToFirstResult();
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

  private moveActive(step: number): void {
    const last = Math.max(0, this.results().length - 1);
    const index = Math.min(last, Math.max(0, this.activeIndex() + step));
    this.activeIndex.set(index);
    this.resultRows()[index]?.nativeElement.scrollIntoView?.({ block: 'nearest' });
  }

  private backToFirstResult(): void {
    this.activeIndex.set(0);
    const list = this.resultsEl()?.nativeElement;
    if (list) {
      list.scrollTop = 0;
    }
  }

  private onOpened(): void {
    this.activeCategory.set('All');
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
              spells.filter(spell => !spell.hidden).map(spell => {
                const school = spell.school?.name || '';
                const label = Number(spell.level) === 0 ? `${school} Cantrip` : `Level ${spell.level} ${school}`;
                const subtitle = withSource(label.trim(), spell.source);
                return searchEntry('Spell', `spell:${spell.id}`, spell.name, `/spells/${spell.id}`, subtitle, spell.classes.join(' '), spell.aliases);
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
                searchEntry('Class', `class:${dndClass.id}`, dndClass.name, `/classes/${dndClass.id}`, dndClass.source || ''),
                ...(dndClass.subclass || []).map(subclass =>
                  searchEntry(
                    'Subclass',
                    `subclass:${dndClass.id}:${subclass.shortName}`,
                    subclass.name || subclass.shortName,
                    `/classes/${dndClass.id}?subclass=${encodeURIComponent(subclass.shortName)}`,
                    withSource(dndClass.name, subclass.source),
                    dndClass.subclassTitle || '',
                    undefined,
                    subclass.shortName
                  )
                )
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
                  withSource(`CR ${monster.crLabel}`, monster.source),
                  getMonsterType(monster.type), // 'beast cr 1'
                  monster.aliases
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
              items.filter(item => !item.hidden).map(item =>
                searchEntry('Item', `item:${item.id}`, item.plainName, `/items/${item.id}`, withSource(itemLabel(item), item.source), '', item.aliases)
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
                searchEntry('Feat', `feat:${feat.id}`, feat.name, `/feats/${feat.id}`, withSource(featCategory[feat.category] ?? '', feat.source), '', feat.aliases)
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
                searchEntry('Feat', `epic-boon:${boon.id}`, boon.name, `/epic-boons/${boon.id}`, withSource('Epic Boon', boon.source), '', boon.aliases)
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
                searchEntry('Ancestry', `ancestry:${ancestry.id}`, ancestry.name, `/ancestries/${ancestry.id}`, ancestry.source || '', '', ancestry.aliases)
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
                  withSource(background.skill || '', background.source),
                  '',
                  background.aliases
                )
              )
            )
          )
      },
      {
        key: 'class-features',
        label: 'Class Features',
        load: () => data.getClasses().pipe(map(classes => classes.flatMap(classFeatureEntries)))
      },
      {
        key: 'features',
        label: 'Misc. Features',
        load: () =>
          data.getOtherFeatures().pipe(
            map(features =>
              features.map(feature =>
                searchEntry('Feature', `feature:${feature.id}`, feature.name, `/other-features/${feature.id}`, withSource(feature.typeLabel, feature.source), '', feature.aliases)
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
                  withSource(condition.type === 'condition' ? '' : condition.typeLabel, condition.source),
                  '',
                  condition.aliases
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
                  withSource(rule.ruleTypeLabel, rule.source),
                  rule.ability,
                  rule.aliases
                )
              )
            )
          )
      },
      {
        key: 'lore',
        label: 'Lore',
        load: () =>
          data.getLoreIndex().pipe(
            map(entries =>
              entries.map(entry =>
                searchEntry(
                  'Lore',
                  `lore:${entry.id}`,
                  entry.title,
                  `/lore/${entry.id}`,
                  loreSubtitle(entry),
                  [entry.campaign, entry.author, ...entry.tags].filter(Boolean).join(' '),
                  entry.aliases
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
  extraSearchText = '',
  aliases: readonly string[] = [],
  shortName = ''
): SearchEntry {
  return {
    id,
    name,
    category,
    route,
    subtitle,
    keys: buildSearchKeys(name, `${subtitle} ${category} ${extraSearchText}`, shortName, aliases)
  };
}

// opens class at the feature, with subclass picked if needed
function classFeatureEntries(dndClass: DndClass): SearchEntry[] {
  return [
    // filter out subclass headers that just point ot subclasses
    ...dndClass.classFeature.filter(feature => !feature.grantsSubclassFeature),
    // filter out subclass into which are covered by the subclass itself
    ...dndClass.subclassFeature.filter(feature => feature.header)
  ].map(feature => classFeatureEntry(dndClass, feature));
}

function classFeatureEntry(dndClass: DndClass, feature: ClassFeature): SearchEntry {
  const subclass = feature.subclassShortName;
  const query = subclass ? `?subclass=${encodeURIComponent(subclass)}` : '';
  const owner = [subclass, dndClass.name, feature.level].filter(Boolean).join(' '); // 'Rogue 2', 'Champion Fighter 3'
  return {
    ...searchEntry(
      'Feature',
      `class-feature:${dndClass.id}:${feature.id}`,
      feature.name,
      `/classes/${dndClass.id}${query}#${feature.id}`,
      withSource(owner, feature.source),
      `level ${feature.level} ${subclass} ${feature.level}` // so 'champion 3' is found as a phrase
    ),
    unpinnable: true
  };
}

// 'Rare Wondrous Item', or just the type for mundane items
function itemLabel(item: Item): string {
  const rarity = item.raritySlug === 'other' ? '' : item.rarityLabel;
  return [rarity, titleCase(item.typeLabel)].filter(Boolean).join(' ');
}

// 'Label · Source', or whichever of the two there is
function withSource(label: string, source: string | undefined): string {
  return [label, source].filter(Boolean).join(' · ');
}
