import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable, of, throwError } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';

import { RawSpell, RawSpellSource, Spell } from 'src/app/models/spell';
import { DndClass, RawClassFeature, RawClassFile, Subclass } from 'src/app/models/dnd-class';
import { Monster, RawMonster, normalizeMonster } from 'src/app/models/monster';
import { Item, RawItem, normalizeItem } from 'src/app/models/item';
import { Ancestry, RawAncestry, normalizeAncestry } from 'src/app/models/ancestry';
import { Background, RawBackground } from 'src/app/models/background';
import { Feat, RawFeat } from 'src/app/models/feat';
import { OtherFeature, RawOtherFeature, hasKnownFeatureType, normalizeOtherFeature } from 'src/app/models/otherFeature';
import { Condition, RawCondition, normalizeCondition } from 'src/app/models/condition';
import { Rule, RawRule, normalizeRule } from 'src/app/models/rule';
import { slugify } from 'src/app/shared/helpers/slug';

const DATA_ROOT = 'assets/data';

@Injectable({
  providedIn: 'root'
})
export class DndDataService {
  private http = inject(HttpClient);
  private cache = new Map<string, Observable<unknown>>();

  getSpells(): Observable<Spell[]> {
    return this.cached('spells', () =>
      forkJoin([
        this.getJson<{ spell: RawSpell[] }>('2024/spells.json'),
        this.getJson<Record<string, RawSpellSource>>('2024/spellSource.json')
      ]).pipe(
        map(([spellsData, spellSource]) =>
          spellsData.spell.map(spell => new Spell(spell, spellSource[spell.name.toLowerCase()]))
        )
      )
    );
  }

  // just names/sources, enough for the class list without pulling every class file
  getClassIndex(): Observable<ClassSummary[]> {
    return this.cached('class-index', () =>
      this.getJson<ClassIndexEntry[]>('2026/classes/index.json').pipe(
        map(entries => entries.map(entry => ({ ...entry, id: slugify(entry.name) })))
      )
    );
  }

  // undefined when the id isn't in the index
  getClass(id: string): Observable<DndClass | undefined> {
    return this.cached(`class:${id}`, () =>
      this.getClassIndex().pipe(
        switchMap(entries => {
          const entry = entries.find(candidate => candidate.id === id);
          if (!entry) {
            return of(undefined);
          }
          return forkJoin({
            file: this.getJson<RawClassFile>(`2026/classes/${entry.file}`),
            brew: this.getClassBrew()
          }).pipe(map(({ file, brew }) => new DndClass(mergeBrewSubclasses([file], brew)[0])));
        })
      )
    );
  }

  getClasses(): Observable<DndClass[]> {
    return this.cached('classes', () =>
      this.getClassIndex().pipe(
        switchMap(entries => (entries.length ? forkJoin(entries.map(entry => this.getClass(entry.id))) : of([]))),
        map(classes => classes.filter((dndClass): dndClass is DndClass => !!dndClass))
      )
    );
  }

  // optional; a missing brew file just means no extra subclasses
  private getClassBrew(): Observable<BrewSubclassesFile> {
    return this.cached('class-brew', () =>
      this.getJson<BrewSubclassesFile>('2026/classes/brew.json').pipe(
        catchError(() => of<BrewSubclassesFile>({ subclass: [], subclassFeature: [] }))
      )
    );
  }

  getMonsters(): Observable<Monster[]> {
    return this.cached('monsters', () =>
      this.getJson<{ monsters: RawMonster[] }>('2023/bestiary.json').pipe(
        map(bestiary => bestiary.monsters.map(normalizeMonster))
      )
    );
  }

  getItems(): Observable<Item[]> {
    return this.cached('items', () =>
      this.getJson<RawItem[]>('2024/items.json').pipe(
        map(items => items.map(normalizeItem).sort((a, b) => a.plainName.localeCompare(b.plainName)))
      )
    );
  }

  getAncestries(): Observable<Ancestry[]> {
    return this.cached('ancestries', () =>
      this.getJson<RawAncestry[]>('2024/ancestry.json').pipe(map(ancestries => ancestries.map(normalizeAncestry)))
    );
  }

  getBackgrounds(): Observable<Background[]> {
    return this.cached('backgrounds', () =>
      this.getJson<RawBackground[]>('2026/backgrounds.json').pipe(
        map(backgrounds => backgrounds.map(bg => new Background(bg)))
      )
    );
  }

  getFeats(): Observable<Feat[]> {
    return this.cached('feats', () => this.loadFeats('2026/feats.json'));
  }

  getEpicBoons(): Observable<Feat[]> {
    return this.cached('epic-boons', () => this.loadFeats('2026/epic-boons.json'));
  }

