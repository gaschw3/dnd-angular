import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { choiceParam, createQueryFilters, flagParam, listParam, stepParam, textParam } from './query-filters';

describe('query param codecs', () => {
  it('textParam keeps raw input but compares and serializes trimmed', () => {
    const codec = textParam();
    expect(codec.parse(' fire ')).toBe(' fire ');
    expect(codec.parse(['a', 'b'])).toBe('');
    expect(codec.serialize('  ')).toBeNull();
    expect(codec.serialize(' fire ')).toBe('fire');
    expect(codec.equals('fire', 'fire ')).toBe(true);
  });

  it('flagParam accepts 1/true and writes 1', () => {
    const codec = flagParam();
    expect(codec.parse('1')).toBe(true);
    expect(codec.parse('true')).toBe(true);
    expect(codec.parse('0')).toBe(false);
    expect(codec.serialize(true)).toBe('1');
    expect(codec.serialize(false)).toBeNull();
  });

  it('listParam normalizes, drops invalid values, dedupes and sorts', () => {
    const levels = listParam(p => (/^\d$/.test(p) ? Number(p) : null), { sort: (a, b) => a - b });
    expect(levels.parse('3, 1,x,3,,0')).toEqual([0, 1, 3]);
    expect(levels.parse(undefined)).toEqual([]);
    expect(levels.serialize([0, 3])).toBe('0,3');
    expect(levels.serialize([])).toBeNull();
  });

  it('choiceParam falls back for unknown values and omits the fallback', () => {
    const codec = choiceParam(['all', 'magic', 'armor'] as const, 'all');
    expect(codec.parse('magic')).toBe('magic');
    expect(codec.parse('bogus')).toBe('all');
    expect(codec.serialize('all')).toBeNull();
    expect(codec.serialize('armor')).toBe('armor');
  });

  it('stepParam maps step labels to indexes', () => {
    const codec = stepParam(['0', '1/8', '1/4', '1'], 3);
    expect(codec.parse('1/8')).toBe(1);
    expect(codec.parse('7')).toBe(3);
    expect(codec.serialize(1)).toBe('1/8');
    expect(codec.serialize(3)).toBeNull();
  });
});

describe('createQueryFilters', () => {
  let queryParams$: BehaviorSubject<Params>;
  let navigate: ReturnType<typeof vi.fn>;

  const create = () =>
    runInInjectionContext(TestBed.inject(Injector), () =>
      createQueryFilters(
        {
          levels: listParam(p => Number(p), { sort: (a, b) => a - b }),
          conc: flagParam(),
          name: textParam(),
          min: stepParam(['0', '1', '2'], 0),
          max: stepParam(['0', '1', '2'], 2)
        },
        { normalize: v => ({ ...v, max: Math.max(v.max, v.min) }) }
      )
    );

  beforeEach(() => {
    queryParams$ = new BehaviorSubject<Params>({});
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams: queryParams$.asObservable() } },
        { provide: Router, useValue: { navigate } }
      ]
    });
  });

  it('reads the current query params into signals', () => {
    queryParams$.next({ levels: '3,1', conc: '1', name: 'fire', min: '2', max: '1' });
    const filters = create();
    expect(filters.values.levels()).toEqual([1, 3]);
    expect(filters.values.conc()).toBe(true);
    expect(filters.values.name()).toBe('fire');
    expect(filters.values.min()).toBe(2);
    expect(filters.values.max()).toBe(2); // normalized: max is never below min
    expect(filters.active()).toBe(true);
  });

  it('follows later URL changes (back/forward, links)', () => {
    const filters = create();
    expect(filters.active()).toBe(false);
    queryParams$.next({ levels: '2' });
    expect(filters.values.levels()).toEqual([2]);
  });

  it('writes changes back to the URL with replaceUrl', () => {
    const filters = create();
    filters.toggle('levels', 5);
    filters.toggle('levels', 2);
    expect(filters.values.levels()).toEqual([2, 5]);
    filters.set('conc', true);

    expect(navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { levels: '2,5', conc: '1', name: null, min: null, max: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });

    filters.toggle('levels', 5);
    expect(filters.values.levels()).toEqual([2]);
  });

  it('reset clears every filter and the URL', () => {
    queryParams$.next({ levels: '1', conc: 'true', name: 'x' });
    const filters = create();
    filters.reset();
    expect(filters.active()).toBe(false);
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: { levels: null, conc: null, name: null, min: null, max: null }
    }));
  });

  it('sync passes extra params through', () => {
    const filters = create();
    filters.sync({ type: 'EI' });
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: expect.objectContaining({ type: 'EI', conc: null })
    }));
  });

  it('debounces URL sync for textParam while updating the signal immediately', () => {
    vi.useFakeTimers();
    try {
      const filters = create();
      filters.set('name', 'f');
      filters.set('name', 'fi');
      filters.set('name', 'fire');

      expect(filters.values.name()).toBe('fire');
      expect(navigate).not.toHaveBeenCalled();

      vi.advanceTimersByTime(200);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
        queryParams: expect.objectContaining({ name: 'fire' })
      }));
    } finally {
      vi.useRealTimers();
    }
  });
});
