import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { RawSpell, RawSpellSource, normalizeSpell } from 'src/app/models/spell';
import { createSpellFilters } from './spell-filters';

const spell = (name: string, raw: Partial<RawSpell> = {}, sources?: RawSpellSource) =>
  normalizeSpell(
    {
      name,
      source: "PHB'24",
      level: 1,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'self' } },
      components: { v: true, s: true },
      duration: [{ type: 'instant' }],
      entries: [],
      ...raw
    },
    sources
  );

const lists = (classes: string[], subclasses: Record<string, string> = {}): RawSpellSource => ({
  class: { XPHB: Object.fromEntries(classes.map(name => [name, {}])) },
  subclass: { XPHB: Object.fromEntries(Object.entries(subclasses).map(([name, subclass]) => [name, { XPHB: { [subclass]: {} } }])) }
});

const spells = [
  spell('Burning Hands', { savingThrow: ['dexterity'], damageInflict: ['fire'] }, lists(['Wizard'], { Warlock: 'Fiend' })),
  spell('Hex', { time: [{ number: 1, unit: 'bonus' }], damageInflict: ['necrotic'] }, lists(['Warlock'])),
  spell('Fire Bolt', { spellAttack: ['R'], damageInflict: ['fire'], source: 'BREW' }, lists(['Wizard'])),
  spell('Revivify', { components: { v: true, m: { text: 'a diamond', cost: 30000, consume: true } } }, lists(['Cleric'])),
  spell('Identify', { components: { v: true, m: { text: 'a pearl', cost: 10000 } } }, lists(['Bard'])),
  spell('Plant Growth', { time: [{ number: 1, unit: 'action' }, { number: 8, unit: 'hour' }] }, lists(['Druid'])),
  spell('Stinking Cloud', { savingThrow: ['constitution'], conditionInflict: ['poisoned'] }, lists(['Wizard']))
];

describe('createSpellFilters', () => {
  let queryParams: BehaviorSubject<Params>;

  beforeEach(() => {
    queryParams = new BehaviorSubject<Params>({});
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams } },
        { provide: Router, useValue: { navigate: vi.fn() } }
      ]
    });
  });

  const create = (params: Params = {}) => {
    queryParams.next(params);
    return runInInjectionContext(TestBed.inject(Injector), () => createSpellFilters());
  };
  const names = (params: Params) => create(params).apply(spells).map(match => match.name);

  it('shows everything by default', () => {
    expect(names({})).toHaveLength(spells.length);
  });

  it('narrows a class to the chosen subclass’s own spells', () => {
    expect(names({ classes: 'Warlock' })).toEqual(['Hex']);
    expect(names({ subclasses: 'Warlock (Fiend)' })).toEqual(['Burning Hands']);
    expect(names({ classes: 'Warlock', subclasses: 'Warlock (Fiend)' })).toEqual(['Burning Hands']);
    expect(names({ classes: 'Warlock,Cleric', subclasses: 'Warlock (Fiend)' })).toEqual(['Burning Hands', 'Revivify']);
  });

  it('drops subclasses of classes that are not chosen', () => {
    const { filters } = create({ subclasses: 'Warlock (Fiend)' });
    filters.toggle('classes', 'Wizard');
    expect(filters.values.subclasses()).toEqual([]);
  });

  it('matches any of a spell’s casting times', () => {
    expect(names({ time: 'bonus' })).toEqual(['Hex']);
    expect(names({ time: 'long' })).toEqual(['Plant Growth']);
    expect(names({ time: 'action' })).toContain('Plant Growth');
  });

  it('filters by damage, save or attack, condition and source', () => {
    expect(names({ damage: 'fire' })).toEqual(['Burning Hands', 'Fire Bolt']);
    expect(names({ vs: 'dex,ranged' })).toEqual(['Burning Hands', 'Fire Bolt']);
    expect(names({ conditions: 'Poisoned' })).toEqual(['Stinking Cloud']);
    expect(names({ sources: 'BREW' })).toEqual(['Fire Bolt']);
  });

  it('requires every chosen component option', () => {
    expect(names({ components: 'costly' })).toEqual(['Revivify', 'Identify']);
    expect(names({ components: 'costly,consumed' })).toEqual(['Revivify']);
  });

  it('counts only the secondary filters', () => {
    expect(create({ classes: 'Wizard', damage: 'Fire,Cold', vs: 'STR', time: 'action' }).moreCount()).toBe(3);
  });
});
