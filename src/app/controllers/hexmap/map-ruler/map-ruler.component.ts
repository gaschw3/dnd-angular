import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import * as L from 'leaflet';
import { faRotateLeft, faRuler, faTrash, faXmark } from '@fortawesome/free-solid-svg-icons';

import { MapRegion } from 'src/app/models/map-location';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { toLatLng } from '../map-geo';
import {
  ScaleBarState,
  TravelScale,
  computeScaleBar,
  formatDistance,
  isMousefolkPoint,
  scaleForViewport,
  travelEstimates,
  worldPxToMiles
} from '../map-travel';

interface Waypoint {
  x: number;
  y: number;
  name?: string;
}

@Component({
  imports: [IconComponent],
  selector: 'app-map-ruler',
  templateUrl: './map-ruler.component.html',
  styleUrls: ['./map-ruler.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapRulerComponent {
  readonly faRuler = faRuler;
  readonly faRotateLeft = faRotateLeft;
  readonly faTrash = faTrash;
  readonly faXmark = faXmark;

  readonly map = input<L.Map | null>(null);
  readonly regions = input<MapRegion[]>([]);
  readonly active = model(false);

  readonly scaleBar = signal<ScaleBarState | null>(null);
  readonly waypoints = signal<Waypoint[]>([]);
  readonly hoverPoint = signal<{ x: number; y: number } | null>(null);

  // Hidden Vale uses its own mouse-walk scale; everywhere else uses standard human travel
  readonly activeScale = computed<TravelScale>(() => {
    const pts = this.waypoints();
    if (pts.length > 0) {
      return pts.every(p => isMousefolkPoint(p.x, p.y, this.regions())) ? 'mousefolk' : 'standard';
    }
    return this.scaleBar()?.scale ?? 'standard';
  });

  readonly totalMiles = computed(() => {
    const pts = this.waypoints();
    let worldPx = 0;
    for (let i = 1; i < pts.length; i++) {
      worldPx += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    return worldPxToMiles(worldPx, this.activeScale());
  });

  readonly previewLegMiles = computed(() => {
    const pts = this.waypoints();
    const hover = this.hoverPoint();
    if (!this.active() || pts.length === 0 || !hover) {
      return 0;
    }
    const last = pts[pts.length - 1];
    return worldPxToMiles(Math.hypot(hover.x - last.x, hover.y - last.y), this.activeScale());
  });

  readonly totalDistanceLabel = computed(() => formatDistance(this.totalMiles()));
  readonly previewLegLabel = computed(() => {
    const leg = this.previewLegMiles();
    return leg > 0.01 ? formatDistance(leg) : '';
  });

  readonly routeTitle = computed(() => {
    const pts = this.waypoints();
    if (pts.length === 0) {
      return 'Travel Ruler';
    }
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (pts.length === 1) {
      return first.name ? `From ${first.name}` : 'Start point set';
    }
    if (first.name && last.name) {
      return `${first.name} → ${last.name}`;
    }
    return `${pts.length} waypoints`;
  });

  readonly estimates = computed(() => travelEstimates(this.totalMiles(), this.activeScale()));

  private routeLayer?: L.LayerGroup;
  private previewLine?: L.Polyline;
  private hoverRaf?: number;
  private pendingHover: { x: number; y: number } | null = null;

  constructor() {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !this.active() || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
      } else if (event.key === 'Backspace' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z')) {
        if (this.waypoints().length > 0) {
          event.preventDefault();
          this.undo();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('keydown', onKey));

    // bind Leaflet scale + ruler listeners to the active world map (and detach on local maps / destroy)
    effect(onCleanup => {
      const map = this.map();
      if (!map) {
        this.scaleBar.set(null);
        this.active.set(false);
        this.clear();
        return;
      }

      const routeLayer = L.layerGroup().addTo(map);
      this.routeLayer = routeLayer;
      const container = map.getContainer();

      const updateScale = () => {
        const center = map.getCenter();
        const zoom = map.getZoom();
        const scale = scaleForViewport(center.lng, center.lat, zoom, this.regions());
        this.scaleBar.set(computeScaleBar(zoom, scale));
      };
      const onClick = (event: L.LeafletMouseEvent) => {
        if (!this.active()) {
          return;
        }
        this.addWaypoint(event.latlng.lng, event.latlng.lat);
      };
      const onMouseMove = (event: L.LeafletMouseEvent) => {
        const pts = this.waypoints();
        if (!this.active() || pts.length === 0) {
          return;
        }
        const pt = { x: event.latlng.lng, y: event.latlng.lat };
        // update the rubber-band polyline straight away and coalesce the distance readout to one signal write per frame
        this.drawPreviewLine(pts[pts.length - 1], pt);
        this.pendingHover = pt;
        this.hoverRaf ??= requestAnimationFrame(() => {
          this.hoverRaf = undefined;
          if (this.pendingHover && this.active() && this.waypoints().length > 0) {
            this.hoverPoint.set(this.pendingHover);
          }
          this.pendingHover = null;
        });
      };
      const onMouseOut = () => {
        this.clearHover();
      };
      // DOM listener rather than map.on('contextmenu') so right-clicks over pins/labels work while measuring
      // without suppressing the browser's context menu when the ruler is inactive
      const onContextMenu = (event: MouseEvent) => {
        if (!this.active() || (event.target as Element | null)?.closest('.leaflet-control-container')) {
          return;
        }
        event.preventDefault();
        if (this.waypoints().length > 0) {
          this.undo();
        } else {
          this.close();
        }
      };

      map.on('moveend zoomend resize', updateScale);
      map.on('click', onClick);
      map.on('mousemove', onMouseMove);
      map.on('mouseout', onMouseOut);
      container.addEventListener('contextmenu', onContextMenu);
      updateScale();

      onCleanup(() => {
        this.cancelHoverRaf();
        map.off('moveend zoomend resize', updateScale);
        map.off('click', onClick);
        map.off('mousemove', onMouseMove);
        map.off('mouseout', onMouseOut);
        container.removeEventListener('contextmenu', onContextMenu);
        routeLayer.remove();
        this.routeLayer = undefined;
        this.previewLine = undefined;
      });
    });

    // redraw static waypoints and route path whenever waypoints or active state change
    effect(() => {
      const map = this.map();
      const layer = this.routeLayer;
      const isActive = this.active();
      const pts = this.waypoints();
      if (!map || !layer) {
        return;
      }
      layer.clearLayers();
      this.previewLine = undefined;
      if (!isActive || pts.length === 0) {
        return;
      }

      const latlngs = pts.map(p => toLatLng(p.x, p.y));
      if (latlngs.length >= 2) {
        // dark casing beneath a dashed gold line so the route reads cleanly on both dark forests and pale deserts
        L.polyline(latlngs, { color: '#16120e', weight: 5, opacity: 0.75, interactive: false }).addTo(layer);
        L.polyline(latlngs, {
          color: '#f5cb5c',
          weight: 2.5,
          opacity: 0.95,
          dashArray: '8 6',
          interactive: false
        }).addTo(layer);
      }

      latlngs.forEach((latlng, i) => {
        const isEnd = i === 0 || i === latlngs.length - 1;
        const marker = L.circleMarker(latlng, {
          radius: isEnd ? 6 : 4.5,
          color: '#16120e',
          weight: 2,
          fillColor: isEnd ? '#f5cb5c' : '#fff7e6',
          fillOpacity: 1
        }).addTo(layer);
        marker.on('click', event => {
          L.DomEvent.stopPropagation(event);
          if (i === latlngs.length - 1) {
            this.undo();
          }
        });
      });

      // restore the rubber-band line immediately after a waypoint is added or undone without re-running on every hover frame
      const hover = untracked(() => this.hoverPoint());
      if (hover) {
        this.drawPreviewLine(pts[pts.length - 1], hover);
      }
    });
  }

  private drawPreviewLine(from: { x: number; y: number }, to: { x: number; y: number }): void {
    const layer = this.routeLayer;
    if (!layer) {
      return;
    }
    const seg = [toLatLng(from.x, from.y), toLatLng(to.x, to.y)];
    if (this.previewLine) {
      this.previewLine.setLatLngs(seg);
    } else {
      this.previewLine = L.polyline(seg, {
        color: '#f5cb5c',
        weight: 2,
        opacity: 0.65,
        dashArray: '4 6',
        interactive: false
      }).addTo(layer);
    }
  }

  private cancelHoverRaf(): void {
    if (this.hoverRaf !== undefined) {
      cancelAnimationFrame(this.hoverRaf);
      this.hoverRaf = undefined;
    }
    this.pendingHover = null;
  }

  private clearHover(): void {
    this.cancelHoverRaf();
    this.previewLine?.remove();
    this.previewLine = undefined;
    if (this.hoverPoint()) {
      this.hoverPoint.set(null);
    }
  }

  toggle(): void {
    if (this.active()) {
      this.close();
    } else {
      this.active.set(true);
    }
  }

  close(): void {
    this.active.set(false);
    this.clear();
  }

  addWaypoint(x: number, y: number, name?: string): void {
    this.waypoints.update(pts => [...pts, { x, y, name }]);
  }

  undo(): void {
    this.waypoints.update(pts => pts.slice(0, -1));
    if (this.waypoints().length === 0) {
      this.clearHover();
    }
  }

  clear(): void {
    this.waypoints.set([]);
    this.clearHover();
  }
}
