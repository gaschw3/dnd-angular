// Map coordinates are pixels on the world image (x right, y down), so every position in
// mapLocations.json and scripts/map-sources.json can be read straight off the source art.
import mapWorld from './map-world.json';

// shared with scripts/build-map-tiles.mjs via map-world.json
export const WORLD_WIDTH = mapWorld.worldWidth;
export const WORLD_HEIGHT = mapWorld.worldHeight;

// zoom at which one world pixel is one screen pixel; deeper zooms upscale the tiles
export const NATIVE_ZOOM = mapWorld.nativeZoom;
// deepest zoom over most of the map
export const WORLD_MAX_ZOOM = mapWorld.worldMaxZoom;
// deepest zoom anywhere, reachable only while a region drawn in that much detail is in view;
// regional maps with more detail than this are downscaled to fit
export const MAX_ZOOM = mapWorld.maxZoom;
// zoom increment Leaflet snaps to; search targets snap to this too
export const ZOOM_SNAP = 0.25;
