import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Params, RouterModule } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import {
  faArrowRight,
  faBook,
  faBookOpen,
  faBrain,
  faBurst,
  faCircleDot,
  faDragon,
  faExclamation,
  faGhost,
  faMapLocationDot,
  faPersonRunning,
  faSearch,
  faShieldHalved,
  faShuffle,
  faThumbtack,
  faUser,
  faWandSparkles
} from '@fortawesome/free-solid-svg-icons';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { faSuperpowers } from '@fortawesome/free-brands-svg-icons';

import { Condition } from 'src/app/models/condition';
import { BookshelfComponent } from 'src/app/shared/eggs/bookshelf/bookshelf.component';
import { GazetteerEntry } from 'src/app/models/gazetteer';
import { DEFAULT_PLACE_TYPE, MapLocationsData, mapEntryId, mapKindLabel } from 'src/app/models/map-location';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { readJson } from 'src/app/shared/helpers/storage';
import { classSvgMask, conditionSvgMask } from 'src/app/shared/helpers/svg-icons';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { QuickSearchService } from 'src/app/shared/quick-search/quick-search.service';
import { BookmarksService } from 'src/app/shared/services/bookmarks.service';
import { ClassSummary, DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ThemeService } from 'src/app/shared/services/theme.service';

// Matches the storage keys in character-builder and encounter-builder so the resume bar
// only appears when something is actually saved.
const CHARACTER_STORAGE_KEY = 'eotcc_character_builder_v1';
const ENCOUNTERS_STORAGE_KEY = 'eotcc_encounters_v1';

interface QuickShortcut {
  label: string;
  route: string;
  queryParams?: Params;
}

interface LookupCard {
  title: string;
  route: string;
  icon: IconDefinition;
  shortcuts: readonly QuickShortcut[];
}

interface FeaturedPlace {
  id: string;
  name: string;
  subtitle: string;
  summary: string;
  facts: readonly [string, string][];
}

interface StoredCharacterDraft {
  name?: string;
  background?: string;
  originFeat?: string;
  extendedRange?: boolean;
  stats?: { base?: number; bonus?: number }[];
}

const CONDITION_FALLBACK_ICONS: Readonly<Record<string, IconDefinition>> = {
  dazed: faBurst,
  dominated: faBrain,
  possessed: faGhost,
  surprised: faExclamation,
  turned: faPersonRunning
};

const LOOKUP_CARDS: readonly LookupCard[] = [
  {
    title: 'Spells',
    route: '/spells',
    icon: faWandSparkles,
    shortcuts: [
      { label: 'Cantrips', route: '/spells', queryParams: { levels: '0' } },
      { label: 'Rituals', route: '/spells', queryParams: { ritual: '1' } },
      { label: 'Concentration', route: '/spells', queryParams: { conc: '1' } }
    ]
  },
  {
    title: 'Bestiary',
    route: '/bestiary',
    icon: faDragon,
    shortcuts: [
      { label: 'Encounter Builder', route: '/encounter-builder' },
      { label: 'CR 0–4', route: '/bestiary', queryParams: { crMax: '4' } },
      { label: 'Spellcasters', route: '/bestiary', queryParams: { spell: '1' } },
      { label: 'Legendary', route: '/bestiary', queryParams: { leg: '1' } }
    ]
  },
  {
    title: 'Items',
    route: '/items',
    icon: faShieldHalved,
    shortcuts: [
      { label: 'Hoard Builder', route: '/hoard-builder' },
      { label: 'Magic Items', route: '/items', queryParams: { cat: 'magic' } },
      { label: 'Weapons', route: '/items', queryParams: { cat: 'weapons' } },
      { label: 'Armor', route: '/items', queryParams: { cat: 'armor' } },
      { label: 'Gear', route: '/items', queryParams: { cat: 'normal' } }
    ]
  },
  {
    title: 'Rules & Options',
    route: '/rules',
    icon: faBookOpen,
    shortcuts: [
      { label: 'Rules', route: '/rules' },
      { label: 'Feats', route: '/feats' },
      { label: 'Ancestries', route: '/ancestries' },
      { label: 'Backgrounds', route: '/backgrounds' },
      { label: 'Misc. Features', route: '/other-features' }
    ]
  }
];

function countSavedEncounters(): number {
  const stored = readJson(ENCOUNTERS_STORAGE_KEY);
  return Array.isArray(stored) ? stored.length : 0;
}

