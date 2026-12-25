import { Component, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { routes } from 'src/app/app.routes';
import { Game } from 'src/app/cave/engine/game';
import { newState } from 'src/app/cave/engine/state';
import { toSpellbook } from 'src/app/cave/site-link';
import { CAVE } from 'src/app/cave/world';
import { DAMAGE_TAGS } from 'src/app/cave/world/ids';
import { WAYS_OUT, addressOf } from 'src/app/cave/world/ways-out';
import { SCHOOLS } from 'src/app/cave/world/chasm';
import { LIFT_BUTTONS } from 'src/app/cave/world/mines';
import { normalizeAncestry } from 'src/app/models/ancestry';
import { normalizeBackground } from 'src/app/models/background';
import { normalizeCondition } from 'src/app/models/condition';
import { normalizeClass } from 'src/app/models/dnd-class';
import { normalizeFeat } from 'src/app/models/feat';
import { isItem, normalizeItem } from 'src/app/models/item';
import { normalizeMonster } from 'src/app/models/monster';
import { hasKnownFeatureType, normalizeOtherFeature } from 'src/app/models/other-feature';
import { flattenMapLocations, mapEntryId } from 'src/app/models/map-location';
import { normalizeRule } from 'src/app/models/rule';
import { normalizeSpell } from 'src/app/models/spell';
import { createItemFilters } from 'src/app/pages/compendium/items/item-filters';
import { NO_SUCH_SPELL, inventSpell } from 'src/app/pages/compendium/spells/invented-spells';
import { createSpellFilters } from 'src/app/pages/compendium/spells/spell-filters';
import { isRenderedTag, transformLinks } from './helpers/linkmaker';
import { RULE_FILES } from './services/dnd-data.service';

// Every {@tag} link should resolve to a real link
// Known messed up targets are in 'known-broken-links.json'
// See README for regenerating the broken-links.json if they are cleaned/new data is added

const DATA_DIR = resolve(process.cwd(), 'src/assets/data');
const KNOWN_BROKEN_FILE = resolve(process.cwd(), 'src/app/shared/known-broken-links.json');

const readText = (file: string): string => readFileSync(resolve(DATA_DIR, file), 'utf8');
const readJson = (file: string): any => JSON.parse(readText(file));

function buildIdIndex(): Record<string, Set<string>> {
  const classIndex: { file: string }[] = readJson('2026/classes/index.json');
  const spellSource = readJson('2024/spellSource.json');
  const ids = (list: { id: string }[]) => new Set(list.map(entry => entry.id));

  return {
    spells: ids(readJson('2024/spells.json').spell.map((s: any) => normalizeSpell(s, spellSource[s.name.toLowerCase()]))),
    classes: ids(classIndex.map(entry => normalizeClass(readJson(`2026/classes/${entry.file}`)))),
    bestiary: ids(bestiaryFiles().flatMap(readJson).map(normalizeMonster)),
    items: ids(readJson('2024/items.json').filter(isItem).map(normalizeItem)),
    feats: ids(readJson('2026/feats.json').map((f: any) => normalizeFeat(f))),
    'epic-boons': ids(readJson('2026/epic-boons.json').map((f: any) => normalizeFeat(f))),
    backgrounds: ids(readJson('2026/backgrounds.json').map((b: any) => normalizeBackground(b))),
    ancestries: ids(readJson('2024/ancestry.json').map(normalizeAncestry)),
    'other-features': ids(readJson('2026/otherFeatures.json').filter(hasKnownFeatureType).map(normalizeOtherFeature)),
    conditions: ids(readJson('2026/conditions.json').map(normalizeCondition)),
    rules: ids(RULE_FILES.flatMap(readJson).map(normalizeRule)),
    map: new Set(mapEntryNames().map(mapEntryId)),
    lore: ids(readLoreIndex())
  };
}

function bestiaryFiles(): string[] {
  return readJson('2026/bestiary/index.json').map((book: { file: string }) => `2026/bestiary/${book.file}`);
}

function readLoreIndex(): { id: string }[] {
  const indexPath = resolve(DATA_DIR, 'brew/lore/index.json');
  return existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
}

// every label and place on the map
function mapEntryNames(): string[] {
  const { labels, places } = flattenMapLocations(readJson('brew/mapLocations.json'));
  return [...labels.map(label => label.name), ...places.map(place => place.name)];
}

function dataFiles(): string[] {
  const classIndex: { file: string }[] = readJson('2026/classes/index.json');
  const gazetteerIndex: { file: string }[] = readJson('brew/gazetteer/index.json');
  return [
    '2024/spells.json',
    ...bestiaryFiles(),
    ...readdirSync(resolve(DATA_DIR, '2026/bestiary/lore')).map(file => `2026/bestiary/lore/${file}`),
    '2024/items.json',
    '2024/ancestry.json',
    '2026/feats.json',
    '2026/epic-boons.json',
    '2026/backgrounds.json',
    '2026/otherFeatures.json',
    '2026/conditions.json',
    ...RULE_FILES,
    '2026/classes/brew.json',
    ...gazetteerIndex.map(entry => `brew/gazetteer/${entry.file}`),
    ...readLoreIndex().map(entry => `brew/lore/${entry.id}.json`),
    ...classIndex.map(entry => `2026/classes/${entry.file}`)
  ];
}

// the part of a link that leads nowhere, if any
function brokenPart(href: string, index: Record<string, Set<string>>): string | undefined {
  const path = href.split(/[?#]/)[0];
  const segments = path.split('/').filter(Boolean);
  const [route] = segments;
  if (!index[route]) {
    return undefined; // route without an id index
  }
  if (segments.length > 2) {
    return path;
  }
  const id = segments[1] ?? '';
  return id && !index[route].has(id) ? `/${route}/${id}` : undefined;
}

function findBrokenLinks(): string[] {
  const index = buildIdIndex();
  const broken = new Set<string>();

  const checkHref = (href: string) => {
    const part = brokenPart(href, index);
    if (part) {
      broken.add(part);
    }
  };

  for (const file of dataFiles()) {
    const text = readText(file);
    for (const [tagText] of text.matchAll(/{@[\w-]+(?:\s[^}]+)?}/g)) {
      const href = /href="\.([^"]+)"/.exec(transformLinks(tagText))?.[1];
      if (href) {
        checkHref(href);
      }
    }
    for (const match of text.matchAll(/href=['"]\.([^'"]+)['"]/g)) {
      checkHref(match[1]);
    }
  }
  return [...broken].sort();
}

