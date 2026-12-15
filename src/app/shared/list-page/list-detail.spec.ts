import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ViewportScroller } from '@angular/common';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { pageTitle } from 'src/app/shared/helpers/navigation';
import { createListDetail } from './list-detail';

interface Entry {
  id: string;
  name: string;
  change?: string;
}

describe('createListDetail', () => {
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let navigate: ReturnType<typeof vi.fn>;
  let events$: Subject<unknown>;
  let navigationExtras: { replaceUrl?: boolean; info?: unknown };
  let snapshot: { fragment: string | null };

  const create = (data: Observable<Entry[]>, detailReady?: () => boolean) =>
    runInInjectionContext(TestBed.inject(Injector), () =>
      createListDetail<Entry>({ data, param: 'spellName', listTitle: 'Spells', basePath: '/spells', detailReady })
    );

  beforeEach(() => {
    paramMap$ = new BehaviorSubject(convertToParamMap({}));
    navigate = vi.fn().mockResolvedValue(true);
    events$ = new Subject();
    navigationExtras = {};
    snapshot = { fragment: null };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable(), snapshot } },
        { provide: Router, useValue: { navigate, events: events$, currentNavigation: () => ({ extras: navigationExtras }) } }
      ]
    });
  });

  it('selects the entry named in the route and sets the title', () => {
    const spells = create(of([{ id: 'fireball', name: 'Fireball' }, { id: 'shield', name: 'Shield' }]));
    expect(spells.loading()).toBe(false);
    expect(spells.all().length).toBe(2);
    expect(spells.selected()).toBeUndefined();
    expect(spells.linkOf(spells.all()[0])).toEqual(['/spells', 'fireball']);
    expect(TestBed.inject(Title).getTitle()).toBe(pageTitle('Spells'));

    paramMap$.next(convertToParamMap({ spellName: 'shield' }));
    expect(spells.selected()?.name).toBe('Shield');
    expect(TestBed.inject(Title).getTitle()).toBe(pageTitle('Shield'));
  });

  it('tracks loading until the first dataset arrives', () => {
    const data$ = new Subject<Entry[]>();
    const spells = create(data$);
    expect(spells.loading()).toBe(true);

    data$.next([{ id: 'fireball', name: 'Fireball' }]);
    expect(spells.loading()).toBe(false);
  });

  it('knows whether any entry has a change tag', () => {
    expect(create(of([{ id: 'fireball', name: 'Fireball' }])).hasChanges()).toBe(false);
    expect(create(of([{ id: 'fireball', name: 'Fireball' }, { id: 'shield', name: 'Shield', change: 'nerf' }])).hasChanges()).toBe(true);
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

    it('waits for a detail pane that loads its own data', () => {
      const ready = signal(false);
      paramMap$.next(convertToParamMap({ spellName: 'fireball' }));
      create(of(entries), ready);
      TestBed.tick();
      expect(scrollIntoView).not.toHaveBeenCalled();

      ready.set(true);
      TestBed.tick();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('goes to the part of the entry named in the link, but not on a row tap', () => {
      const scrollToAnchor = vi.spyOn(TestBed.inject(ViewportScroller), 'scrollToAnchor').mockImplementation(() => undefined);
      anchor.id = 'sneak-attack';
      snapshot.fragment = 'sneak-attack';
      paramMap$.next(convertToParamMap({ spellName: 'fireball' }));
      const spells = create(of(entries));
      TestBed.tick();
      expect(scrollToAnchor).toHaveBeenCalledWith('sneak-attack', { behavior: 'instant' });
      expect(scrollIntoView).not.toHaveBeenCalled();

      // a jump within the open entry is the router's to scroll
      finishNavigation({});
      expect(scrollToAnchor).toHaveBeenCalledTimes(1);

      spells.select(entries[1]);
      TestBed.tick();
      expect(scrollToAnchor).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });
  });

  it("shows the error page when the page's own data fails to load", () => {
    create(throwError(() => new Error('404')));
    expect(navigate).toHaveBeenCalledWith(['/500'], { skipLocationChange: true });
  });
});
