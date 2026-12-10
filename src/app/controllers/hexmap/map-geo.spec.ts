import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as L from 'leaflet';

import { clampMapView, clampMapZoom, createPixelCrs, toLatLng, toLatLngBounds } from './map-geo';

describe('clampMapView', () => {
  let container: HTMLDivElement;
  let map: L.Map;

  beforeEach(() => {
    container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1000, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 800, configurable: true });
    document.body.appendChild(container);
    const bounds = toLatLngBounds([[0, 0], [3350, 3435]]);
    map = L.map(container, {
      crs: createPixelCrs(4),
      zoomSnap: 0.25,
      minZoom: 2,
      maxZoom: 6,
      maxBounds: bounds,
      maxBoundsViscosity: 1,
      zoomControl: false
    }).setView(toLatLng(1675, 1717.5), 2);
  });

  afterEach(() => {
    map.remove();
    container.remove();
  });

  it('snaps and clamps zoom to the map min/max bounds', () => {
    expect(clampMapZoom(map, 1)).toBe(2);
    expect(clampMapZoom(map, 7.5)).toBe(6);
    expect(clampMapZoom(map, 3.1)).toBe(3);
    expect(clampMapZoom(map, 3.2)).toBe(3.25);
  });

  it('clamps corner targets so Leaflet does not bounce back inside maxBounds after landing', () => {
    const corner = toLatLng(3100, 190);
    const { center, zoom } = clampMapView(map, corner, 4);
    expect(zoom).toBe(4);
    // at native zoom 4 (1 image px = 1 screen px) on a 1000x800 viewport, center stays >= 500 from right and >= 400 from top
    expect(center.lng).toBeLessThanOrEqual(3350 - 500 + 1);
    expect(center.lat).toBeGreaterThanOrEqual(400 - 1);

    // landing there shouldn't trigger any further shift from panInsideBounds
    map.setView(center, zoom, { animate: false });
    const landed = map.getCenter();
    map.panInsideBounds(map.options.maxBounds!, { animate: false });
    expect(map.getCenter().lat).toBeCloseTo(landed.lat, 3);
    expect(map.getCenter().lng).toBeCloseTo(landed.lng, 3);
  });

  it('centers an axis when the viewport is wider than maxBounds at that zoom', () => {
    // at zoom 2 (1/4 scale), 3350px is 837.5px wide < 1000px viewport width; Leaflet rounds to 0.5 screen px (2 map px)
    const { center, zoom } = clampMapView(map, toLatLng(3100, 190), 2);
    expect(zoom).toBe(2);
    expect(Math.abs(center.lng - 1675)).toBeLessThanOrEqual(2);
  });
});
