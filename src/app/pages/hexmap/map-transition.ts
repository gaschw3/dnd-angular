import * as L from 'leaflet';

import { clampMapView } from './map-geo';

// Moving between the world map and a town/city/dungeon map. Each map lives in its own pane, stacked in the
// same spot: the new one is built underneath while the old one stays on top, then the old one fades away.
// Going in, the world flies down onto the place and the local map grows into view under it; coming out,
// the local map shrinks away and the world flies back out from the place.

// matches $pane-fade in hexmap.component.scss
const FADE_MS = 450;
const FLY_S = 0.9;
// how far into the old map's flight the new one starts showing through
const REVEAL_AT_MS = FLY_S * 1000 * 0.55;
// a new map gets this long to load the tiles in view before it shows anyway
const READY_MAX_MS = 700;
// short pause for a new map with nowhere to fly from, so its first tiles can paint
const REVEAL_MIN_MS = 120;

export interface MapView {
  center: L.LatLng;
  zoom: number;
}

export interface LeavingMap {
  map: L.Map;
  pane: HTMLElement;
  // tears the map down once it's out of sight
  destroy: () => void;
  // where it flies while fading out
  flyTo?: MapView;
  // local maps shrink away as they go
  shrink?: boolean;
}

export interface EnteringMap {
  map: L.Map;
  pane: HTMLElement;
  // its base imagery, shown once loaded (or READY_MAX_MS passes)
  base: L.Layer;
  // where it flies as it's revealed, from wherever it was set up at
  flyTo?: MapView;
  // local maps grow into view
  grow?: boolean;
}

// panes: .map-pane always; .map-pane-hidden when not showing; .map-pane-leaving keeps the old map on top
// while it fades; .map-pane-shrunk scales a local map down. Panes on their way out are inert, since
// Leaflet's markers and controls take clicks even inside an element with pointer-events: none
export function showPane(pane: HTMLElement): void {
  pane.classList.remove('map-pane-hidden', 'map-pane-leaving', 'map-pane-shrunk');
  pane.inert = false;
}

export function hidePane(pane: HTMLElement): void {
  pane.classList.remove('map-pane-leaving', 'map-pane-shrunk');
  pane.classList.add('map-pane-hidden');
  pane.inert = true;
}

// runs the transition, calling onDone when it ends; the returned function skips straight to the end
// (for when the route changes again mid-way), which also calls onDone, with cancelled true
export function transitionMaps(
  leaving: LeavingMap,
  entering: EnteringMap,
  onDone: (cancelled: boolean) => void
): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
  let finished = false;

  // the new map sits underneath, already opaque (and shrunk, if it'll grow), while the old one still covers it
  leaving.pane.classList.add('map-pane-leaving');
  leaving.pane.inert = true;
  entering.pane.inert = false;
  entering.pane.classList.add('map-pane-instant');
  entering.pane.classList.remove('map-pane-hidden');
  entering.pane.classList.toggle('map-pane-shrunk', !!entering.grow);
  // reading layout applies those without transitions before they're turned back on
  void entering.pane.offsetWidth;
  entering.pane.classList.remove('map-pane-instant');

  if (leaving.flyTo) {
    leaving.map.setMaxZoom(Math.max(leaving.map.getMaxZoom(), leaving.flyTo.zoom));
    const { center, zoom } = clampMapView(leaving.map, leaving.flyTo.center, leaving.flyTo.zoom);
    leaving.map.flyTo(center, zoom, { duration: FLY_S });
  }

  const finish = (cancelled: boolean) => {
    if (finished) {
      return;
    }
    finished = true;
    timers.forEach(clearTimeout);
    entering.base.off('load', onReady);
    leaving.map.stop();
    leaving.destroy();
    hidePane(leaving.pane);
    showPane(entering.pane);
    if (cancelled && entering.flyTo) {
      entering.map.stop();
      entering.map.setView(entering.flyTo.center, entering.flyTo.zoom, { animate: false });
    }
    onDone(cancelled);
  };

  const reveal = () => {
    leaving.pane.classList.add('map-pane-hidden');
    leaving.pane.classList.toggle('map-pane-shrunk', !!leaving.shrink);
    entering.pane.classList.remove('map-pane-shrunk');
    if (entering.flyTo) {
      const { center, zoom } = clampMapView(entering.map, entering.flyTo.center, entering.flyTo.zoom);
      entering.map.flyTo(center, zoom, { duration: FLY_S });
    }
    later(Math.max(FADE_MS, entering.flyTo ? FLY_S * 1000 : 0), () => finish(false));
  };

  // reveal once the old map is far enough along its flight and the new one has its tiles (or took too long)
  let waitingOn = 2;
  const step = () => {
    if (--waitingOn === 0) {
      reveal();
    }
  };
  let ready = false;
  const onReady = () => {
    if (!ready) {
      ready = true;
      entering.base.off('load', onReady);
      step();
    }
  };
  entering.base.on('load', onReady);
  later(READY_MAX_MS, onReady);
  later(leaving.flyTo ? REVEAL_AT_MS : REVEAL_MIN_MS, step);

  return () => finish(true);
}
