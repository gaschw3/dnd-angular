import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { QuickSearchComponent } from './quick-search.component';
import { QuickSearchService } from './quick-search.service';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { emptyDataServiceMock } from 'src/app/shared/services/dnd-data.service.testing';
import { DndClass } from 'src/app/models/dnd-class';
import { normalizeItem } from 'src/app/models/item';
import { Monster } from 'src/app/models/monster';
import { normalizeRule } from 'src/app/models/rule';

describe('QuickSearchComponent', () => {
  let component: QuickSearchComponent;
  let navigateByUrl: ReturnType<typeof vi.fn>;

  const mockClasses = [
    {
      id: 'barbarian',
      name: 'Barbarian',
      source: "PHB'24",
      subclassTitle: 'Barbarian Subclass',
      subclass: [
        { name: 'Path of the Berserker', shortName: 'Berserker', source: "PHB'24" },
        { name: 'Path of Wild Magic', shortName: 'Wild Magic', source: 'TCE' }
      ],
      classFeature: [
        { id: 'rage', name: 'Rage', level: 1, source: "PHB'24", subclassShortName: '' },
        { id: 'barbarian-subclass', name: 'Barbarian Subclass', level: 3, source: "PHB'24", subclassShortName: '', grantsSubclassFeature: true }
      ],
      subclassFeature: [
        { id: 'wild-magic-path-of-wild-magic', name: 'Path of Wild Magic', level: 3, source: 'TCE', subclassShortName: 'Wild Magic', header: 0 },
        { id: 'wild-magic-wild-surge', name: 'Wild Surge', level: 3, source: 'TCE', subclassShortName: 'Wild Magic', header: 1 }
      ]
    },
    {
      id: 'artificer',
      name: 'Artificer',
      source: 'EFA',
      subclassTitle: 'Artificer Subclass',
      subclass: [
        { name: 'Battle Smith', shortName: 'Battle Smith', source: 'EFA' }
      ],
      classFeature: [],
      subclassFeature: []
    }
  ] as unknown as DndClass[];

  const languagesRule = normalizeRule({ name: 'Languages', source: "PHB'24", ruleType: 'C', aliases: ['Infernal'] });

  beforeEach(async () => {
    localStorage.clear();
    navigateByUrl = vi.fn().mockResolvedValue(true);

    await TestBed.configureTestingModule({
      imports: [QuickSearchComponent],
      providers: [
        {
          provide: DndDataService,
          useValue: emptyDataServiceMock({
            getClasses: () => of(mockClasses),
            getRules: () => of([languagesRule]),
            getItems: () => of([
              normalizeItem({ name: 'Dagger', source: "PHB'24", type: 'M', rarity: 'none' }),
              normalizeItem({ name: 'Psychic Blade', source: "PHB'24", type: 'M', rarity: 'none', hidden: true })
            ]),
            getMonsters: () => of([
              { id: 'brown-bear', name: 'Brown Bear', cr: '1', crLabel: '1', source: "MM'24", type: 'beast' },
              { id: 'goblin-boss', name: 'Goblin Boss', cr: '1', crLabel: '1', source: "MM'24", type: { type: 'fey', tags: ['goblinoid'] } }
            ] as Monster[])
          })
        },
        {
          provide: Router,
          useValue: { navigateByUrl }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(QuickSearchComponent);
    component = fixture.componentInstance;
    component.open();
    fixture.detectChanges();
  });

  it('indexes subclasses and supports filtering by Subclass category', () => {
    component.setCategory('Subclass');
    expect(component.results().map(r => r.name)).toEqual([
      'Path of the Berserker',
      'Path of Wild Magic',
      'Battle Smith'
    ]);
  });

  it('ranks subclass shortName prefix matches ahead of other matches', () => {
    component.onQueryChange('berserk');
    const results = component.results();
    expect(results.length).toBe(1);
    expect(results[0].name).toBe('Path of the Berserker');
    expect(results[0].category).toBe('Subclass');
    expect(results[0].subtitle).toBe("Barbarian · PHB'24");
  });

  it('finds subclasses by parent class name', () => {
    component.setCategory('Subclass');
    component.onQueryChange('barbarian');
    expect(component.results().map(r => r.name)).toEqual([
      'Path of the Berserker',
      'Path of Wild Magic'
    ]);
  });

  it('leaves out hidden items', () => {
    component.setCategory('Item');
    expect(component.results().map(r => r.name)).toEqual(['Dagger']);
  });

  it('finds monsters by creature type and CR', () => {
    component.onQueryChange('beast cr 1');
    expect(component.results().map(r => r.name)).toEqual(['Brown Bear']);
    component.onQueryChange('cr 1 fey');
    expect(component.results().map(r => r.name)).toEqual(['Goblin Boss']);
  });

  it('goes back to every category when reopened', () => {
    component.setCategory('Spell');
    component.close();
    TestBed.tick();
    component.open();
    TestBed.tick();
    expect(component.activeCategory()).toBe('All');
  });

  it('finds a rule by its aliases', () => {
    component.onQueryChange('infernal');
    expect(component.results().map(r => [r.name, r.alias])).toEqual([['Languages', 'Infernal']]);
  });

  it('navigates to the parent class with encoded subclass query param', () => {
    component.onQueryChange('wild magic');
    const match = component.results()[0];
    expect(match.route).toBe('/classes/barbarian?subclass=Wild%20Magic');

    component.select(match);
    expect(navigateByUrl).toHaveBeenCalledWith('/classes/barbarian?subclass=Wild%20Magic');
    expect(component.isOpen()).toBe(false);
    expect(component.query()).toBe('');
  });

  it('lists class and subclass features, without placeholders or subclass intros', () => {
    component.setCategory('Feature');
    expect(component.results().map(r => [r.name, r.subtitle, r.route])).toEqual([
      ['Rage', "Barbarian 1 · PHB'24", '/classes/barbarian#rage'],
      ['Wild Surge', 'Wild Magic Barbarian 3 · TCE', '/classes/barbarian?subclass=Wild%20Magic#wild-magic-wild-surge']
    ]);
  });

  it('finds class features by class and level', () => {
    component.onQueryChange('barbarian 1');
    expect(component.results().map(r => r.name)).toEqual(['Rage']);
  });

  it('only offers pins for results with a page of their own', () => {
    expect(component.results().find(r => r.name === 'Rage')?.unpinnable).toBe(true);
    expect(component.results().find(r => r.name === 'Barbarian')?.unpinnable).toBeFalsy();
  });

  it('selects the active result when pressing Enter in the search input', () => {
    component.onQueryChange('berserk');
    const input = document.querySelector('.qs-input') as HTMLInputElement;
    expect(input).toBeTruthy();

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(navigateByUrl).toHaveBeenCalledWith('/classes/barbarian?subclass=Berserker');
    expect(component.isOpen()).toBe(false);
  });
});

describe('QuickSearchComponent incremental index', () => {
  it('searches datasets that have loaded while slower ones are still pending', async () => {
    const monsters$ = new Subject<Monster[]>();
    await TestBed.configureTestingModule({
      imports: [QuickSearchComponent],
      providers: [
        {
          provide: DndDataService,
          useValue: emptyDataServiceMock({
            getSpells: () => of([{ id: 'fireball', name: 'Fireball', level: '3', school: { name: 'Evocation' }, source: 'XPHB', classes: [] }]),
            getMonsters: () => monsters$
          })
        },
        { provide: Router, useValue: { navigateByUrl: vi.fn() } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(QuickSearchComponent);
    const component = fixture.componentInstance;
    component.open();
    fixture.detectChanges();

    expect(component.loading()).toBe(true);
    expect(component.results().map(r => r.name)).toEqual(['Fireball']);

    monsters$.next([{ id: 'goblin', name: 'Goblin', cr: '1/4', source: 'XMM' } as Monster]);
    monsters$.complete();

    expect(component.loading()).toBe(false);
    // stable category order: spells before monsters even though monsters arrived last
    expect(component.results().map(r => r.name)).toEqual(['Fireball', 'Goblin']);
  });
});

describe('QuickSearchComponent failed datasets', () => {
  it('skips a dataset that fails, reports it without leaving the page, and retries on reopen', async () => {
    const navigate = vi.fn();
    const navigateByUrl = vi.fn();
    let monstersFail = true;
    await TestBed.configureTestingModule({
      imports: [QuickSearchComponent],
      providers: [
        {
          provide: DndDataService,
          useValue: emptyDataServiceMock({
            getSpells: () => of([{ id: 'fireball', name: 'Fireball', level: '3', school: { name: 'Evocation' }, source: 'XPHB', classes: [] }]),
            getMonsters: () =>
              monstersFail ? throwError(() => new Error('404')) : of([{ id: 'goblin', name: 'Goblin', cr: '1/4', source: 'XMM' } as Monster])
          })
        },
        { provide: Router, useValue: { navigate, navigateByUrl } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(QuickSearchComponent);
    const component = fixture.componentInstance;
    component.open();
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.failedSources()).toEqual(['Monsters']);
    expect(component.results().map(r => r.name)).toEqual(['Fireball']);
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();

    monstersFail = false;
    component.close();
    fixture.detectChanges();
    component.open();
    fixture.detectChanges();

    expect(component.failedSources()).toEqual([]);
    expect(component.results().map(r => r.name)).toEqual(['Fireball', 'Goblin']);
  });
});

describe('QuickSearchComponent opened through QuickSearchService', () => {
  it('builds its index when created already open, and closes through the service', async () => {
    await TestBed.configureTestingModule({
      imports: [QuickSearchComponent],
      providers: [
        {
          provide: DndDataService,
          useValue: emptyDataServiceMock({
            getSpells: () => of([{ id: 'fireball', name: 'Fireball', level: '3', school: { name: 'Evocation' }, source: 'XPHB', classes: [] }])
          })
        },
        { provide: Router, useValue: { navigateByUrl: vi.fn() } }
      ]
    }).compileComponents();

    const search = TestBed.inject(QuickSearchService);
    search.open();

    const fixture = TestBed.createComponent(QuickSearchComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.isOpen()).toBe(true);
    expect(component.results().map(r => r.name)).toEqual(['Fireball']);
    expect(document.querySelector('.qs-input')).toBeTruthy();

    component.close();
    expect(search.isOpen()).toBe(false);
  });
});
