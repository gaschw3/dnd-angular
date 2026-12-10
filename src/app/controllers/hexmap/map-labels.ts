import * as L from 'leaflet';

import {
  DEFAULT_PLACE_TYPE,
  MapLabel,
  MapLabelKind,
  MapPlace,
  MapPlaceEffect,
  MapPlaceKind,
  MapPlaceType,
  MapRegion,
  mapEntryId,
  mapKindLabel
} from 'src/app/models/map-location';
import { NATIVE_ZOOM, WORLD_MAX_ZOOM, ZOOM_SNAP } from './map-config';
import { toLatLng, toLatLngBounds } from './map-geo';
import { PLACE_ICONS, iconSvg } from './place-icons';

// The map has two kinds of labels
// - painted labels (continents, countries, regions, water, mountains, forests) are SVG, so
//   they grow and shrink with the map, and can follow a curve
// - places (cities, towns) are a pin + name; the pin's icon says what kind of place it is

// labels are drawn this much bigger than their size in mapLocations.json
// so I can change sizes all together
const LABEL_SCALE: Record<MapLabelKind, number> = {
  continent: 1,
  country: 1.8,
  region: 1.5,
  water: 1.5,
  mountains: 1.5,
  forest: 1.5
};

// on-screen letter height range (px) in which a painted label shows
const LABEL_MIN_PX = 10;
const LABEL_MAX_PX: Record<MapLabelKind, number> = {
  continent: 150,
  country: 75,
  region: 180,
  water: 180,
  mountains: 180,
  forest: 180
};
// local map district ('region') labels are drawn larger as semi-transparent headers and dissolve around 1:1 street zoom
const LOCAL_REGION_SCALE = 2.25;
const LOCAL_REGION_MAX_PX = 125;
// zoom-level bands over which painted labels ramp in from LABEL_MIN_PX and dissolve before labelMaxPx
const LABEL_FADE_IN_ZOOMS = 0.5;
const LABEL_FADE_OUT_ZOOMS = 1.1;
const labelMaxPx = ({ kind, mapId }: Pick<MapLabel, 'kind' | 'mapId'>) =>
  mapId && kind === 'region' ? LOCAL_REGION_MAX_PX : LABEL_MAX_PX[kind];

// 0..1 zoom-driven opacity multiplier so labels dissolve smoothly across wheel ticks instead of snapping at a cliff
export function labelZoomOpacity(label: MapLabel, zoom: number, nativeZoom = NATIVE_ZOOM): number {
  const px = screenPx(label, zoom, nativeZoom);
  const maxPx = labelMaxPx(label);
  if (px <= LABEL_MIN_PX || px >= maxPx) {
    return 0;
  }
  const fadeIn = Math.min(1, Math.log2(px / LABEL_MIN_PX) / LABEL_FADE_IN_ZOOMS);
  const fadeOut = Math.min(1, Math.log2(maxPx / px) / LABEL_FADE_OUT_ZOOMS);
  return Math.min(fadeIn, fadeOut);
}
// letter height (px) a label is shown at when flown to from the search
const LABEL_SEARCH_PX = 28;
// viewport padding (fraction of screen size on each side) for mounting labels/pins before they scroll in
const MOUNT_VIEW_PAD = 0.75;
// zoom buffer outside visible range so fade-in/fade-out transitions finish before unmounting
const LABEL_MOUNT_MARGIN = 2.5;
const PLACE_MOUNT_ZOOM_BUFFER = 1;

// SVG coordinates are world pixels times this, so small labels still have font sizes that work
const SVG_SCALE = 16;
const SVG_NS = 'http://www.w3.org/2000/svg';
// unique across dual-pane map transitions so entering/leaving SVG textPaths never collide
let nextPathId = 0;

export interface PaintedLabel {
  id: string;
  label: MapLabel;
  layer: L.SVGOverlay;
  // padded world bounds covering overflow text, used for viewport culling
  cullBounds: L.LatLngBounds;
  // cached text box bounds in case the map loads before fonts
  box?: DOMRect;
}

export interface PaintedLabelOptions {
  onSelect?: (id: string) => void;
  pane?: string;
}

export interface Place {
  id: string;
  kind: MapPlaceKind;
  // zoom from which its pin shows
  minZoom: number;
  marker: L.Marker;
  effect?: MapPlaceEffect;
  // the pin and name's box relative to the place's point, measured once since it doesn't change with zoom
  extent?: DOMRect;
}

