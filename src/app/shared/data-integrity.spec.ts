import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { WORLD_HEIGHT, WORLD_WIDTH } from 'src/app/controllers/hexmap/map-config';
import { DndClass } from 'src/app/models/dnd-class';
import { GAZETTEER_FIELDS, GazetteerFile } from 'src/app/models/gazetteer';
import { MAP_LABEL_KINDS, MAP_PLACE_TYPES, MapLocationsFile, flattenMapLocations, mapEntryId } from 'src/app/models/map-location';
import { spellSchool } from 'src/app/models/spell';
import { crXpMap } from './helpers/monster/experienceMaps';
import { mergeBrewSubclasses } from './services/dnd-data.service';

const readJson = (relativePath: string): any => {
  const fullPath = resolve(process.cwd(), 'src/assets/data', relativePath);
  return JSON.parse(readFileSync(fullPath, 'utf8'));
};

// map positions are world-image pixels, or local-map pixels for a group with its own map (whose size
// comes from source art outside the repo, so only the lower bound is checked there)
const isOnMap = (x: unknown, y: unknown, mapId?: string) =>
  typeof x === 'number' &&
  typeof y === 'number' &&
  x >= 0 &&
  y >= 0 &&
  (mapId !== undefined || (x <= WORLD_WIDTH && y <= WORLD_HEIGHT));

