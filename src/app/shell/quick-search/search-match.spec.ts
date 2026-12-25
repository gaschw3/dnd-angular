import { describe, expect, it } from 'vitest';

import { SearchKeys, buildSearchKeys, normalizeSearch, prefixDistance, searchEntries } from './search-match';

const entry = (name: string, text = '', shortName = '', aliases: string[] = []): { name: string; keys: SearchKeys; alias?: string } => ({
  name,
  keys: buildSearchKeys(name, text, shortName, aliases)
});

const ENTRIES = [
  entry('Delayed Blast Fireball', "Level 7 Evocation · PHB'24 Spell"),
  entry('Fireball', "Level 3 Evocation · PHB'24 Spell"),
  entry('Fire Bolt', "Evocation Cantrip · PHB'24 Spell"),
  entry("Hunter's Mark", "Level 1 Divination · PHB'24 Spell"),
  entry('Magic Missile', "Level 1 Evocation · PHB'24 Spell"),
  entry('Goblin', 'CR 1/4 · MM Monster'),
  entry('Hobgoblin Captain', 'CR 3 · MM Monster'),
  entry('Adult Red Dragon', 'CR 17 · MM Monster'),
  entry('Air Elemental', 'CR 5 · MM Monster'),
  entry('Potion of Healing', 'Common Potion · DMG Item'),
  entry('Ring of Evasion', 'Rare Ring · DMG Item'),
  entry('Evasion', "Rogue 7 · PHB'24 Feature level 7"),
  entry('Superior Critical', "Champion Fighter 5 · PHB'24 Feature level 5"),
  entry('Path of the Berserker', "Barbarian · PHB'24 Subclass", 'Berserker')
];

const find = (query: string) => searchEntries(ENTRIES, query).map(e => e.name);

describe('normalizeSearch', () => {
  it('drops apostrophes, accents and punctuation', () => {
    expect(normalizeSearch("Melf's  Acid-Arrow")).toBe('melfs acid arrow');
    expect(normalizeSearch('Tasha’s')).toBe('tashas');
    expect(normalizeSearch('Ogrémoch')).toBe('ogremoch');
  });

  it('keeps slashes only inside fractions', () => {
    expect(normalizeSearch('CR 1/4')).toBe('cr 1/4');
    expect(normalizeSearch('Blindness/Deafness')).toBe('blindness deafness');
  });
});

describe('searchEntries', () => {
  it('ignores missing apostrophes', () => {
    expect(find('hunters mark')).toEqual(["Hunter's Mark"]);
    expect(find("hunter's mark")).toEqual(["Hunter's Mark"]);
  });

  it('matches words in any order', () => {
    expect(find('healing potion')).toEqual(['Potion of Healing']);
    expect(find('red dragon adult')).toEqual(['Adult Red Dragon']);
  });

  it('ignores missing spaces', () => {
    expect(find('firebolt')).toEqual(['Fire Bolt']);
  });

  it('puts exact names first, then names that start with the query', () => {
    expect(find('evasion')).toEqual(['Evasion', 'Ring of Evasion']);
    expect(find('goblin')).toEqual(['Goblin', 'Hobgoblin Captain']);
    expect(find('captain')).toEqual(['Hobgoblin Captain']);
    expect(find('berserk')).toEqual(['Path of the Berserker']);
  });

  it('puts the start of a word ahead of the middle of one', () => {
    const entries = [entry("Melf's Acid Arrow"), entry('High Elf')];
    expect(searchEntries(entries, 'elf').map(e => e.name)).toEqual(['High Elf', "Melf's Acid Arrow"]);
  });

  it('matches whole numbers only', () => {
    expect(find('cr 1')).toEqual([]);
    expect(find('cr 4')).toEqual([]);
    expect(find('cr 1/4')).toEqual(['Goblin']);
  });

  it('puts a phrase ahead of scattered words', () => {
    expect(find('cr 5')).toEqual(['Air Elemental', 'Superior Critical']);
    expect(find('fighter 5')).toEqual(['Superior Critical']);
  });

  it('forgives typos, but only when nothing matches as typed', () => {
    expect(find('firball')).toEqual(['Fireball', 'Delayed Blast Fireball']);
    expect(find('magic misile')).toEqual(['Magic Missile']);
    expect(find('gobiln')).toEqual(['Goblin']);
    expect(find('fireb')).toEqual(['Fireball', 'Delayed Blast Fireball', 'Fire Bolt']);
    expect(find('zzzzz')).toEqual([]);
  });

  describe('with aliases', () => {
    const entries = [
      entry('Languages', "Core Rule · PHB'24 Rule", '', ['Goblin', 'Deep Speech']),
      entry('Goblin Boss', "CR 1 · MM'24 Monster"),
      entry('Tough', "CR 1/2 · MM'24 Monster", '', ['Thug', 'Orc']),
      entry('Sorcerer', "PHB'24 Class"),
      entry('Orcus', "CR 26 · MM'24 Monster")
    ];
    const search = (query: string) => searchEntries(entries, query).map(e => [e.name, e.alias]);

    it('finds an entry by its other names and says which one matched', () => {
      expect(search('thug')).toEqual([['Tough', 'Thug']]);
      expect(search('deep sp')).toEqual([['Languages', 'Deep Speech']]);
      expect(search('tough')).toEqual([['Tough', undefined]]);
    });

    it('lists real names first, but not names with the query inside a word', () => {
      expect(search('goblin')).toEqual([['Goblin Boss', undefined], ['Languages', 'Goblin']]);
      expect(search('orc')).toEqual([['Orcus', undefined], ['Tough', 'Orc'], ['Sorcerer', undefined]]);
    });

    it('only matches words within one alias', () => {
      expect(search('goblin speech')).toEqual([['Languages', undefined]]);
    });

    it('forgives typos in aliases', () => {
      expect(search('gobiln boss')).toEqual([['Goblin Boss', undefined]]);
      expect(search('deep speach')).toEqual([['Languages', 'Deep Speech']]);
    });
  });

  it('returns everything for an empty query and nothing for bare punctuation', () => {
    expect(find(' ').length).toBe(ENTRIES.length);
    expect(find('?')).toEqual([]);
  });
});

describe('prefixDistance', () => {
  it('counts edits against the start of the candidate', () => {
    expect(prefixDistance('fire', 'fireball')).toBe(0);
    expect(prefixDistance('firball', 'fireball')).toBe(1);
    expect(prefixDistance('gobiln', 'goblin')).toBe(1);
    expect(prefixDistance('missile', 'mi')).toBe(5);
  });
});
