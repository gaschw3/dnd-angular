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
