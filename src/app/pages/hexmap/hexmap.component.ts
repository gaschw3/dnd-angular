import { AfterViewInit, Component, DestroyRef, ElementRef, computed, effect, inject, isDevMode, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import * as L from 'leaflet';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { filter, firstValueFrom, forkJoin, startWith } from 'rxjs';

import { GazetteerEntry, hasMoreToRead } from 'src/app/models/gazetteer';
import { MAP_LABEL_KINDS, MAP_PLACE_KINDS, MAP_ROOT, MapLabelKind, MapLocal, MapLocationsData, MapPlaceKind, MapRegion, mapEntryId } from 'src/app/models/map-location';
import { loadGoogleFonts } from 'src/app/shared/helpers/google-fonts';
import { whenIdle } from 'src/app/shared/helpers/idle';
import { prefersReducedMotion } from 'src/app/shared/helpers/motion';
import { pageTitle } from 'src/app/shared/helpers/navigation';
import { loadStylesheet } from 'src/app/shared/helpers/stylesheet';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { MapAlignComponent } from './map-align/map-align.component';
import type { MapAlignTarget } from './map-align/map-align.component';
import { MAX_ZOOM, NATIVE_ZOOM, WORLD_MAX_ZOOM, ZOOM_SNAP } from './map-config';
import { bindMapEffects } from './map-effects';
import { WORLD_BOUNDS, WORLD_CRS, clampMapView, clampMapZoom, createPixelCrs, toLatLng, toLatLngBounds } from './map-geo';
import { clearLabelBoxes, clearPlaceExtents, declutterPlaces, paintedLabel, place, showPaintedLabels, syncPaintedLabels, syncPlaces } from './map-labels';
import { EMPTY_TILE, overlayLayersControl, regionTileLayer } from './map-layers';
import { Mover, artBounds, moverArt, runMovers, startMovers, vanishAndMove, voyageRouteLayer } from './map-movers';
import { MapPlaceCardComponent } from './map-place-card/map-place-card.component';
import { MapRulerComponent } from './map-ruler/map-ruler.component';
import { SearchableLocation, buildSearchIndex, worldMaxZoom } from './map-search';
import { MapSearchComponent } from './map-search/map-search.component';
import { LeavingMap, MapView, hidePane, showPane, transitionMaps } from './map-transition';

// lazy stylesheet bundling leaflet.css, _map-labels.scss, _map-controls.scss, and _map-effects.scss
const MAP_CSS = 'map.css';
// the label fonts, on every theme
const MAP_FONTS = ['Cinzel:wght@400..700', 'Fondamento', 'IM+Fell+English:ital@0;1'];

// how long the ring marking a linked place stays up
const HIGHLIGHT_MS = 2200;
// the ring sits under the place icons (markerPane is 600) but over the painted labels (overlayPane is 400)
const HIGHLIGHT_PANE = 'highlightPane';
// local map district labels sit above place pins/names (markerPane is 600) so pin backings don't cut across them
const LOCAL_REGION_PANE = 'localRegionPane';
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
  imports: [IconComponent, MapAlignComponent, MapPlaceCardComponent, MapRulerComponent, MapSearchComponent],
  selector: 'app-hexmap',
  templateUrl: './hexmap.component.html',
  styleUrls: ['./hexmap.component.scss']
})
export class HexmapComponent implements AfterViewInit {
  readonly faArrowLeft = faArrowLeft;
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
  readonly loadError = signal(false);

  readonly searchOpen = signal(false);
  readonly selectedLocation = signal<SearchableLocation | null>(null);
  readonly activeLocal = signal<MapLocal | null>(null);
  readonly allLocations = signal<SearchableLocation[]>([]);
  readonly localsById = signal<ReadonlyMap<string, MapLocal>>(new Map());

  // brew/gazetteer/, by map entry id; loaded once the map is up, or as soon as something is selected
  readonly gazetteer = signal<ReadonlyMap<string, GazetteerEntry>>(new Map());
  readonly selectedLore = computed(() => {
    const loc = this.selectedLocation();
    return loc ? this.gazetteer().get(loc.id) : undefined;
  });
  // reading mode: stays on while moving between places, but the panel only opens for those with more to read
  readonly loreOpen = signal(false);
  readonly panelOpen = computed(() => this.loreOpen() && hasMoreToRead(this.selectedLore()));

