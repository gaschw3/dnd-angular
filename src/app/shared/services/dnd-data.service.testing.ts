import { of } from 'rxjs';

import { DndDataService } from './dnd-data.service';

type DataServiceMock = Partial<Record<keyof DndDataService, () => unknown>>;

// DndDataService stand-in for specs that touch every searchable dataset (quick search, hover cards).
// Each getter returns an empty list unless overridden, so adding a dataset only means adding it here.
export function emptyDataServiceMock(overrides: DataServiceMock = {}): DataServiceMock {
  return {
    getSpells: () => of([]),
    getClasses: () => of([]),
    getMonsters: () => of([]),
    getMonsterLore: () => of([]),
    getItems: () => of([]),
    getFeats: () => of([]),
    getEpicBoons: () => of([]),
    getAncestries: () => of([]),
    getBackgrounds: () => of([]),
    getOtherFeatures: () => of([]),
    getConditions: () => of([]),
    getRules: () => of([]),
    getMapLocations: () => of({ labels: [], places: [] }),
    getGazetteer: () => of(new Map()),
    getMapRegions: () => of([]),
    getMapLocals: () => of([]),
    getLoreIndex: () => of([]),
    getLoreArticle: () => of(undefined),
    ...overrides
  };
}
