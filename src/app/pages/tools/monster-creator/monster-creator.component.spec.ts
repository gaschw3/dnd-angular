import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { normalizeMonster } from 'src/app/models/monster';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MonsterCreatorComponent } from './monster-creator.component';

const ogre = normalizeMonster({
  name: 'Ogre',
  source: 'MM',
  cr: '2',
  size: ['L'],
  type: 'giant',
  ac: [11],
  hp: { average: 68, formula: '8d10 + 24' },
  speed: { walk: 40 },
  action: [{ name: 'Grab', entries: ['The ogre makes the target {@condition Grappled} (escape {@dc 13}).'] }],
  hasToken: false
});

describe('MonsterCreatorComponent', () => {
  let fixture: ComponentFixture<MonsterCreatorComponent>;
  let component: MonsterCreatorComponent;

  const create = () => {
    fixture = TestBed.createComponent(MonsterCreatorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };
  const cardText = () => (fixture.nativeElement as HTMLElement).querySelector('app-monster')?.textContent ?? '';

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [MonsterCreatorComponent],
      providers: [
        provideRouter([]),
        {
          provide: DndDataService,
          useValue: {
            getMonsters: () => of([ogre]),
            getLocalAbilities: () => of([]),
            getMonsterLore: () => of([]),
            getSpells: () => of([{ id: 'counterspell', name: 'Counterspell', level: '3', hidden: false }, { id: 'fire-bolt', name: 'Fire Bolt', level: '0', hidden: false }])
          }
        }
      ]
    }).compileComponents();
    create();
  });

  it('shows the stat block for the chosen role, CR and name', () => {
    component.choose({ name: 'Gate Guard', cr: '5' });
    fixture.detectChanges();
    expect(cardText()).toContain('Gate Guard');
    expect(cardText()).toContain('Warhammer');
    expect(cardText()).toContain('PB +3');
  });

  it('offers the styles of the chosen role', () => {
    component.setRole('striker');
    fixture.detectChanges();
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[aria-label="Style"] button')].find(
      option => option.textContent?.trim() === 'Sniper'
    );
    button?.click();
    fixture.detectChanges();
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(cardText()).toContain('Longbow');
  });

  it('keeps a role that was clicked when a kind is chosen', () => {
    component.setRole('bastion');
    component.choose({ kind: 'goblin' });
    expect(component.role().id).toBe('bastion');
    component.startOver();
    component.choose({ kind: 'kobold' });
    expect(component.style().id).toBe('trapper');
  });

  it('shows what a rank is worth and its legendary actions', () => {
    component.choose({ cr: '5' });
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[aria-label="Rank"] button')].find(
      option => option.textContent?.trim() === 'Boss'
    );
    button?.click();
    fixture.detectChanges();
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(cardText()).toContain('Legendary Actions');
    expect(component.styleName(component.choices())).toBe('Boss Guard');
    component.choose({ rank: 'elite' });
    expect(component.worthText()).toBe('Worth about 2 CR 5 monsters (3,600 XP)');
    component.choose({ rank: 'minion' });
    expect(component.worthText()).toBe('Worth about 1/5 of a CR 5 monster (360 XP)');
  });

  it('starts over with only the role, style and CR', () => {
    component.choose({ role: 'caster', style: 'controller', cr: '7' });
    component.choose({ kind: 'zombie', shape: 'spider', size: 'H', alignment: 'LE', rank: 'boss', natural: true, spellList: 'divine', spellTheme: 'death', mainAbility: 'cha' });
    component.edit({ ac: 25 });
    component.startOver();
    const { role, style, cr, kind, shape, size, type, alignment, natural, spellList, spellTheme, mainAbility } = component.choices();
    expect([role, style, cr]).toEqual(['caster', 'controller', '7']);
    expect([kind, shape, size, type, alignment]).toEqual([undefined, undefined, 'M', 'humanoid', 'N']);
    expect([natural, spellList, spellTheme, mainAbility]).toEqual([false, 'arcane', undefined, 'int']);
    expect(component.rank().id).toBe('normal');
    expect(component.hasEdits()).toBe(false);
  });

  it('shuffles, removes and resets spells', () => {
    component.choose({ role: 'caster', cr: '5' });
    const names = () => component.spellRows()!.flatMap(row => row.spells.map(spell => spell.name));
    component.resetSpells();
    const usual = names();
    expect(component.hasSpellChanges()).toBe(false);
    component.shuffleSpells();
    component.removeSpell(component.spellRows()![1].spells[0]);
    expect(names().length).toBe(usual.length - 1);
    expect(component.hasSpellChanges()).toBe(true);
    component.resetSpells();
    expect(names()).toEqual(usual);
    component.choose({ spellList: 'none' });
    expect(component.spellRows()).toBeUndefined();
  });

  it('resets a typed value to the usual one', () => {
    const usual = component.stats().ac;
    const isDim = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(id)!.classList.contains('mc-usual');
    expect(isDim('#mc-ac')).toBe(true);
    component.edit({ ac: 25 });
    expect(component.stats().ac).toBe(25);
    fixture.detectChanges();
    expect(isDim('#mc-ac')).toBe(false);
    expect(isDim('#mc-hp')).toBe(true);
    component.resetEdit('ac');
    fixture.detectChanges();
    expect(isDim('#mc-ac')).toBe(true);
    expect(component.stats().ac).toBe(usual);
    expect(component.hasEdits()).toBe(false);
  });

  it('borrows an ability from the picker', () => {
    component.choose({ name: 'Guard', cr: '10', style: 'grappler' });
    component.showPicker.set(true);
    fixture.detectChanges();
    const add = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Add Grab"]');
    add?.click();
    fixture.detectChanges();
    expect(component.abilities().at(-1)).toMatchObject({ name: 'Grab', borrowedFrom: 'Ogre' });
    expect(cardText()).toContain('The guard makes the target');
    expect(cardText()).toContain('DC 17');
    expect((fixture.nativeElement as HTMLElement).querySelector('app-ability-picker')?.textContent).toContain('Added');
  });

  it('swaps an ability and adds a trait from their menus', () => {
    const page = fixture.nativeElement as HTMLElement;
    const pick = (label: string, name: string) => {
      const menu = page.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
      menu.value = [...menu.options].find(option => option.textContent?.trim().startsWith(`${name}: `))!.value;
      menu.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      return menu;
    };
    component.choose({ role: 'caster', style: 'controller' });
    fixture.detectChanges();
    const current = component.abilities().find(ability => ability.slot === 'signature')!;
    const other = component.swapOptions(current).find(option => option.name !== current.name)!;
    const menu = pick(`Swap ${current.name} for another`, other.name);
    expect(menu.selectedOptions[0].textContent?.trim()).toBe(component.describe(other));
    expect(menu.parentElement!.querySelector('.mc-ability-name')!.textContent).toBe(component.nameOf(other));
    expect(cardText()).toContain(other.name);
    expect(cardText()).not.toContain(current.name);

    expect(pick('Add: Trait', 'Pack Tactics').value).toBe('');
    expect(cardText()).toContain('Pack Tactics');
    expect(component.addMenus()[0].options.map(option => option.name)).not.toContain('Pack Tactics');
  });

  it('hides the monsters from their own card', () => {
    const page = fixture.nativeElement as HTMLElement;
    const button = (name: string, within: ParentNode = page) =>
      [...within.querySelectorAll<HTMLButtonElement>('button')].find(option => option.textContent?.trim() === name);
    button('From a Monster')!.click();
    fixture.detectChanges();
    const picker = page.querySelector<HTMLElement>('app-ability-picker')!;
    button('Hide', picker)!.click();
    fixture.detectChanges();
    expect(picker.hidden).toBe(true);
    expect(button('From a Monster')).toBeDefined();
  });

  it('finds a spell to add from the first few letters', () => {
    component.choose({ role: 'caster', cr: '1' });
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('app-spell-search input')!;
    const press = (key: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key }));
      fixture.detectChanges();
    };
    input.dispatchEvent(new Event('focus'));
    input.value = 'counter';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-spell-search [role="option"]').length).toBe(1);
    press('Enter');
    expect(input.value).toBe('Counterspell');
    press('Enter');
    expect(input.value).toBe('');
    expect(component.spellRows()!.flatMap(row => row.spells.map(spell => spell.name))).toContain('Counterspell');
  });

  it('keeps the monster in progress and saved ones after a reload', () => {
    component.choose({ name: 'Guard' });
    component.save();
    expect(component.isSaved()).toBe(true);
    component.choose({ name: 'Second Guard' });
    fixture.detectChanges();

    create();
    expect(component.choices().name).toBe('Second Guard');
    expect(component.saved().map(entry => entry.draft.choices.name)).toEqual(['Guard']);
    component.open(component.saved()[0]);
    expect(component.choices().name).toBe('Guard');
  });

  it('closes the editor when its ability goes away', () => {
    const last = component.abilities().at(-1)!;
    component.editingId.set(last.id);
    component.removeAbility(last.id);
    component.add(component.addMenus()[1].options[0]);
    expect(component.abilities().at(-1)?.id).toBe(last.id);
    expect(component.editingId()).toBeUndefined();

    component.choose({ rank: 'boss' });
    component.editingId.set(component.abilities().find(ability => ability.slot === 'legendary')!.id);
    component.choose({ rank: 'normal' });
    expect(component.editingId()).toBeUndefined();

    // Multiattack disappears at CR 1 even though it stays in draft.abilities
    component.choose({ cr: '3' });
    const multiattack = component.abilities().find(ability => ability.slot === 'multiattack')!;
    component.editingId.set(multiattack.id);
    component.choose({ cr: '1' });
    expect(component.editingId()).toBeUndefined();
  });

  it('syncs normalized text back to ability name and list inputs', () => {
    const first = component.abilities()[0];
    const nameInput = document.createElement('input');
    nameInput.value = '   ';
    component.rename(first.id, nameInput);
    expect(nameInput.value).toBe(first.name);

    const listInput = document.createElement('input');
    listInput.value = 'fire, , cold';
    component.setList('resist', listInput);
    expect(listInput.value).toBe('Fire, Cold');
  });

  it('keeps picker filters when hidden and normalizes CR bounds', () => {
    component.showPicker.set(true);
    fixture.detectChanges();
    const pickerEl = () => (fixture.nativeElement as HTMLElement).querySelector('app-ability-picker') as HTMLElement;
    const selects = () => [...pickerEl().querySelectorAll<HTMLSelectElement>('select')];
    selects()[0].value = '10';
    selects()[0].dispatchEvent(new Event('change'));
    selects()[1].value = '5';
    selects()[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(selects()[0].value).toBe('5');
    expect(selects()[1].value).toBe('5');

    component.showPicker.set(false);
    fixture.detectChanges();
    expect(pickerEl().hidden).toBe(true);
    component.showPicker.set(true);
    fixture.detectChanges();
    expect(selects()[0].value).toBe('5');

    const resetBtn = [...pickerEl().querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent?.trim() === 'Reset');
    resetBtn?.click();
    fixture.detectChanges();
    expect(selects()[0].value).toBe('0');
    expect(selects()[1].value).toBe('30');
  });

  it('supports undo and redo, plus reverting edited starter abilities and inserting tags', () => {
    const startRole = component.role().id;
    component.setRole('striker');
    expect(component.canUndo()).toBe(true);
    component.undo();
    expect(component.role().id).toBe(startRole);
    expect(component.canRedo()).toBe(true);
    component.redo();
    expect(component.role().id).toBe('striker');

    const melee = component.abilities().find(ability => ability.slot === 'melee')!;
    const textarea = document.createElement('textarea');
    textarea.value = 'Deals ';
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
    component.insertTag(melee.id, 'dc', textarea);
    expect(component.draft().abilities.find(ability => ability.id === melee.id)?.text?.entries[0]).toMatch(/Deals \{@dc \d+\}/);

    component.revertAbility(melee.id);
    expect(component.draft().abilities.find(ability => ability.id === melee.id)?.text).toBeUndefined();
  });

  it('adds specific spells and sets Initiative overrides', () => {
    component.choose({ role: 'caster', cr: '5' });
    component.loadAllSpells();
    const input = document.createElement('input');
    const bucket = document.createElement('select');
    for (const label of ['At will', '2/day each', '1/day each']) {
      bucket.add(new Option(label, label));
    }
    input.value = 'fire bolt';
    component.syncSpellBucket(input.value, bucket);
    expect(bucket.value).toBe('At will');
    component.addCustomSpell(input.value, bucket);
    expect(component.spellRows()?.[0].spells.map(spell => spell.name)).toContain('Fire Bolt');

    const init = document.createElement('input');
    init.type = 'number';
    init.value = '-2';
    component.setInitiative(init);
    expect(component.stats().initiative).toBe(-2);
    component.resetEdit('initiative');
    expect(component.isEdited('initiative')).toBe(false);
  });

  it('clones a bestiary monster when opened with ?from=<id>', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MonsterCreatorComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({ from: 'ogre' })) } },
        { provide: DndDataService, useValue: { getMonsters: () => of([ogre]), getLocalAbilities: () => of([]), getMonsterLore: () => of([]), getSpells: () => of([]) } }
      ]
    }).compileComponents();
    create();
    expect(component.choices().name).toBe('Ogre');
    expect(component.draft().edits.hp).toBeUndefined();
    expect(component.abilities().map(ability => ability.name)).toContain('Grab');
  });

  it('says so when the monster to tweak fails to load', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MonsterCreatorComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({ from: 'ogre' })) } },
        { provide: DndDataService, useValue: { getMonsters: () => throwError(() => new Error('offline')), getMonsterLore: () => of([]) } }
      ]
    }).compileComponents();
    create();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain("Couldn't load that monster");
  });

  it('undoes with Ctrl+Z from the CR slider, but leaves text boxes to the browser', () => {
    component.setCrIndex(10);
    const press = (selector: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    document.body.appendChild(fixture.nativeElement);
    press('#mc-name');
    expect(component.crIndex()).toBe(10);
    press('#mc-cr');
    expect(component.crIndex()).not.toBe(10);
  });

  it('shows an inline error when borrowing fails to load monsters', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MonsterCreatorComponent],
      providers: [
        provideRouter([]),
        {
          provide: DndDataService,
          useValue: { getMonsters: () => throwError(() => new Error('offline')), getLocalAbilities: () => of([]), getMonsterLore: () => of([]) }
        }
      ]
    }).compileComponents();
    create();
    component.showPicker.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-ability-picker')?.textContent).toContain("Couldn't load monsters");
  });

  it('moves an ability within its own kind', () => {
    component.setRole('striker');
    const [melee, ranged] = component.abilities().filter(ability => ability.slot === 'melee' || ability.slot === 'ranged');
    component.moveAbility(ranged.id, -1);
    const ids = component.abilities().map(ability => ability.id);
    expect(ids.indexOf(ranged.id)).toBeLessThan(ids.indexOf(melee.id));
  });
});
