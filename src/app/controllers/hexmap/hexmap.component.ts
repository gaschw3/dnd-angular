import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, DestroyRef, computed, inject, isDevMode, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { Observable, forkJoin } from 'rxjs';

import { DndDataService, MapCoordEntry, MapLabelKind, MapLocationsData } from 'src/app/shared/services/dnd-data.service';
import { MapAlignComponent, MapAlignTarget } from './map-align/map-align.component';
import { MAP_ROOT, MAX_ZOOM, MapRegion, NATIVE_ZOOM, WORLD_MAX_ZOOM } from './map-config';
import { WORLD_BOUNDS, WORLD_CRS, toLatLng, toLatLngBounds } from './map-geo';
import { LABEL_CATEGORY, PlaceKind, clearLabelBoxes, declutterPlaces, labelCenter, labelZoom, paintedLabel, place, showPaintedLabels } from './map-labels';

const LEAFLET_CSS = 'leaflet.css';
// transparent fallback for empty tiles skipped by build-map-tiles.mjs
const EMPTY_TILE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// smallest placed region covering (x, y), so sub-regions take precedence over the region they sit in
function containingRegion(x: number, y: number, regions: MapRegion[]): MapRegion | undefined {
  let best: MapRegion | undefined;
  let bestArea = Infinity;
  for (const region of regions) {
    if (!region.bounds) {
      continue;
    }
    const [[left, top], [right, bottom]] = region.bounds;
    if (x >= left && x <= right && y >= top && y <= bottom) {
      const area = (right - left) * (bottom - top);
      if (area < bestArea) {
        best = region;
        bestArea = area;
      }
    }
  }
  return best;
}

// resolves once the stylesheet has loaded
function loadStylesheet(href: string): Observable<void> {
  return new Observable<void>(subscriber => {
    const existing = document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${href}"]`);
    if (existing?.dataset['loaded']) {
      subscriber.next();
      subscriber.complete();
      return;
    }
    const link = existing ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
    const done = () => {
      link.dataset['loaded'] = 'true';
      subscriber.next();
      subscriber.complete();
    };
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
  });
}

interface SearchableLocation {
  name: string;
  category: string;
  x: number;
  y: number;
  zoom: number;
}

@Component({
  imports: [FormsModule, IconComponent, MapAlignComponent],
  selector: 'app-hexmap',
  templateUrl: './hexmap.component.html',
  styleUrls: ['./hexmap.component.scss']
})
export class HexmapComponent implements AfterViewInit {
  readonly faLocationDot = faLocationDot;
  private map?: L.Map;
  // dev builds only: the map, regions and their layers, for the align tool
  readonly alignTarget = signal<MapAlignTarget | null>(null);

  readonly searchQuery = signal('');
  private readonly allLocations = signal<SearchableLocation[]>([]);

  private dataService = inject(DndDataService);
  private http = inject(HttpClient);
  private destroyRef = inject(DestroyRef);