  private dataService = inject(DndDataService);
  private destroyRef = inject(DestroyRef);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private title = inject(Title);
  // settles once the font stylesheet has loaded or failed; the map doesn't wait for it
  private readonly mapFonts = firstValueFrom(loadGoogleFonts(MAP_FONTS)).catch(() => undefined);
  private mapData?: MapLocationsData;
  // places that don't stay put (the Mysterious Isle, ships), and the active map's hook for moving their pins
  private movers: Mover[] = [];
  private moveOnMap?: (mover: Mover, hop: boolean) => void;
  private savedWorldView?: { center: L.LatLng; zoom: number };
  private teardownMap?: () => void;
  // set while a transition between maps is running; jumps it to the end
  private finishTransition?: () => void;
  private highlight?: L.Marker;
  private highlightTimer?: ReturnType<typeof setTimeout>;
  private pendingHighlight?: () => void;
  private refreshLabels?: (clearExtents?: boolean) => void;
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
    // once gazetteer lore finishes loading, re-measure and badge pins that have entries
    effect(() => {
      if (this.gazetteer().size > 0) {
        this.refreshLabels?.(true);
      }
    });
    // show a subtle dotted trade route while a voyager (ship or caravan) is selected on the world map
    effect(onCleanup => {
      const map = this.worldMap();
      const loc = this.selectedLocation();
      if (!map || !loc || loc.mapId) {
        return;
      }
      const mover = this.movers.find(entry => entry.id === loc.id);
      const route = mover ? voyageRouteLayer(mover, HIGHLIGHT_PANE)?.addTo(map) : undefined;
      onCleanup(() => route?.remove());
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

  ngAfterViewInit(): void {
    this.trackNavbarHeight();
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape' || this.measuring() || this.searchOpen()) {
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

    this.loadMap();
  }

  retryLoad(): void {
    this.loadMap();
  }

  private loadMap(): void {
    this.loadError.set(false);
    forkJoin([
      this.dataService.getMapLocations(),
      this.dataService.getMapRegions(),
      this.dataService.getMapLocals(),
      loadStylesheet(MAP_CSS)
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([data, regions, locals]) => {
          this.movers = startMovers(data.places);
          this.mapData = this.withMovers(data);
          this.regionsList.set(regions);
          const localMap = new Map(locals.map(local => [local.id, local]));
          this.localsById.set(localMap);
          this.allLocations.set(buildSearchIndex(this.mapData, regions, localMap));
          this.followRoute();
          this.destroyRef.onDestroy(
            runMovers(
              this.movers,
              (mover, hop) => this.onMoverMoved(mover, hop),
              id => this.selectedLocation()?.id === id
            )
          );
          this.destroyRef.onDestroy(whenIdle(() => this.loadGazetteer()));
        },
        error: () => this.loadError.set(true)
      });
  }

  // the map data with each moving place where it is now
  private withMovers(data: MapLocationsData): MapLocationsData {
    const byId = new Map(this.movers.map(mover => [mover.id, mover]));
    const places = data.places.map(entry => {
      const mover = entry.movement && !entry.mapId ? byId.get(mapEntryId(entry.name)) : undefined;
      return mover ? { ...entry, x: mover.x, y: mover.y } : entry;
    });
    return { ...data, places };
  }

  private onMoverMoved(mover: Mover, hop: boolean): void {
    if (this.mapData) {
      this.mapData = this.withMovers(this.mapData);
    }
    this.allLocations.update(list =>
      list.map(entry => (entry.id === mover.id && !entry.mapId ? { ...entry, x: mover.x, y: mover.y } : entry))
    );
    // keep a selected voyager's coordinates current so re-centering or opening the reading panel aims where it is now
    const selected = this.selectedLocation();
    if (selected && selected.id === mover.id && !selected.mapId) {
      this.selectedLocation.set({ ...selected, x: mover.x, y: mover.y });
    }
    this.moveOnMap?.(mover, hop);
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

  private selectLabel(id: string): void {
    if (this.measuring()) {
      return;
    }
    const loc = this.allLocations().find(entry => entry.id === id);
    if (loc) {
      this.goTo(loc, true);
    }
  }

  // /map, /map/:place and /map/:place?view=local drive both the active map (world vs. local) and the camera
  private followRoute(): void {
    let first = true;
    // wait for NavigationEnd rather than combining paramMap + queryParamMap, which emit separately and would
    // briefly see (place='shizomi', view=null) when dropping ?view=local to select a local node
    this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd),
        startWith(null),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        // a new address mid-transition starts from where that transition was headed
        this.finishTransition?.();
        const { paramMap: params, queryParamMap: query } = this.route.snapshot;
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
    const requestedZoom = preserveZoom ? Math.max(map.getZoom(), loc.zoom) : loc.zoom;
    // allowDetailZoom raises maxZoom only after moveend, so unlock deep zoom ahead of the move
    if (requestedZoom > map.getMaxZoom()) {
      map.setMaxZoom(requestedZoom);
    }
    const targetZoom = clampMapZoom(map, requestedZoom);
    const target = toLatLng(loc.x, loc.y);
    const { center } = clampMapView(map, this.centerBesidePanel(map, target, targetZoom), targetZoom);
    this.clearHighlight();
    // already there, so the map won't move: just ping it again
    const atTarget =
      Math.abs(map.getZoom() - targetZoom) < 0.01 &&
      map.latLngToContainerPoint(center).distanceTo(map.getSize().divideBy(2)) < 1.5;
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
      const zoom = map.getZoom();
      const { center } = clampMapView(map, this.centerBesidePanel(map, toLatLng(loc.x, loc.y), zoom), zoom);
      if (map.latLngToContainerPoint(center).distanceTo(map.getSize().divideBy(2)) >= 1.5) {
        map.panTo(center, { animate: true, duration: 0.45 });
      }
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
    const { maxZoom } = worldMaxZoom(anchor.x, anchor.y, this.regionsList());
    return { center: toLatLng(anchor.x, anchor.y), zoom: Math.min(anchor.zoom + CLOSE_UP_ZOOM, maxZoom) };
  }

  // unhooks the active map from the page without removing it yet, so it can animate away
  private detachCurrentMap(): LeavingMap | undefined {
    this.clearHighlight();
    this.refreshLabels = undefined;
    this.moveOnMap = undefined;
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

  private setupBaseMap(
    map: L.Map,
    bounds: L.LatLngBounds,
    fillViewport: boolean
  ): { destroyed: () => boolean; onTeardown: (fn: () => void) => void } {
    this.map = map;
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.createPane(HIGHLIGHT_PANE).style.zIndex = '550';
    const localRegionPane = map.createPane(LOCAL_REGION_PANE);
    localRegionPane.style.zIndex = '620';
    localRegionPane.style.pointerEvents = 'none';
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
    const cleanups: (() => void)[] = [];
    this.teardownMap = () => {
      disposed = true;
      cleanups.forEach(fn => fn());
      resizeObserver.disconnect();
      stopDevTools?.();
    };
    return { destroyed: () => disposed, onTeardown: fn => cleanups.push(fn) };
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
    const map = L.map(pane, {
      crs: WORLD_CRS,
      zoomSnap: ZOOM_SNAP,
      maxZoom: Math.max(WORLD_MAX_ZOOM, initialLoc?.zoom ?? 0, this.savedWorldView?.zoom ?? 0, startView?.zoom ?? 0),
      maxBounds: WORLD_BOUNDS,
      maxBoundsViscosity: 1,
      zoomControl: false
    });
    const target: MapView = initialLoc
      ? { center: toLatLng(initialLoc.x, initialLoc.y), zoom: initialLoc.zoom }
      : (this.savedWorldView ?? { center: WORLD_BOUNDS.getCenter(), zoom: map.getBoundsZoom(WORLD_BOUNDS, true) });
    const start = startView ?? target;
    // if switching maps while the reading panel is already open, aim beside the panel instead of under it
    if (initialLoc) {
      target.center = this.centerBesidePanel(map, target.center, target.zoom);
    }
    map.setView(start.center, start.zoom);
    const lifecycle = this.setupBaseMap(map, WORLD_BOUNDS, true);

    const base = L.tileLayer(`${MAP_ROOT}/world/{z}/{y}/{x}.webp`, {
      maxNativeZoom: NATIVE_ZOOM,
      maxZoom: MAX_ZOOM,
      bounds: WORLD_BOUNDS,
      noWrap: true
    }).addTo(map);

    const regions = this.regionsList();
    const regionLayers = this.addRegions(map, regions);
    this.allowDetailZoom(map, regions);

    this.addLabels(map, data, undefined, NATIVE_ZOOM, WORLD_OVERLAYS, lifecycle);
    this.worldMap.set(map);

    if (isDevMode()) {
      this.alignTarget.set({ map, regions, regionLayers });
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
      const center = this.centerBesidePanel(map, toLatLng(initialLoc.x, initialLoc.y), initialLoc.zoom);
      map.setView(center, initialLoc.zoom);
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

    this.addLabels(map, data, local.id, nativeZoom, LOCAL_OVERLAYS, lifecycle);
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
    lifecycle: { destroyed: () => boolean; onTeardown: (fn: () => void) => void }
  ): void {
    const painted = data.labels
      .filter(label => label.mapId === mapId)
      .map(label =>
        paintedLabel(label, {
          onSelect: id => this.selectLabel(id),
          pane: mapId && label.kind === 'region' ? LOCAL_REGION_PANE : undefined
        })
      );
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
      overlayLayersControl(map, overlays);
    }

    const effects = mapId === undefined ? bindMapEffects(map, places, data.art ?? [], HIGHLIGHT_PANE, lifecycle.destroyed) : undefined;
    if (effects) {
      lifecycle.onTeardown(() => effects.destroy());
    }
    this.bindLabelUpdates(map, painted, paintedGroups, places, placeGroups, nativeZoom, lifecycle.destroyed, () =>
      effects?.sync()
    );
    if (mapId === undefined) {
      this.bindMovers(map, places, lifecycle.destroyed);
    }
  }

  // draws moving places' own art and moves their pins and art along with them while this map is up
  private bindMovers(map: L.Map, places: ReturnType<typeof place>[], destroyed: () => boolean): void {
    const art = new Map(this.movers.map(mover => [mover.id, moverArt(mover)?.addTo(map)]));
    this.moveOnMap = (mover, hop) => {
      const pin = places.find(entry => entry.id === mover.id)?.marker;
      const image = art.get(mover.id);
      const move = () => {
        if (destroyed()) {
          return;
        }
        pin?.setLatLng(toLatLng(mover.x, mover.y));
        const bounds = artBounds(mover);
        if (image && bounds) {
          image.setBounds(bounds);
        }
        this.refreshLabels?.();
      };
      vanishAndMove([pin?.getElement(), image?.getElement()], move, hop && !prefersReducedMotion());
    };
  }

  private bindLabelUpdates(
    map: L.Map,
    painted: ReturnType<typeof paintedLabel>[],
    paintedGroups: ReadonlyMap<MapLabelKind, L.LayerGroup>,
    places: ReturnType<typeof place>[],
    placeGroups: ReadonlyMap<MapPlaceKind, L.LayerGroup>,
    nativeZoom: number,
    destroyed: () => boolean,
    afterUpdate?: () => void
  ): void {
    // painted labels fade in lockstep with both discrete wheel zooms (zoomanim) and continuous flyTo zooms (zoom)
    map.on('zoomanim', (e: L.ZoomAnimEvent) =>
      showPaintedLabels(painted, e.zoom, nativeZoom, this.selectedLocation()?.id)
    );
    map.on('zoom', () => showPaintedLabels(painted, map.getZoom(), nativeZoom, this.selectedLocation()?.id));
    const update = (clearExtents = false) => {
      if (clearExtents) {
        clearPlaceExtents(places);
      }
      const selectedId = this.selectedLocation()?.id;
      const lore = this.gazetteer();
      syncPaintedLabels(painted, paintedGroups, map, nativeZoom);
      showPaintedLabels(painted, map.getZoom(), nativeZoom, selectedId);
      syncPlaces(places, placeGroups, map, selectedId);
      declutterPlaces(places, painted, map, selectedId, id => hasMoreToRead(lore.get(id)));
      afterUpdate?.();
    };
    this.refreshLabels = update;
    map.on('moveend overlayadd overlayremove', () => update());
    update();
    // re-measure once async web fonts finish swapping in; document.fonts only knows about them after their stylesheet
    this.mapFonts.then(() => document.fonts?.ready).then(() => {
      if (!destroyed()) {
        clearLabelBoxes(painted);
        update(true);
      }
    });
  }
}

