import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeMonster } from 'src/app/models/monster';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MonsterComponent } from './monster.component';

const lich = normalizeMonster({
  name: 'Lich',
  source: "MM'24",
  cr: '21',
  xpLair: 41000,
  size: ['S', 'M'],
  ac: [20],
  hp: { average: 315, formula: '42d8 + 126' },
  speed: { walk: 30 },
  hasToken: false,
  type: { type: 'undead', tags: ['wizard'] },
  str: 11, dex: 16, con: 16, int: 21, wis: 14, cha: 16,
  initiative: 17,
  save: { dex: '+10' },
  immune: ['necrotic', 'poison'],
  conditionImmune: ['charmed'],
  passive: 19,
  spellcasting: [{ name: 'Spellcasting', headerEntries: ['The lich casts a spell.'], rows: [{ label: '2/day each', spells: ['{@spell Fireball}', '{@spell Fly}'] }] }],
  legendary: [{ name: 'Deathly Teleport', entries: ['The lich teleports.'] }],
  legendaryUses: '3, or 4 in lair',
  hasLore: true
});
const catForm = normalizeMonster({ name: 'Cat Form', source: 'WoW', cr: 'N/A', size: ['M'], ac: [{ special: 'your AC' }], hp: { special: 'your Hit Points' }, speed: { walk: 40 }, hasToken: false, notes: ['You have proficiency in Stealth.'] });

describe('MonsterComponent', () => {
  const getMonsterLore = vi.fn();
  let fixture: ComponentFixture<MonsterComponent>;

  const text = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ') ?? '';
  const tabs = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.monster-tab')];
  const show = (monster: typeof lich) => {
    fixture.componentRef.setInput('monster', monster);
    fixture.detectChanges();
  };

  beforeEach(() => {
    getMonsterLore.mockReset().mockReturnValue(of(['Liches cheat death.']));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DndDataService, useValue: { getMonsterLore } }]
    });
    fixture = TestBed.createComponent(MonsterComponent);
  });

  it('lays the numbers out like the 2024 stat block', () => {
    show(lich);
    expect(text()).toContain('Small or Medium Undead (Wizard)');
    expect(text()).toContain('Initiative +17 (27)');
    expect(text()).toContain('Immunities Necrotic, Poison; Charmed');
    expect(text()).toContain('Languages None');
    expect(text()).toContain('CR 21 (XP 33,000, or 41,000 in lair; PB +7)');
    expect(text()).toContain('2/day each: Fireball, Fly');
    expect(text()).toContain('Uses: 3, or 4 in lair');
  });

  it('fills in saves and initiative the data leaves out', () => {
    show({ ...lich, cr: '23', crNote: '24 in lair', xpLair: undefined, initiative: undefined });
    const saves = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.monster-ability-save')];
    expect(saves.map(save => save.textContent)).toEqual(['+0', '+10', '+3', '+5', '+2', '+3']);
    expect(saves.map(save => save.classList.contains('is-proficient'))).toEqual([false, true, false, false, false, false]);
    expect(text()).toContain('Initiative +3 (13)');
    expect(text()).toContain('CR 23, or 24 in lair (XP 50,000; PB +7)');

    show({ ...lich, cr: 'N/A', initiative: undefined });
    expect(text()).not.toContain('Initiative');
  });

  it('loads lore only once its tab opens, and opens the next monster on its stat block', () => {
    show(lich);
    expect(getMonsterLore).not.toHaveBeenCalled();

    tabs()[1].click();
    fixture.detectChanges();
    expect(getMonsterLore).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Liches cheat death.');
    expect(text()).not.toContain('Deathly Teleport');

    show({ ...lich, id: 'archlich', name: 'Archlich' });
    expect(text()).toContain('Deathly Teleport');
    expect(text()).not.toContain('Liches cheat death.');
  });

  it('moves between tabs with the arrow keys', () => {
    show(lich);
    document.body.append(fixture.nativeElement);
    const press = (tab: number, key: string) => {
      tabs()[tab].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };

    press(0, 'ArrowRight');
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs().map(tab => tab.tabIndex)).toEqual([-1, 0]);
    expect(text()).toContain('Liches cheat death.');
    const panel = document.querySelector('[role="tabpanel"]');
    expect(panel?.getAttribute('aria-labelledby')).toBe(tabs()[1].id);
    expect(tabs()[1].getAttribute('aria-controls')).toBe(panel?.id);

    press(1, 'ArrowRight'); // wraps around
    expect(document.activeElement).toBe(tabs()[0]);
  });

  it('keeps the stat block up until the lore arrives', () => {
    const lore = new Subject<string[]>();
    getMonsterLore.mockReturnValue(lore);
    show(lich);
    tabs()[1].click();
    fixture.detectChanges();
    expect(text()).toContain('Deathly Teleport');

    lore.next(['Liches cheat death.']);
    fixture.detectChanges();
    expect(text()).toContain('Liches cheat death.');
    expect(text()).not.toContain('Deathly Teleport');
  });

  it('says so when the lore fails to load', () => {
    getMonsterLore.mockReturnValue(throwError(() => new Error('404')));
    show(lich);
    tabs()[1].click();
    fixture.detectChanges();
    expect(text()).toContain("Couldn't load the lore");
  });

  it('has no tabs or ability scores for a form without either', () => {
    show(catForm);
    expect(tabs()).toEqual([]);
    expect(text()).toContain('You have proficiency in Stealth.');
    expect((fixture.nativeElement as HTMLElement).querySelector('.monster-ability-grid')).toBeNull();
  });
});
