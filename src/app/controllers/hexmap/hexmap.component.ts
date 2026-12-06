import { HttpClient } from '@angular/common/http';
import { AfterViewInit, Component, DestroyRef, ElementRef, computed, effect, inject, isDevMode, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import * as L from 'leaflet';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faArrowLeft, faBookOpen, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { Observable, catchError, combineLatest, forkJoin, of } from 'rxjs';

import { GazetteerEntry, hasMoreToRead } from 'src/app/models/gazetteer';
import { MAP_LABEL_KINDS, MAP_PLACE_KINDS, MapLabelKind, MapLocationsData, MapPlaceKind, mapEntryId } from 'src/app/models/map-location';
import { whenIdle } from 'src/app/shared/helpers/idle';
import { pageTitle } from 'src/app/shared/list-page/list-detail';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MapAlignComponent } from './map-align/map-align.component';
import type { MapAlignTarget } from './map-align/map-align.component';
import { MAP_ROOT, MAX_ZOOM, MapLocal, MapRegion, NATIVE_ZOOM, TileSpan, WORLD_MAX_ZOOM, ZOOM_SNAP } from './map-config';
import { WORLD_BOUNDS, WORLD_CRS, createPixelCrs, toLatLng, toLatLngBounds } from './map-geo';
import { clearLabelBoxes, clearPlaceExtents, declutterPlaces, paintedLabel, place, showPaintedLabels, syncPaintedLabels, syncPlaces } from './map-labels';
import { MapPlaceCardComponent } from './map-place-card/map-place-card.component';
import { MapRulerComponent } from './map-ruler/map-ruler.component';
import { SearchableLocation, buildSearchIndex, searchLocations, worldMaxZoom } from './map-search';
import { LeavingMap, MapView, hidePane, prefersReducedMotion, showPane, transitionMaps } from './map-transition';

