import { Component, Injectable, WritableSignal, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { Observable, catchError, forkJoin, map, shareReplay, throwError } from 'rxjs';

import {
  ABILITY_KINDS,
  ABILITY_KIND_LABELS,
  AbilityKind,
  BorrowableAbility,
  MonsterDraft,
  abilityEntries,
  borrow,
  collectAbilities,
  fillSelf,
  plainText,
  styleOf
} from 'src/app/models/monster-creator';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { EntryRendererComponent } from 'src/app/shared/entry-renderer/entry-renderer.component';
import { formatEntryName, matchesPhrase } from 'src/app/shared/helpers/format.utils';
import { getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { CR_STEPS } from 'src/app/shared/monster-filter-bar/monster-filters';
import { SearchBarComponent } from 'src/app/shared/search-bar/search-bar.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const PAGE_SIZE = 12;

// kept here so collectAbilities stays out of the initial bundle and still runs only once per session
@Injectable({ providedIn: 'root' })
class AbilityCatalogService {
  private readonly data = inject(DndDataService);
  private catalog$?: Observable<BorrowableAbility[]>;

  getAbilities(): Observable<BorrowableAbility[]> {
    if (!this.catalog$) {
      this.catalog$ = forkJoin([this.data.getMonsters(), this.data.getLocalAbilities()]).pipe(
        map(([monsters, local]) => collectAbilities([...monsters, ...local])),
        catchError(err => {
          this.catalog$ = undefined;
          return throwError(() => err);
        }),
        shareReplay(1)
      );
    }
    return this.catalog$;
  }
}

// finds a trait, action, bonus action, reaction or legendary action from another monster, shown as it would read on this one
@Component({
  imports: [EntryRendererComponent, IconComponent, RichTextPipe, SearchBarComponent],
  selector: 'app-ability-picker',
  templateUrl: './ability-picker.component.html',
  styleUrls: ['./ability-picker.component.scss']
})
export class AbilityPickerComponent {
  readonly faPlus = faPlus;
  readonly kinds = ABILITY_KINDS;
  readonly kindLabels = ABILITY_KIND_LABELS;
  readonly crSteps = CR_STEPS;
  readonly formatEntryName = formatEntryName;
  readonly plainText = plainText;

  readonly draft = input.required<MonsterDraft>();
  readonly picked = output<BorrowableAbility>();
  readonly closed = output<void>();

  readonly name = signal('');
  readonly text = signal('');
  readonly kind = signal<AbilityKind | undefined>(undefined);
  readonly crMin = signal('0');
  readonly crMax = signal('30');
  readonly type = signal('');
  readonly source = signal('');
  readonly onlySuited = signal(true);
  readonly shown = signal(PAGE_SIZE);

  readonly abilities = signal<BorrowableAbility[] | undefined>(undefined);
  readonly loadError = signal(false);
  readonly style = computed(() => styleOf(this.draft().choices));
  private readonly targetCr = computed(() => getSortCr(this.draft().choices.cr));
  readonly types = computed(() => [...new Set((this.abilities() ?? []).flatMap(ability => ability.types))].sort());
  readonly sources = computed(() => [...new Set((this.abilities() ?? []).flatMap(ability => ability.sources))].sort());
  readonly hasActiveFilters = computed(
    () =>
      Boolean(this.name().trim() || this.text().trim() || this.kind() || this.type() || this.source()) ||
      this.crMin() !== '0' ||
      this.crMax() !== '30' ||
      !this.onlySuited()
  );
  readonly addedCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const ability of this.draft().abilities) {
      const key = `${ability.kind}|${ability.name.toLowerCase()}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  });

  readonly matches = computed(() => {
    const kind = this.kind();
    const min = getSortCr(this.crMin());
    const max = getSortCr(this.crMax());
    const type = this.type();
    const source = this.source();
    const name = this.name().trim().toLowerCase();
    const text = this.text();
    const suits = this.onlySuited() ? this.style().suits : undefined;
    const target = this.targetCr();
    return (this.abilities() ?? [])
      .filter(
        ability =>
          (!kind || ability.kind === kind) &&
          ability.crValues.some(cr => cr >= min && cr <= max) &&
          (!type || ability.types.includes(type)) &&
          (!source || ability.sources.includes(source)) &&
          (!name || ability.name.toLowerCase().includes(name) || ability.monsters.some(monster => monster.toLowerCase().includes(name))) &&
          matchesPhrase(ability.searchText, text) &&
          (!suits || suits.test(ability.searchText))
      )
      .map(ability => ({ ability, distance: Math.min(...ability.crValues.map(cr => Math.abs(cr - target))) }))
      .sort((a, b) => a.distance - b.distance || a.ability.name.localeCompare(b.ability.name))
      .map(({ ability }) => ability);
  });

  readonly results = computed(() => {
    const draft = this.draft();
    const counts = this.addedCounts();
    return this.matches()
      .slice(0, this.shown())
      .map(ability => ({
        ability,
        entries: fillSelf(abilityEntries(borrow(ability, 0), draft) ?? [], draft.choices),
        others: ability.monsters.length - 1,
        added: counts.get(`${ability.kind}|${ability.name.toLowerCase()}`) ?? 0
      }));
  });

  constructor() {
    inject(AbilityCatalogService)
      .getAbilities()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: abilities => this.abilities.set(abilities),
        error: () => this.loadError.set(true)
      });
  }

  // every filter starts the list over
  set<T>(filter: WritableSignal<T>, value: T): void {
    filter.set(value);
    this.shown.set(PAGE_SIZE);
  }

  setCrMin(value: string): void {
    this.crMin.set(value);
    if (getSortCr(value) > getSortCr(this.crMax())) {
      this.crMax.set(value);
    }
    this.shown.set(PAGE_SIZE);
  }

  setCrMax(value: string): void {
    this.crMax.set(value);
    if (getSortCr(value) < getSortCr(this.crMin())) {
      this.crMin.set(value);
    }
    this.shown.set(PAGE_SIZE);
  }

  resetFilters(): void {
    this.name.set('');
    this.text.set('');
    this.kind.set(undefined);
    this.crMin.set('0');
    this.crMax.set('30');
    this.type.set('');
    this.source.set('');
    this.onlySuited.set(true);
    this.shown.set(PAGE_SIZE);
  }

  showMore(): void {
    this.shown.update(count => count + PAGE_SIZE);
  }
}
