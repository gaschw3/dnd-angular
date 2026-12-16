import * as L from 'leaflet';

import { MapMovement, MapPlace, MapPlaceType, MapVoyage, MapWander, mapEntryId } from 'src/app/models/map-location';
import { toLatLng, toLatLngBounds } from './map-geo';

// hand-made map art, kept apart from the generated (and git-ignored) assets/map
export const MAP_ART_ROOT = 'assets/map-art';
// how often ships and caravans are moved along; they cover a pixel or so a minute even on short routes
const VOYAGE_TICK_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
// matches the .map-mover-vanish transition in _map-labels.scss
const VANISH_MS = 600;

// a place that doesn't stay put (MapMovement in map-location.ts) and where it is right now
export interface Mover {
  id: string;
  movement: MapMovement;
  type?: MapPlaceType;
  x: number;
  y: number;
  // a wanderer's current spot
  spot?: number;
}

export const isVoyage = (movement: MapMovement): movement is MapVoyage => 'route' in movement;

// where a ship or caravan is along its route (and back to the start) at a moment, the same for everyone
export function voyagePosition({ route, days }: MapVoyage, now: number): [number, number] {
  const points = [...route, route[0]];
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const period = days * DAY_MS;
  let along = ((((now % period) + period) % period) / period) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (along <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? Math.min(1, along / lengths[i]) : 0;
      const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    }
    along -= lengths[i];
  }
  return route[0];
}

// any spot but the current one
export function nextSpot(count: number, current: number | undefined, random = Math.random): number {
  if (current === undefined || count < 2) {
    return Math.floor(random() * count);
  }
  return (current + 1 + Math.floor(random() * (count - 1))) % count;
}

// a random wait between a wanderer's shortest and longest
export function hopDelay([shortest, longest]: MapWander['seconds'], random = Math.random): number {
  return (shortest + random() * (longest - shortest)) * 1000;
}

// every moving place, at a random spot (wanderers) or where it's got to by now (voyagers)
export function startMovers(places: MapPlace[], now = Date.now(), random = Math.random): Mover[] {
  return places
    .filter(entry => entry.movement && !entry.mapId)
    .map(({ name, type, movement }) => {
      const mover: Mover = { id: mapEntryId(name), type, movement: movement!, x: 0, y: 0 };
      if (isVoyage(mover.movement)) {
        [mover.x, mover.y] = voyagePosition(mover.movement, now);
      } else {
        mover.spot = nextSpot(mover.movement.spots.length, undefined, random);
        [mover.x, mover.y] = mover.movement.spots[mover.spot];
      }
      return mover;
    });
}

// keeps movers moving until stopped: ships and caravans every minute, and each wanderer after a random wait, unless it's
// held (selected) then, in which case it waits again; hop says it jumped rather than drifted
export function runMovers(
  movers: Mover[],
  onMove: (mover: Mover, hop: boolean) => void,
  isHeld: (id: string) => boolean,
  random = Math.random
): () => void {
  const voyagers = movers.filter(mover => isVoyage(mover.movement));
  const interval =
    voyagers.length > 0
      ? setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) {
            return;
          }
          for (const mover of voyagers) {
            [mover.x, mover.y] = voyagePosition(mover.movement as MapVoyage, Date.now());
            onMove(mover, false);
          }
        }, VOYAGE_TICK_MS)
      : undefined;
  // each wanderer's next hop
  const hops = new Map<Mover, ReturnType<typeof setTimeout>>();
  const wait = (mover: Mover, movement: MapWander) => {
    const hop = () => {
      if (!isHeld(mover.id)) {
        mover.spot = nextSpot(movement.spots.length, mover.spot, random);
        [mover.x, mover.y] = movement.spots[mover.spot];
        onMove(mover, true);
      }
      wait(mover, movement);
    };
    hops.set(mover, setTimeout(hop, hopDelay(movement.seconds, random)));
  };
  for (const mover of movers) {
    if (!isVoyage(mover.movement)) {
      wait(mover, mover.movement);
    }
  }
  return () => {
    clearInterval(interval);
    hops.forEach(timer => clearTimeout(timer));
  };
}

// a mover's own art (eg. an island), drawn into the map so it grows and shrinks with it
export function moverArt(mover: Mover): L.ImageOverlay | undefined {
  const bounds = artBounds(mover);
  if (isVoyage(mover.movement) || !mover.movement.art || !bounds) {
    return undefined;
  }
  return L.imageOverlay(`${MAP_ART_ROOT}/${mover.movement.art.file}`, bounds, {
    className: 'map-mover-art',
    interactive: false
  });
}

export function artBounds(mover: Mover): L.LatLngBounds | undefined {
  const size = isVoyage(mover.movement) ? undefined : mover.movement.art?.size;
  if (!size) {
    return undefined;
  }
  const { x, y } = mover;
  return toLatLngBounds([[x - size / 2, y - size / 2], [x + size / 2, y + size / 2]]);
}

// subtle dotted loop drawn while a voyager (ship or caravan) is selected, showing its route and turn points
export function voyageRouteLayer(mover: Mover, pane: string): L.LayerGroup | undefined {
  if (!isVoyage(mover.movement) || mover.movement.route.length < 2) {
    return undefined;
  }
  const color = mover.type === 'caravan' ? '#f3a65a' : '#7ce0d3';
  const points = mover.movement.route.map(([x, y]) => toLatLng(x, y));
  const loop = [...points, points[0]];
  const group = L.layerGroup();

  L.polyline(loop, {
    color: '#12181d',
    weight: 4.5,
    opacity: 0.45,
    interactive: false,
    pane
  }).addTo(group);

  L.polyline(loop, {
    color,
    weight: 2,
    opacity: 0.82,
    dashArray: '5 7',
    className: 'map-voyage-route-line',
    interactive: false,
    pane
  }).addTo(group);

  for (const point of points) {
    L.circleMarker(point, {
      radius: 2.5,
      color: '#12181d',
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.9,
      interactive: false,
      pane
    }).addTo(group);
  }
  return group;
}

// fades a wanderer's pin and art out, moves them, and fades them back in where they land
// (.map-mover-vanish in _map-labels.scss, whose transition this waits out)
export function vanishAndMove(elements: (HTMLElement | undefined)[], move: () => void, animate: boolean): void {
  const shown = elements.filter(element => element?.isConnected) as HTMLElement[];
  if (!animate || shown.length === 0) {
    move();
    return;
  }
  shown.forEach(element => element.classList.add('map-mover-vanish'));
  setTimeout(() => {
    move();
    shown.forEach(element => element.classList.remove('map-mover-vanish'));
  }, VANISH_MS);
}