// tags that intentionally render as plain text (no page to link to yet)
const TEXT_ONLY_TAGS = new Set([
  'book',
  'classFeature',
  'filter',
  'hitYourSpellAttack',
  'language',
  'note',
  'optfeature',
  'quickref',
  'scaledamage',
  'scaledice',
  'subclassFeature',
  'tip'
]);

describe('tag coverage', () => {
  // catches typos (eg @spel) or 'unknown' tags that would render as text
  it('every {@tag} in the data is a link, a formatting tag, or a known text-only tag', () => {
    const unknown = new Set<string>();
    for (const file of dataFiles()) {
      for (const [, tag] of readText(file).matchAll(/{@([\w-]+)/g)) {
        if (!isRenderedTag(tag) && !TEXT_ONLY_TAGS.has(tag)) {
          unknown.add(`${tag} (${file})`);
        }
      }
    }
    expect([...unknown]).toEqual([]);
  });
});

describe('internal link integrity', () => {
  it('every {@tag} link resolves to an existing entry (or is a known missing target)', () => {
    const broken = findBrokenLinks();

    if (process.env['UPDATE_KNOWN_LINKS']) {
      writeFileSync(KNOWN_BROKEN_FILE, JSON.stringify(broken, null, 2) + '\n');
      return;
    }

    const known = new Set<string>(JSON.parse(readFileSync(KNOWN_BROKEN_FILE, 'utf8')));
    const newlyBroken = broken.filter(link => !known.has(link));
    const nowFixed = [...known].filter(link => !broken.includes(link));

    expect(newlyBroken, 'Links whose target does not exist').toEqual([]);
    expect(nowFixed, 'Entries in known-broken-links.json that now resolve; remove them').toEqual([]);
  });
});

@Component({ template: '' })
class BlankPage {}

describe('ways out of the cave', () => {
  it('all lead to a real page', async () => {
    // the real addresses, without loading the pages behind them
    const pages = routes.map(({ path, matcher, pathMatch }) => ({ ...(matcher ? { matcher } : { path }), pathMatch, component: BlankPage }));
    TestBed.configureTestingModule({ providers: [provideRouter(pages)] });
    const router = TestBed.inject(Router);
    const index = buildIdIndex();
    index['spells'].add(NO_SUCH_SPELL);

    const lost: string[] = [];
    for (const [name, address] of Object.entries(WAYS_OUT)) {
      await router.navigateByUrl(address);
      const page = router.routerState.snapshot.root.firstChild?.routeConfig;
      if (!page || page.path === '**' || brokenPart(address, index)) {
        lost.push(`${name}: ${address}`);
      }
    }
    expect(lost).toEqual([]);
  });

  // a list page, with nothing around it but the address
  function openList<T>(create: () => T): { page: T; open: (address: string) => void } {
    const queryParams = new BehaviorSubject<Params>({});
    TestBed.configureTestingModule({ providers: [{ provide: ActivatedRoute, useValue: { queryParams } }] });
    const page = runInInjectionContext(TestBed.inject(Injector), create);
    return { page, open: address => queryParams.next(TestBed.inject(Router).parseUrl(address).queryParams) };
  }

  it('that lead to the items list something, and only what they say', () => {
    const items = readJson('2024/items.json').filter(isItem).map(normalizeItem).filter((item: any) => !item.hidden);
    const { page, open } = openList(createItemFilters);
    for (const [label, filters] of Object.entries(LIFT_BUTTONS)) {
      open(addressOf('items', filters));
      const listed = page.apply(items);
      expect(listed.length, label).toBeGreaterThan(0);
      expect(new Set(listed.map(item => (filters['rarity'] ? item.rarity : item.kind))), label).toEqual(new Set([label]));
    }
  });

  it('that lead to a spell nobody has, for every way the engine can be set that makes one', () => {
    const spells = readJson('2024/spells.json').spell.map((spell: any) => normalizeSpell(spell));
    const visible = spells.filter((spell: any) => !spell.hidden);
    const spellbook = toSpellbook(spells);
    const { page, open } = openList(createSpellFilters);
    const wrong: string[] = [];
    let made = 0;
    for (const school of ['any', ...SCHOOLS]) {
      for (const level of ['any', ...'0123456789']) {
        for (const damage of ['any', ...DAMAGE_TAGS]) {
          const state = { ...newState(CAVE, 1), room: 'engineRoom' as const, lit: true };
          Object.assign(state.facts.chasm, { school, level, damage });
          const game = new Game(CAVE, state, spellbook);
          game.play('pull lever');
          const { leave } = game.play('yes');
          const wanted = { schools: school, levels: level, damage };
          open(addressOf('spells', leave?.filters ?? Object.fromEntries(Object.entries(wanted).filter(([, value]) => value !== 'any'))));
          const { schools, levels, damage: types } = page.filters.values;
          const invented = inventSpell({ school: schools()[0], level: levels()[0], damage: types()[0] });
          made += leave ? 1 : 0;
          // an empty list until the invented one's on it
          if (leave ? page.apply(visible).length || !page.apply([invented]).length : !page.apply(visible).length) {
            wrong.push(`${school} ${level} ${damage}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(made).toBeGreaterThan(0);
  });
});
