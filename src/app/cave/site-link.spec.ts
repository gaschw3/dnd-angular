import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CASTABLE_SPELLS } from 'src/app/effects/eggs/castable-spells';
import { endAll } from 'src/app/effects/eggs/effect-kit';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { ThemeService } from 'src/app/shared/services/theme.service';
import { Game } from './engine/game';
import { SiteLink } from './site-link';
import { CAVE } from './world';
import { NO_PAST } from './world/past';

describe('SiteLink', () => {
  const router = { navigateByUrl: vi.fn(() => Promise.resolve(true)), events: NEVER };
  const data = { getSpells: vi.fn() };

  function create(): SiteLink {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        SiteLink,
        { provide: Router, useValue: router },
        { provide: DndDataService, useValue: data },
        { provide: ThemeService, useValue: { shuffleTheme: vi.fn(), theme: () => 'dark' } }
      ]
    });
    return TestBed.inject(SiteLink);
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('turns the spell list into a spellbook', async () => {
    data.getSpells.mockReturnValue(of([{ id: 'fireball', name: 'Fireball', level: '3', school: { name: 'Evocation', abbrev: 'Evo' }, damageTypes: ['Fire'], attacks: [], saves: ['DEX'], hidden: false }]));
    expect([...(await create().loadSpells()).values()]).toEqual([
      { id: 'fireball', name: 'Fireball', level: 3, school: 'evocation', damage: ['fire'], check: 'save', hidden: false }
    ]);
  });

  it('falls back to the spells with effects when the list will not load', async () => {
    data.getSpells.mockReturnValue(throwError(() => new Error('offline')));
    const spells = await create().loadSpells();
    expect(spells.size).toBe(CASTABLE_SPELLS.length);
    expect(spells.get('feather-fall')?.name).toBe('feather fall');
  });

  it('starts fresh, then picks up a saved game', () => {
    const first = create().load();
    expect(first.note).toBeUndefined();
    const game = new Game(CAVE, first.state);
    game.play('light. e');
    create().save(game.state);

    const next = create().load();
    expect(next.state).toEqual(game.state);
    expect(next.note).toBe('You pick up where you left off.');
  });

  it('keeps the map, your body and your best haul when a save is too old to use', () => {
    const site = create();
    const game = new Game(CAVE, site.load().state);
    game.play('light. e');
    const past = { ...NO_PAST, best: 12, body: { room: 'stream' as const, gold: 7, things: ['rope' as const], stone: false }, died: true };
    site.save({ ...game.state, past, version: -1 });

    const { state, note } = create().load();
    expect(state).toMatchObject({ room: 'cave', turns: 0, seen: ['cave', 'stream'], past, places: { body: 'stream', rope: 'nowhere' } });
    expect(note).toContain('The cave has shifted');
  });

  it('remembers which panels are out', () => {
    const site = create();
    const { state, panels } = site.load();
    expect(panels).toEqual({ map: false, pack: false });
    site.save(state, { map: true, pack: false });
    expect(create().load().panels).toEqual({ map: true, pack: false });
    localStorage.setItem('eotcc_cave_panels', '"nonsense"');
    expect(create().load().panels).toEqual({ map: false, pack: false });
  });

  it('forgets everything when asked', () => {
    const site = create();
    const { state } = site.load();
    site.save({ ...state, seen: ['cave'], past: { ...NO_PAST, best: 12, body: { room: 'stream', gold: 7, things: [], stone: false }, died: true } }, { map: true, pack: true });
    site.forget();
    expect(create().load()).toMatchObject({ state: { seen: [], past: { best: 0, body: null }, places: {} }, panels: { map: false, pack: false } });
  });

  describe('page effects', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      // the effects' stylesheet never loads here, so say it already has
      const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
      link.setAttribute('href', 'eggs.css');
      link.dataset['loaded'] = 'true';
      document.head.append(link);
      // drawing and motion that jsdom doesn't have
      Element.prototype.animate ??= () => ({ finished: Promise.resolve(), cancel: () => undefined, addEventListener: () => undefined }) as any;
      (SVGElement.prototype as any).getBBox ??= () => new DOMRect(0, 0, 1, 1);
      window.matchMedia ??= () => ({ matches: false }) as any;
      // Expeditious Retreat only goes back if there's somewhere to go back to
      history.pushState({}, '', '/404');
    });

    afterEach(() => {
      endAll();
      vi.useRealTimers();
    });

    it('never leaves the page, whatever is cast', async () => {
      const site = create();
      const left: string[] = [];
      for (const id of CASTABLE_SPELLS) {
        site.playEffect(id);
        await vi.dynamicImportSettled();
        vi.advanceTimersByTime(1000);
        if (router.navigateByUrl.mock.calls.length || back.mock.calls.length) {
          left.push(id);
          vi.clearAllMocks();
        }
      }
      expect(left).toEqual([]);
    });
  });
});
