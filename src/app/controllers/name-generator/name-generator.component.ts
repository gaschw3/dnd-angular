import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { faCheck, faCopy, faDice, faThumbtack, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons';

import {
  CREATIVITY_LABELS,
  CREATIVITY_LEVELS,
  CompiledCulture,
  Creativity,
  GeneratedName,
  LETTER_MODES,
  LetterMode,
  NAME_GENDERS,
  NAME_KINDS,
  NameCultureIndexEntry,
  NameGenderFilter,
  NameKind,
  availableGenders,
  availableKinds,
  generateNames,
  mulberry32,
  randomSeed,
  usesMarkov
} from 'src/app/models/name-generator';
import { createCopyFeedback, createKeyedCopyFeedback } from 'src/app/shared/helpers/clipboard';
import { capitalize } from 'src/app/shared/helpers/format.utils';
import { showServerError } from 'src/app/shared/helpers/navigation';
import { readJson, writeJson } from 'src/app/shared/helpers/storage';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';

const STORAGE_KEY = 'eotcc_name_generator_v1';
const DEFAULT_PACK = 'common';
const NAME_COUNT = 20;
const MAX_LETTERS = 12;
// typed letters wait this long before regenerating, so a hard-to-fit prefix doesn't stall each keystroke
const LETTERS_SETTLE_MS = 250;

const KIND_LABELS: Record<NameKind, string> = {
  full: 'Full Name',
  given: 'Given',
  surname: 'Surname'
};

const LETTER_MODE_LABELS: Record<LetterMode, string> = {
  start: 'Starts With',
  contain: 'Contains'
};

interface PinnedName {
  name: string;
  pack: string; // the pack it came from
}

interface StoredState {
  packId?: string;
  letters?: string;
  letterMode?: LetterMode;
  gender?: NameGenderFilter;
  kind?: NameKind;
  creativity?: Creativity;
  pinned?: PinnedName[];
}

interface PackGroup {
  label: string;
  entries: NameCultureIndexEntry[];
}

interface ChipOption<T> {
  value: T;
  label: string;
}

@Component({
  imports: [IconComponent],
  selector: 'app-name-generator',
  templateUrl: './name-generator.component.html',
  styleUrls: ['./name-generator.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NameGeneratorComponent implements OnInit {
  readonly faDice = faDice;
  readonly faCopy = faCopy;
  readonly faCheck = faCheck;
  readonly faThumbtack = faThumbtack;
  readonly faXmark = faXmark;
  readonly faTrash = faTrash;

  readonly maxLetters = MAX_LETTERS;
  readonly letterModeOptions: readonly ChipOption<LetterMode>[] = LETTER_MODES.map(value => ({ value, label: LETTER_MODE_LABELS[value] }));
  readonly creativityOptions: readonly ChipOption<Creativity>[] = CREATIVITY_LEVELS.map(value => ({
    value,
    label: CREATIVITY_LABELS[value]
  }));

  private dataService = inject(DndDataService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);

  readonly index = signal<NameCultureIndexEntry[]>([]);

  readonly packId = signal(DEFAULT_PACK);
  readonly letters = signal(''); // as typed; '' for no seed
  // the letters the names were made with, caught up with `letters` once typing settles
  private readonly appliedLetters = signal('');
  readonly letterMode = signal<LetterMode>('start');
  readonly gender = signal<NameGenderFilter>('any');
  readonly kind = signal<NameKind>('full');
  readonly creativity = signal<Creativity>('balanced');
  // a new seed is a new batch; everything else re-rolls the same batch with the new settings
  private readonly seed = signal(randomSeed());
  readonly pinned = signal<PinnedName[]>([]);

  // only a pack the index lists, so a stale saved id (a renamed pack) waits for the fallback instead of failing
  private readonly loadablePackId = computed(() =>
    this.index().some(entry => entry.id === this.packId() && !entry.hidden) ? this.packId() : ''
  );

  // packs compile (and load their bases) on first use; the service keeps them for the session
  private readonly primaryCulture = toSignal(
    toObservable(this.loadablePackId).pipe(switchMap(id => (id ? this.loadCulture(id) : of(undefined)))),
    { initialValue: undefined }
  );

  readonly groups = computed<PackGroup[]>(() => {
    const groups: PackGroup[] = [];
    for (const entry of this.index().filter(candidate => !candidate.hidden)) {
      let group = groups.find(candidate => candidate.label === entry.group);
      if (!group) {
        group = { label: entry.group, entries: [] };
        groups.push(group);
      }
      group.entries.push(entry);
    }
    return groups;
  });

  readonly packEntry = computed(() => this.index().find(entry => entry.id === this.packId()));

  // the culture in use, once it has loaded
  readonly culture = computed<CompiledCulture | undefined>(() => {
    const primary = this.primaryCulture();
    return primary && primary.id === this.packId() ? primary : undefined;
  });

  readonly ready = computed(() => !!this.culture());

  // the pack's other sources, e.g. Ketrix is built from Aerth Common and Infernal
  readonly composedFrom = computed(() =>
    (this.culture()?.sources.slice(1) ?? []).map(id => this.index().find(entry => entry.id === id)?.name ?? id)
  );

  readonly genderOptions = computed<ChipOption<NameGenderFilter>[]>(() => {
    const culture = this.culture();
    const genders = culture ? availableGenders(culture) : [];
    return [{ value: 'any', label: 'Any' }, ...NAME_GENDERS.filter(gender => genders.includes(gender)).map(value => ({ value, label: capitalize(value) }))];
  });

  readonly kindOptions = computed<ChipOption<NameKind>[]>(() => {
    const culture = this.culture();
    const kinds = culture ? availableKinds(culture) : ['full' as NameKind];
    return NAME_KINDS.filter(kind => kinds.includes(kind)).map(value => ({ value, label: KIND_LABELS[value] }));
  });

  // the chosen gender and kind, or the nearest the culture offers
  readonly selectedGender = computed(() =>
    this.genderOptions().some(option => option.value === this.gender()) ? this.gender() : 'any'
  );
  readonly selectedKind = computed(() => {
    const options = this.kindOptions();
    return options.some(option => option.value === this.kind()) ? this.kind() : (options[0]?.value ?? 'full');
  });

  // Style only changes names drawn from letter chains; for all-list kinds (Dwarven surnames) it does nothing
  readonly styleApplies = computed(() => {
    const culture = this.culture();
    return !culture || usesMarkov(culture, this.selectedKind(), this.selectedGender());
  });

  readonly sourceLabel = computed(() => this.packEntry()?.name ?? '');

  // the part of the name the letters steer: the given name, even where the family name comes first (Hokai)
  readonly seedTarget = computed(() => (this.selectedKind() === 'surname' ? 'surname' : 'given name'));

  // e.g. 'given name starting with "Mor"', shown under the results heading
  readonly letterNote = computed(() => {
    const letters = this.appliedLetters().trim();
    if (!letters) {
      return '';
    }
    return `${this.seedTarget()} ${this.letterMode() === 'start' ? 'starting with' : 'containing'} "${letters}"`;
  });

  readonly names = computed<GeneratedName[]>(() => {
    const culture = this.culture();
    if (!culture) {
      return [];
    }
    const letters = this.appliedLetters().trim();
    return generateNames(culture, {
      count: NAME_COUNT,
      gender: this.selectedGender(),
      kind: this.selectedKind(),
      creativity: this.creativity(),
      letters: letters ? { letters, mode: this.letterMode() } : undefined,
      rng: mulberry32(this.seed())
    });
  });

  private readonly pinnedKeys = computed(() => new Set(this.pinned().map(pin => pinKey(pin))));

  private readonly copyAllFeedback = createCopyFeedback();
  readonly copiedAll = this.copyAllFeedback.copied;
  private readonly copyPinnedFeedback = createCopyFeedback();
  readonly copiedPinned = this.copyPinnedFeedback.copied;
  private readonly copyNameFeedback = createKeyedCopyFeedback<string>();
  readonly copiedName = this.copyNameFeedback.copiedKey;
  private lettersTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.loadState();
    // saved whenever a setting or the pinned list changes; letters only once typing settles
    effect(() => {
      const state: StoredState = {
        packId: this.packId(),
        letters: this.appliedLetters(),
        letterMode: this.letterMode(),
        gender: this.gender(),
        kind: this.kind(),
        creativity: this.creativity(),
        pinned: this.pinned()
      };
      writeJson(STORAGE_KEY, state);
    });
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => clearTimeout(this.lettersTimer));

    this.dataService
      .getNameCultureIndex()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: entries => {
          this.index.set(entries);
          const visible = entries.filter(entry => !entry.hidden);
          if (!visible.some(entry => entry.id === this.packId())) {
            this.packId.set(visible.find(entry => entry.id === DEFAULT_PACK)?.id ?? visible[0]?.id ?? DEFAULT_PACK);
          }
        },
        error: () => showServerError(this.router)
      });
  }

  generate(): void {
    this.seed.set(randomSeed());
  }

  setPack(id: string): void {
    this.packId.set(id);
    this.generate();
  }

  setLetters(value: string): void {
    this.letters.set(value.slice(0, MAX_LETTERS));
    clearTimeout(this.lettersTimer);
    this.lettersTimer = setTimeout(() => this.applyLetters(), LETTERS_SETTLE_MS);
  }

  clearLetters(): void {
    this.letters.set('');
    this.applyLetters();
  }

  // Enter in the letters box: use what's typed now and roll a fresh batch
  submitLetters(): void {
    this.applyLetters();
    this.generate();
  }

  copyName(name: string): void {
    void this.copyNameFeedback.copy(name, name);
  }

  copyAll(): void {
    void this.copyAllFeedback.copy(this.names().map(entry => entry.name).join('\n'));
  }

  copyAllPinned(): void {
    void this.copyPinnedFeedback.copy(this.pinned().map(pin => pin.name).join('\n'));
  }

  isPinned(name: string): boolean {
    return this.pinnedKeys().has(pinKey({ name, pack: this.sourceLabel() }));
  }

  togglePin(name: string): void {
    const pin: PinnedName = { name, pack: this.sourceLabel() };
    const key = pinKey(pin);
    this.pinned.update(list => (list.some(item => pinKey(item) === key) ? list.filter(item => pinKey(item) !== key) : [pin, ...list]));
  }

  unpin(pin: PinnedName): void {
    const key = pinKey(pin);
    this.pinned.update(list => list.filter(item => pinKey(item) !== key));
  }

  private applyLetters(): void {
    clearTimeout(this.lettersTimer);
    this.appliedLetters.set(this.letters());
  }

  private loadCulture(id: string) {
    return this.dataService.getCompiledNameCulture(id).pipe(
      catchError(err => {
        console.error(err);
        showServerError(this.router);
        return of(undefined);
      })
    );
  }

  private loadState(): void {
    const stored = readJson(STORAGE_KEY) as StoredState | undefined;
    if (!stored || typeof stored !== 'object') {
      return;
    }
    if (typeof stored.packId === 'string' && stored.packId) {
      this.packId.set(stored.packId);
    }
    if (typeof stored.letters === 'string') {
      this.letters.set(stored.letters.slice(0, MAX_LETTERS));
      this.appliedLetters.set(this.letters());
    }
    if (LETTER_MODES.includes(stored.letterMode as LetterMode)) {
      this.letterMode.set(stored.letterMode as LetterMode);
    }
    if (stored.gender === 'any' || NAME_GENDERS.includes(stored.gender as never)) {
      this.gender.set(stored.gender as NameGenderFilter);
    }
    if (NAME_KINDS.includes(stored.kind as NameKind)) {
      this.kind.set(stored.kind as NameKind);
    }
    if (CREATIVITY_LEVELS.includes(stored.creativity as Creativity)) {
      this.creativity.set(stored.creativity as Creativity);
    }
    if (Array.isArray(stored.pinned)) {
      this.pinned.set(
        stored.pinned.filter((pin): pin is PinnedName => typeof pin?.name === 'string' && typeof pin?.pack === 'string')
      );
    }
  }
}

function pinKey(pin: PinnedName): string {
  return `${pin.pack}\u0001${pin.name}`;
}
