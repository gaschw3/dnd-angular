import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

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

  it('treats the brew subclass file as optional', () => {
    let classCount = -1;
    service.getClasses().subscribe(classes => (classCount = classes.length));

    http.expectOne('assets/data/2026/classes/index.json').flush([{ id: 'bard', name: 'Bard', source: 'XPHB', file: 'bard.json' }]);
    http.expectOne('assets/data/2026/classes/brew.json').flush('missing', { status: 404, statusText: 'Not Found' });
    http.expectOne('assets/data/2026/classes/bard.json').flush({ class: [{ name: 'Bard', source: 'XPHB' }] });

    expect(classCount).toBe(1);
  });
});
