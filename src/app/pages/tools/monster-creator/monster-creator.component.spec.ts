import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { normalizeMonster } from 'src/app/models/monster';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MonsterAbilitiesComponent } from './monster-abilities/monster-abilities.component';
import { MonsterCreatorComponent } from './monster-creator.component';
import { MonsterCreatorStore } from './monster-creator.store';
import { MonsterNumbersComponent } from './monster-numbers/monster-numbers.component';
import { MonsterSpellsComponent } from './monster-spells/monster-spells.component';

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

const mage = normalizeMonster({
  name: 'Mage',
  source: 'MM',
  cr: '6',
  size: ['M'],
  type: 'humanoid',
  ac: [15],
  hp: { average: 81, formula: '18d8' },
  speed: { walk: 30 },
  int: 17,
  spellcasting: [
    {
      name: 'Spellcasting',
      headerEntries: ['The mage casts spells using Intelligence (spell save {@dc 14}):'],
      rows: [{ label: '1/day each', spells: ['{@spell Cone of Cold}'] }]
    }
  ],
  action: [{ name: 'Arcane Burst', entries: ['{@atkr m,r} {@hit 6}, range 120 ft. {@h}16 ({@damage 3d10}) Force damage.'] }],
  hasToken: false
});

describe('MonsterCreatorComponent', () => {
  let fixture: ComponentFixture<MonsterCreatorComponent>;
  let component: MonsterCreatorComponent;
  let store: MonsterCreatorStore;

  const create = () => {
    fixture = TestBed.createComponent(MonsterCreatorComponent);
    component = fixture.componentInstance;
    store = component.store;
    fixture.detectChanges();
  };
  const cardText = () => (fixture.nativeElement as HTMLElement).querySelector('app-monster')?.textContent ?? '';
  const abilitiesCard = () => fixture.debugElement.query(By.directive(MonsterAbilitiesComponent)).componentInstance as MonsterAbilitiesComponent;
  const spellsCard = () => fixture.debugElement.query(By.directive(MonsterSpellsComponent)).componentInstance as MonsterSpellsComponent;
  const numbersCard = () => fixture.debugElement.query(By.directive(MonsterNumbersComponent)).componentInstance as MonsterNumbersComponent;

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
    store.choose({ name: 'Gate Guard', cr: '5' });
    fixture.detectChanges();
    expect(cardText()).toContain('Gate Guard');
    expect(cardText()).toContain('Warhammer');
    expect(cardText()).toContain('PB +3');
  });

  it('offers the styles of the chosen role', () => {
    store.setRole('striker');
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
    store.setRole('bastion');
    store.choose({ kind: 'goblin' });
    expect(store.role().id).toBe('bastion');
    store.startOver();
    store.choose({ kind: 'kobold' });
    expect(store.style().id).toBe('trapper');
  });

  it('shows what a rank is worth and its legendary actions', () => {
    store.choose({ cr: '5' });
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('[aria-label="Rank"] button')].find(
      option => option.textContent?.trim() === 'Boss'
    );
    button?.click();
    fixture.detectChanges();
    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(cardText()).toContain('Legendary Actions');
    expect(component.styleName(store.choices())).toBe('Boss Guard');
    store.choose({ rank: 'elite' });
    expect(store.worthText()).toBe('Worth about 2 CR 5 monsters (3,600 XP)');
    store.choose({ rank: 'minion' });
    expect(store.worthText()).toBe('Worth about 1/5 of a CR 5 monster (360 XP)');
  });

  it('starts over with only the role, style and CR', () => {
    store.choose({ style: 'controller', cr: '7' });
    store.choose({ kind: 'zombie', shape: 'spider', size: 'H', alignment: 'LE', rank: 'boss', natural: true, spellList: 'divine', spellTheme: 'death', mainAbility: 'cha' });
    store.edit({ ac: 25 });
    store.startOver();
    const { style, cr, kind, shape, size, type, alignment, natural, spellList, spellTheme, mainAbility } = store.choices();
    expect([store.role().id, style, cr]).toEqual(['caster', 'controller', '7']);
    expect([kind, shape, size, type, alignment]).toEqual([undefined, undefined, 'M', 'humanoid', 'N']);
    expect([natural, spellList, spellTheme, mainAbility]).toEqual([false, 'arcane', undefined, 'int']);
    expect(store.rank().id).toBe('normal');
    expect(store.hasEdits()).toBe(false);
  });

  it('shuffles, removes and resets spells', () => {
    store.choose({ style: 'blaster', cr: '5' });
    const names = () => store.spellRows()!.flatMap(row => row.spells.map(spell => spell.name));
    store.resetSpells();
    const usual = names();
    expect(store.hasSpellChanges()).toBe(false);
    store.shuffleSpells();
    store.removeSpell(store.spellRows()![1].spells[0]);
    expect(names().length).toBe(usual.length - 1);
    expect(store.hasSpellChanges()).toBe(true);
    store.resetSpells();
    expect(names()).toEqual(usual);
    store.choose({ spellList: 'none' });
    expect(store.spellRows()).toBeUndefined();
  });

  it('resets a typed value to the usual one', () => {
    const usual = store.stats().ac;
    const isDim = (id: string) => (fixture.nativeElement as HTMLElement).querySelector(id)!.classList.contains('mc-usual');
    expect(isDim('#mc-ac')).toBe(true);
    store.edit({ ac: 25 });
    expect(store.stats().ac).toBe(25);
    fixture.detectChanges();
    expect(isDim('#mc-ac')).toBe(false);
    expect(isDim('#mc-hp')).toBe(true);
    store.resetEdit('ac');
    fixture.detectChanges();
    expect(isDim('#mc-ac')).toBe(true);
    expect(store.stats().ac).toBe(usual);
    expect(store.hasEdits()).toBe(false);
  });

  it('borrows an ability from the picker', () => {
    store.choose({ name: 'Guard', cr: '10', style: 'grappler' });
    abilitiesCard().showPicker.set(true);
    fixture.detectChanges();
    const add = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Add Grab"]');
    add?.click();
    fixture.detectChanges();
    expect(store.abilities().at(-1)).toMatchObject({ name: 'Grab', borrowedFrom: 'Ogre' });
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
    store.choose({ style: 'controller' });
    fixture.detectChanges();
    const row = abilitiesCard().rows().find(item => item.ability.slot === 'signature')!;
    const other = row.options.find(entry => entry.option.name !== row.ability.name)!;
    const menu = pick(`Swap ${row.displayName} for another`, other.option.name);
    expect(menu.selectedOptions[0].textContent?.trim()).toBe(other.label);
    expect(menu.parentElement!.querySelector('.mc-ability-name')!.textContent).toBe(other.option.name.replace(/\s*\{@[^}]*\}/, ''));
    expect(cardText()).toContain(other.option.name);
    expect(cardText()).not.toContain(row.ability.name);

    expect(pick('Add: Trait', 'Pack Tactics').value).toBe('');
    expect(cardText()).toContain('Pack Tactics');
    expect(abilitiesCard().addMenus()[0].options.map(entry => entry.option.name)).not.toContain('Pack Tactics');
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
    store.choose({ style: 'blaster', cr: '1' });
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
    expect(store.spellRows()!.flatMap(row => row.spells.map(spell => spell.name))).toContain('Counterspell');
  });

  it('keeps the monster in progress and saved ones after a reload, regardless of edit key order', () => {
    store.choose({ name: 'Guard' });
    store.edit({ hp: 50, ac: 16 });
    store.save();
    expect(store.isSaved()).toBe(true);
    store.resetEdit('hp');
    store.edit({ hp: 50 });
    expect(store.isSaved()).toBe(true);
    store.choose({ name: 'Second Guard' });
    fixture.detectChanges();

    create();
    expect(store.choices().name).toBe('Second Guard');
    expect(store.saved().map(entry => entry.choices.name)).toEqual(['Guard']);
    store.openSaved(store.saved()[0]);
    expect(store.choices().name).toBe('Guard');
  });

  it('closes the editor when its ability goes away', () => {
    const last = store.abilities().at(-1)!;
    store.editingId.set(last.id);
    store.removeAbility(last.id);
    store.addAbility(abilitiesCard().addMenus()[1].options[0].option);
    expect(store.abilities().at(-1)?.id).toBe(last.id);
    expect(store.editingId()).toBeUndefined();

    store.choose({ rank: 'boss' });
    store.editingId.set(store.abilities().find(ability => ability.slot === 'legendary')!.id);
    store.choose({ rank: 'normal' });
    expect(store.editingId()).toBeUndefined();

    // Multiattack disappears at CR 1 even though it stays in draft.abilities
    store.choose({ cr: '3' });
    const multiattack = store.abilities().find(ability => ability.slot === 'multiattack')!;
    store.editingId.set(multiattack.id);
    store.choose({ cr: '1' });
    expect(store.editingId()).toBeUndefined();
  });

  it('syncs normalized text back to ability name and list inputs', () => {
    const first = store.abilities()[0];
    const nameInput = document.createElement('input');
    nameInput.value = '   ';
    abilitiesCard().rename(first.id, nameInput);
    expect(nameInput.value).toBe(first.name);

    const listInput = document.createElement('input');
    listInput.value = 'fire, , cold';
    numbersCard().setList('resist', listInput);
    expect(listInput.value).toBe('Fire, Cold');
  });

  it('keeps picker filters when hidden and normalizes CR bounds', () => {
    abilitiesCard().showPicker.set(true);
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

    abilitiesCard().showPicker.set(false);
    fixture.detectChanges();
    expect(pickerEl().hidden).toBe(true);
    abilitiesCard().showPicker.set(true);
    fixture.detectChanges();
    expect(selects()[0].value).toBe('5');

    const resetBtn = [...pickerEl().querySelectorAll<HTMLButtonElement>('button')].find(btn => btn.textContent?.trim() === 'Reset');
    resetBtn?.click();
    fixture.detectChanges();
    expect(selects()[0].value).toBe('0');
    expect(selects()[1].value).toBe('30');
  });

  it('supports undo and redo, plus reverting edited starter abilities, toggling recharge, and inserting tags', () => {
    const startRole = store.role().id;
    store.setRole('striker');
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.role().id).toBe(startRole);
    expect(store.canRedo()).toBe(true);
    store.redo();
    expect(store.role().id).toBe('striker');

    const melee = store.abilities().find(ability => ability.slot === 'melee')!;
    const textarea = document.createElement('textarea');
    textarea.value = 'Deals ';
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
    abilitiesCard().insertTag(melee.id, 'dc', textarea);
    expect(store.draft().abilities.find(ability => ability.id === melee.id)?.text?.entries[0]).toMatch(/Deals \{@dc \d+\}/);

    store.toggleRecharge(melee.id);
    expect(store.draft().abilities.find(ability => ability.id === melee.id)?.name).toContain('{@recharge 5}');
    store.toggleRecharge(melee.id);
    expect(store.draft().abilities.find(ability => ability.id === melee.id)?.name).not.toContain('{@recharge');

    store.revertAbility(melee.id);
    expect(store.draft().abilities.find(ability => ability.id === melee.id)?.text).toBeUndefined();
  });

  it('leaves undo and redo alone when picking what is already picked', () => {
    store.setCrIndex(store.crIndex() + 1);
    store.undo();
    store.choose({ rank: 'normal' });
    store.choose({ natural: store.choices().natural });
    store.choose({ mainAbility: store.choices().mainAbility });
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);
  });

  it('keeps the cursor and the space after an inserted tag', async () => {
    store.addBlankAbility();
    const id = store.editingId()!;
    store.setAbilityText(id, 'First line.\nSecond line.');
    fixture.detectChanges();
    const textarea = (fixture.nativeElement as HTMLElement).querySelector('textarea')!;
    textarea.setSelectionRange(11, 11);
    abilitiesCard().insertTag(id, 'save', textarea);
    await fixture.whenStable();
    expect(textarea.value).toMatch(/^First line\..*\{@actSaveFail\} \nSecond line\.$/);
    expect(textarea.selectionStart).toBe(textarea.value.indexOf('\n'));

    textarea.setRangeText('Half damage. ', textarea.selectionStart, textarea.selectionStart, 'end');
    abilitiesCard().insertTag(id, 'hit', textarea);
    await fixture.whenStable();
    expect(textarea.value).toMatch(/\{@actSaveFail\} Half damage\. \{@hit \d+\}\nSecond line\.$/);
    expect(cardText()).toContain('Half damage.');
  });

  it('adds specific spells and sets Initiative overrides', () => {
    store.choose({ style: 'blaster', cr: '5' });
    fixture.detectChanges();
    const spells = spellsCard();
    spells.loadAllSpells();
    spells.onQueryChange('fire bolt');
    expect(spells.bucket()).toBe('At will');
    spells.addCustomSpell();
    expect(store.spellRows()?.[0].spells.map(spell => spell.name)).toContain('Fire Bolt');

    const init = document.createElement('input');
    init.type = 'number';
    init.value = '-2';
    numbersCard().setInitiative(init);
    expect(store.stats().initiative).toBe(-2);
    store.resetEdit('initiative');
    expect(store.isEdited('initiative')).toBe(false);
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
    expect(store.choices().name).toBe('Ogre');
    expect(store.draft().edits.hp).toBeUndefined();
    expect(store.abilities().map(ability => ability.name)).toContain('Grab');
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
    store.setCrIndex(10);
    const press = (selector: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    document.body.appendChild(fixture.nativeElement);
    press('#mc-name');
    expect(store.crIndex()).toBe(10);
    press('#mc-cr');
    expect(store.crIndex()).not.toBe(10);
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
    abilitiesCard().showPicker.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-ability-picker')?.textContent).toContain("Couldn't load monsters");
  });

  it('moves an ability within its own kind', () => {
    store.setRole('striker');
    const [melee, ranged] = store.abilities().filter(ability => ability.slot === 'melee' || ability.slot === 'ranged');
    store.moveAbility(ranged.id, -1);
    const ids = store.abilities().map(ability => ability.id);
    expect(ids.indexOf(ranged.id)).toBeLessThan(ids.indexOf(melee.id));
  });

  it('adds a predefined signature ability to a tweaked monster', () => {
    store.loadFromMonster(ogre);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const menu = page.querySelector<HTMLSelectElement>('select[aria-label="Add: Signature"]')!;
    const windUp = [...menu.options].find(option => option.textContent?.trim().startsWith('Wind Up: '))!;
    menu.value = windUp.value;
    menu.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(menu.value).toBe('');
    expect(cardText()).toContain('Wind Up');
    expect(store.abilities().at(-1)).toMatchObject({ slot: 'signature', templateId: 'windUp', picked: true });
  });

  it('lets a tweaked caster override spells and spell theme, or return to its original spells', () => {
    store.loadFromMonster(mage);
    fixture.detectChanges();
    const names = () => store.spellRows()!.flatMap(row => row.spells.map(spell => spell.name));
    const page = fixture.nativeElement as HTMLElement;
    const sourceBtn = (label: string) =>
      [...page.querySelectorAll<HTMLButtonElement>('[aria-label="Spell source"] button')].find(btn => btn.textContent?.trim() === label)!;

    expect(store.hasOriginSpells()).toBe(true);
    expect(store.usingOriginSpells()).toBe(true);
    expect(store.hasSpellChanges()).toBe(false);
    expect(names()).toEqual(['Cone of Cold']);

    // switching to Generated replaces original spells with generated ones
    sourceBtn('Generated').click();
    fixture.detectChanges();
    expect(store.usingOriginSpells()).toBe(false);
    expect(store.hasSpellChanges()).toBe(true);
    expect(names().length).toBeGreaterThan(1);

    // picking a spell theme and another list, then returning to Original restores the monster's default
    store.choose({ spellList: 'divine', spellTheme: 'fire' });
    fixture.detectChanges();
    expect(store.choices().spellTheme).toBe('fire');
    sourceBtn('Original').click();
    fixture.detectChanges();
    expect(store.usingOriginSpells()).toBe(true);
    expect(store.hasSpellChanges()).toBe(false);
    expect(store.choices().spellList).toBe('arcane');
    expect(store.choices().spellTheme).toBeUndefined();
    expect(names()).toEqual(['Cone of Cold']);

    // removing an original spell enables Reset, and Reset restores it
    store.removeSpell(store.spellRows()![0].spells[0]);
    expect(store.usingOriginSpells()).toBe(true);
    expect(store.hasSpellChanges()).toBe(true);
    store.resetSpells();
    expect(store.hasSpellChanges()).toBe(false);
    expect(names()).toEqual(['Cone of Cold']);
  });
});
