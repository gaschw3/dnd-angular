import * as L from 'leaflet';

import { MapBounds, NATIVE_ZOOM, WORLD_HEIGHT, WORLD_WIDTH } from './map-config';

// map coordinates are world-image pixels eg. LatLng(y, x)
export const WORLD_CRS: L.CRS = L.Util.extend({}, L.CRS.Simple, {
  transformation: new L.Transformation(2 ** -NATIVE_ZOOM, 0, 2 ** -NATIVE_ZOOM, 0)
});

export function toLatLng(x: number, y: number): L.LatLng {
  return L.latLng(y, x);
}

export function toLatLngBounds([[left, top], [right, bottom]]: MapBounds): L.LatLngBounds {
  return L.latLngBounds(toLatLng(left, top), toLatLng(right, bottom));
}

export const WORLD_BOUNDS = toLatLngBounds([[0, 0], [WORLD_WIDTH, WORLD_HEIGHT]]);