const LEAFLET_CSS = 'leaflet.css';
// transparent fallback for empty tiles skipped by build-map-tiles.mjs
const EMPTY_TILE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// builds a regional tile layer that skips requests for transparent tiles omitted by build-map-tiles.mjs
function regionTileLayer(urlTemplate: string, options: L.TileLayerOptions, tiles?: Record<string, TileSpan[]>): L.TileLayer {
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
  // coords.z is already the tile zoom, capped at maxNativeZoom
  layer.getTileUrl = (coords: L.Coords): string => {
    const spans = index.get(coords.z)?.get(coords.y);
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
// zooming through a place to its local map, the world map flies this much deeper than the place's usual zoom
const CLOSE_UP_ZOOM = 2.5;
// the place card's reading panel (.expanded in map-place-card.component.scss): a column on the left, or a
// sheet over the bottom of the map on phones
const READING_PANEL = { margin: 10, width: 440, sheetHeight: 0.7, phoneMaxWidth: 768 };

// a layers-control toggle and the label and place kinds it shows; toggles with nothing on the map are left out
interface OverlaySpec {
  name: string;
  labels?: readonly MapLabelKind[];
  places?: readonly MapPlaceKind[];
}

const WORLD_OVERLAYS: OverlaySpec[] = [
  { name: 'Continents & countries', labels: ['continent', 'country'] },
  { name: 'Regions', labels: ['region'] },
  { name: 'Water', labels: ['water'] },
  { name: 'Mountains & forests', labels: ['mountains', 'forest'] },
  { name: 'Cities', places: ['city'] },
  { name: 'Towns', places: ['town'] },
  { name: 'Landmarks', places: ['poi'] }
];

const LOCAL_OVERLAYS: OverlaySpec[] = [
  { name: 'Areas', labels: MAP_LABEL_KINDS },
  { name: 'Places', places: MAP_PLACE_KINDS }
];

@Component({
  imports: [FormsModule, IconComponent, MapAlignComponent, MapPlaceCardComponent, MapRulerComponent],
  selector: 'app-hexmap',
  templateUrl: './hexmap.component.html',
  styleUrls: ['./hexmap.component.scss']
})
export class HexmapComponent implements AfterViewInit {
  readonly faLocationDot = faLocationDot;
  readonly faArrowLeft = faArrowLeft;
  readonly faBookOpen = faBookOpen;
  // two stacked panes, so one map can animate away while the next comes in (map-transition.ts)
  private readonly paneA = viewChild.required<ElementRef<HTMLDivElement>>('paneA');
  private readonly paneB = viewChild.required<ElementRef<HTMLDivElement>>('paneB');
  private activePane?: HTMLElement;
  private readonly ruler = viewChild(MapRulerComponent);
  private map?: L.Map;
  // dev builds only: the map, regions and their layers, for the align tool
  readonly alignTarget = signal<MapAlignTarget | null>(null);
  // set while the world map is active, powering the scale bar and travel ruler
  readonly worldMap = signal<L.Map | null>(null);
  readonly regionsList = signal<MapRegion[]>([]);
  readonly measuring = signal(false);

  readonly searchQuery = signal('');
  readonly searchOpen = signal(false);
  readonly activeResultIndex = signal(0);
  readonly selectedLocation = signal<SearchableLocation | null>(null);
  readonly activeLocal = signal<MapLocal | null>(null);
  readonly allLocations = signal<SearchableLocation[]>([]);
  readonly localsById = signal<ReadonlyMap<string, MapLocal>>(new Map());

  // brew/gazetteer.json, by map entry id; loaded once the map is up, or as soon as something is selected
  readonly gazetteer = signal<ReadonlyMap<string, GazetteerEntry>>(new Map());
  readonly selectedLore = computed(() => {
    const loc = this.selectedLocation();
    return loc ? this.gazetteer().get(loc.id) : undefined;
  });
  // reading mode: stays on while moving between places, but the panel only opens for those with more to read
  readonly loreOpen = signal(false);
  readonly panelOpen = computed(() => this.loreOpen() && hasMoreToRead(this.selectedLore()));

  private dataService = inject(DndDataService);
  private http = inject(HttpClient);
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private title = inject(Title);
  private mapData?: MapLocationsData;
  private regions: MapRegion[] = [];
  private savedWorldView?: { center: L.LatLng; zoom: number };
  private teardownMap?: () => void;
  // set while a transition between maps is running; jumps it to the end
  private finishTransition?: () => void;
  private highlight?: L.Marker;
  private highlightTimer?: ReturnType<typeof setTimeout>;
  private pendingHighlight?: () => void;
  private refreshLabels?: () => void;
  private preserveZoomNext = false;
  private gazetteerRequested = false;
  // what the reading panel was showing last time it changed, to tell opening it from moving to another place
  private panelShown: { open: boolean; id?: string } = { open: false };

  constructor() {
    effect(() => {
      if (this.selectedLocation()) {
        this.loadGazetteer();
      }
    });
    // opening the panel over a place moves the map so the place isn't hidden under it; moving to a new
    // place with the panel open is handled by showLocation, which already aims beside the panel
    effect(() => {
      const open = this.panelOpen();
      const loc = this.selectedLocation();
      const opened = open && !this.panelShown.open && loc?.id === this.panelShown.id;
      this.panelShown = { open, id: loc?.id };
      if (opened && loc) {
        this.keepClearOfPanel(loc);
      }
    });
  }

  readonly filteredLocations = computed(() =>
    this.searchOpen() ? searchLocations(this.allLocations(), this.searchQuery()) : []
  );

  ngAfterViewInit(): void {
    this.trackNavbarHeight();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || this.measuring() || this.searchOpen()) {
        return;
      }
      if (this.panelOpen()) {
        this.loreOpen.set(false);
      } else if (this.selectedLocation()) {
        this.clearSelection();
      }
    };
    document.addEventListener('keydown', onKey);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('keydown', onKey);
      this.destroyCurrentMap();
    });

    forkJoin([
      this.dataService.getMapLocations(),
      this.http.get<MapRegion[]>(`${MAP_ROOT}/regions.json`),
      this.http.get<MapLocal[]>(`${MAP_ROOT}/locals.json`).pipe(catchError(() => of<MapLocal[]>([]))),
      loadStylesheet(LEAFLET_CSS)
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([data, regions, locals]) => {
        this.mapData = data;
        this.regions = regions;
        this.regionsList.set(regions);
        const localMap = new Map(locals.map(local => [local.id, local]));
        this.localsById.set(localMap);
        this.allLocations.set(buildSearchIndex(data, regions, localMap));
        this.followRoute();
        this.destroyRef.onDestroy(whenIdle(() => this.loadGazetteer()));
      });
  }

  hasLore(id: string): boolean {
    return this.gazetteer().has(id);
  }

  private loadGazetteer(): void {
    if (this.gazetteerRequested) {
      return;
    }
    this.gazetteerRequested = true;
    this.dataService
      .getGazetteer()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: entries => this.gazetteer.set(entries),
        // the map works without lore; a later selection tries again
        error: () => {
          this.gazetteerRequested = false;
        }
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
      this.pickResult(results[this.activeResultIndex()] ?? results[0]);
    }
  }

  pickResult(loc: SearchableLocation): void {
    this.searchQuery.set('');
    this.activeResultIndex.set(0);
    this.goTo(loc);
  }

  // going to a place links to it, so the address can be shared or bookmarked;
  // preserveZoom keeps the view if the user is already zoomed in closer, for clicking pins
  goTo(loc: SearchableLocation, preserveZoom = false): void {
    this.searchOpen.set(false);
    const samePlace =
      this.route.snapshot.paramMap.get('place') === loc.id &&
      this.route.snapshot.queryParamMap.get('view') !== 'local';
    if (samePlace) {
      // already its address, so the router won't emit again
      this.selectedLocation.set(loc);
      this.refreshLabels?.();
      this.showLocation(loc, true, preserveZoom);
    } else {
      this.preserveZoomNext = preserveZoom;
      this.router.navigate(['/map', loc.id]);
    }
  }

  onMeasuringChange(active: boolean): void {
    this.measuring.set(active);
    if (active) {
      this.searchOpen.set(false);
      if (this.selectedLocation()) {
        this.clearSelection();
      }
    }
  }

  openLocalMap(id: string): void {
    if (this.measuring() || !this.localsById().has(id)) {
      return;
    }
    this.searchOpen.set(false);
    this.router.navigate(['/map', id], { queryParams: { view: 'local' } });
  }

  exitLocalMap(): void {
    const local = this.activeLocal();
    if (!local) {
      return;
    }
    const hasWorldEntry = this.allLocations().some(entry => entry.id === local.id && !entry.mapId);
    if (hasWorldEntry) {
      this.router.navigate(['/map', local.id]);
    } else {
      this.router.navigate(['/map']);
    }
  }

  clearSelection(): void {
    this.selectedLocation.set(null);
    this.loreOpen.set(false);
    this.clearHighlight();
    this.refreshLabels?.();
    const local = this.activeLocal();
    if (local) {
      this.router.navigate(['/map', local.id], { queryParams: { view: 'local' }, replaceUrl: true });
    } else if (this.route.snapshot.paramMap.get('place')) {
      this.router.navigate(['/map'], { replaceUrl: true });
    }
  }

  private selectPin(id: string): void {
    const loc = this.allLocations().find(entry => entry.id === id);
    if (!loc) {
      return;
    }
    if (this.measuring()) {
      this.ruler()?.addWaypoint(loc.x, loc.y, loc.name);
      return;
    }
    this.goTo(loc, true);
  }

  // /map, /map/:place and /map/:place?view=local drive both the active map (world vs. local) and the camera
  private followRoute(): void {
    let first = true;
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, query]) => {
        // a new address mid-transition starts from where that transition was headed
        this.finishTransition?.();
        const id = params.get('place');
        const wantLocal = query.get('view') === 'local';
        const loc = id ? this.allLocations().find(entry => entry.id === id) : undefined;
        const directLocal = id ? this.localsById().get(id) : undefined;
        if (id && !loc && !directLocal) {
          // a renamed or mistyped place: fall back to the plain map
          this.router.navigate(['/map'], { replaceUrl: true });
          return;
        }
        const targetLocal = loc?.mapId
          ? (this.localsById().get(loc.mapId) ?? null)
          : wantLocal && directLocal
            ? directLocal
            : null;
        // entering a city/dungeon map via ?view=local shows the map itself rather than its overworld card
        const selected = loc && (!wantLocal || !!loc.mapId) ? loc : null;
        const preserveZoom = this.preserveZoomNext;
        this.preserveZoomNext = false;

        this.selectedLocation.set(selected);
        this.title.setTitle(
          pageTitle(selected ? `${selected.name} · Map` : targetLocal ? `${targetLocal.name} · Map` : 'Map')
        );

        const switchedMap = !this.map || (this.activeLocal()?.id ?? null) !== (targetLocal?.id ?? null);
        if (switchedMap) {
          if (this.map && !this.activeLocal()) {
            this.savedWorldView = { center: this.map.getCenter(), zoom: this.map.getZoom() };
          }
          this.switchMap(this.activeLocal(), targetLocal, selected);
        } else {
          this.refreshLabels?.();
          if (selected) {
            this.showLocation(selected, !first, preserveZoom);
          } else {
            this.clearHighlight();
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

  private showLocation(loc: SearchableLocation, animate: boolean, preserveZoom = false): void {
    const map = this.map;
    if (!map) {
      return;
    }
    const targetZoom = preserveZoom ? Math.max(map.getZoom(), loc.zoom) : loc.zoom;
    // allowDetailZoom raises maxZoom only after moveend, so unlock deep zoom ahead of the move
    if (targetZoom > map.getMaxZoom()) {
      map.setMaxZoom(targetZoom);
    }
    const target = toLatLng(loc.x, loc.y);
    const center = this.centerBesidePanel(map, target, targetZoom);
    this.clearHighlight();
    // already there, so the map won't move: just ping it again
    const atTarget =
      Math.abs(map.getZoom() - targetZoom) < 0.01 &&
      map.latLngToContainerPoint(center).distanceTo(map.getSize().divideBy(2)) < 1;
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
      if (preserveZoom && Math.abs(map.getZoom() - targetZoom) < 0.01) {
        map.panTo(center, { animate: true, duration: 0.45 });
      } else {
        map.flyTo(center, targetZoom, { duration: 1.1 });
      }
    } else {
      map.setView(center, targetZoom);
    }
  }

  // how much of the map the reading panel covers, from the left (desktop) or the bottom (phones)
  private readingPanelInset(map: L.Map): { left: number; bottom: number } {
    if (!this.panelOpen()) {
      return { left: 0, bottom: 0 };
    }
    const { x: width, y: height } = map.getSize();
    const { margin, width: panelWidth, sheetHeight, phoneMaxWidth } = READING_PANEL;
    return window.innerWidth < phoneMaxWidth
      ? { left: 0, bottom: height * sheetHeight + margin }
      : { left: Math.min(panelWidth, width - 2 * margin) + margin, bottom: 0 };
  }

  // the map center that puts a point in the middle of what the reading panel leaves showing
  private centerBesidePanel(map: L.Map, point: L.LatLng, zoom: number): L.LatLng {
    const { left, bottom } = this.readingPanelInset(map);
    if (!left && !bottom) {
      return point;
    }
    return map.unproject(map.project(point, zoom).add([-left / 2, bottom / 2]), zoom);
  }

  // pans a place out from under the reading panel, if it's under it (or right at its edge)
  private keepClearOfPanel(loc: SearchableLocation): void {
    const map = this.map;
    if (!map) {
      return;
    }
    const { left, bottom } = this.readingPanelInset(map);
    const point = map.latLngToContainerPoint(toLatLng(loc.x, loc.y));
    const edge = 40;
    if (point.x < left + edge || point.y > map.getSize().y - bottom - edge) {
      map.panTo(this.centerBesidePanel(map, toLatLng(loc.x, loc.y), map.getZoom()), { animate: true, duration: 0.45 });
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

  // replaces the active map; moving straight between the world and a local map that opens from a world
  // place zooms through that place, other switches crossfade, and reduced motion swaps at once
  private switchMap(fromLocal: MapLocal | null, toLocal: MapLocal | null, selected: SearchableLocation | null): void {
    const leaving = this.detachCurrentMap();
    this.activeLocal.set(toLocal);
    const pane = leaving?.pane === this.paneA().nativeElement ? this.paneB().nativeElement : this.paneA().nativeElement;
    const animate = !!leaving && !prefersReducedMotion();

    const local = toLocal ?? fromLocal;
    const anchor =
      animate && local && !fromLocal !== !toLocal
        ? this.allLocations().find(entry => entry.id === local.id && !entry.mapId)
        : undefined;
    const closeUp = anchor ? this.closeUpView(anchor) : undefined;

    const entering = toLocal
      ? this.initLocalMap(pane, toLocal, selected ?? undefined)
      : this.initWorldMap(pane, selected ?? undefined, closeUp);
    this.activePane = pane;
    const highlightSelected = () => {
      if (selected) {
        this.highlightAt(toLatLng(selected.x, selected.y));
      }
    };

    if (!leaving || !animate || !entering) {
      leaving?.destroy();
      if (leaving && leaving.pane !== pane) {
        hidePane(leaving.pane);
      }
      showPane(pane);
      highlightSelected();
      return;
    }
    this.finishTransition = transitionMaps(
      { ...leaving, flyTo: toLocal ? closeUp : undefined, shrink: !!closeUp && !!fromLocal },
      { ...entering, pane, flyTo: closeUp && !toLocal ? entering.target : undefined, grow: !!closeUp && !!toLocal },
      cancelled => {
        this.finishTransition = undefined;
        if (!cancelled) {
          highlightSelected();
        }
      }
    );
  }

  // the world view right down on a place, deeper than it's normally shown, for zooming through to its local map
  private closeUpView(anchor: SearchableLocation): MapView {
    const { maxZoom } = worldMaxZoom(anchor.x, anchor.y, this.regions);
    return { center: toLatLng(anchor.x, anchor.y), zoom: Math.min(anchor.zoom + CLOSE_UP_ZOOM, maxZoom) };
  }

  // unhooks the active map from the page without removing it yet, so it can animate away
  private detachCurrentMap(): LeavingMap | undefined {
    this.clearHighlight();
    this.refreshLabels = undefined;
    this.alignTarget.set(null);
    this.worldMap.set(null);
    const { map, activePane: pane, teardownMap: teardown } = this;
    this.map = undefined;
    this.teardownMap = undefined;
    if (!map || !pane) {
      return undefined;
    }
    return {
      map,
      pane,
      destroy: () => {
        teardown?.();
        map.remove();
      }
    };
  }

  private destroyCurrentMap(): void {
    this.finishTransition?.();
    this.detachCurrentMap()?.destroy();
  }

  private setupBaseMap(map: L.Map, bounds: L.LatLngBounds, fillViewport: boolean): { destroyed: () => boolean } {
    this.map = map;
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.createPane(HIGHLIGHT_PANE).style.zIndex = '550';
    map.on('mousedown zoomstart', () => {
      if (this.searchOpen()) {
        this.searchOpen.set(false);
      }
    });

    const clampMinZoom = () => map.setMinZoom(map.getBoundsZoom(bounds, fillViewport));
    clampMinZoom();
    map.on('resize', clampMinZoom);
    // Leaflet only notices window resizes, not the navbar or the pinned pages tray changing the map's size
    const resizeObserver = new ResizeObserver(() => map.invalidateSize());
    resizeObserver.observe(map.getContainer());

    map.on('click', () => {
      if (!this.measuring() && this.selectedLocation()) {
        this.clearSelection();
      }
    });
    // the pane outlives each Leaflet map, so listeners added to it directly are removed by hand
    const stopDevTools = isDevMode() ? this.addCoordinatePopup(map) : undefined;

    let disposed = false;
    this.teardownMap = () => {
      disposed = true;
      resizeObserver.disconnect();
      stopDevTools?.();
    };
    return { destroyed: () => disposed };
  }

  // dev only: middle-click anywhere to read its pixel position for mapLocations.json
  private addCoordinatePopup(map: L.Map): () => void {
    const container = map.getContainer();
    const onAuxClick = (event: MouseEvent) => {
      if (event.button !== 1) {
        return;
      }
      const { lat, lng } = map.mouseEventToLatLng(event);
      L.popup()
        .setLatLng([lat, lng])
        .setContent(`[${Math.round(lng * 10) / 10}, ${Math.round(lat * 10) / 10}]`)
        .openOn(map);
    };
    // keeps the browser's middle-button autoscroll from starting
    const onMouseDown = (event: MouseEvent) => {
      if (event.button === 1) {
        event.preventDefault();
      }
    };
    container.addEventListener('auxclick', onAuxClick);
    container.addEventListener('mousedown', onMouseDown);
    return () => {
      container.removeEventListener('auxclick', onAuxClick);
      container.removeEventListener('mousedown', onMouseDown);
    };
  }

  // the world map, at the initial place or the last world view; startView sets it up elsewhere to fly in from
  private initWorldMap(
    pane: HTMLElement,
    initialLoc?: SearchableLocation,
    startView?: MapView
  ): { map: L.Map; base: L.Layer; target: MapView } | undefined {
    const data = this.mapData;
    if (!data) {
      return undefined;
    }
    const target: MapView = initialLoc
      ? { center: toLatLng(initialLoc.x, initialLoc.y), zoom: initialLoc.zoom }
      : (this.savedWorldView ?? { center: toLatLng(4210, 973), zoom: 4 });
    const start = startView ?? target;

    const map = L.map(pane, {
      crs: WORLD_CRS,
      zoomSnap: ZOOM_SNAP,
      maxZoom: Math.max(WORLD_MAX_ZOOM, target.zoom, start.zoom),
      maxBounds: WORLD_BOUNDS,
      maxBoundsViscosity: 1,
      zoomControl: false
    }).setView(start.center, start.zoom);
    const lifecycle = this.setupBaseMap(map, WORLD_BOUNDS, true);

    const base = L.tileLayer(`${MAP_ROOT}/world/{z}/{y}/{x}.webp`, {
      maxNativeZoom: NATIVE_ZOOM,
      maxZoom: MAX_ZOOM,
      bounds: WORLD_BOUNDS,
      noWrap: true
    }).addTo(map);

    const regionLayers = this.addRegions(map, this.regions);
    this.allowDetailZoom(map, this.regions);

    this.addLabels(map, data, undefined, NATIVE_ZOOM, WORLD_OVERLAYS, lifecycle.destroyed);
    this.worldMap.set(map);

    if (isDevMode()) {
      this.alignTarget.set({ map, regions: this.regions, regionLayers });
    }
    return { map, base, target };
  }

  private initLocalMap(
    pane: HTMLElement,
    local: MapLocal,
    initialLoc?: SearchableLocation
  ): { map: L.Map; base: L.Layer; target: MapView } | undefined {
    const data = this.mapData;
    if (!data) {
      return undefined;
    }
    const { nativeZoom } = local;
    const maxZoom = nativeZoom + 2;
    const bounds = toLatLngBounds([[0, 0], local.size]);

    const map = L.map(pane, {
      crs: createPixelCrs(nativeZoom),
      zoomSnap: ZOOM_SNAP,
      maxZoom,
      maxBounds: bounds.pad(0.08),
      maxBoundsViscosity: 1,
      zoomControl: false
    });
    if (initialLoc) {
      map.setView(toLatLng(initialLoc.x, initialLoc.y), initialLoc.zoom);
    } else {
      map.fitBounds(bounds);
    }
    const lifecycle = this.setupBaseMap(map, bounds, false);

    const base: L.Layer =
      local.mode === 'tiles'
        ? L.tileLayer(`${MAP_ROOT}/locals/${local.id}/{z}/{y}/{x}.webp`, {
            maxNativeZoom: nativeZoom,
            maxZoom,
            bounds,
            noWrap: true,
            errorTileUrl: EMPTY_TILE
          }).addTo(map)
        : L.imageOverlay(`${MAP_ROOT}/locals/${local.id}/image.webp`, bounds).addTo(map);

    this.addLabels(map, data, local.id, nativeZoom, LOCAL_OVERLAYS, lifecycle.destroyed);
    return { map, base, target: { center: map.getCenter(), zoom: map.getZoom() } };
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

  // painted labels and places on the world map (mapId undefined) or one local map, each kind under its layers toggle;
  // only entries near the viewport and zoom range are mounted
  private addLabels(
    map: L.Map,
    data: MapLocationsData,
    mapId: string | undefined,
    nativeZoom: number,
    overlaySpecs: OverlaySpec[],
    destroyed: () => boolean
  ): void {
    const painted = data.labels.filter(label => label.mapId === mapId).map(paintedLabel);
    const locals = this.localsById();
    // in order of importance: where two would overlap, the earlier one shows
    const places = data.places
      .filter(entry => entry.mapId === mapId)
      .map(entry =>
        place(entry, {
          hasLocalMap: locals.has(mapEntryId(entry.name)),
          onSelect: id => this.selectPin(id),
          onOpenLocal: id => this.openLocalMap(id)
        })
      );

    const paintedGroups = new Map<MapLabelKind, L.LayerGroup>();
    const placeGroups = new Map<MapPlaceKind, L.LayerGroup>();
    const overlays: Record<string, L.LayerGroup> = {};
    for (const spec of overlaySpecs) {
      const labelKinds = (spec.labels ?? []).filter(kind => painted.some(entry => entry.label.kind === kind));
      const placeKinds = (spec.places ?? []).filter(kind => places.some(entry => entry.kind === kind));
      if (labelKinds.length === 0 && placeKinds.length === 0) {
        continue;
      }
      const group = L.layerGroup().addTo(map);
      labelKinds.forEach(kind => paintedGroups.set(kind, group));
      placeKinds.forEach(kind => placeGroups.set(kind, group));
      overlays[spec.name] = group;
    }
    if (Object.keys(overlays).length > 0) {
      L.control.layers(undefined, overlays, { collapsed: true }).addTo(map);
    }

    this.bindLabelUpdates(map, painted, paintedGroups, places, placeGroups, nativeZoom, destroyed);
  }

  private bindLabelUpdates(
    map: L.Map,
    painted: ReturnType<typeof paintedLabel>[],
    paintedGroups: ReadonlyMap<MapLabelKind, L.LayerGroup>,
    places: ReturnType<typeof place>[],
    placeGroups: ReadonlyMap<MapPlaceKind, L.LayerGroup>,
    nativeZoom: number,
    destroyed: () => boolean
  ): void {
    // painted labels start fading as a zoom starts; viewport mounting and decluttering settle at moveend
    map.on('zoomanim', (e: L.ZoomAnimEvent) => showPaintedLabels(painted, e.zoom, nativeZoom));
    const update = () => {
      const selectedId = this.selectedLocation()?.id;
      syncPaintedLabels(painted, paintedGroups, map, nativeZoom);
      showPaintedLabels(painted, map.getZoom(), nativeZoom);
      syncPlaces(places, placeGroups, map, selectedId);
      declutterPlaces(places, painted, map, selectedId);
    };
    this.refreshLabels = update;
    map.on('moveend overlayadd overlayremove', update);
    update();
    // re-measure once async web fonts finish swapping in
    document.fonts?.ready.then(() => {
      if (!destroyed()) {
        clearLabelBoxes(painted);
        clearPlaceExtents(places);
        update();
      }
    });
  }
}

