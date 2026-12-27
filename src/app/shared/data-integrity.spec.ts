import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

import { MAX_ZOOM, WORLD_HEIGHT, WORLD_WIDTH } from 'src/app/pages/hexmap/map-config';
import { normalizeClass } from 'src/app/models/dnd-class';
import { isItem, normalizeItem } from 'src/app/models/item';
import { GAZETTEER_FIELDS, GazetteerIndexEntry, GazetteerRegionFile } from 'src/app/models/gazetteer';
import {
  MAP_LABEL_KINDS,
  MAP_PLACE_EFFECTS,
  MAP_PLACE_TYPES,
  MapLocationsFile,
  flattenMapLocations,
  mapEntryId
} from 'src/app/models/map-location';
import { NAME_KINDS, NameCultureFile, NameCultureIndexEntry, availableKinds, compileCulture, generateNames, mulberry32 } from 'src/app/models/name-generator';
import { poolForToken, templateTokens } from 'src/app/models/name-generator/culture';
import { usableTemplates } from 'src/app/models/name-generator/generate';
import { DAMAGE_TYPES } from 'src/app/pages/compendium/spells/spell-filters';
import { capitalize, extractEntryText } from 'src/app/shared/helpers/format.utils';
import { parseJsonc } from 'src/app/shared/helpers/jsonc';
import { slugify } from 'src/app/shared/helpers/text';
import { normalizeRule, ruleTypeLabel } from 'src/app/models/rule';
import { spellSchool } from 'src/app/models/spell';
import { crXpMap } from './helpers/monster/experienceMaps';
import { RULE_FILES, mergeBrewSubclasses } from './services/dnd-data.service';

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

  // the filters and pills rely on these tags, so they have to keep up with edits to the text
  it('keeps spell save, attack and damage tags in step with the spell text', () => {
    // a stat block, 'other than', or the triggering damage decides the type
    const typeNotInText = new Set(['Animate Objects', 'Expose Weakness', 'Absorb Elements']);
    // not forced on a target: the DM's weather table
    const environmentalSave = new Set(['Alter Weather']);

    const problems: string[] = [];
    for (const spell of readJson('2024/spells.json').spell) {
      const text = extractEntryText([spell.entries.filter((entry: any) => entry.type !== 'inset'), spell.entriesHigherLevel]);
      const check = (label: string, tagged: boolean, expected: boolean) => {
        if (tagged !== expected) {
          problems.push(`${spell.name}: ${label} is ${tagged ? 'tagged but not in the text' : 'in the text but not tagged'}`);
        }
      };

      check('melee spell attack', !!spell.spellAttack?.includes('M'), /melee spell attack/i.test(text));
      check('ranged spell attack', !!spell.spellAttack?.includes('R'), /ranged spell attack/i.test(text));
      if (!environmentalSave.has(spell.name)) {
        for (const ability of ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']) {
          const forced = new RegExp(`(makes?|on|with|or|fails) (a|an|another) (DC \\d+ |successful )?(\\w+ or )?${ability} (or \\w+ )?sav(e|ing throw)`, 'i');
          check(`${ability} save`, !!spell.savingThrow?.includes(ability), forced.test(text));
        }
      }
      for (const type of spell.damageInflict ?? []) {
        check(`${type} damage`, true, typeNotInText.has(spell.name) || new RegExp(`\\b${type}\\b`, 'i').test(text));
      }
      for (const [, type] of text.matchAll(/\d+d\d+(?: [+-] \d+)? (\w+) damage/gi)) {
        if (DAMAGE_TYPES.includes(capitalize(type.toLowerCase()))) {
          check(`${type} damage`, !!spell.damageInflict?.includes(type.toLowerCase()), true);
        }
      }
    }
    expect(problems).toEqual([]);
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
      const cls = normalizeClass(raw);
      const ids = [...cls.classFeature, ...cls.subclassFeature].map(f => f.id);
      expect(new Set(ids).size, `Duplicate feature ids in ${cls.name}`).toBe(ids.length);
    }
  });

  it('validates every 2026/bestiary book, its CR values and its lore', () => {
    const books = readJson('2026/bestiary/index.json');
    const monsters = books.flatMap((book: any) => {
      const list = readJson(`2026/bestiary/${book.file}`);
      if (book.source !== 'BREW') {
        expect(list.length, book.file).toBeGreaterThan(0);
      }
      expect(list.every((monster: any) => monster.source === book.source), book.file).toBe(true);

      const withLore = list.filter((monster: any) => monster.hasLore).map((monster: any) => slugify(monster.name));
      const lore = withLore.length ? readJson(`2026/bestiary/lore/${book.file}`) : {};
      expect(Object.keys(lore).sort(), `${book.file} lore`).toEqual(withLore.sort());
      return list;
    });

    const ids = monsters.map((monster: any) => slugify(monster.name));
    expect(ids.filter((id: string, index: number) => ids.indexOf(id) !== index)).toEqual([]);

    const validCrs = new Set([...crXpMap.map(entry => entry.cr), 'N/A']);
    for (const monster of monsters) {
      expect(typeof monster.name).toBe('string');
      expect(monster.name.trim().length).toBeGreaterThan(0);
      expect(validCrs.has(monster.cr), `${monster.name} CR`).toBe(true);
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
      ...RULE_FILES
    ];
    for (const file of files) {
      const list = readJson(file);
      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBeGreaterThan(0);
      // items.json opens with the price scale
      const entries = file === '2024/items.json' ? list.slice(1) : list;
      for (const item of entries) {
        expect(typeof item.name).toBe('string');
        expect(item.name.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('gives every item a type label, price, poison delivery type, and consumable flag where expected', () => {
    const items = readJson('2024/items.json').filter(isItem).map(normalizeItem);
    for (const item of items) {
      expect(item.typeLabel, `${item.name} has no type label`).not.toBe('');
      if (['P', 'SC', 'EXP', 'FD'].includes(item.type ?? '')) {
        expect(item.consumable, `${item.name} should be consumable`).toBe(true);
      }
      if (item.poison) {
        expect(item.poisonTypes?.length, `${item.name} should have poisonTypes`).toBeGreaterThan(0);
      }
      if (!item.hidden && item.rarity !== 'artifact' && item.rarity !== 'varies' && !item.items?.length) {
        expect(item.value, `${item.name} should have a value`).toBeGreaterThan(0);
      }
    }
  });

  it('gives every rule, skill, sense and weapon mastery a known type and its own page', () => {
    const rules = RULE_FILES.flatMap(readJson).map(normalizeRule);
    for (const rule of rules) {
      expect(Object.keys(ruleTypeLabel), rule.name).toContain(rule.ruleType);
    }
    const ids = rules.map(rule => rule.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  it('validates brew/mapLocations.json places sit on their map', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    for (const [group, lists] of Object.entries(file)) {
      for (const key of Object.keys(lists)) {
        expect(['map', 'labels', 'cities', 'towns', 'places', 'hidden', 'moving', 'effects', 'art'],`${group}.${key}`).toContain(key);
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

  it('gives brew/mapLocations.json moving places somewhere to go', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    for (const [group, lists] of Object.entries(file)) {
      const placeNames = new Set(
        [...(lists.cities ?? []), ...(lists.towns ?? []), ...(lists.places ?? []), ...(lists.hidden ?? [])].map(([name]) => name)
      );
      for (const [name, movement] of Object.entries(lists.moving ?? {})) {
        const where = `${group}.moving.${name}`;
        expect(lists.map, `${where}: only world places can move`).toBeUndefined();
        expect(placeNames.has(name), `${where} isn't a place in ${group}`).toBe(true);
        if ('route' in movement) {
          expect(movement.route.length, where).toBeGreaterThan(1);
          expect(movement.route.every(([x, y]) => isOnMap(x, y)), where).toBe(true);
          expect(movement.days, where).toBeGreaterThan(0);
        } else {
          expect(movement.spots.length, where).toBeGreaterThan(1);
          expect(movement.spots.every(([x, y]) => isOnMap(x, y)), where).toBe(true);
          const [shortest, longest] = movement.seconds;
          expect(shortest > 0 && longest >= shortest, `${where}.seconds`).toBe(true);
          if (movement.pinZoom !== undefined) {
            expect(movement.pinZoom >= 0 && movement.pinZoom <= MAX_ZOOM, `${where}.pinZoom`).toBe(true);
          }
          if (movement.art) {
            expect(movement.art.size, where).toBeGreaterThan(0);
            const artPath = resolve(process.cwd(), 'src/assets/map-art', movement.art.file);
            expect(existsSync(artPath), `${where}.art`).toBe(true);
          }
        }
      }
    }
  });

  it('validates brew/mapLocations.json ambient place effects', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    for (const [group, lists] of Object.entries(file)) {
      const placeNames = new Set(
        [...(lists.cities ?? []), ...(lists.towns ?? []), ...(lists.places ?? []), ...(lists.hidden ?? [])].map(([name]) => name)
      );
      for (const [name, effect] of Object.entries(lists.effects ?? {})) {
        const where = `${group}.effects.${name}`;
        expect(lists.map, `${where}: only world places can have ambient effects`).toBeUndefined();
        expect(placeNames.has(name), `${where} isn't a place in ${group}`).toBe(true);
        expect(MAP_PLACE_EFFECTS, where).toContain(effect);
      }
    }
  });

  it('validates brew/mapLocations.json map art', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    for (const [group, lists] of Object.entries(file)) {
      (lists.art ?? []).forEach(({ file: artFile, at, size }, i) => {
        const where = `${group}.art[${i}]`;
        expect(lists.map, `${where}: map art is world map only`).toBeUndefined();
        expect(at.length, where).toBe(2);
        expect(size, where).toBeGreaterThan(0);
        expect(existsSync(resolve(process.cwd(), 'src/assets/map-art', artFile)), `${where}.file`).toBe(true);
      });
    }
  });

  it('gives every brew/mapLocations.json label and place its own id', () => {
    const file: MapLocationsFile = readJson('brew/mapLocations.json');
    const owners = new Map<string, string[]>();
    for (const [group, lists] of Object.entries(file)) {
      const places = [...(lists.cities ?? []), ...(lists.towns ?? []), ...(lists.places ?? []), ...(lists.hidden ?? [])];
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

  it('validates brew/gazetteer/index.json and per-region entries against mapLocations.json', () => {
    const index: GazetteerIndexEntry[] = readJson('brew/gazetteer/index.json');
    expect(Array.isArray(index)).toBe(true);
    expect(index.length).toBeGreaterThan(0);

    const onDisk = readdirSync(resolve(process.cwd(), 'src/assets/data/brew/gazetteer'))
      .filter(file => file.endsWith('.json') && file !== 'index.json')
      .sort();
    expect(index.map(entry => entry.file).sort(), 'unindexed gazetteer region file').toEqual(onDisk);

    const { labels, places } = flattenMapLocations(readJson('brew/mapLocations.json'));
    const mapIds = new Set([...labels, ...places].map(entry => mapEntryId(entry.name)));
    const seen = new Set<string>();
    for (const { region, file } of index) {
      expect(typeof region, file).toBe('string');
      expect(typeof file, region).toBe('string');
      const group: GazetteerRegionFile = readJson(`brew/gazetteer/${file}`);
      expect(typeof group, file).toBe('object');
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

  describe('brew/names packs', () => {
    const namesRoot = resolve(process.cwd(), 'src/assets/data/brew/names');
    const index: NameCultureIndexEntry[] = readJson('brew/names/index.json');
    const readPack = (file: string) => parseJsonc(readFileSync(resolve(namesRoot, file), 'utf8')) as NameCultureFile;
    const files = new Map<string, NameCultureFile>(index.map(entry => [entry.id, readPack(entry.file)]));

    const dataFiles = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap(item =>
        item.isDirectory() ? dataFiles(resolve(dir, item.name)) : /\.jsonc?$/.test(item.name) ? [resolve(dir, item.name)] : []
      );

    it('indexes every pack file once, under its own id', () => {
      const ids = index.map(entry => entry.id);
      expect(new Set(ids).size, 'duplicate ids in index.json').toBe(ids.length);
      const indexed = new Set(index.map(entry => entry.file));
      const onDisk = dataFiles(namesRoot)
        .map(path => relative(namesRoot, path).replace(/\\/g, '/'))
        .filter(path => path !== 'index.json');
      expect(onDisk.filter(path => !indexed.has(path)), 'pack files missing from index.json').toEqual([]);
      for (const entry of index) {
        expect(existsSync(resolve(namesRoot, entry.file)), entry.file).toBe(true);
        expect(entry.file, `${entry.id}: pack files are .jsonc`).toMatch(/\.jsonc$/);
        expect(files.get(entry.id)!.id, entry.file).toBe(entry.id);
        // the display name lives in index.json only, so the two can't drift apart
        expect('name' in files.get(entry.id)!, `${entry.file}: name belongs in index.json`).toBe(false);
        expect(entry.name.trim().length, entry.id).toBeGreaterThan(0);
        expect(entry.description.trim().length, entry.id).toBeGreaterThan(0);
      }
    });

    it('builds every pack from bases that exist, without cycles', () => {
      for (const file of files.values()) {
        for (const base of file.bases ?? []) {
          expect(files.has(base.id), `${file.id} base "${base.id}"`).toBe(true);
          expect(base.weight === undefined || base.weight > 0, `${file.id} base "${base.id}" weight`).toBe(true);
        }
      }
      const memo = new Map();
      for (const id of files.keys()) {
        expect(() => compileCulture(id, files, memo), id).not.toThrow();
      }
    });

    it('lists each sample, prefix and suffix once per pool', () => {
      for (const file of files.values()) {
        for (const [name, pool] of Object.entries(file.pools ?? {})) {
          for (const list of [pool?.samples, pool?.prefixes, pool?.middles, pool?.suffixes, pool?.wholes]) {
            const lower = (list ?? []).map(item => item.toLowerCase());
            const repeats = lower.filter((item, i) => lower.indexOf(item) !== i);
            expect(repeats, `${file.id}.${name} repeats`).toEqual([]);
          }
        }
      }
    });

    // a misspelt option (the old single "banPattern", say) would be silently ignored
    it('uses only known markov options, and states baseWeight when appending templates', () => {
      const known = ['order', 'fallbackOrder', 'minLength', 'maxLength', 'digraphs', 'banPatterns', 'requireVowel', 'allowTrainingRate'];
      for (const file of files.values()) {
        const optionSets = [file.markov, ...Object.values(file.pools ?? {}).map(pool => pool?.markov)];
        for (const options of optionSets) {
          expect(Object.keys(options ?? {}).filter(key => !known.includes(key)), `${file.id} markov options`).toEqual([]);
        }
        if (file.templateMode === 'append') {
          expect(file.baseWeight, `${file.id}: say how much the inherited templates weigh`).toBeGreaterThan(0);
        }
      }
    });

    // a broken ban rule (say a \1 pointing at the wrong group) quietly rejects most names, so most of a
    // pack's own samples should pass its rules; a few real outliers are fine
    it('accepts most of each pack\'s own samples under its ban rules', () => {
      for (const file of files.values()) {
        for (const [name, pool] of Object.entries(file.pools ?? {})) {
          if (pool?.mode !== 'markov') {
            continue;
          }
          const samples = pool.samples ?? [];
          const rules = [...(file.markov?.banPatterns ?? []), ...(pool.markov?.banPatterns ?? [])];
          const trips = rules
            .map(rule => ({ rule, rejected: samples.filter(sample => new RegExp(rule, 'i').test(sample)) }))
            .filter(trip => trip.rejected.length);
          const rejected = new Set(trips.flatMap(trip => trip.rejected));
          const report = trips.map(trip => `/${trip.rule}/ rejects ${trip.rejected.join(', ')}`).join('; ');
          expect(rejected.size, `${file.id}.${name}: ${report}`).toBeLessThanOrEqual(samples.length * 0.1);
        }
      }
    });

    it('only uses pools each pack has in its templates', () => {
      const memo = new Map();
      for (const entry of index) {
        const culture = compileCulture(entry.id, files, memo);
        for (const template of culture.templates) {
          for (const token of templateTokens(template.pattern)) {
            if (token === 'place') {
              continue;
            }
            const gender = template.gender === 'any' ? undefined : template.gender;
            const found =
              !!poolForToken(culture.pools, token, gender) ||
              (['masculine', 'feminine', 'neutral'] as const).some(candidate => !!poolForToken(culture.pools, token, candidate));
            expect(found, `${entry.id}: "${template.pattern}" uses {${token}}`).toBe(true);
          }
        }
        // a pack's own {place} template needs a place pool, or it's dead weight (one inherited from a base
        // is just left out, e.g. Common's in Ketrix, which drops the place pool)
        const ownTemplates = files.get(entry.id)!.templates ?? [];
        for (const template of ownTemplates.filter(t => templateTokens(t.pattern).includes('place'))) {
          expect(culture.pools.has('place'), `${entry.id}: "${template.pattern}" has no places`).toBe(true);
        }
        expect(usableTemplates(culture, 'full', 'any').length, `${entry.id} full names`).toBeGreaterThan(0);
      }
    });

    it('generates 30 different names of every kind from every visible pack', () => {
      const memo = new Map();
      for (const entry of index.filter(candidate => !candidate.hidden)) {
        const culture = compileCulture(entry.id, files, memo);
        for (const kind of NAME_KINDS.filter(candidate => availableKinds(culture).includes(candidate))) {
          const names = generateNames(culture, { count: 30, kind, rng: mulberry32(1234) }).map(name => name.name);
          expect(names.length, `${entry.id} ${kind}`).toBe(30);
          expect(new Set(names).size, `${entry.id} ${kind}`).toBe(30);
          for (const name of names) {
            expect(name.trim(), `${entry.id} ${kind}`).toBe(name);
            expect(name, `${entry.id} ${kind}`).not.toMatch(/\{|\}|\s{2}/);
          }
        }
      }
    });
  });
});
