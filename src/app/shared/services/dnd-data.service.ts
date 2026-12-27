import { Injectable, inject, isDevMode } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { forkJoin, Observable, of, throwError } from 'rxjs';
import { catchError, map, shareReplay, switchMap } from 'rxjs/operators';

import { RawSpell, RawSpellSource, Spell, normalizeSpell } from 'src/app/models/spell';
import { DndClass, RawClassFeature, RawClassFile, Subclass, normalizeClass } from 'src/app/models/dnd-class';
import { Entry } from 'src/app/models/entry';
import type { AbilitySource } from 'src/app/models/monster-creator';
import { Monster, RawMonster, normalizeMonster } from 'src/app/models/monster';
import { Item, RawItem, isItem, normalizeItem } from 'src/app/models/item';
import { Ancestry, RawAncestry, normalizeAncestry } from 'src/app/models/ancestry';
import { Background, RawBackground, normalizeBackground } from 'src/app/models/background';
import { Feat, RawFeat, normalizeFeat } from 'src/app/models/feat';
import { OtherFeature, RawOtherFeature, hasKnownFeatureType, normalizeOtherFeature } from 'src/app/models/other-feature';
import { Condition, RawCondition, normalizeCondition } from 'src/app/models/condition';
import { Rule, RawRule, normalizeRule } from 'src/app/models/rule';
import { MAP_ROOT, MapLocal, MapLocationsData, MapLocationsFile, MapRegion, flattenMapLocations } from 'src/app/models/map-location';
import { GazetteerEntry, GazetteerIndexEntry, GazetteerRegionFile, gazetteerById } from 'src/app/models/gazetteer';
import { LoreArticle, LoreSummary } from 'src/app/models/lore';
import type { TreasureNames } from 'src/app/models/treasure';
import { CompiledCulture, NameCultureFile, NameCultureIndexEntry, compileCulture } from 'src/app/models/name-generator';
import { parseJsonc } from 'src/app/shared/helpers/jsonc';
import { slugify } from 'src/app/shared/helpers/text';

const DATA_ROOT = 'assets/data';

export const RULE_FILES = ['2026/rules.json', '2026/skills.json', '2026/senses.json', '2026/weaponMasteries.json'];

@Injectable({
  providedIn: 'root'
})
export class DndDataService {
  private http = inject(HttpClient);
  private cache = new Map<string, Observable<unknown>>();
  // name packs compiled so far, shared so a base like Aerth Common compiles once for every pack built on it
  private compiledNames = new Map<string, CompiledCulture>();

