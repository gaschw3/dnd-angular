import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { HomeComponent } from './home.component';
import { Condition, normalizeCondition } from 'src/app/models/condition';
import { GazetteerEntry } from 'src/app/models/gazetteer';
import { MapLocationsData } from 'src/app/models/map-location';
import { QuickSearchService } from 'src/app/shell/quick-search/quick-search.service';
import { BookmarksService } from 'src/app/shared/services/bookmarks.service';
import { ClassSummary, DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ThemeService } from 'src/app/shared/services/theme.service';

const mockClasses: ClassSummary[] = [
  { id: 'cleric', name: 'Cleric', source: "PHB'24", file: 'cleric.json' },
  { id: 'fighter', name: 'Fighter', source: "PHB'24", file: 'fighter.json' },
  { id: 'wizard', name: 'Wizard', source: "PHB'24", file: 'wizard.json' }
];

const mockConditions: Condition[] = [
  normalizeCondition({ name: 'Blinded', source: "PHB'24", type: 'condition' }),
  normalizeCondition({ name: 'Bloodied', source: "PHB'24", type: 'status' }),
  normalizeCondition({ name: 'Dazed', source: 'BREW', type: 'condition' }),
  normalizeCondition({ name: 'Sewer Plague', source: "DMG'24", type: 'disease' })
];

const mockLocations: MapLocationsData = {
  labels: [
    { name: 'Arkhos', kind: 'country', size: 20, path: [[100, 100]], region: 'Arkhos' },
    { name: 'Ilia', kind: 'continent', size: 150, path: [[200, 200]], region: 'Ilia' },
    { name: 'Ketrix', kind: 'country', size: 24, path: [[150, 150]], region: 'Ilia' }
  ],
  places: [
    { name: 'Scythia', x: 110, y: 110, kind: 'city', region: 'Arkhos' },
    { name: 'Mornrise', x: 180, y: 180, kind: 'town', region: 'Pfennig' },
    { name: 'Secret Vault', x: 190, y: 190, kind: 'poi', region: 'Pfennig', hidden: true }
  ]
};

const mockGazetteer = new Map<string, GazetteerEntry>([
  ['scythia', { summary: 'Austere warrior-polis of {@place Arkhos}.', facts: { Ruler: 'Ephors' } }],
  ['mornrise', { summary: 'Fog-bound border town.' }],
  ['secret-vault', { summary: 'Hidden places should not appear in the spotlight.' }]
]);

describe('HomeComponent', () => {
  const createComponent = async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        {
          provide: DndDataService,
          useValue: {
            getClassIndex: () => of(mockClasses),
            getConditions: () => of(mockConditions),
            getMapLocations: () => of(mockLocations),
            getGazetteer: () => of(mockGazetteer)
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders classes with icons, non-disease conditions with hover links, and opens global search', async () => {
    const fixture = await createComponent();
    const el: HTMLElement = fixture.nativeElement;
    const quickSearch = TestBed.inject(QuickSearchService);

    expect(el.querySelectorAll('.home-class-tile').length).toBe(3);
    const classIcons = Array.from(el.querySelectorAll<HTMLElement>('.home-class-tile .home-tile-icon'));
    expect(classIcons.length).toBe(3);
    expect(classIcons[0].style.getPropertyValue('--svg-mask')).toBe('url(assets/svgs/classes/cleric.svg)');

    const conditionLinks = Array.from(el.querySelectorAll<HTMLAnchorElement>('.home-condition-tile'));
    expect(conditionLinks.map(link => link.textContent?.trim())).toEqual(['Blinded', 'Bloodied', 'Dazed']);
    expect(conditionLinks[0].classList.contains('internal-link')).toBe(true);
    expect(conditionLinks[0].getAttribute('href')).toBe('./conditions/blinded');
    expect(conditionLinks[0].querySelector<HTMLElement>('.home-tile-icon')?.style.getPropertyValue('--svg-mask')).toBe(
      'url(assets/svgs/conditions/blind.svg)'
    );
    expect(conditionLinks[2].querySelector('fa-icon')).not.toBeNull();

    expect(quickSearch.isOpen()).toBe(false);
    el.querySelector<HTMLButtonElement>('.home-search-trigger')?.click();
    expect(quickSearch.isOpen()).toBe(true);
  });

  it('hides the saved resume bar when nothing is stored and shows it when prep data exists', async () => {
    const emptyFixture = await createComponent();
    expect(emptyFixture.nativeElement.querySelector('.home-resume-bar')).toBeNull();

    TestBed.resetTestingModule();
    localStorage.setItem('eotcc_encounters_v1', JSON.stringify([{ id: '1', name: 'Ambush' }]));
    localStorage.setItem('eotcc_character_builder_v1', JSON.stringify({ backgroundId: 'acolyte-phb-24' }));

    const savedFixture = await createComponent();
    const bookmarks = TestBed.inject(BookmarksService);
    bookmarks.toggle({ id: 'fireball', name: 'Fireball', category: 'Spell', route: '/spells/fireball' });
    savedFixture.detectChanges();

    const barText = savedFixture.nativeElement.querySelector('.home-resume-bar')?.textContent ?? '';
    expect(barText).toContain('Pinned (1)');
    expect(barText).toContain('Saved Encounters (1)');
    expect(barText).toContain('Character Draft');
  });

  it('excludes hidden places from the map spotlight and shuffles without repeating', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;

    expect(component.featuredPool().map(place => place.id)).toEqual(['scythia', 'mornrise']);

    const first = component.featuredPlace()?.id;
    expect(first).toBeTruthy();
    component.shufflePlace();
    expect(component.featuredPlace()?.id).not.toBe(first);
  });

  it('syncs the portal select with a saved theme, external updates, and Plane Shift', async () => {
    localStorage.setItem('theme', 'royal');
    localStorage.setItem('particles', 'true');

    const fixture = await createComponent();
    const el: HTMLElement = fixture.nativeElement;
    const themeService = TestBed.inject(ThemeService);

    const select = el.querySelector<HTMLSelectElement>('#home-theme-select');
    const particles = el.querySelector<HTMLInputElement>('#home-particles');
    expect(themeService.theme()).toBe('royal');
    expect(select?.value).toBe('royal');
    expect(particles?.checked).toBe(true);

    themeService.setTheme('stars');
    fixture.detectChanges();
    expect(select?.value).toBe('stars');

    el.querySelector<HTMLButtonElement>('#home-plane-shift')?.click();
    fixture.detectChanges();
    expect(themeService.theme()).not.toBe('stars');
    expect(select?.value).toBe(themeService.theme());
  });
});
