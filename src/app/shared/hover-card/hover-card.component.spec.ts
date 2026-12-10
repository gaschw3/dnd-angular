import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';

import { HoverCardComponent } from './hover-card.component';
import { normalizeSpell } from 'src/app/models/spell';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { emptyDataServiceMock } from 'src/app/shared/services/dnd-data.service.testing';

const spell = (name: string) =>
  normalizeSpell({
    name,
    source: 'XPHB',
    level: 3,
    school: 'V',
    time: [{ number: 1, unit: 'action' }],
    range: { type: 'point', distance: { type: 'feet', amount: 150 } },
    components: { v: true, s: true },
    duration: [{ type: 'instant' }],
    entries: ['A bright streak flashes.']
  });
const FIREBALL = spell('Fireball');
const SHIELD = spell('Shield');

describe('HoverCardComponent', () => {
  let component: HoverCardComponent;
  let page: HTMLElement;
  const originalMatchMedia = window.matchMedia;

  const create = async (canHover = true) => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: canHover }) as unknown as typeof window.matchMedia;
    await TestBed.configureTestingModule({
      imports: [HoverCardComponent],
      providers: [
        { provide: Router, useValue: { events: new Subject() } },
        {
          provide: DndDataService,
          useValue: emptyDataServiceMock({
            getSpells: () => of([FIREBALL, SHIELD]),
            getMapLocations: () =>
              of({
                labels: [],
                places: [{ name: 'Throne', x: 4159.3, y: 950, kind: 'city', type: 'capital', region: 'Concordat' }]
              }),
            getGazetteer: () => of(new Map([['throne', { summary: 'Capital of the Concordat.' }]]))
          })
        }
      ]
    }).compileComponents();
    component = TestBed.createComponent(HoverCardComponent).componentInstance;
  };

  const link = (href: string): HTMLAnchorElement => links(href)[0];
  const links = (...hrefs: string[]): HTMLAnchorElement[] => {
    page.innerHTML = hrefs.map(href => `<a class="internal-link" href="${href}">link</a> `).join('');
    return Array.from(page.querySelectorAll('a'));
  };

  const hover = (target: Element) => target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const leave = (target: Element) =>
    target.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));

  beforeEach(() => {
    vi.useFakeTimers();
    page = document.createElement('div');
    document.body.appendChild(page);
  });

  afterEach(() => {
    vi.useRealTimers();
    page.remove();
    window.matchMedia = originalMatchMedia;
  });

  it('previews an entry after the pointer rests on its link', async () => {
    await create();
    const fireball = link('./spells/fireball');

    hover(fireball);
    expect(component.card()).toBeNull(); // not straight away

    vi.advanceTimersByTime(350);
    expect(component.card()?.content?.spell?.name).toBe('Fireball');
  });

  it('closes shortly after the pointer leaves', async () => {
    await create();
    const fireball = link('./spells/fireball');
    hover(fireball);
    vi.advanceTimersByTime(350);

    leave(fireball);
    vi.advanceTimersByTime(200);
    expect(component.card()).toBeNull();
  });

  it('switches straight to the next card when moving quickly between links', async () => {
    await create();
    const [fireball, shield] = links('./spells/fireball', './spells/shield');
    hover(fireball);
    vi.advanceTimersByTime(350);

    leave(fireball);
    hover(shield);
    vi.advanceTimersByTime(120);
    expect(component.card()?.content?.spell?.name).toBe('Shield');

    vi.advanceTimersByTime(1000); // the first card's hide timer must not close the new one
    expect(component.card()?.content?.spell?.name).toBe('Shield');
  });

  it("still opens the next card when the last one's hide timer fires first", async () => {
    await create();
    const [fireball, shield] = links('./spells/fireball', './spells/shield');
    hover(fireball);
    vi.advanceTimersByTime(350);

    leave(fireball);
    vi.advanceTimersByTime(150); // crossing the gap between links
    hover(shield);
    vi.advanceTimersByTime(50); // Fireball's card closes here...
    expect(component.card()).toBeNull();

    vi.advanceTimersByTime(350); // ...and Shield's still opens without leaving and re-entering
    expect(component.card()?.content?.spell?.name).toBe('Shield');
  });

  it('does not open if the pointer leaves before the delay', async () => {
    await create();
    const fireball = link('./spells/fireball?level=3');
    hover(fireball);
    vi.advanceTimersByTime(100);
    leave(fireball);
    vi.advanceTimersByTime(500);
    expect(component.card()).toBeNull();
  });

  it('skips links with no preview and links to missing entries', async () => {
    await create();
    hover(link('./classes/rogue'));
    vi.advanceTimersByTime(350);
    expect(component.card()).toBeNull();

    hover(link('./spells/not-a-spell'));
    vi.advanceTimersByTime(350);
    expect(component.card()).toBeNull();
  });

  it('previews a map place with its gazetteer brief', async () => {
    await create();
    hover(link('./map/throne'));
    vi.advanceTimersByTime(350);

    expect(component.card()?.content?.place).toEqual({
      name: 'Throne',
      subtitle: 'Capital · Concordat',
      lore: { summary: 'Capital of the Concordat.' }
    });
  });

  it('stays off on touch screens', async () => {
    await create(false);
    hover(link('./spells/fireball'));
    vi.advanceTimersByTime(350);
    expect(component.card()).toBeNull();
  });

  it('consumes Escape when closing an open card so map panels behind it stay open', async () => {
    await create();
    hover(link('./spells/fireball'));
    vi.advanceTimersByTime(350);
    expect(component.card()).not.toBeNull();

    const closeEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    document.dispatchEvent(closeEvent);
    expect(closeEvent.defaultPrevented).toBe(true);
    expect(component.card()).toBeNull();

    const idleEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    document.dispatchEvent(idleEvent);
    expect(idleEvent.defaultPrevented).toBe(false);
  });
});