describe('JSON data asset integrity', () => {
  it('validates 2024/spells.json entries and school codes', () => {
    const data = readJson('2024/spells.json');
    expect(Array.isArray(data.spell)).toBe(true);
    expect(data.spell.length).toBeGreaterThan(0);

    const validSchools = new Set(Object.keys(spellSchool));
    for (const spell of data.spell) {
      expect(typeof spell.name).toBe('string');
      expect(spell.name.trim().length).toBeGreaterThan(0);
      expect(validSchools.has(spell.school)).toBe(true);
      expect(spell.level).toBeDefined();
    }
  });

  it('validates 2026/classes/index.json and per-class entries', () => {
    const index = readJson('2026/classes/index.json');
    expect(Array.isArray(index)).toBe(true);
    expect(index.length).toBeGreaterThan(0);

    const existingShortNamesByClass = new Map<string, Set<string>>();
    for (const meta of index) {
      expect(typeof meta.file).toBe('string');
      const entry = readJson(`2026/classes/${meta.file}`);
      expect(Array.isArray(entry.class)).toBe(true);
      expect(entry.class[0]?.name).toBeTruthy();
      expect(Array.isArray(entry.classFeature)).toBe(true);
      existingShortNamesByClass.set(
        entry.class[0].name,
        new Set((entry.subclass || []).map((s: any) => s.shortName))
      );
    }

    const brew = readJson('2026/classes/brew.json');
    expect(Array.isArray(brew.subclass)).toBe(true);
    expect(Array.isArray(brew.subclassFeature)).toBe(true);
    expect(brew.subclass.length).toBeGreaterThan(0);

    const brewKeys = new Set<string>();
    for (const sub of brew.subclass) {
      const existing = existingShortNamesByClass.get(sub.className);
      expect(existing, `Unknown brew target class: ${sub.className}`).toBeDefined();
      expect(existing!.has(sub.shortName), `Duplicate shortName "${sub.shortName}" on ${sub.className}`).toBe(false);
      const key = `${sub.className}|${sub.shortName}`;
      expect(brewKeys.has(key), `Duplicate brew subclass key: ${key}`).toBe(false);
      brewKeys.add(key);
      expect(sub.source).toBe('BREW');
      expect(sub.edition).toBe('brew');
    }

    const featureCountBySub = new Map<string, number>();
    for (const feat of brew.subclassFeature) {
      const key = `${feat.className}|${feat.subclassShortName}`;
      expect(brewKeys.has(key), `Orphan brew feature "${feat.name}" for ${key}`).toBe(true);
      expect(typeof feat.level).toBe('number');
      expect(Array.isArray(feat.entries)).toBe(true);
      expect(feat.entries.length).toBeGreaterThan(0);
      featureCountBySub.set(key, (featureCountBySub.get(key) ?? 0) + 1);
    }

    for (const key of brewKeys) {
      expect(featureCountBySub.get(key) ?? 0, `Brew subclass ${key} has no features`).toBeGreaterThan(0);
    }

    const rawClasses = index.map((meta: any) => readJson(`2026/classes/${meta.file}`));
    for (const raw of mergeBrewSubclasses(rawClasses, brew)) {
      const cls = new DndClass(raw);
      const ids = [...cls.classFeature, ...cls.subclassFeature].map(f => f.id);
      expect(new Set(ids).size, `Duplicate feature ids in ${cls.name}`).toBe(ids.length);
    }
  });

  it('validates 2023/bestiary.json monsters and CR values', () => {
    const data = readJson('2023/bestiary.json');
    expect(Array.isArray(data.monsters)).toBe(true);
    expect(data.monsters.length).toBeGreaterThan(0);

    const validCrs = new Set([...crXpMap.map(entry => entry.cr), 'N/A']);
    for (const monster of data.monsters) {
      expect(typeof monster.name).toBe('string');
      expect(monster.name.trim().length).toBeGreaterThan(0);
      const baseCr = typeof monster.cr === 'string' && monster.cr.includes('(')
        ? monster.cr.split(' (')[0]
        : String(monster.cr);
      expect(validCrs.has(baseCr)).toBe(true);
    }
  });

  it('validates items, ancestry, and 2026 feats, epic-boons, backgrounds, otherFeatures, conditions, and rules', () => {
    const files = [
      '2024/items.json',
      '2024/ancestry.json',
      '2026/feats.json',
      '2026/epic-boons.json',
      '2026/backgrounds.json',
      '2026/otherFeatures.json',
      '2026/conditions.json',
      '2026/rules.json'
    ];
    for (const file of files) {
      const list = readJson(file);
      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBeGreaterThan(0);
      for (const item of list) {
        expect(typeof item.name).toBe('string');
        expect(item.name.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('validates brew/mapLocations.json places sit on their map', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    for (const [group, lists] of Object.entries(file)) {
      for (const key of Object.keys(lists)) {
        expect(['map', 'labels', 'cities', 'towns', 'places'], `${group}.${key}`).toContain(key);
      }
      if (lists.map !== undefined) {
        expect(typeof lists.map, `${group}.map`).toBe('string');
      }
    }
    const mapData = flattenMapLocations(file);
    expect(mapData.labels.length).toBeGreaterThan(0);
    for (const { name, kind, size, path, mapId } of mapData.labels) {
      expect(typeof name).toBe('string');
      expect(MAP_LABEL_KINDS, name).toContain(kind);
      expect(size, name).toBeGreaterThan(0);
      expect(path.length, name).toBeGreaterThan(0);
      for (const [x, y] of path) {
        expect(isOnMap(x, y, mapId), `${name} at [${x}, ${y}]`).toBe(true);
      }
    }
    for (const { name, x, y, type, region, mapId } of mapData.places) {
      expect(typeof name).toBe('string');
      expect(region.length, name).toBeGreaterThan(0);
      expect(isOnMap(x, y, mapId), `${name} at [${x}, ${y}]`).toBe(true);
      if (type !== undefined) {
        expect(MAP_PLACE_TYPES, name).toContain(type);
      }
    }
  });

  it('gives every brew/mapLocations.json label and place its own id', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    const owners = new Map<string, string[]>();
    for (const [group, lists] of Object.entries(file)) {
      const places = [...(lists.cities ?? []), ...(lists.towns ?? []), ...(lists.places ?? [])];
      const names = [...(lists.labels ?? []).map(label => label.name), ...places.map(([name]) => name)];
      for (const name of names) {
        const id = mapEntryId(name);
        owners.set(id, [...(owners.get(id) ?? []), `${group}: ${name.replace(/\n/g, ' ')}`]);
      }
    }
    const duplicates = [...owners]
      .filter(([, names]) => names.length > 1)
      .map(([id, names]) => `${id} (${names.join(', ')})`);
    expect(duplicates).toEqual([]);
  });

  // a local map opens from the world place whose id matches its key in scripts/map-sources.json,
  // so renaming the place (or the key) would quietly drop the place card's map link
  it('links every local map in scripts/map-sources.json to a world place and back', () => {
    const sources = JSON.parse(readFileSync(resolve(process.cwd(), 'scripts/map-sources.json'), 'utf8'));
    const localIds = Object.keys(sources.locals ?? {});
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    const worldPlaceIds = new Set(
      flattenMapLocations(file)
        .places.filter(entry => !entry.mapId)
        .map(entry => mapEntryId(entry.name))
    );
    for (const id of localIds) {
      expect(worldPlaceIds.has(id), `local map "${id}" has no world place with that id`).toBe(true);
    }
    for (const [group, lists] of Object.entries(file)) {
      if (lists.map !== undefined) {
        expect(localIds, `${group}.map`).toContain(lists.map);
      }
    }
  });

  it('gives brew/gazetteer.json entries only to map labels and places, in the expected shape', () => {
    const gazetteer: GazetteerFile = readJson('brew/gazetteer.json');
    const { labels, places } = flattenMapLocations(readJson('brew/mapLocations.json'));
    const mapIds = new Set([...labels, ...places].map(entry => mapEntryId(entry.name)));
    expect(typeof gazetteer.regions).toBe('object');
    const seen = new Set<string>();
    for (const [region, group] of Object.entries(gazetteer.regions)) {
      expect(typeof group, region).toBe('object');
      for (const [name, entry] of Object.entries(group)) {
        const id = mapEntryId(name);
        expect(mapIds.has(id), `gazetteer "${region}.${name}" isn't a label or place in mapLocations.json`).toBe(true);
        expect(seen.has(id), `duplicate gazetteer entry for "${name}"`).toBe(false);
        seen.add(id);
        for (const key of Object.keys(entry)) {
          expect(GAZETTEER_FIELDS, `${region}.${name}.${key}`).toContain(key);
        }
        if (entry.summary !== undefined) {
          expect(typeof entry.summary, `${region}.${name}.summary`).toBe('string');
        }
        for (const [fact, value] of Object.entries(entry.facts ?? {})) {
          expect(typeof value, `${region}.${name}.facts.${fact}`).toBe('string');
        }
        if (entry.entries !== undefined) {
          expect(Array.isArray(entry.entries), `${region}.${name}.entries`).toBe(true);
        }
      }
    }
  });
});