// per-tier display and search zoom settings, and default icon when mapLocations.json doesn't say
export const PLACE_TIERS: Record<
  MapPlaceKind,
  { minZoom: number; searchZoom: number; regionOffset: number; defaultType: MapPlaceType }
> = {
  city: { minZoom: 5, searchZoom: 5.5, regionOffset: 2.25, defaultType: DEFAULT_PLACE_TYPE.city },
  town: { minZoom: 5.5, searchZoom: 6.25, regionOffset: 2.25, defaultType: DEFAULT_PLACE_TYPE.town },
  poi: { minZoom: 0, searchZoom: 3, regionOffset: 0, defaultType: DEFAULT_PLACE_TYPE.poi }
};

// flying to a place lands this many zoom levels past where its icon first shows, leaving surrounding context in view
const PLACE_ZOOM_IN = 1;

// letter height in image pixels
const drawnSize = ({ kind, size, mapId }: MapLabel) =>
  size * (mapId && kind === 'region' ? LOCAL_REGION_SCALE : LABEL_SCALE[kind]);
const screenPx = (label: MapLabel, zoom: number, nativeZoom = NATIVE_ZOOM) =>
  drawnSize(label) * 2 ** (zoom - nativeZoom);

export function snapZoom(zoom: number, maxZoom = WORLD_MAX_ZOOM): number {
  return Math.min(maxZoom, Math.round(zoom / ZOOM_SNAP) * ZOOM_SNAP);
}

// the zoom at which a painted label reads comfortably
export function labelZoom(label: MapLabel, maxZoom = WORLD_MAX_ZOOM, nativeZoom = NATIVE_ZOOM): number {
  return snapZoom(nativeZoom + Math.log2(LABEL_SEARCH_PX / drawnSize(label)), maxZoom);
}

// the zoom a search/link lands at for a place
export function placeZoom(kind: MapPlaceKind, region: MapRegion | undefined, maxZoom = WORLD_MAX_ZOOM): number {
  const { searchZoom, regionOffset } = PLACE_TIERS[kind];
  const shownZoom =
    region?.minZoom !== undefined ? Math.min(maxZoom, Math.max(searchZoom, region.minZoom + regionOffset)) : searchZoom;
  return snapZoom(shownZoom + PLACE_ZOOM_IN, maxZoom);
}

export function labelCenter({ path }: MapLabel): [number, number] {
  return path[Math.floor(path.length / 2)];
}

export function paintedLabel(label: MapLabel, options: PaintedLabelOptions = {}): PaintedLabel {
  const { name, kind, path, region } = label;
  const id = mapEntryId(name);
  const displayName = name.replace(/\n/g, ' ');
  const size = drawnSize(label);
  const scaled = path.map(([x, y]) => [x * SVG_SCALE, y * SVG_SCALE] as [number, number]);
  const xs = path.map(([x]) => x);
  const ys = path.map(([, y]) => y);
  const left = Math.min(...xs) - size;
  const top = Math.min(...ys) - size;
  const right = Math.max(...xs) + size;
  const bottom = Math.max(...ys) + size;

  // the element covers the path's surroundings; text running past it still shows (overflow: visible)
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', [left, top, right - left, bottom - top].map(v => v * SVG_SCALE).join(' '));
  // starts hidden so the first showPaintedLabels only ever fades labels in
  svg.classList.add('map-label', `map-label-${kind}`, 'map-label-hidden');
  svg.style.fontSize = `${size * SVG_SCALE}px`;
  const text = svgElement('text');
  const typeLabel = mapKindLabel(kind);
  const subtitle = region && region !== displayName ? `${typeLabel} · ${region}` : typeLabel;
  const title = svgElement('title');
  title.textContent = `${displayName} (${subtitle})`;
  text.append(title);

  if (scaled.length === 1) {
    const [x, y] = scaled[0];
    const lines = name.split('\n');
    lines.forEach((line, i) => {
      const tspan = svgElement('tspan', { x, y: y + (i - (lines.length - 1) / 2) * size * SVG_SCALE * 1.1 });
      tspan.textContent = line;
      text.append(tspan);
    });
  } else {
    const pathId = `map-label-path-${++nextPathId}`;
    const defs = svgElement('defs');
    defs.append(svgElement('path', { id: pathId, d: smoothPath(extendEnds(scaled)) }));
    const textPath = svgElement('textPath', { href: `#${pathId}`, startOffset: '50%' });
    textPath.textContent = name;
    text.append(textPath);
    svg.append(defs);
  }

  svg.append(text);
  const { onSelect, pane } = options;
  const layer = L.svgOverlay(svg, toLatLngBounds([[left, top], [right, bottom]]), {
    interactive: Boolean(onSelect),
    bubblingMouseEvents: false,
    ...(pane ? { pane } : {})
  });
  if (onSelect) {
    layer.on('click', (event: L.LeafletMouseEvent) => {
      L.DomEvent.stopPropagation(event);
      onSelect(id);
    });
  }
  // single-point labels overflow horizontally beyond ±size, so widen cullBounds to cover the full text width
  const lines = name.split('\n');
  const halfWidth = Math.max(size, Math.max(...lines.map(line => line.length)) * size * 0.45);
  const halfHeight = Math.max(size, lines.length * size * 0.7);
  const cullBounds = toLatLngBounds([
    [Math.min(...xs) - halfWidth, Math.min(...ys) - halfHeight],
    [Math.max(...xs) + halfWidth, Math.max(...ys) + halfHeight]
  ]);
  return { id, label, layer, cullBounds };
}

