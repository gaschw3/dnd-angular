import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import * as L from 'leaflet';

import { MAP_ROOT, MapBounds, MapRegion } from 'src/app/models/map-location';
import { NATIVE_ZOOM } from '../map-config';
import { toLatLng, toLatLngBounds } from '../map-geo';

export interface MapAlignTarget {
  map: L.Map;
  regions: MapRegion[];
  regionLayers: Map<string, L.TileLayer>;
}

// world-image pixels
interface Placement {
  left: number;
  top: number;
  width: number;
  height: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

// Dev-only tool for placing a regional map: drag the region's preview to move it, drag the corner
// handle to resize it (aspect ratio locked unless unticked), or use the arrow keys to nudge it and
// [ ] to scale it. The resulting bounds go into scripts/map-sources.json.
@Component({
  selector: 'app-map-align',
  templateUrl: './map-align.component.html',
  styleUrls: ['./map-align.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapAlignComponent {
  readonly target = input.required<MapAlignTarget>();

  readonly regionId = signal('');
  readonly opacity = signal(0.6);
  readonly lockAspect = signal(true);
  readonly boundsText = signal('');
  readonly copied = signal(false);

  private region?: MapRegion;
  private placement?: Placement;
  private overlay?: L.ImageOverlay;
  private handle?: L.Marker;
  private stopDrag?: () => void;

  constructor() {
    const onKey = (event: KeyboardEvent) => this.onKey(event);
    document.addEventListener('keydown', onKey);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('keydown', onKey);
      this.select('');
    });
  }

  select(id: string): void {
    this.stopDrag?.();
    const { map, regions, regionLayers } = this.target();
    this.overlay?.remove();
    this.handle?.remove();
    if (this.region) {
      regionLayers.get(this.region.id)?.addTo(map);
    }
    this.region = regions.find(region => region.id === id);
    this.regionId.set(id);
    this.copied.set(false);
    map.keyboard.enable();
    if (!this.region) {
      this.boundsText.set('');
      return;
    }

    // hide the region's own tiles so only the preview being moved shows
    regionLayers.get(this.region.id)?.remove();
    map.keyboard.disable();
    this.placement = this.region.bounds ? fromBounds(this.region.bounds) : this.defaultPlacement(this.region);
    this.overlay = L.imageOverlay(`${MAP_ROOT}/regions/${this.region.id}/preview.webp`, this.latLngBounds(), {
      opacity: this.opacity(),
      interactive: true,
      bubblingMouseEvents: false,
      zIndex: 1000
    }).addTo(map);
    // an image overlay has its element once it is on the map
    this.overlay.getElement()!.addEventListener('mousedown', (event: MouseEvent) => this.startDrag(event));

    this.handle = L.marker(this.corner(), {
      draggable: true,
      icon: L.divIcon({ className: 'map-align-handle', iconSize: [14, 14] })
    })
      .on('drag', () => this.resizeTo(this.handle!.getLatLng()))
      .addTo(map);
    this.update();
  }

  setOpacity(value: number): void {
    this.opacity.set(value);
    this.overlay?.setOpacity(value);
  }

  async copy(): Promise<void> {
    await navigator.clipboard.writeText(this.boundsText());
    this.copied.set(true);
  }

  // an unplaced region starts in the middle of the view, a third of its width across
  private defaultPlacement(region: MapRegion): Placement {
    const view = this.target().map.getBounds();
    const center = view.getCenter();
    const width = (view.getEast() - view.getWest()) / 3;
    const height = (width * region.size[1]) / region.size[0];
    return { left: center.lng - width / 2, top: center.lat - height / 2, width, height };
  }

  private startDrag(event: MouseEvent): void {
    this.stopDrag?.();
    const map = this.target().map;
    const start = map.mouseEventToLatLng(event);
    const origin = { ...this.placement! };
    map.dragging.disable();
    const move = (moveEvent: MouseEvent) => {
      const current = map.mouseEventToLatLng(moveEvent);
      this.placement = { ...origin, left: origin.left + current.lng - start.lng, top: origin.top + current.lat - start.lat };
      this.update();
    };
    const cleanup = () => {
      map.dragging.enable();
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', onMouseUp);
      this.stopDrag = undefined;
    };
    const onMouseUp = () => {
      cleanup();
      // the click that ends the drag lands on the map container and would open the dev position popup;
      // it is dispatched straight after mouseup, before any timer runs
      const swallowClick = (clickEvent: MouseEvent) => clickEvent.stopPropagation();
      document.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallowClick, { capture: true }));
    };
    this.stopDrag = cleanup;
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', onMouseUp);
    event.preventDefault();
  }

  private resizeTo(corner: L.LatLng): void {
    const placement = this.placement!;
    const width = Math.max(1, corner.lng - placement.left);
    const height = this.lockAspect() ? width / this.aspect() : Math.max(1, corner.lat - placement.top);
    this.placement = { ...placement, width, height };
    this.update(false);
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.placement || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    // one screen pixel at the current zoom, in world pixels
    const step = 2 ** (NATIVE_ZOOM - this.target().map.getZoom());
    const p = this.placement;
    const moves: Record<string, Partial<Placement>> = {
      ArrowLeft: { left: p.left - step },
      ArrowRight: { left: p.left + step },
      ArrowUp: { top: p.top - step },
      ArrowDown: { top: p.top + step }
    };
    if (event.key in moves) {
      this.placement = { ...p, ...moves[event.key] };
    } else if (event.key === '[' || event.key === ']') {
      // scale about the centre by 0.25%
      const factor = event.key === ']' ? 1.0025 : 1 / 1.0025;
      const width = p.width * factor;
      const height = p.height * factor;
      this.placement = { left: p.left - (width - p.width) / 2, top: p.top - (height - p.height) / 2, width, height };
    } else {
      return;
    }
    event.preventDefault();
    this.update();
  }

  private update(moveHandle = true): void {
    this.overlay?.setBounds(this.latLngBounds());
    if (moveHandle) {
      this.handle?.setLatLng(this.corner());
    }
    const p = this.placement!;
    const bounds: MapBounds = [
      [round(p.left), round(p.top)],
      [round(p.left + p.width), round(p.top + p.height)]
    ];
    this.boundsText.set(`"bounds": ${JSON.stringify(bounds).replace(/,/g, ', ')}`);
    this.copied.set(false);
  }

  private aspect(): number {
    return this.region!.size[0] / this.region!.size[1];
  }

  private corner(): L.LatLng {
    const p = this.placement!;
    return toLatLng(p.left + p.width, p.top + p.height);
  }

  private latLngBounds(): L.LatLngBounds {
    const p = this.placement!;
    return toLatLngBounds([
      [p.left, p.top],
      [p.left + p.width, p.top + p.height]
    ]);
  }
}

function fromBounds([[left, top], [right, bottom]]: MapBounds): Placement {
  return { left, top, width: right - left, height: bottom - top };
}
