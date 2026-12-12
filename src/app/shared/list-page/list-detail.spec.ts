import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { pageTitle } from 'src/app/shared/helpers/navigation';
import { createListDetail } from './list-detail';

interface Entry {
  id: string;
  name: string;
}

describe('createListDetail', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let navigate: ReturnType<typeof vi.fn>;
  let events$: Subject<unknown>;
  let navigationExtras: { replaceUrl?: boolean; info?: unknown };

  const create = (data: Observable<Entry[]>) =>
    runInInjectionContext(TestBed.inject(Injector), () =>
      createListDetail<Entry>({ data, param: 'spellName', listTitle: 'Spells', basePath: '/spells' })
    );

  beforeEach(() => {
    paramMap$ = new BehaviorSubject(convertToParamMap({}));
    navigate = vi.fn().mockResolvedValue(true);
    events$ = new Subject();
    navigationExtras = {};
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        { provide: Router, useValue: { navigate, events: events$, currentNavigation: () => ({ extras: navigationExtras }) } }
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
    expect(navigate).toHaveBeenCalledWith(['/spells', 'fireball'], expect.objectContaining({ queryParamsHandling: 'preserve' }));
  });

  describe('scrolling to the entry', () => {
    const entries = [{ id: 'fireball', name: 'Fireball' }, { id: 'shield', name: 'Shield' }];
    let anchor: HTMLElement;
    let scrollIntoView: ReturnType<typeof vi.fn>;

    const finishNavigation = (extras: typeof navigationExtras) => {
      navigationExtras = extras;
      events$.next(new NavigationEnd(1, '/spells/fireball', '/spells/fireball'));
      TestBed.tick();
    };

    beforeEach(() => {
      scrollIntoView = vi.fn();
      anchor = document.createElement('div');
      anchor.className = 'display-detail-anchor';
      anchor.scrollIntoView = scrollIntoView as unknown as typeof anchor.scrollIntoView;
      document.body.append(anchor);
    });

    afterEach(() => {
      anchor.remove();
    });

    it('scrolls when a link opens an entry, but not for the bare list', () => {
      create(of(entries));
      TestBed.tick();
      expect(scrollIntoView).not.toHaveBeenCalled();

      paramMap$.next(convertToParamMap({ spellName: 'shield' }));
      TestBed.tick();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('scrolls once for a row tap, not again when the route catches up', () => {
      const spells = create(of(entries));
      spells.select(entries[0]);
      paramMap$.next(convertToParamMap({ spellName: 'fireball' }));
      finishNavigation(navigate.mock.calls[0][1]);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    });

    it('scrolls again when the open entry is reopened, but not when a filter changes', () => {
      paramMap$.next(convertToParamMap({ spellName: 'fireball' }));
      create(of(entries));
      TestBed.tick();
      scrollIntoView.mockClear();

      finishNavigation({ replaceUrl: true });
      expect(scrollIntoView).not.toHaveBeenCalled();

      finishNavigation({});
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });
  });

  it("shows the error page when the page's own data fails to load", () => {
    create(throwError(() => new Error('404')));
    expect(navigate).toHaveBeenCalledWith(['/500'], { skipLocationChange: true });
  });
});