export function clearLabelBoxes(labels: PaintedLabel[]): void {
  for (const entry of labels) {
    entry.box = undefined;
  }
}

// mounts only painted labels near the viewport and close to their visible zoom range
export function syncPaintedLabels(
  labels: PaintedLabel[],
  groups: ReadonlyMap<MapLabelKind, L.LayerGroup>,
  map: L.Map,
  nativeZoom = NATIVE_ZOOM
): void {
  const zoom = map.getZoom();
  const view = map.getBounds().pad(MOUNT_VIEW_PAD);
  for (const entry of labels) {
    const group = groups.get(entry.label.kind);
    if (!group) {
      continue;
    }
    const px = screenPx(entry.label, zoom, nativeZoom);
    const inZoom = px >= LABEL_MIN_PX / LABEL_MOUNT_MARGIN && px <= labelMaxPx(entry.label) * LABEL_MOUNT_MARGIN;
    const shouldMount = map.hasLayer(group) && inZoom && view.intersects(entry.cullBounds);
    const mounted = group.hasLayer(entry.layer);
    if (shouldMount && !mounted) {
      group.addLayer(entry.layer);
    } else if (!shouldMount && mounted) {
      group.removeLayer(entry.layer);
      entry.layer.getElement()?.classList.add('map-label-hidden');
    }
  }
}

// fades painted labels smoothly across their zoom range for the zoom the map is at or heading to
export function showPaintedLabels(
  labels: PaintedLabel[],
  zoom: number,
  nativeZoom = NATIVE_ZOOM,
  selectedId?: string
): void {
  const opacityFor = (label: MapLabel) => labelZoomOpacity(label, zoom, nativeZoom);
  // text boxes are in world pixels (scaled), so whether two labels overlap doesn't depend on the zoom
  const continents = labels
    .filter(({ label }) => label.kind === 'continent' && opacityFor(label) > 0)
    .map(textBox)
    .filter(box => box !== undefined);
  for (const entry of labels) {
    const element = entry.layer.getElement();
    if (!element?.isConnected) {
      continue;
    }
    const { label } = entry;
    let opacity = opacityFor(label);
    if (opacity > 0 && label.kind === 'country') {
      const box = textBox(entry);
      if (box && continents.some(continent => overlaps(box, continent))) {
        opacity = 0;
      }
    }
    const visible = opacity > 0;
    if (visible) {
      element.style.setProperty('--label-zoom-opacity', opacity.toFixed(3));
    }
    element.classList.toggle('map-label-hidden', !visible);
    element.classList.toggle('map-label-selected', entry.id === selectedId);
  }
}

function textBox(entry: PaintedLabel): DOMRect | undefined {
  if (entry.box) {
    return entry.box;
  }
  const text: SVGTextElement | null | undefined = entry.layer.getElement()?.querySelector('text');
  if (!text?.isConnected) {
    return undefined;
  }
  const { x, y, width, height } = text.getBBox();
  entry.box = new DOMRect(x, y, width, height);
  return entry.box;
}

const HIDDEN_PIN_ZOOM = 7.5;

