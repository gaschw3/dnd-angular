import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NEVER, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { CaveComponent } from './cave.component';
import { CAVE, KEYS_HELP, TOUCH_HELP } from './world';

const SAVE = 'eotcc_cave_save';

describe('CaveComponent', () => {
  let fixture: ComponentFixture<CaveComponent>;
  let spells: Subject<unknown[]>;
  const router = { navigateByUrl: vi.fn(), events: NEVER };
  const element = () => fixture.nativeElement as HTMLElement;
  const log = () => [...element().querySelectorAll('.cave-lines > *')].map(line => line.textContent);

  function create(): void {
    TestBed.resetTestingModule();
    spells = new Subject();
    TestBed.configureTestingModule({
      imports: [CaveComponent],
      providers: [
        { provide: Router, useValue: router },
        { provide: DndDataService, useValue: { getSpells: () => spells } }
      ]
    });
    fixture = TestBed.createComponent(CaveComponent);
    fixture.detectChanges();
  }

  async function type(command: string): Promise<void> {
    const field = element().querySelector('input')!;
    field.value = command;
    field.dispatchEvent(new Event('input'));
    element().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    create();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('starts small, and opens up at the first light', async () => {
    await type('look');
    expect(log()).toEqual(['> look', CAVE.dark.look]);
    expect(element().querySelector('.cave-grown')).toBeNull();

    await type('light torch');
    expect(element().querySelector('.cave-grown.cave-lit')).not.toBeNull();
  });

  it('keeps the map and your pack out of the way until you look at them', async () => {
    const side = () => element().querySelector('.cave-side')?.textContent ?? '';
    await type('map');
    await type('light torch');
    expect(side().trim()).toBe('');
    expect(element().querySelector('.cave-open')).toBeNull();

    await type('i');
    expect(side()).toContain('a torch (lit)');
    expect(side()).not.toContain('[@]');
    expect(element().querySelector('.cave-open')).not.toBeNull();

    await type('map');
    expect(side()).toContain('[@]---?');
    await type('e');
    expect(side()).toContain('Underground Stream');

    // and they're still out when you come back
    fixture.destroy();
    create();
    expect(side()).toContain('Underground Stream');
    expect(side()).toContain('a torch (lit)');
    expect(element().querySelector('.cave-open')).not.toBeNull();
  });

  it('only brings back the panels you had out', async () => {
    await type('light. i');
    fixture.destroy();
    create();
    const side = element().querySelector('.cave-side')!.textContent;
    expect(side).toContain('a torch (lit)');
    expect(side).not.toContain('[@]');
  });

  it('stays open when the light goes out', async () => {
    await type('light torch. map');
    element().dispatchEvent(new Event('focusin'));
    spells.next([{ id: 'darkness', name: 'Darkness', level: '2', damageTypes: [], attacks: [], saves: [] }]);
    spells.complete();
    await vi.waitFor(async () => {
      await type('cast darkness');
      expect(element().querySelector('.cave-lit')).toBeNull();
    });
    expect(element().querySelector('.cave-grown')).not.toBeNull();
    expect(element().querySelector('.cave-side')?.textContent).toContain('too dark to read your map');
  });

  it('holds a cast until the spell list arrives', async () => {
    await type('cast light');
    expect(log()).toEqual(['> cast light']);
    spells.next([{ id: 'light', name: 'Light', level: '0', damageTypes: [], attacks: [], saves: [] }]);
    spells.complete();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element().querySelector('.cave-lit')).not.toBeNull();
    });
  });

  it('knows a spell by its name alone, even before the spell list arrives', async () => {
    await type('fire bolt');
    expect(log()).toEqual(['> fire bolt']);
    spells.next([{ id: 'fire-bolt', name: 'Fire Bolt', level: '0', damageTypes: ['fire'], attacks: [], saves: [] }]);
    spells.complete();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(log()).toHaveLength(2);
    });
    expect(log()[1]).not.toContain("don't know");
  });

  it('keeps commands in order when one has to wait', async () => {
    await type('cast light');
    await type('look');
    await type('e');
    expect(log()).toEqual(['> cast light']);
    spells.next([{ id: 'light', name: 'Light', level: '0', damageTypes: [], attacks: [], saves: [] }]);
    spells.complete();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(log().at(-2)).toBe('Underground Stream');
    });
    expect(log().filter(line => line?.startsWith('> '))).toEqual(['> cast light', '> look', '> e']);
    expect(log().indexOf('> look')).toBeGreaterThan(1);
    // and back to answering at once
    await type('look');
    expect(log().at(-2)).toBe('Underground Stream');
  });

  it('draws the map with something to read out', async () => {
    await type('light. map');
    const map = element().querySelector('.cave-log pre')!;
    expect(map.textContent).toContain('[@]---?');
    expect(map.getAttribute('aria-label')).toContain('You are in: Unlighted Cave');
  });

  it('picks up where you left off, at full size', async () => {
    await type('light. e');
    fixture.destroy();
    create();
    expect(log().slice(0, 2)).toEqual(['You pick up where you left off.', 'Underground Stream']);
    expect(element().querySelector('.cave-grown.cave-lit')).not.toBeNull();
  });

  it('comes back small to a delve that never had a light', async () => {
    await type('drop torch');
    fixture.destroy();
    create();
    expect(log()).toEqual(['You pick up where you left off.']);
    expect(element().querySelector('.cave-grown')).toBeNull();
  });

  it('waits for you to read the end before leaving, and starts over small next time', async () => {
    await type('light');
    const saved = JSON.parse(localStorage.getItem(SAVE)!);
    localStorage.setItem(SAVE, JSON.stringify({ ...saved, places: { ...saved.places, rope: 'carried' } }));
    fixture.destroy();
    create();
    await type('up');
    expect(log().at(-1)).toContain('This gives you the rank of');
    expect(element().querySelector('input')).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(router.navigateByUrl).not.toHaveBeenCalled();

    // it has the focus, so enter presses it
    const onward = element().querySelector<HTMLButtonElement>('.cave-onward')!;
    expect(document.activeElement).toBe(onward);
    onward.click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');

    fixture.destroy();
    create();
    expect(log()).toEqual([]);
    expect(element().querySelector('.cave-grown')).toBeNull();
    await type('i');
    expect(log()[1]).toContain('a torch (unlit)');
  });

  it('opens a list with the filters the way out asks for', async () => {
    await type('light');
    const saved = JSON.parse(localStorage.getItem(SAVE)!);
    localStorage.setItem(SAVE, JSON.stringify({ ...saved, room: 'strongroom' }));
    fixture.destroy();
    create();
    await type('press weapons');
    // the wand in there needs the spell list
    spells.next([]);
    spells.complete();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element().querySelector('.cave-onward')).not.toBeNull();
    });
    element().querySelector<HTMLButtonElement>('.cave-onward')!.click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/items?type=weapons&magic=no');
  });

  it('only listens to an empty line when saying nothing is an answer', async () => {
    await type('light');
    localStorage.setItem(SAVE, JSON.stringify({ ...JSON.parse(localStorage.getItem(SAVE)!), room: 'quietHall' }));
    fixture.destroy();
    create();
    const before = log();
    await type('');
    expect(log()).toEqual(before);
    await type('open door');
    await type('');
    expect(log()).toContain('> ');
    await type('s');
    element().querySelector<HTMLButtonElement>('.cave-onward')!.click();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/lore/on-the-four-silences');
  });

  it('finishes words with tab, and goes round the choices', async () => {
    const field = element().querySelector('input')!;
    const tab = (shiftKey = false) => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true });
      field.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(tab()).toBe(false); // out of the box
    field.value = 'inven';
    expect(tab()).toBe(true);
    expect(field.value).toBe('inventory ');

    field.value = 'dr';
    tab();
    const first = field.value;
    tab();
    expect(field.value).not.toBe(first);
    tab(true);
    expect(field.value).toBe(first);
    field.value = 'zzz';
    expect(tab()).toBe(true);
    expect(field.value).toBe('zzz');
  });

  it('has no command that only leaves the page', async () => {
    await type('light');
    for (const command of ['leave', 'exit', 'quit', 'home', 'leave the cave']) {
      await type(command);
    }
    vi.advanceTimersByTime(3000);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows your health once you are short of it', async () => {
    const vitals = () => element().querySelector('.cave-vitals')?.textContent;
    await type('light. e. e. d');
    expect(vitals()).toBeUndefined();
    await type('e');
    await type('e');
    // one way or another, that was the pit
    expect(vitals()).toMatch(/HP \d+\/30/);
  });

  it('carries on from the top when you die, and starts small next time', async () => {
    // straight to somewhere deadly
    await type('light');
    localStorage.setItem(SAVE, JSON.stringify({ ...JSON.parse(localStorage.getItem(SAVE)!), room: 'face' }));
    fixture.destroy();
    create();
    await type('enter mouth. look');
    expect(log()).toContain('*** You have died ***');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(element().querySelector('.cave-grown')).not.toBeNull();
    expect(element().querySelector('.cave-lit')).toBeNull();

    fixture.destroy();
    create();
    expect(log()).toEqual([]);
    expect(element().querySelector('.cave-grown')).toBeNull();
    await type('light. look');
    expect(log().at(-2)).toBe('Unlighted Cave');
  });

  it('starts over from nothing with "new", for testing', async () => {
    await type('light. i. map. e');
    await type('new');
    expect(log()).toEqual([]);
    expect(element().querySelector('.cave-grown, .cave-open, .cave-lit')).toBeNull();
    await type('light. map');
    expect(element().querySelector('.cave-side')?.textContent).not.toContain('Underground Stream');
    expect(element().querySelector('.cave-grown')).not.toBeNull();
  });

  it('keeps its cursor where the real one is', async () => {
    const field = element().querySelector('input')!;
    const cursor = () => element().querySelector<HTMLElement>('.cave-line-edit .cave-cursor')!.style.translate;
    const move = (start: number, end = start, direction: 'forward' | 'backward' = 'forward') => {
      field.setSelectionRange(start, end, direction);
      document.dispatchEvent(new Event('selectionchange'));
      fixture.detectChanges();
    };
    field.value = 'opn chest';
    move(2);
    expect(cursor()).toContain('2ch');
    move(2, 6, 'backward');
    expect(cursor()).toContain('2ch');
    move(2, 6);
    expect(cursor()).toContain('6ch');
    await type('look');
    expect(cursor()).toContain('0ch');
  });

  it('covers the page on a touch screen, until you close it', async () => {
    const box = () => element().querySelector<HTMLElement>('.cave')!;
    const page = document.documentElement;
    const tap = () => {
      element().querySelector('input')!.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
    };
    tap();
    expect(box().classList).not.toContain('cave-full'); // not with a mouse

    const viewport = Object.assign(new EventTarget(), { offsetLeft: 0, offsetTop: 0, width: 375, height: 700 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') }));
    try {
      tap();
      expect(box().classList).toContain('cave-full');
      expect(page.style.overflow).toBe('hidden');

      // the keyboard comes up
      Object.assign(viewport, { offsetTop: 40, height: 380 });
      viewport.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect([box().style.top, box().style.height]).toEqual(['40px', '380px']);

      await type('light');
      expect(box().classList).toContain('cave-grown');

      element().querySelector<HTMLButtonElement>('.cave-close')!.click();
      fixture.detectChanges();
      expect(box().classList).not.toContain('cave-full');
      expect(box().style.height).toBe('');
      expect(page.style.overflow).toBe('');

      // leaving the page lets go of it too
      tap();
      expect(page.style.overflow).toBe('hidden');
      fixture.destroy();
      expect(page.style.overflow).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('makes up for the keys a phone lacks, and buzzes when you are hurt', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') }));
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    try {
      const field = () => element().querySelector('input')!;
      const tab = () => element().querySelector<HTMLButtonElement>('.cave-form button');
      field().dispatchEvent(new Event('focus'));
      await type('light. e. e. d');
      expect(tab()).toBeNull();
      field().value = 'inven';
      field().dispatchEvent(new Event('input'));
      fixture.detectChanges();
      tab()!.click();
      expect(field().value).toBe('inventory ');

      // tapping an earlier command won't wipe out something you're already typing
      element().querySelector<HTMLElement>('.cave-log .cave-input span')!.click();
      expect(field().value).toBe('inventory ');

      // on an empty prompt it recalls the command, and tapping a bold exit swaps it cleanly
      field().value = '';
      field().dispatchEvent(new Event('input'));
      element().querySelector<HTMLElement>('.cave-log .cave-input span')!.click();
      expect(field().value).toBe('light. e. e. d');
      element().querySelector<HTMLElement>('.cave-log .cave-exit')!.click();
      expect(field().value).toBe('north');

      // help swaps out the keyboard hint and lets you tap a command to fill it
      await type('help');
      expect(log()).toContain(TOUCH_HELP);
      expect(log()).not.toContain(KEYS_HELP);
      element().querySelector<HTMLElement>('.cave-log .cave-command')!.click();
      expect(field().value).toBe('look ');

      // map and pack open over the log from the titlebar once unlocked, and close on submit
      await type('map. i');
      const tools = [...element().querySelectorAll<HTMLButtonElement>('.cave-tool')];
      expect(tools.map(button => button.textContent)).toEqual(['[map]', '[pack]']);
      tools[0].click();
      fixture.detectChanges();
      expect(element().querySelector('.cave-peek')?.textContent).toContain('[@]');
      tools[1].click();
      fixture.detectChanges();
      expect(element().querySelector('.cave-peek')?.textContent).toContain('a torch (lit)');
      await type('look');
      expect(element().querySelector('.cave-peek')).toBeNull();

      expect(vibrate).not.toHaveBeenCalled();
      await type('e');
      await type('e');
      // the pit again
      expect(vibrate).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, 'vibrate');
    }
  });

  it('steps through earlier commands with the arrow keys', async () => {
    await type('look');
    await type('score');
    const field = element().querySelector('input')!;
    const press = (key: string) => field.dispatchEvent(new KeyboardEvent('keydown', { key }));
    press('ArrowUp');
    press('ArrowUp');
    expect(field.value).toBe('look');
    press('ArrowDown');
    expect(field.value).toBe('score');
  });
});
