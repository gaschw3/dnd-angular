import { describe, expect, it } from 'vitest';

import { MapPlace } from 'src/app/models/map-location';
import { PLACE_TIERS, placeMinZoom } from './map-labels';
import { hopDelay, nextSpot, startMovers, voyagePosition, voyageRouteLayer } from './map-movers';

const DAY = 24 * 60 * 60 * 1000;
// a square route 400px round, sailed once a day
const SQUARE = { route: [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][], days: 1 };

// steps through the given values, then repeats the last
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

describe('map movers', () => {
  it('sails a route at an even pace and back to the start', () => {
    expect(voyagePosition(SQUARE, 0)).toEqual([0, 0]);
    expect(voyagePosition(SQUARE, DAY / 8)).toEqual([50, 0]);
    expect(voyagePosition(SQUARE, DAY / 2)).toEqual([100, 100]);
    expect(voyagePosition(SQUARE, (DAY * 7) / 8)).toEqual([0, 50]);
    expect(voyagePosition(SQUARE, DAY * 3 + DAY / 4)).toEqual([100, 0]);
  });

  it('always hops to a different spot', () => {
    for (const r of [0, 0.3, 0.6, 0.99]) {
      expect(nextSpot(5, 2, () => r)).not.toBe(2);
      expect(nextSpot(5, 4, () => r)).toBeLessThan(5);
    }
    expect(nextSpot(5, undefined, () => 0.99)).toBe(4);
  });

  it('waits between the shortest and longest number of seconds', () => {
    expect(hopDelay([15, 30], () => 0)).toBe(15_000);
    expect(hopDelay([15, 30], () => 0.5)).toBe(22_500);
  });

  it('hides a wanderer pin until its own zoom, if it has one', () => {
    const spots: [number, number][] = [[1, 1], [2, 2]];
    expect(placeMinZoom({ kind: 'poi', movement: { spots, seconds: [1, 2], pinZoom: 7.5 } })).toBe(7.5);
    expect(placeMinZoom({ kind: 'poi', movement: { spots, seconds: [1, 2] } })).toBe(0);
    expect(placeMinZoom({ kind: 'city' })).toBe(PLACE_TIERS.city.minZoom);
  });

  it('starts wanderers at a random spot and voyagers where they have got to', () => {
    const places: MapPlace[] = [
      { name: 'Mysterious Isle', x: 1, y: 1, kind: 'poi', region: 'Seas', movement: { spots: [[1, 1], [2, 2], [3, 3]], seconds: [1, 2] } },
      { name: 'Ship', x: 0, y: 0, kind: 'poi', region: 'Seas', movement: SQUARE },
      { name: 'Harbour', x: 5, y: 5, kind: 'poi', region: 'Seas' }
    ];
    const [isle, ship, ...rest] = startMovers(places, DAY / 8, sequence(0.5));
    expect(rest).toEqual([]);
    expect(isle).toMatchObject({ id: 'mysterious-isle', spot: 1, x: 2, y: 2 });
    expect(ship).toMatchObject({ id: 'ship', x: 50, y: 0 });
  });

  it('builds a route overlay only for voyagers', () => {
    const places: MapPlace[] = [
      { name: 'Mysterious Isle', x: 1, y: 1, kind: 'poi', region: 'Seas', movement: { spots: [[1, 1], [2, 2]], seconds: [1, 2] } },
      { name: 'Ship', x: 0, y: 0, kind: 'poi', type: 'ship', region: 'Seas', movement: SQUARE }
    ];
    const [isle, ship] = startMovers(places, 0, sequence(0));
    expect(voyageRouteLayer(isle, 'highlightPane')).toBeUndefined();
    const route = voyageRouteLayer(ship, 'highlightPane');
    expect(route).toBeDefined();
    // 2 polylines (casing + dashed track) + 4 route waypoint markers
    expect(route!.getLayers().length).toBe(6);
  });
});