const ownPinZoom = ({ movement }: Pick<MapPlace, 'movement'>) =>
  movement && 'pinZoom' in movement ? movement.pinZoom : undefined;

// zoom from which a place's pin shows: its tier's, unless it's one that has to be looked for
export function placeMinZoom(entry: Pick<MapPlace, 'kind' | 'hidden' | 'movement'>): number {
  return ownPinZoom(entry) ?? (entry.hidden ? HIDDEN_PIN_ZOOM : PLACE_TIERS[entry.kind].minZoom);
}

// a place that has to be looked for, so it's left out of the search and other places' cards
export function isHiddenPlace(entry: Pick<MapPlace, 'hidden' | 'movement'>): boolean {
  return Boolean(entry.hidden) || ownPinZoom(entry) !== undefined;
}

export function placeType(entry: Pick<MapPlace, 'kind' | 'type'>): MapPlaceType {
  return entry.type ?? PLACE_TIERS[entry.kind].defaultType;
}

export interface PlaceOptions {
  hasLocalMap?: boolean;
  onSelect?: (id: string) => void;
  onOpenLocal?: (id: string) => void;
}

export function place(entry: MapPlace, options: PlaceOptions = {}): Place {
  const { name, x, y, kind, region } = entry;
  const id = mapEntryId(name);
  const type = placeType(entry);
  const content = document.createElement('div');
  const pin = document.createElement('span');
  pin.className = 'map-place-pin';
  pin.append(iconSvg(PLACE_ICONS[type]));
  const label = document.createElement('span');
  label.className = 'map-place-name';
  label.textContent = name;
  content.append(pin, label);
  // the pin is centred on the point and the name sits to its right
  // starts hidden so the first declutterPlaces only ever fades places in
  const extraClass = (options.hasLocalMap ? ' map-place-has-local' : '') + (entry.movement ? ' map-place-moving' : '');
  const icon = L.divIcon({
    className: `map-place map-place-${kind} map-place-type-${type}${extraClass} map-place-hidden`,
    html: content,
    // the pin and name are positioned around the point itself
    iconSize: [0, 0]
  });
  const displayName = name.replace(/\n/g, ' ');
  const typeLabel = mapKindLabel(type);
  const subtitle = region !== displayName ? `${typeLabel} · ${region}` : typeLabel;
  const mapHint = options.hasLocalMap ? ' - double-click to open map' : '';
  const marker = L.marker(toLatLng(x, y), {
    icon,
    interactive: true,
    keyboard: true,
    title: `${displayName} (${subtitle})${mapHint}`,
    alt: displayName
  });
  // markers don't pass their clicks on to the map, so these never also deselect or zoom it
  const { onSelect, onOpenLocal } = options;
  if (onSelect) {
    marker.on('click', () => onSelect(id));
  }
  if (options.hasLocalMap && onOpenLocal) {
    marker.on('dblclick', () => onOpenLocal(id));
  }
  return { id, kind, minZoom: placeMinZoom(entry), marker, effect: entry.effect };
}

// mounts only places near the viewport and close to their visible zoom range (plus the selected place)
export function syncPlaces(
  places: Place[],
  groups: ReadonlyMap<MapPlaceKind, L.LayerGroup>,
  map: L.Map,
  selectedId?: string
): void {
  const zoom = map.getZoom();
  const view = map.getBounds().pad(MOUNT_VIEW_PAD);
  for (const entry of places) {
    const group = groups.get(entry.kind);
    if (!group) {
      continue;
    }
    const selected = entry.id === selectedId;
    const inRange =
      selected ||
      (zoom >= entry.minZoom - PLACE_MOUNT_ZOOM_BUFFER && view.contains(entry.marker.getLatLng()));
    const shouldMount = map.hasLayer(group) && inRange;
    const mounted = group.hasLayer(entry.marker);
    if (shouldMount && !mounted) {
      group.addLayer(entry.marker);
    } else if (!shouldMount && mounted) {
      group.removeLayer(entry.marker);
    }
  }
}

// continent names 'override' smaller map stuff underneath
const PLACES_YIELD_TO: MapLabelKind[] = ['continent'];