  readonly filteredLocations = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) {
      return [];
    }
    return this.allLocations()
      .filter(loc => loc.name.toLowerCase().includes(q) || loc.category.toLowerCase().includes(q))
      .slice(0, 12);
  });

  ngAfterViewInit(): void {
    this.destroyRef.onDestroy(() => {
      if (this.map) {
        this.map.remove();
      }
    });

    forkJoin([
      this.dataService.getMapLocations(),
      this.http.get<MapRegion[]>(`${MAP_ROOT}/regions.json`),
      loadStylesheet(LEAFLET_CSS)
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([data, regions]) => {
        this.buildSearchIndex(data, regions);
        this.initMap(data, regions);
      });
  }

  flyToLocation(loc: SearchableLocation): void {
    if (!this.map) {
      return;
    }
    // allowDetailZoom raises maxZoom only after moveend, so unlock deep zoom ahead of the flight
    if (loc.zoom > this.map.getMaxZoom()) {
      this.map.setMaxZoom(loc.zoom);
    }
    this.map.flyTo(toLatLng(loc.x, loc.y), loc.zoom, { duration: 1.1 });
    this.searchQuery.set('');
  }

  private buildSearchIndex(data: MapLocationsData, regions: MapRegion[]): void {
    const labels = data.labels.map(label => {
      const [x, y] = labelCenter(label);
      const region = containingRegion(x, y, regions);
      const maxZoom = Math.max(WORLD_MAX_ZOOM, region?.nativeZoom ?? WORLD_MAX_ZOOM);
      return { name: label.name.replace(/\n/g, ' '), category: LABEL_CATEGORY[label.kind], x, y, zoom: labelZoom(label, maxZoom) };
    });
    const places = (entries: MapCoordEntry[], category: string, baseZoom: number, regionOffset: number) =>
      entries.map(([name, x, y]) => {
        const region = containingRegion(x, y, regions);
        const maxZoom = Math.max(WORLD_MAX_ZOOM, region?.nativeZoom ?? WORLD_MAX_ZOOM);
        const zoom =
          region?.minZoom !== undefined
            ? Math.min(maxZoom, Math.max(baseZoom, region.minZoom + regionOffset))
            : baseZoom;
        return { name, category, x, y, zoom };
      });
    this.allLocations.set([
      ...labels,
      ...places(data.cities, 'City', 5.5, 2.5),
      ...places(data.towns, 'Town', 6.25, 3),
      ...places(data.shizomi, 'Shizomi', 8, 3)
    ]);
  }

  private initMap(data: MapLocationsData, regions: MapRegion[]): void {
    const map = L.map('map', {
      crs: WORLD_CRS,
      zoomSnap: 0.25,
      maxZoom: WORLD_MAX_ZOOM,
      maxBounds: WORLD_BOUNDS,
      maxBoundsViscosity: 1
    }).setView(toLatLng(4210, 973), 4);
    this.map = map;

    // never zoom out past the point where the world still fills the view
    const clampMinZoom = () => map.setMinZoom(map.getBoundsZoom(WORLD_BOUNDS, true));
    clampMinZoom();
    map.on('resize', clampMinZoom);

    L.tileLayer(`${MAP_ROOT}/world/{z}/{y}/{x}.webp`, {
      maxNativeZoom: NATIVE_ZOOM,
      maxZoom: MAX_ZOOM,
      bounds: WORLD_BOUNDS,
      noWrap: true
    }).addTo(map);

    const regionLayers = this.addRegions(map, regions);
    this.allowDetailZoom(map, regions);

    this.addLabels(map, data);

    if (isDevMode()) {
      this.alignTarget.set({ map, regions, regionLayers });
      // dev only: click anywhere to read its world-pixel position for mapLocations.json
      map.on('click', (e: { latlng: L.LatLng }) =>
        L.popup()
          .setLatLng(e.latlng)
          .setContent(`[${Math.round(e.latlng.lng * 10) / 10}, ${Math.round(e.latlng.lat * 10) / 10}]`)
          .openOn(map)
      );
    }
  }

  // each placed region is its own tile layer, drawn in list order so sub-regions sit on top;
  private addRegions(map: L.Map, regions: MapRegion[]): Map<string, L.TileLayer> {
    const layers = new Map<string, L.TileLayer>();
    regions.forEach((region, index) => {
      if (!region.bounds) {
        return;
      }
      const layer = L.tileLayer(`${MAP_ROOT}/regions/${region.id}/{z}/{y}/{x}.webp`, {
        bounds: toLatLngBounds(region.bounds),
        minZoom: region.minZoom,
        maxNativeZoom: region.nativeZoom,
        maxZoom: MAX_ZOOM,
        zIndex: index + 1,
        noWrap: true,
        errorTileUrl: EMPTY_TILE
      }).addTo(map);
      layers.set(region.id, layer);
    });
    return layers;
  }

  // past WORLD_MAX_ZOOM the world map is just a blur, so zooming further in is only allowed while a more detailed region is in view
  private allowDetailZoom(map: L.Map, regions: MapRegion[]): void {
    const detailed = regions
      .filter(region => region.bounds && region.nativeZoom! > WORLD_MAX_ZOOM)
      .map(region => ({ bounds: toLatLngBounds(region.bounds!), zoom: region.nativeZoom! }));
    const update = () => {
      const view = map.getBounds();
      const zoom = detailed
        .filter(region => view.intersects(region.bounds))
        .reduce((deepest, region) => Math.max(deepest, region.zoom), WORLD_MAX_ZOOM);
      // Leaflet zooms back out by itself if the view is now deeper than allowed
      map.setMaxZoom(zoom);
    };
    map.on('moveend', update);
    update();
  }

  // painted labels and places, grouped for the layers control
  private addLabels(map: L.Map, data: MapLocationsData): void {
    const painted = data.labels.map(paintedLabel);
    const paintedGroup = (...kinds: MapLabelKind[]) =>
      L.layerGroup(painted.filter(({ label }) => kinds.includes(label.kind)).map(({ layer }) => layer)).addTo(map);
    // in order of importance: where two would overlap, the earlier one shows
    const places = [
      ...data.cities.map(entry => place(entry, 'city')),
      ...data.towns.map(entry => place(entry, 'town')),
      ...data.shizomi.map(entry => place(entry, 'shizomi'))
    ];
    const placeGroup = (kind: PlaceKind) =>
      L.layerGroup(places.filter(p => p.kind === kind).map(p => p.marker)).addTo(map);

    L.control.layers(undefined, {
      'Continents & countries': paintedGroup('continent', 'country'),
      Regions: paintedGroup('region'),
      Water: paintedGroup('water'),
      'Mountains & forests': paintedGroup('mountains', 'forest'),
      Cities: placeGroup('city'),
      Towns: placeGroup('town'),
      Shizomi: placeGroup('shizomi')
    }, { collapsed: true }).addTo(map);

    // painted labels start fading as a zoom starts; places are measured once it has finished
    map.on('zoomanim', (e: { zoom: number }) => showPaintedLabels(painted, e.zoom));
    const update = () => {
      showPaintedLabels(painted, map.getZoom());
      declutterPlaces(places, painted, map.getZoom());
    };
    map.on('zoomend overlayadd overlayremove', update);
    update();
    // re-measure once async web fonts finish swapping in
    let destroyed = false;
    this.destroyRef.onDestroy(() => {
      destroyed = true;
    });
    document.fonts?.ready.then(() => {
      if (!destroyed) {
        clearLabelBoxes(painted);
        update();
      }
    });
  }
}

