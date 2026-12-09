import { describe, expect, it } from 'vitest';
import { faLocationDot } from '@fortawesome/free-solid-svg-icons';

import { MapRegion } from 'src/app/models/map-location';
import { SearchableLocation, buildSearchIndex, containingRegion, searchLocations } from './map-search';

const entry = (name: string, extra: Partial<SearchableLocation> = {}): SearchableLocation => ({
  id: name.toLowerCase(),
  name,
  category: 'Town',
  region: 'Denari',
  isPlace: true,
  searchable: true,
  icon: faLocationDot,
  toneClass: '',
  x: 0,
  y: 0,
  zoom: 5,
  ...extra
});

describe('searchLocations', () => {
  const locations = [
    entry('Westport'),
    entry('Portsmouth'),
    entry('Ilia', { category: 'Continent', searchable: false }),
    entry('Harbor', { region: 'Portland' })
  ];

  it('ranks name prefixes, then name matches, then category or region matches', () => {
    expect(searchLocations(locations, 'port').map(loc => loc.name)).toEqual(['Portsmouth', 'Westport', 'Harbor']);
  });

  it('ignores case, surrounding spaces and empty queries', () => {
    expect(searchLocations(locations, '  WEST ').map(loc => loc.name)).toEqual(['Westport']);
    expect(searchLocations(locations, '   ')).toEqual([]);
  });

  it('leaves out entries that are not searchable', () => {
    expect(searchLocations(locations, 'ilia')).toEqual([]);
  });
});

describe('containingRegion', () => {
  const region = (id: string, bounds?: MapRegion['bounds']): MapRegion => ({ id, name: id, size: [1, 1], bounds });
  const regions = [region('outer', [[0, 0], [100, 100]]), region('inner', [[40, 40], [60, 60]]), region('unplaced')];

  it('prefers the smallest region covering the point', () => {
    expect(containingRegion(50, 50, regions)?.id).toBe('inner');
    expect(containingRegion(10, 10, regions)?.id).toBe('outer');
  });

  it('finds nothing outside every placed region', () => {
    expect(containingRegion(500, 500, regions)).toBeUndefined();
  });
});

describe('buildSearchIndex', () => {
  it('keeps places that have to be looked for out of search, landing close enough to see them', () => {
    const movement = { spots: [[10, 10], [20, 20]] as [number, number][], seconds: [1, 2] as [number, number] };
    const data = {
      labels: [],
      places: [
        { name: 'Hidden', x: 10, y: 10, kind: 'poi' as const, region: 'Seas', movement: { ...movement, pinZoom: 7.5 } },
        { name: 'Drifting', x: 20, y: 20, kind: 'poi' as const, region: 'Seas', movement }
      ]
    };
    const [hidden, drifting] = buildSearchIndex(data, [], new Map());
    expect(hidden).toMatchObject({ searchable: false, zoom: 8 });
    expect(drifting).toMatchObject({ searchable: true, zoom: 4 });
  });
});
