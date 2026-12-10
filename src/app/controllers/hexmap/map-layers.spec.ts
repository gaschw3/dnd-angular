import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as L from 'leaflet';

import { WORLD_CRS } from './map-geo';
import { overlayLayersControl } from './map-layers';

describe('overlayLayersControl', () => {
  let container: HTMLDivElement;
  let map: L.Map;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    map = L.map(container, { crs: WORLD_CRS, zoomControl: false }).setView([0, 0], 4);
  });

  afterEach(() => {
    map.remove();
    container.remove();
  });

  it('adds Show all / Hide all buttons that toggle every overlay and keep button states in sync', () => {
    const cities = L.layerGroup().addTo(map);
    const towns = L.layerGroup().addTo(map);
    const landmarks = L.layerGroup().addTo(map);

    const control = overlayLayersControl(map, { Cities: cities, Towns: towns, Landmarks: landmarks });
    const buttons = Array.from(control.getContainer()!.querySelectorAll<HTMLButtonElement>('.leaflet-control-layers-action'));
    expect(buttons.map(btn => btn.textContent)).toEqual(['Show all', 'Hide all']);

    const [showAll, hideAll] = buttons;
    expect(showAll.disabled).toBe(true);
    expect(hideAll.disabled).toBe(false);

    hideAll.click();
    expect(map.hasLayer(cities)).toBe(false);
    expect(map.hasLayer(towns)).toBe(false);
    expect(map.hasLayer(landmarks)).toBe(false);
    expect(showAll.disabled).toBe(false);
    expect(hideAll.disabled).toBe(true);

    // partial state enables both buttons
    map.addLayer(cities);
    expect(showAll.disabled).toBe(false);
    expect(hideAll.disabled).toBe(false);

    showAll.click();
    expect(map.hasLayer(cities)).toBe(true);
    expect(map.hasLayer(towns)).toBe(true);
    expect(map.hasLayer(landmarks)).toBe(true);
    expect(showAll.disabled).toBe(true);
    expect(hideAll.disabled).toBe(false);
  });

  it('omits Show all / Hide all when there is only one overlay', () => {
    const places = L.layerGroup().addTo(map);
    const control = overlayLayersControl(map, { Places: places });
    expect(control.getContainer()!.querySelector('.leaflet-control-layers-actions')).toBeNull();
  });
});
