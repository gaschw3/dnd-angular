import { describe, expect, it } from 'vitest';

import { MapRegion } from 'src/app/models/map-location';
import { computeScaleBar, formatDistance, formatDuration, isMousefolkPoint, scaleForViewport, travelEstimates, worldPxToMiles } from './map-travel';

const VALE: MapRegion = {
  id: 'vale',
  name: 'Hidden Vale',
  size: [3000, 3840],
  bounds: [
    [2747.5, 1302.8],
    [2771.3, 1332.5]
  ],
  minZoom: 7,
  nativeZoom: 12
};

describe('map-travel', () => {
  it('calibrates Hidden Vale Brambleweave-to-Hearth as ~2 days of mouse-walk', () => {
    const px = Math.hypot(2759.1 - 2760.38, 1307.23 - 1305.55);
    const miles = worldPxToMiles(px, 'mousefolk');
    const estimates = travelEstimates(miles, 'mousefolk');
    const normal = estimates.find(e => e.emphasis);
    expect(normal?.duration).toBe('2.1 days');
  });

  it('calibrates Denari Avon-to-Marvs as ~1 day of mounted travel at roughly Earth scale', () => {
    const px = Math.hypot(1363.9 - 1351.9, 1523.4 - 1536);
    const miles = worldPxToMiles(px, 'standard');
    const mounted = travelEstimates(miles, 'standard').find(e => e.label === 'Mounted');
    expect(mounted?.duration).toBe('1.1 days');
  });

  it('auto-detects Hidden Vale only when zoomed in on the vale', () => {
    expect(isMousefolkPoint(2760, 1315, [VALE])).toBe(true);
    expect(isMousefolkPoint(4187, 972, [VALE])).toBe(false);
    expect(scaleForViewport(2760, 1315, 9, [VALE])).toBe('mousefolk');
    expect(scaleForViewport(2760, 1315, 4, [VALE])).toBe('standard');
  });

  it('formats short and long distances and durations cleanly', () => {
    expect(formatDistance(0.1)).toBe('550 ft');
    expect(formatDistance(4.24)).toBe('4.2 mi');
    expect(formatDistance(34.8)).toBe('35 mi');
    expect(formatDuration(12, 24)).toBe('4 hrs');
    expect(formatDuration(24, 24)).toBe('1 day');
    expect(formatDuration(36, 24)).toBe('1.5 days');
    expect(formatDuration(120, 24)).toBe('5 days');
  });

  it('picks a clean scale bar width within the max pixel budget', () => {
    const worldBar = computeScaleBar(4, 'standard');
    expect(worldBar.widthPx).toBeGreaterThanOrEqual(36);
    expect(worldBar.widthPx).toBeLessThanOrEqual(140);
    expect(worldBar.travelLabel).toContain('on foot');

    const valeBar = computeScaleBar(11, 'mousefolk');
    expect(valeBar.widthPx).toBeGreaterThanOrEqual(36);
    expect(valeBar.widthPx).toBeLessThanOrEqual(140);
    expect(valeBar.travelLabel).toContain('mouse-walk');
  });
});