// shows each place that's 'visible' at the map's zoom and doesn't overlap one higher in the list.
// Boxes are worked out from map coordinates rather than read off the page, since at zoomend the page
// can still report where things were before the zoom.
export function declutterPlaces(
  places: Place[],
  labels: PaintedLabel[],
  map: L.Map,
  selectedId?: string,
  hasLore?: (id: string) => boolean
): void {
  const zoom = map.getZoom();
  const shown = labels
    .filter(({ label, layer }) => {
      const element = layer.getElement();
      return PLACES_YIELD_TO.includes(label.kind) && element?.isConnected && !element.classList.contains('map-label-hidden');
    })
    .map(entry => labelScreenBox(entry, map))
    .filter(box => box !== undefined);
  // keep the selected place at the front so it always wins overlap checks while its card is open
  const ordered = selectedId
    ? [...places.filter(p => p.id === selectedId), ...places.filter(p => p.id !== selectedId)]
    : places;
  // apply lore badge class before measuring so extent includes it when gazetteer is already loaded
  if (hasLore) {
    for (const entry of ordered) {
      entry.marker.getElement()?.classList.toggle('map-place-has-lore', hasLore(entry.id));
    }
  }
  // measure every place that needs it before toggling any, so the page isn't laid out again for each one
  const candidates: { place: Place; element: HTMLElement; box: DOMRect | null; selected: boolean }[] = [];
  for (const entry of ordered) {
    const element: HTMLElement | undefined = entry.marker.getElement();
    if (!element?.isConnected) {
      continue;
    }
    const selected = entry.id === selectedId;
    let box: DOMRect | null = null;
    if (selected || zoom >= entry.minZoom) {
      entry.extent ??= extent(element);
      const { x, y } = map.latLngToContainerPoint(entry.marker.getLatLng());
      box = new DOMRect(x + entry.extent.x, y + entry.extent.y, entry.extent.width, entry.extent.height);
    }
    candidates.push({ place: entry, element, box, selected });
  }
  for (const { element, box, selected } of candidates) {
    let visible = false;
    if (selected && box) {
      visible = true;
      shown.push(box);
    } else if (box && !shown.some(other => overlaps(box, other))) {
      visible = true;
      shown.push(box);
    }
    element.classList.toggle('map-place-hidden', !visible);
    element.classList.toggle('map-place-selected', selected);
    element.tabIndex = visible ? 0 : -1;
    element.setAttribute('aria-hidden', String(!visible));
  }
}

// forget measured place sizes, eg. once web fonts have swapped in
export function clearPlaceExtents(places: Place[]): void {
  for (const place of places) {
    place.extent = undefined;
  }
}

// a painted label's text box in map container pixels
function labelScreenBox(entry: PaintedLabel, map: L.Map): DOMRect | undefined {
  const box = textBox(entry);
  if (!box) {
    return undefined;
  }
  const point = (x: number, y: number) => map.latLngToContainerPoint(toLatLng(x / SVG_SCALE, y / SVG_SCALE));
  const topLeft = point(box.left, box.top);
  const bottomRight = point(box.right, box.bottom);
  return new DOMRect(topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y);
}

// the box around a place's pin and name relative to its point, which is the marker element's own corner
// (the name's line height already leaves a little room)
function extent(element: HTMLElement): DOMRect {
  const origin = element.getBoundingClientRect();
  const boxes = [...element.querySelectorAll('span')].map(span => span.getBoundingClientRect());
  const left = Math.min(...boxes.map(box => box.left));
  const top = Math.min(...boxes.map(box => box.top));
  const right = Math.max(...boxes.map(box => box.right));
  const bottom = Math.max(...boxes.map(box => box.bottom));
  return new DOMRect(left - origin.left, top - origin.top, right - left, bottom - top);
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function svgElement(tag: string, attributes: Record<string, string | number> = {}): SVGElement {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

// lengthens the path past both ends by its own length, so text longer than the path isn't cut off;
function extendEnds(points: [number, number][]): [number, number][] {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  const beyond = ([x, y]: [number, number], [fromX, fromY]: [number, number]): [number, number] => {
    const distance = Math.hypot(x - fromX, y - fromY) || 1;
    return [x + ((x - fromX) / distance) * length, y + ((y - fromY) / distance) * length];
  };
  return [beyond(points[0], points[1]), ...points, beyond(points[points.length - 1], points[points.length - 2])];
}

// a smooth curve through the points (Catmull-Rom spline as cubic Béziers)
function smoothPath(points: [number, number][]): string {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  let d = `M${at(0)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1} ${c2} ${p2}`;
  }
  return d;
}
