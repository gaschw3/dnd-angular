import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, DestroyRef, ElementRef, computed, inject, isDevMode, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import * as L from 'leaflet';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { Observable, forkJoin } from 'rxjs';

import { pageTitle } from 'src/app/shared/list-page/list-detail';
import { DndDataService, MapLabelKind, MapLocationsData, mapEntryId } from 'src/app/shared/services/dnd-data.service';
import { MapAlignComponent } from './map-align/map-align.component';
import type { MapAlignTarget } from './map-align/map-align.component';
import { MAP_ROOT, MAX_ZOOM, MapRegion, NATIVE_ZOOM, TileSpan, WORLD_MAX_ZOOM, ZOOM_SNAP } from './map-config';
import { WORLD_BOUNDS, WORLD_CRS, toLatLng, toLatLngBounds } from './map-geo';
import { LABEL_CATEGORY, PlaceKind, clearLabelBoxes, clearPlaceExtents, declutterPlaces, labelCenter, labelZoom, paintedLabel, place, placeType, placeZoom, showPaintedLabels } from './map-labels';
import { PLACE_TYPES } from './place-icons';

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

// builds a regional tile layer that skips requests for transparent tiles omitted by build-map-tiles.mjs
function regionTileLayer(
  urlTemplate: string,
  options: Record<string, unknown>,
  tiles?: Record<string, TileSpan[]>
): L.TileLayer {
  const layer = L.tileLayer(urlTemplate, options);
  if (!tiles) {
    return layer;
  }
  const index = new Map<number, Map<number, [number, number][]>>();
  for (const [zoomKey, spans] of Object.entries(tiles)) {
    const rows = new Map<number, [number, number][]>();
    for (const [row, start, end] of spans) {
      const list = rows.get(row);
      if (list) {
        list.push([start, end]);
      } else {
        rows.set(row, [[start, end]]);
      }
    }
    index.set(Number(zoomKey), rows);
  }
  const defaultGetTileUrl = layer.getTileUrl.bind(layer);
  layer.getTileUrl = function (coords: { x: number; y: number; z: number }): string {
    const spans = index.get(this._getZoomForUrl())?.get(coords.y);
    if (!spans?.some(([start, end]) => coords.x >= start && coords.x <= end)) {
      return EMPTY_TILE;
    }
    return defaultGetTileUrl(coords);
  };
  return layer;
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

// how long the ring marking a linked place stays up
const HIGHLIGHT_MS = 2200;
// the ring sits under the place icons (markerPane is 600) but over the painted labels (overlayPane is 400)
const HIGHLIGHT_PANE = 'highlightPane';
// margin around detailed regions so panning slightly off a tiny inset doesn't snap the zoom back out
const DETAIL_ZOOM_PAD = 0.35;

interface SearchableLocation {
  id: string;
  name: string;
  category: string;
  region: string;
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
  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('mapEl');
  private map?: L.Map;
  // dev builds only: the map, regions and their layers, for the align tool
  readonly alignTarget = signal<MapAlignTarget | null>(null);

  readonly searchQuery = signal('');
  readonly searchOpen = signal(false);
  readonly activeResultIndex = signal(0);
  private readonly allLocations = signal<SearchableLocation[]>([]);

  private dataService = inject(DndDataService);
  private http = inject(HttpClient);
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private title = inject(Title);
  private highlight?: L.Marker;
  private highlightTimer?: ReturnType<typeof setTimeout>;
  private pendingHighlight?: () => void;

  readonly filteredLocations = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q || !this.searchOpen()) {
      return [];
    }
    const prefix: SearchableLocation[] = [];
    const nameMatch: SearchableLocation[] = [];
    const metaMatch: SearchableLocation[] = [];
    for (const loc of this.allLocations()) {
      const name = loc.name.toLowerCase();
      if (name.startsWith(q)) {
        prefix.push(loc);
      } else if (name.includes(q)) {
        nameMatch.push(loc);
      } else if (loc.category.toLowerCase().includes(q) || loc.region.toLowerCase().includes(q)) {
        metaMatch.push(loc);
      }
    }
    return [...prefix, ...nameMatch, ...metaMatch].slice(0, 12);
  });

  ngAfterViewInit(): void {
    this.trackNavbarHeight();
    this.destroyRef.onDestroy(() => {
      this.clearHighlight();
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
        const initialId = this.route.snapshot.paramMap.get('place');
        const initialLoc = initialId ? this.allLocations().find(entry => entry.id === initialId) : undefined;
        this.initMap(data, regions, initialLoc);
        this.followRoute(initialLoc);
      });
  }

  onSearchInput(value: string): void {
    this.searchQuery.set(value);
    this.searchOpen.set(true);
    this.activeResultIndex.set(0);
  }

  onSearchKeydown(event: KeyboardEvent): void {
    const results = this.filteredLocations();
    if (event.key === 'Escape') {
      this.searchOpen.set(false);
      return;
    }
    if (results.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeResultIndex.update(i => (i + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeResultIndex.update(i => (i - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = results[this.activeResultIndex()] ?? results[0];
      if (chosen) {
        this.flyToLocation(chosen);
      }
    }
  }

  // /map/:place centres on that place: straight there when the page opens on it, flying there afterwards
  private followRoute(initialLoc?: SearchableLocation): void {
    let first = true;
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('place');
      const loc = id ? this.allLocations().find(entry => entry.id === id) : undefined;
      if (id && !loc) {
        // a renamed or mistyped place: fall back to the plain map
        this.router.navigate(['/map'], { replaceUrl: true });
        return;
      }
      this.title.setTitle(pageTitle(loc ? `${loc.name} · Map` : 'Map'));
      if (loc) {
        if (first && loc === initialLoc) {
          // initMap already opened directly on initialLoc, so just pulse it
          this.highlightAt(toLatLng(loc.x, loc.y));
        } else {
          this.showLocation(loc, !first);
        }
      }
      first = false;
    });
  }

  // the map sits just below the sticky navbar, whose height changes as it wraps; ignore the mobile
  // hamburger menu opening so it overlays the map instead of resizing Leaflet on every toggle
  private trackNavbarHeight(): void {
    const navbar = document.querySelector<HTMLElement>('nav.navbar');
    if (!navbar) {
      return;
    }
    const update = () => {
      const mobileMenuOpen = window.innerWidth < 992 && Boolean(navbar.querySelector('.navbar-collapse.show'));
      if (!mobileMenuOpen) {
        this.host.nativeElement.style.setProperty('--map-top', `${navbar.offsetHeight}px`);
      }
    };
    const observer = new ResizeObserver(update);
    observer.observe(navbar);
    update();
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  // picking a search result links to it, so the address can be shared or bookmarked
  flyToLocation(loc: SearchableLocation): void {
    this.searchQuery.set('');
    this.searchOpen.set(false);
    this.activeResultIndex.set(0);
    if (this.route.snapshot.paramMap.get('place') === loc.id) {
      // already its address, so the router won't emit again
      this.showLocation(loc, true);
    } else {
      this.router.navigate(['/map', loc.id]);
    }
  }

  private showLocation(loc: SearchableLocation, animate: boolean): void {
    const map = this.map;
    if (!map) {
      return;
    }
    // allowDetailZoom raises maxZoom only after moveend, so unlock deep zoom ahead of the move
    if (loc.zoom > map.getMaxZoom()) {
      map.setMaxZoom(loc.zoom);
    }
    const target = toLatLng(loc.x, loc.y);
    this.clearHighlight();
    // already there, so the map won't move: just ping it again
    const atTarget =
      Math.abs(map.getZoom() - loc.zoom) < 0.01 &&
      map.latLngToContainerPoint(target).distanceTo(map.getSize().divideBy(2)) < 1;
    if (atTarget) {
      this.highlightAt(target);
      return;
    }
    const onMoveEnd = () => {
      this.pendingHighlight = undefined;
      this.highlightAt(target);
    };
    this.pendingHighlight = onMoveEnd;
    map.once('moveend', onMoveEnd);
    if (animate) {
      map.flyTo(target, loc.zoom, { duration: 1.1 });
    } else {
      map.setView(target, loc.zoom);
    }
  }

  // a ring that pulses on the place once the map arrives, then goes
  private highlightAt(target: L.LatLng): void {
    const map = this.map;
    if (!map) {
      return;
    }
    this.clearHighlight();
    const icon = L.divIcon({ className: 'map-highlight', html: '<div></div>', iconSize: [0, 0] });
    this.highlight = L.marker(target, { icon, interactive: false, keyboard: false, pane: HIGHLIGHT_PANE }).addTo(map);
    this.highlightTimer = setTimeout(() => this.clearHighlight(), HIGHLIGHT_MS);
  }

  private clearHighlight(): void {
    clearTimeout(this.highlightTimer);
    if (this.pendingHighlight) {
      this.map?.off('moveend', this.pendingHighlight);
      this.pendingHighlight = undefined;
    }
    this.highlight?.remove();
    this.highlight = undefined;
  }

  private buildSearchIndex(data: MapLocationsData, regions: MapRegion[]): void {
    const labels = data.labels.map(label => {
      const [x, y] = labelCenter(label);
      const region = containingRegion(x, y, regions);
      const maxZoom = Math.max(WORLD_MAX_ZOOM, region?.nativeZoom ?? WORLD_MAX_ZOOM);
      return {
        id: mapEntryId(label.name),
        name: label.name.replace(/\n/g, ' '),
        category: LABEL_CATEGORY[label.kind],
        region: label.region,
        x,
        y,
        zoom: labelZoom(label, maxZoom)
      };
    });
    const places = data.places.map(entry => {
      const region = containingRegion(entry.x, entry.y, regions);
      const maxZoom = Math.max(WORLD_MAX_ZOOM, region?.nativeZoom ?? WORLD_MAX_ZOOM);
      return {
        id: mapEntryId(entry.name),
        name: entry.name,
        category: PLACE_TYPES[placeType(entry)].label,
        region: entry.region,
        x: entry.x,
        y: entry.y,
        zoom: placeZoom(entry.kind, region, maxZoom)
      };
    });
    this.allLocations.set([...labels, ...places]);
  }

  private initMap(data: MapLocationsData, regions: MapRegion[], initialLoc?: SearchableLocation): void {
    const initialCenter = initialLoc ? toLatLng(initialLoc.x, initialLoc.y) : toLatLng(4210, 973);
    const initialZoom = initialLoc ? initialLoc.zoom : 4;
    const initialMaxZoom = initialLoc ? Math.max(WORLD_MAX_ZOOM, initialLoc.zoom) : WORLD_MAX_ZOOM;
    const map = L.map(this.mapEl().nativeElement, {
      crs: WORLD_CRS,
      zoomSnap: ZOOM_SNAP,
      maxZoom: initialMaxZoom,
      maxBounds: WORLD_BOUNDS,
      maxBoundsViscosity: 1,
      zoomControl: false
    }).setView(initialCenter, initialZoom);
    this.map = map;
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.createPane(HIGHLIGHT_PANE).style.zIndex = '550';
    map.on('mousedown zoomstart', () => {
      if (this.searchOpen()) {
        this.searchOpen.set(false);
      }
    });

    // never zoom out past the point where the world still fills the view
    const clampMinZoom = () => map.setMinZoom(map.getBoundsZoom(WORLD_BOUNDS, true));
    clampMinZoom();
    map.on('resize', clampMinZoom);
    // Leaflet only notices window resizes, not the navbar or the pinned pages tray changing the map's size
    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(map.getContainer());
    this.destroyRef.onDestroy(() => resizeObserver.disconnect());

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
      const layer = regionTileLayer(
        `${MAP_ROOT}/regions/${region.id}/{z}/{y}/{x}.webp`,
        {
          bounds: toLatLngBounds(region.bounds),
          minZoom: region.minZoom,
          maxNativeZoom: region.nativeZoom,
          maxZoom: MAX_ZOOM,
          zIndex: index + 1,
          noWrap: true,
          errorTileUrl: EMPTY_TILE
        },
        region.tiles
      ).addTo(map);
      layers.set(region.id, layer);
    });
    return layers;
  }

  // past WORLD_MAX_ZOOM the world map is just a blur, so zooming further in is only allowed while a more detailed region is in view
  private allowDetailZoom(map: L.Map, regions: MapRegion[]): void {
    const detailed = regions
      .filter(region => region.bounds && region.nativeZoom! > WORLD_MAX_ZOOM)
      .map(region => ({ bounds: toLatLngBounds(region.bounds!).pad(DETAIL_ZOOM_PAD), zoom: region.nativeZoom! }));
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
    const places = data.places.map(place);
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
      declutterPlaces(places, painted, map);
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
        clearPlaceExtents(places);
        update();
      }
    });
  }
}