function readCharacterDraftLabel(): string | null {
  const raw = readJson(CHARACTER_STORAGE_KEY);
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const draft = raw as StoredCharacterDraft;
  const hasStats =
    Array.isArray(draft.stats) &&
    draft.stats.some(stat => (stat.base ?? 8) !== 8 || (stat.bonus ?? 0) !== 0);
  const name = typeof draft.name === 'string' ? draft.name.trim() : '';
  const hasChanges = Boolean(name || draft.background || draft.originFeat || draft.extendedRange || hasStats);
  if (!hasChanges) {
    return null;
  }
  return name ? `Character: ${name}` : 'Character Draft';
}

function buildFeaturedPlaces(
  locations: MapLocationsData,
  gazetteer: ReadonlyMap<string, GazetteerEntry>
): FeaturedPlace[] {
  const seen = new Set<string>();
  const out: FeaturedPlace[] = [];

  const addEntry = (rawName: string, kindLabel: string, region: string) => {
    const id = mapEntryId(rawName);
    const lore = seen.has(id) ? undefined : gazetteer.get(id);
    if (!lore?.summary) {
      return;
    }
    seen.add(id);
    const name = rawName.replace(/\n/g, ' ');
    out.push({
      id,
      name,
      subtitle: region !== name ? `${kindLabel} · ${region}` : kindLabel,
      summary: lore.summary,
      facts: Object.entries(lore.facts ?? {}).slice(0, 2)
    });
  };

  for (const place of locations.places) {
    if (!place.hidden) {
      addEntry(place.name, mapKindLabel(place.type ?? DEFAULT_PLACE_TYPE[place.kind]), place.region);
    }
  }
  for (const label of locations.labels) {
    addEntry(label.name, mapKindLabel(label.kind), label.region);
  }

  return out;
}

@Component({
  imports: [RouterModule, IconComponent, RichTextPipe, BookshelfComponent],
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HomeComponent {
  readonly faSearch = faSearch;
  readonly faBook = faBook;
  readonly faThumbtack = faThumbtack;
  readonly faDragon = faDragon;
  readonly faUser = faUser;
  readonly faArrowRight = faArrowRight;
  readonly faMapLocationDot = faMapLocationDot;
  readonly faShuffle = faShuffle;
  readonly faSuperpowers = faSuperpowers;

  readonly lookupCards = LOOKUP_CARDS;
  readonly classSvgMask = classSvgMask;
  readonly conditionSvgMask = conditionSvgMask;

  private readonly data = inject(DndDataService);
  readonly quickSearch = inject(QuickSearchService);
  readonly bookmarks = inject(BookmarksService);
  readonly themeService = inject(ThemeService);

  readonly savedEncountersCount = countSavedEncounters();
  readonly characterDraftLabel = readCharacterDraftLabel();
  readonly hasResumeItems = computed(
    () => this.bookmarks.count() > 0 || this.savedEncountersCount > 0 || this.characterDraftLabel !== null
  );

  // Only pulls the tiny class index, never the per-class JSON files
  readonly classes = toSignal(
    this.data.getClassIndex().pipe(catchError(() => of<ClassSummary[]>([]))),
    { initialValue: [] }
  );

  // All conditions and combat statuses from conditions.json (excluding diseases)
  readonly conditions = toSignal(
    this.data.getConditions().pipe(
      map(list => list.filter(entry => entry.type !== 'disease')),
      catchError(() => of<Condition[]>([]))
    ),
    { initialValue: [] }
  );

  readonly featuredPool = toSignal(
    forkJoin({
      locations: this.data.getMapLocations().pipe(catchError(() => of<MapLocationsData>({ labels: [], places: [] }))),
      gazetteer: this.data.getGazetteer().pipe(catchError(() => of(new Map<string, GazetteerEntry>())))
    }).pipe(map(({ locations, gazetteer }) => buildFeaturedPlaces(locations, gazetteer))),
    { initialValue: [] as FeaturedPlace[] }
  );

  private readonly pickedPlaceIndex = signal<number | null>(null);
  private readonly initialSeed = Math.random();

  private readonly featuredIndex = computed(() => {
    const len = this.featuredPool().length;
    if (!len) {
      return -1;
    }
    const explicit = this.pickedPlaceIndex();
    return explicit !== null ? explicit % len : Math.floor(this.initialSeed * len);
  });

  readonly featuredPlace = computed<FeaturedPlace | null>(() => {
    const idx = this.featuredIndex();
    return idx >= 0 ? this.featuredPool()[idx] : null;
  });

  conditionFallbackIcon(id: string): IconDefinition {
    return CONDITION_FALLBACK_ICONS[id] ?? faCircleDot;
  }

  shufflePlace(): void {
    const len = this.featuredPool().length;
    if (len <= 1) {
      return;
    }
    const current = this.featuredIndex();
    let next = Math.floor(Math.random() * len);
    if (next === current) {
      next = (current + 1) % len;
    }
    this.pickedPlaceIndex.set(next);
  }
}
