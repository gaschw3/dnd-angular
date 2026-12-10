import * as L from 'leaflet';

import { MapBounds } from 'src/app/models/map-location';
import { NATIVE_ZOOM, WORLD_HEIGHT, WORLD_WIDTH } from './map-config';

// map coordinates are image pixels eg. LatLng(y, x), with nativeZoom setting 1 image px = 1 screen px
export function createPixelCrs(nativeZoom: number): L.CRS {
  return L.Util.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(2 ** -nativeZoom, 0, 2 ** -nativeZoom, 0)
  });
}

export const WORLD_CRS: L.CRS = createPixelCrs(NATIVE_ZOOM);

export function toLatLng(x: number, y: number): L.LatLng {
  return L.latLng(y, x);
}

export function toLatLngBounds([[left, top], [right, bottom]]: MapBounds): L.LatLngBounds {
  return L.latLngBounds(toLatLng(left, top), toLatLng(right, bottom));
}

export const WORLD_BOUNDS = toLatLngBounds([[0, 0], [WORLD_WIDTH, WORLD_HEIGHT]]);

// matches Leaflet's _limitZoom so flyTo targets never land outside [minZoom, maxZoom]
export function clampMapZoom(map: L.Map, zoom: number): number {
  const snap = map.options.zoomSnap ?? 0;
  const snapped = snap ? Math.round(zoom / snap) * snap : zoom;
  return Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), snapped));
}

// clamps zoom and center to the map's min/max zoom and maxBounds; Leaflet's flyTo skips both,
// which otherwise flies past the map edge and snaps back inside maxBounds on moveend
export function clampMapView(map: L.Map, center: L.LatLng, zoom: number): { center: L.LatLng; zoom: number } {
  const clampedZoom = clampMapZoom(map, zoom);
  const rawBounds = map.options.maxBounds;
  if (!rawBounds) {
    return { center, zoom: clampedZoom };
  }
  const maxBounds = rawBounds instanceof L.LatLngBounds ? rawBounds : L.latLngBounds(rawBounds);
  const centerPx = map.project(center, clampedZoom);
  const half = map.getSize().divideBy(2);
  const p1 = map.project(maxBounds.getNorthEast(), clampedZoom);
  const p2 = map.project(maxBounds.getSouthWest(), clampedZoom);
  const boundsMinX = Math.min(p1.x, p2.x);
  const boundsMaxX = Math.max(p1.x, p2.x);
  const boundsMinY = Math.min(p1.y, p2.y);
  const boundsMaxY = Math.max(p1.y, p2.y);

  const rebound = (left: number, right: number) =>
    left + right > 0 ? Math.round(left - right) / 2 : Math.max(0, Math.ceil(left)) - Math.max(0, Math.floor(right));

  const dx = rebound(boundsMinX - (centerPx.x - half.x), centerPx.x + half.x - boundsMaxX);
  const dy = rebound(boundsMinY - (centerPx.y - half.y), centerPx.y + half.y - boundsMaxY);
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
    return { center, zoom: clampedZoom };
  }
  return { center: map.unproject(centerPx.add([dx, dy]), clampedZoom), zoom: clampedZoom };
}