  getOtherFeatures(): Observable<OtherFeature[]> {
    return this.cached('other-features', () =>
      this.getJson<RawOtherFeature[]>('2026/otherFeatures.json').pipe(
        map(features => features.filter(hasKnownFeatureType).map(normalizeOtherFeature))
      )
    );
  }

  getConditions(): Observable<Condition[]> {
    return this.cached('conditions', () =>
      this.getJson<RawCondition[]>('2026/conditions.json').pipe(
        map(conditions => conditions.map(normalizeCondition).sort((a, b) => a.name.localeCompare(b.name)))
      )
    );
  }

  getRules(): Observable<Rule[]> {
    return this.cached('rules', () =>
      this.getJson<RawRule[]>('2026/rules.json').pipe(
        map(rules => rules.map(normalizeRule).sort((a, b) => a.name.localeCompare(b.name)))
      )
    );
  }

  getMapLocations(): Observable<MapLocationsData> {
    return this.cached('map-locations', () =>
      this.getJson<MapLocationsFile>('brew/mapLocations.json').pipe(map(flattenMapLocations))
    );
  }

  private loadFeats(file: string): Observable<Feat[]> {
    return this.getJson<RawFeat[]>(file).pipe(
      map(feats => feats.map(feat => new Feat(feat)).sort((a, b) => a.name.localeCompare(b.name)))
    );
  }

  private getJson<T>(file: string): Observable<T> {
    return this.http.get<T>(`${DATA_ROOT}/${file}`);
  }

  // a failed load is evicted so the next request retries; callers decide how to handle the error
  private cached<T>(key: string, load: () => Observable<T>): Observable<T> {
    let entry = this.cache.get(key) as Observable<T> | undefined;
    if (!entry) {
      entry = load().pipe(
        catchError(err => {
          this.cache.delete(key);
          return throwError(() => err);
        }),
        shareReplay(1)
      );
      this.cache.set(key, entry);
    }
    return entry;
  }
}

export interface ClassIndexEntry {
  name: string;
  source: string;
  file: string;
}

export interface ClassSummary extends ClassIndexEntry {
  id: string; // matches DndClass.id
}

export interface BrewSubclassesFile {
  subclass?: (Subclass & { className?: string })[];
  subclassFeature?: RawClassFeature[];
}

export function mergeBrewSubclasses(inputClasses: RawClassFile[], brew?: BrewSubclassesFile | null): RawClassFile[] {
  const brewSubclasses = brew?.subclass ?? [];
  const brewFeatures = brew?.subclassFeature ?? [];
  if (!brewSubclasses.length && !brewFeatures.length) {
    return inputClasses;
  }

  const subclassesByClass = groupByClassName(brewSubclasses);
  const featuresByClass = groupByClassName(brewFeatures);

  return inputClasses.map(inClass => {
    const className = String(inClass?.class?.[0]?.name || '').trim().toLowerCase();
    const extraSubs = subclassesByClass.get(className);
    const extraFeats = featuresByClass.get(className);
    if (!extraSubs?.length && !extraFeats?.length) {
      return inClass;
    }
    return {
      ...inClass,
      subclass: [...(inClass.subclass || []), ...(extraSubs || [])],
      subclassFeature: [...(inClass.subclassFeature || []), ...(extraFeats || [])]
    };
  });
}

function groupByClassName<T extends { className?: string }>(entries: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const entry of entries) {
    const key = String(entry.className || '').trim().toLowerCase();
    if (!key) {
      continue;
    }
    const list = grouped.get(key) ?? [];
    list.push(entry);
    grouped.set(key, list);
  }
  return grouped;
}

// [name, x, y] in world-image pixels
export type MapCoordEntry = [string, number, number];

export const MAP_LABEL_KINDS = ['continent', 'country', 'region', 'water', 'mountains', 'forest'] as const;
export type MapLabelKind = (typeof MAP_LABEL_KINDS)[number];

// a name drawn onto the map itself that scales (vs. a city/town which doesn't)
export interface MapLabel {
  name: string;
  kind: MapLabelKind;
  // letter height in world-image pixels
  size: number;
  // one point centers the label there; multiple points make a line or curve for the word to follow
  path: [number, number][];
}

export interface MapLocationsData {
  labels: MapLabel[];
  cities: MapCoordEntry[];
  towns: MapCoordEntry[];
  shizomi: MapCoordEntry[];
}

// brew/mapLocations.json groups everything by campaign region for easier editing
// eso this smashes them back into a flat list to draw
export type MapLocationsFile = Record<string, Partial<MapLocationsData>>;

export function flattenMapLocations(file: MapLocationsFile): MapLocationsData {
  const groups = Object.values(file);
  return {
    labels: groups.flatMap(group => group.labels ?? []),
    cities: groups.flatMap(group => group.cities ?? []),
    towns: groups.flatMap(group => group.towns ?? []),
    shizomi: groups.flatMap(group => group.shizomi ?? [])
  };
}
