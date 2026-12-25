import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { Monster } from 'src/app/models/monster';
import { DndDataService } from './dnd-data.service';

describe('DndDataService', () => {
  let service: DndDataService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(DndDataService);
    http = TestBed.inject(HttpTestingController);
  });

  it('loads a dataset once and shares it', () => {
    const results: number[] = [];
    service.getEpicBoons().subscribe(boons => results.push(boons.length));
    service.getEpicBoons().subscribe(boons => results.push(boons.length));

    http.expectOne('assets/data/2026/epic-boons.json').flush([
      { name: 'Boon of Speed', source: 'XPHB' },
      { name: 'Boon of Fate', source: 'XPHB' }
    ]);
    http.verify();
    expect(results).toEqual([2, 2]);
  });

  it('reports a failed load to the caller and retries on the next request', () => {
    let failed = false;
    service.getFeats().subscribe({ error: () => (failed = true) });
    http.expectOne('assets/data/2026/feats.json').flush('nope', { status: 500, statusText: 'Server Error' });
    expect(failed).toBe(true);

    let names: string[] = [];
    service.getFeats().subscribe(feats => (names = feats.map(feat => feat.name)));
    http.expectOne('assets/data/2026/feats.json').flush([{ name: 'Alert', source: 'XPHB' }]);
    expect(names).toEqual(['Alert']);
  });

  it('leaves the price scale at the top of items.json out of the items', () => {
    let names: string[] = [];
    service.getItems().subscribe(items => (names = items.map(item => item.name)));

    http.expectOne('assets/data/2024/items.json').flush([{ _pricing: { consumable: 0.25 } }, { name: 'Rope', source: "PHB'24" }]);
    expect(names).toEqual(['Rope']);
  });

  it('lists skills, senses and weapon masteries with the rules', () => {
    let names: string[] = [];
    service.getRules().subscribe(rules => (names = rules.map(rule => rule.name)));

    http.expectOne('assets/data/2026/rules.json').flush([{ name: 'Cover', source: "PHB'24", ruleType: 'C' }]);
    http.expectOne('assets/data/2026/skills.json').flush([{ name: 'Stealth', source: "PHB'24", ruleType: 'SK' }]);
    http.expectOne('assets/data/2026/senses.json').flush([{ name: 'Blindsight', source: "PHB'24", ruleType: 'SE' }]);
    http.expectOne('assets/data/2026/weaponMasteries.json').flush([{ name: 'Topple', source: "PHB'24", ruleType: 'WM' }]);

    expect(names).toEqual(['Blindsight', 'Cover', 'Stealth', 'Topple']);
  });

  it('gathers monsters from every book, and loads lore only for the book asked about', () => {
    const stats = { cr: '1', size: ['M'], ac: [12], hp: { average: 10, formula: '3d6' }, speed: { walk: 30 } };
    let monsters: Monster[] = [];
    service.getMonsters().subscribe(list => (monsters = list));
    http.expectOne('assets/data/2026/bestiary/index.json').flush([
      { name: 'Monster Manual (2024)', source: "MM'24", file: 'xmm.json' },
      { name: "Boo's Astral Menagerie", source: 'BAM', file: 'bam.json' }
    ]);
    http.expectOne('assets/data/2026/bestiary/xmm.json').flush([{ name: 'Goblin Warrior', source: "MM'24", hasLore: true, ...stats }]);
    http.expectOne('assets/data/2026/bestiary/bam.json').flush([{ name: 'Aartuk Elder', source: 'BAM', ...stats }]);
    expect(monsters.map(monster => monster.name)).toEqual(['Aartuk Elder', 'Goblin Warrior']);

    const lore: unknown[] = [];
    monsters.forEach(monster => service.getMonsterLore(monster).subscribe(entries => lore.push(entries)));
    http.expectOne('assets/data/2026/bestiary/lore/xmm.json').flush({ 'goblin-warrior': ['Goblins excel at mischief.'] });
    http.verify();
    expect(lore).toEqual([[], ['Goblins excel at mischief.']]);
  });

  it('treats the brew subclass file as optional', () => {
    let classCount = -1;
    service.getClasses().subscribe(classes => (classCount = classes.length));

    http.expectOne('assets/data/2026/classes/index.json').flush([{ id: 'bard', name: 'Bard', source: 'XPHB', file: 'bard.json' }]);
    http.expectOne('assets/data/2026/classes/brew.json').flush('missing', { status: 404, statusText: 'Not Found' });
    http.expectOne('assets/data/2026/classes/bard.json').flush({ class: [{ name: 'Bard', source: 'XPHB' }] });

    expect(classCount).toBe(1);
  });

  it('lists classes from the index alone', () => {
    let ids: string[] = [];
    service.getClassIndex().subscribe(entries => (ids = entries.map(entry => entry.id)));

    http.expectOne('assets/data/2026/classes/index.json').flush([
      { name: 'Bard', source: 'XPHB', file: 'bard.json' },
      { name: 'Blood Hunter', source: 'BREW', file: 'blood-hunter.json' }
    ]);
    http.verify();
    expect(ids).toEqual(['bard', 'blood-hunter']);
  });

  it('loads only the picked class file, with brew subclasses merged in', () => {
    let subclasses: string[] = [];
    service.getClass('bard').subscribe(bard => (subclasses = bard?.subclass.map(sub => sub.shortName) ?? []));

    http.expectOne('assets/data/2026/classes/index.json').flush([
      { name: 'Bard', source: 'XPHB', file: 'bard.json' },
      { name: 'Wizard', source: 'XPHB', file: 'wizard.json' }
    ]);
    http.expectOne('assets/data/2026/classes/bard.json').flush({ class: [{ name: 'Bard', source: 'XPHB' }], subclass: [{ name: 'College of Lore', shortName: 'Lore' }] });
    http.expectOne('assets/data/2026/classes/brew.json').flush({ subclass: [{ name: 'College of Jest', shortName: 'Jest', className: 'Bard' }] });
    http.verify();
    expect(subclasses).toEqual(['Lore', 'Jest']);
  });

  it('resolves an unknown class id to undefined without fetching class files', () => {
    let result: unknown = 'pending';
    service.getClass('nope').subscribe(found => (result = found));

    http.expectOne('assets/data/2026/classes/index.json').flush([{ name: 'Bard', source: 'XPHB', file: 'bard.json' }]);
    http.verify();
    expect(result).toBeUndefined();
  });

  it('shares loaded classes between getClass and getClasses', () => {
    service.getClass('bard').subscribe();
    http.expectOne('assets/data/2026/classes/index.json').flush([{ name: 'Bard', source: 'XPHB', file: 'bard.json' }]);
    http.expectOne('assets/data/2026/classes/bard.json').flush({ class: [{ name: 'Bard', source: 'XPHB' }] });
    http.expectOne('assets/data/2026/classes/brew.json').flush({});

    let names: string[] = [];
    service.getClasses().subscribe(classes => (names = classes.map(cls => cls.name)));
    http.verify();
    expect(names).toEqual(['Bard']);
  });

  it('loads and merges per-region gazetteer files from the index', () => {
    let entries: ReadonlyMap<string, { summary?: string }> | undefined;
    service.getGazetteer().subscribe(result => (entries = result));

    http.expectOne('assets/data/brew/gazetteer/index.json').flush([
      { region: 'Concordat', file: 'concordat.json' },
      { region: 'The Shackles', file: 'the-shackles.json' }
    ]);
    http.expectOne('assets/data/brew/gazetteer/concordat.json').flush({ Throne: { summary: 'Capital.' } });
    http.expectOne('assets/data/brew/gazetteer/the-shackles.json').flush({ Bilgebarrow: { summary: 'Lagoon city.' } });
    http.verify();

    expect(entries?.get('throne')?.summary).toBe('Capital.');
    expect(entries?.get('bilgebarrow')?.summary).toBe('Lagoon city.');
  });
});
