import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import * as L from 'leaflet';

import { WORLD_CRS } from '../map-geo';
import { MapRulerComponent } from './map-ruler.component';

describe('MapRulerComponent', () => {
  let fixture: ComponentFixture<MapRulerComponent>;
  let component: MapRulerComponent;
  let container: HTMLDivElement;
  let map: L.Map;

  beforeEach(async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    map = L.map(container, { crs: WORLD_CRS, zoomControl: false }).setView([0, 0], 4);

    await TestBed.configureTestingModule({
      imports: [MapRulerComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(MapRulerComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('map', map);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    map.remove();
    container.remove();
  });

  function rightClick(target: EventTarget = container): MouseEvent {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
    target.dispatchEvent(event);
    return event;
  }

  it('leaves the browser context menu alone when the ruler is inactive', () => {
    expect(component.active()).toBe(false);

    const event = rightClick();
    expect(event.defaultPrevented).toBe(false);
    expect(component.active()).toBe(false);
  });

  it('undoes placed waypoints one at a time on right-click, then exits ruler mode when none remain', () => {
    component.active.set(true);
    component.addWaypoint(10, 20, 'Start');
    component.addWaypoint(30, 40, 'End');
    fixture.detectChanges();

    const first = rightClick();
    expect(first.defaultPrevented).toBe(true);
    expect(component.waypoints()).toEqual([{ x: 10, y: 20, name: 'Start' }]);
    expect(component.active()).toBe(true);

    const second = rightClick();
    expect(second.defaultPrevented).toBe(true);
    expect(component.waypoints()).toEqual([]);
    expect(component.active()).toBe(true);

    const third = rightClick();
    expect(third.defaultPrevented).toBe(true);
    expect(component.active()).toBe(false);
  });

  it('ignores right-clicks on Leaflet controls while measuring', () => {
    component.active.set(true);
    component.addWaypoint(10, 20);
    fixture.detectChanges();

    const controlContainer = container.querySelector('.leaflet-control-container')!;
    const button = document.createElement('button');
    controlContainer.appendChild(button);

    const event = rightClick(button);
    expect(event.defaultPrevented).toBe(false);
    expect(component.waypoints().length).toBe(1);
    expect(component.active()).toBe(true);
  });
});
