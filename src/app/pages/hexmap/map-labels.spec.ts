import { describe, it, expect } from 'vitest';

import { MapLabel } from 'src/app/models/map-location';
import { labelZoomOpacity } from './map-labels';

describe('labelZoomOpacity', () => {
  const localDistrict: MapLabel = {
    name: 'FinCom',
    kind: 'region',
    size: 47.5,
    path: [[1710, 1980]],
    mapId: 'shizomi'
  };

  it('ramps local district opacity down smoothly across zoom levels before vanishing', () => {
    const atOverview = labelZoomOpacity(localDistrict, 2, 4);
    const atMid = labelZoomOpacity(localDistrict, 3.5, 4);
    const atCloser = labelZoomOpacity(localDistrict, 3.75, 4);
    const pastCutoff = labelZoomOpacity(localDistrict, 4.25, 4);

    expect(atOverview).toBe(1);
    expect(atMid).toBeGreaterThan(0);
    expect(atMid).toBeLessThan(1);
    expect(atCloser).toBeGreaterThan(0);
    expect(atCloser).toBeLessThan(atMid);
    expect(pastCutoff).toBe(0);
  });

  it('ramps world labels smoothly in from LABEL_MIN_PX and out toward maxPx', () => {
    const country: MapLabel = {
      name: 'Hokai',
      kind: 'country',
      size: 40,
      path: [[7463.8, 1356.8]]
    };

    expect(labelZoomOpacity(country, 1, 5)).toBe(0);
    // drawnSize = 60 -> at zoom 2.6, screenPx ~ 11.4 (inside fade-in band)
    const fadingIn = labelZoomOpacity(country, 2.6, 5);
    expect(fadingIn).toBeGreaterThan(0);
    expect(fadingIn).toBeLessThan(1);
    // at zoom 3.5, screenPx ~ 21.2 (full opacity sweet spot)
    expect(labelZoomOpacity(country, 3.5, 5)).toBe(1);
    // at zoom 4.9, screenPx ~ 56.0 (inside fade-out band before 75px cutoff)
    const fadingOut = labelZoomOpacity(country, 4.9, 5);
    expect(fadingOut).toBeGreaterThan(0);
    expect(fadingOut).toBeLessThan(1);
    expect(labelZoomOpacity(country, 5.5, 5)).toBe(0);
  });
});
