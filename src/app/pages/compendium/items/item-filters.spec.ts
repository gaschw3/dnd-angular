import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { RawItem, normalizeItem } from 'src/app/models/item';
import { createItemFilters } from './item-filters';

const item = (name: string, raw: Partial<RawItem> = {}) => normalizeItem({ name, source: 'DMG', rarity: 'none', ...raw });

const items = [
  item('Longsword', { type: 'M' }),
  item('Sun Blade', { type: 'M', rarity: 'rare', reqAttune: true }),
  item('Potion of Healing', { type: 'P', rarity: 'common', consumable: true }),
  item('Ring of Temporal Salvation', { type: 'RG', rarity: 'rare', consumable: true, reqAttune: true }),
  item('Eye of Vecna', { wondrous: true, rarity: 'artifact', reqAttune: true }),
  item('Cloak of Protection', { wondrous: true, rarity: 'uncommon', reqAttune: 'by a wizard' }),
  item('Ring of Wishes', { type: 'RG', rarity: 'legendary' }),
  item('Gemstones', { type: '$', rarity: 'varies' })
];

describe('createItemFilters', () => {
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
    return runInInjectionContext(TestBed.inject(Injector), () => createItemFilters());
  };
  const names = (params: Params) => create(params).apply(items).map(match => match.name);

  it('shows everything by default', () => {
    expect(names({})).toHaveLength(items.length);
  });

  it('finds magic and mundane items under one type', () => {
    expect(names({ type: 'weapons' })).toEqual(['Longsword', 'Sun Blade']);
    expect(names({ type: 'weapons', magic: 'no' })).toEqual(['Longsword']);
    expect(names({ type: 'weapons', magic: 'yes' })).toEqual(['Sun Blade']);
  });

  it('finds consumables of any type', () => {
    expect(names({ consumable: '1' })).toEqual(['Potion of Healing', 'Ring of Temporal Salvation']);
    expect(names({ consumable: '1', type: 'rings' })).toEqual(['Ring of Temporal Salvation']);
  });

  it('filters by attunement, restricted or not', () => {
    expect(names({ attune: 'required' })).toEqual(['Sun Blade', 'Ring of Temporal Salvation', 'Eye of Vecna', 'Cloak of Protection']);
    expect(names({ attune: 'none', magic: 'yes' })).toEqual(['Potion of Healing', 'Ring of Wishes']);
  });

  it('puts every item under either mundane or magic', () => {
    expect(names({ magic: 'no' })).toEqual(['Longsword', 'Gemstones']);
    expect(names({ magic: 'no' }).length + names({ magic: 'yes' }).length).toBe(items.length);
  });

  it('clears the rarities when switched to mundane', () => {
    const { filters } = create({ rarity: 'rare,legendary' });
    filters.set('magic', 'no');
    expect(filters.values.rarity()).toEqual([]);
  });

  it('drops unknown values', () => {
    const { filters } = create({ type: 'rings,hats', attune: 'maybe' });
    expect(filters.values.type()).toEqual(['rings']);
    expect(filters.values.attune()).toBe('any');
  });
});
