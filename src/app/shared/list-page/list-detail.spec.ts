import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

import { pageTitle } from 'src/app/shared/helpers/navigation';
import { createListDetail } from './list-detail';

interface Entry {
  id: string;
  name: string;
}

describe('createListDetail', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let navigate: ReturnType<typeof vi.fn>;

  const create = (data: Observable<Entry[]>) =>
    runInInjectionContext(TestBed.inject(Injector), () =>
      createListDetail<Entry>({ data, param: 'spellName', listTitle: 'Spells', basePath: '/spells' })
    );

  beforeEach(() => {
    paramMap$ = new BehaviorSubject(convertToParamMap({}));
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        { provide: Router, useValue: { navigate } }
      ]
    });
  });

  it('selects the entry named in the route and sets the title', () => {
    const spells = create(of([{ id: 'fireball', name: 'Fireball' }, { id: 'shield', name: 'Shield' }]));
    expect(spells.all().length).toBe(2);
    expect(spells.selected()).toBeUndefined();
    expect(TestBed.inject(Title).getTitle()).toBe(pageTitle('Spells'));

    paramMap$.next(convertToParamMap({ spellName: 'shield' }));
    expect(spells.selected()?.name).toBe('Shield');
    expect(TestBed.inject(Title).getTitle()).toBe(pageTitle('Shield'));
  });

  it('select() navigates to the entry while keeping the query params', () => {
    const spells = create(of([{ id: 'fireball', name: 'Fireball' }]));
    spells.select(spells.all()[0]);
    expect(navigate).toHaveBeenCalledWith(['/spells', 'fireball'], { queryParamsHandling: 'preserve' });
  });

  it("shows the error page when the page's own data fails to load", () => {
    create(throwError(() => new Error('404')));
    expect(navigate).toHaveBeenCalledWith(['/500'], { skipLocationChange: true });
  });
});