  getSpells(): Observable<Spell[]> {
    return this.cached('spells', () =>
      forkJoin([
        this.getJson<{ spell: RawSpell[] }>('2024/spells.json'),
        this.getJson<Record<string, RawSpellSource>>('2024/spellSource.json')
      ]).pipe(
        map(([spellsData, spellSource]) =>
          spellsData.spell.map(spell => normalizeSpell(spell, spellSource[spell.name.toLowerCase()]))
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
          }).pipe(map(({ file, brew }) => normalizeClass(mergeBrewSubclasses([file], brew)[0])));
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
        catchError((err: HttpErrorResponse) =>
          err.status === 404 ? of<BrewSubclassesFile>({ subclass: [], subclassFeature: [] }) : throwError(() => err)
        )
      )
    );
  }

  getMonsters(): Observable<Monster[]> {
    return this.cached('monsters', () =>
      this.getBestiaryIndex().pipe(
        switchMap(books => (books.length ? forkJoin(books.map(book => this.getJson<RawMonster[]>(`2026/bestiary/${book.file}`))) : of([]))),
        map(files => files.flat().map(normalizeMonster).sort((a, b) => a.name.localeCompare(b.name)))
      )
    );
  }

  // creature abilities only available under npm start locally
  getLocalAbilities(): Observable<AbilitySource[]> {
    if (!isDevMode()) {
      return of([]);
    }
    return this.cached('local-abilities', () =>
      this.http.get<AbilitySource[]>('assets/local/conflux.json').pipe(catchError(() => of<AbilitySource[]>([])))
    );
  }

  // a monster's description; its book's lore loads the first time one is asked for
  getMonsterLore(monster: Monster): Observable<Entry[]> {
    return this.getBestiaryIndex().pipe(
      switchMap(books => {
        const book = books.find(candidate => candidate.source === monster.source);
        return book && monster.hasLore ? this.getBestiaryLore(book.file) : of<Record<string, Entry[]>>({});
      }),
      map(lore => lore[monster.id] ?? [])
    );
  }

  private getBestiaryIndex(): Observable<BestiaryIndexEntry[]> {
    return this.cached('bestiary-index', () => this.getJson<BestiaryIndexEntry[]>('2026/bestiary/index.json'));
  }

  private getBestiaryLore(file: string): Observable<Record<string, Entry[]>> {
    return this.cached(`bestiary-lore:${file}`, () => this.getJson<Record<string, Entry[]>>(`2026/bestiary/lore/${file}`));
  }

  getItems(): Observable<Item[]> {
    return this.cached('items', () =>
      this.getJson<RawItem[]>('2024/items.json').pipe(
        map(items => items.filter(isItem).map(normalizeItem).sort((a, b) => a.plainName.localeCompare(b.plainName)))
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
        map(backgrounds => backgrounds.map(bg => normalizeBackground(bg)))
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

  // the rules glossary, plus the skills, senses and weapon masteries listed with it
  getRules(): Observable<Rule[]> {
    return this.cached('rules', () =>
      forkJoin(RULE_FILES.map(file => this.getJson<RawRule[]>(file))).pipe(
        map(files => files.flat().map(normalizeRule).sort((a, b) => a.name.localeCompare(b.name)))
      )
    );
  }

  // flavour names for rolled valuables, by kind and rarity
  getTreasureNames(): Observable<TreasureNames> {
    return this.cached('treasure-names', () => this.getJson<TreasureNames>('brew/treasures.json'));
  }

  // the name packs on offer; each pack's samples load only when it's picked
  getNameCultureIndex(): Observable<NameCultureIndexEntry[]> {
    return this.cached('name-index', () => this.getJson<NameCultureIndexEntry[]>('brew/names/index.json'));
  }

  // a pack ready to generate from, compiled once per session
  getCompiledNameCulture(id: string): Observable<CompiledCulture> {
    return this.cached(`name-compiled:${id}`, () =>
      this.loadNameTree(id, new Set()).pipe(map(files => compileCulture(id, files, this.compiledNames)))
    );
  }

  // undefined when the id isn't in the index
  private getNameCulture(id: string): Observable<NameCultureFile | undefined> {
    return this.cached(`name:${id}`, () =>
      this.getNameCultureIndex().pipe(
        switchMap(entries => {
          const entry = entries.find(candidate => candidate.id === id);
          return entry ? this.getJsonc<NameCultureFile>(`brew/names/${entry.file}`) : of(undefined);
        })
      )
    );
  }

  // a pack's file and every base it builds on, by id; errors when one is missing
  // `seen` stops shared bases loading twice and keeps a cycle from recursing forever (compileCulture reports it)
  private loadNameTree(id: string, seen: Set<string>): Observable<Map<string, NameCultureFile>> {
    if (seen.has(id)) {
      return of(new Map());
    }
    seen.add(id);
    return this.getNameCulture(id).pipe(
      switchMap(file => {
        if (!file) {
          return throwError(() => new Error(`Unknown name pack "${id}"`));
        }
        const bases = file.bases ?? [];
        const own = new Map([[id, file]]);
        if (!bases.length) {
          return of(own);
        }
        return forkJoin(bases.map(base => this.loadNameTree(base.id, seen))).pipe(
          map(trees => new Map([...own, ...trees.flatMap(tree => [...tree])]))
        );
      })
    );
  }

  getMapLocations(): Observable<MapLocationsData> {
    return this.cached('map-locations', () =>
      this.getJson<MapLocationsFile>('brew/mapLocations.json').pipe(map(flattenMapLocations))
    );
  }

  // lore for map entries, keyed by map entry id; loaded apart from the map so it never holds up drawing it
  getGazetteer(): Observable<ReadonlyMap<string, GazetteerEntry>> {
    return this.cached('gazetteer', () =>
      this.getJson<GazetteerIndexEntry[]>('brew/gazetteer/index.json').pipe(
        switchMap(entries =>
          entries.length
            ? forkJoin(entries.map(entry => this.getJson<GazetteerRegionFile>(`brew/gazetteer/${entry.file}`)))
            : of([])
        ),
        map(gazetteerById)
      )
    );
  }

  // generated regional/local map manifests; cached so returning to /map doesn't refetch them
  getMapRegions(): Observable<MapRegion[]> {
    return this.cached('map-regions', () => this.http.get<MapRegion[]>(`${MAP_ROOT}/regions.json`));
  }

  getMapLocals(): Observable<MapLocal[]> {
    return this.cached('map-locals', () => this.http.get<MapLocal[]>(`${MAP_ROOT}/locals.json`));
  }

  // catalog of compiled lore articles; bodies load on demand when an article opens
  getLoreIndex(): Observable<LoreSummary[]> {
    return this.cached('lore-index', () => this.getJson<LoreSummary[]>('brew/lore/index.json'));
  }

  // undefined when the slug isn't in the lore index
  getLoreArticle(id: string): Observable<LoreArticle | undefined> {
    return this.cached(`lore:${id}`, () =>
      this.getLoreIndex().pipe(
        switchMap(entries => {
          const entry = entries.find(candidate => candidate.id === id);
          if (!entry) {
            return of(undefined);
          }
          return this.getJson<LoreArticle>(`brew/lore/${entry.id}.json`);
        })
      )
    );
  }

  private loadFeats(file: string): Observable<Feat[]> {
    return this.getJson<RawFeat[]>(file).pipe(
      map(feats => feats.map(feat => normalizeFeat(feat)).sort((a, b) => a.name.localeCompare(b.name)))
    );
  }

  private getJson<T>(file: string): Observable<T> {
    return this.http.get<T>(`${DATA_ROOT}/${file}`);
  }

  // for hand-written data with comments (.jsonc); fetched as text so the server's content type doesn't matter
  private getJsonc<T>(file: string): Observable<T> {
    return this.http.get(`${DATA_ROOT}/${file}`, { responseType: 'text' }).pipe(map(text => parseJsonc(text) as T));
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

export interface BestiaryIndexEntry {
  name: string; // the book's title
  source: string;
  file: string;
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
