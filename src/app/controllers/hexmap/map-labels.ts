import * as L from 'leaflet';

import { MapLabel, MapLabelKind, MapPlace, MapPlaceKind, MapPlaceType } from 'src/app/shared/services/dnd-data.service';
import { MapRegion, NATIVE_ZOOM, WORLD_MAX_ZOOM, ZOOM_SNAP } from './map-config';
import { toLatLng, toLatLngBounds } from './map-geo';
import { PLACE_TYPES, iconSvg } from './place-icons';

// The map has two kinds of labels
// - painted labels (continents, countries, regions, water, mountains, forests) are SVG, so
//   they grow and shrink with the map, and can follow a curve
// - places (cities, towns) are a pin + name; the pin's icon says what kind of place it is

export const LABEL_CATEGORY: Record<MapLabelKind, string> = {
  continent: 'Continent',
  country: 'Country',
  region: 'Region',
  water: 'Water',
  mountains: 'Mountains',
  forest: 'Forest'
};

// labels are drawn this much bigger than their size in mapLocations.json
// so I can change sizes all together
const LABEL_SCALE: Record<MapLabelKind, number> = {
  continent: 1,
  country: 1.5,
  region: 1.5,
  water: 1.5,
  mountains: 1.5,
  forest: 1.5
};

// on-screen letter height range (px) in which a painted label shows
const LABEL_MIN_PX = 10;
const LABEL_MAX_PX: Record<MapLabelKind, number> = {
  continent: 90,
  country: 72,
  region: 180,
  water: 180,
  mountains: 180,
  forest: 180
};
// letter height (px) a label is shown at when flown to from the search
const LABEL_SEARCH_PX = 28;

// SVG coordinates are world pixels times this, so small labels still have font sizes that work
const SVG_SCALE = 16;
const SVG_NS = 'http://www.w3.org/2000/svg';

export interface PaintedLabel {
  label: MapLabel;
  layer: L.SVGOverlay;
  // cached text box bounds in case the map loads before fonts
  box?: DOMRect;
}

export type PlaceKind = MapPlaceKind;

export interface Place {
  kind: PlaceKind;
  marker: L.Marker;
  // the pin and name's box relative to the place's point, measured once since it doesn't change with zoom
  extent?: DOMRect;
}

// per-tier display and search zoom settings, and default icon when mapLocations.json doesn't say
export const PLACE_TIERS: Record<
  PlaceKind,
  { minZoom: number; searchZoom: number; regionOffset: number; defaultType: MapPlaceType }
> = {
  city: { minZoom: 4.5, searchZoom: 5.5, regionOffset: 2.5, defaultType: 'city' },
  town: { minZoom: 6, searchZoom: 6.25, regionOffset: 3, defaultType: 'town' },
  shizomi: { minZoom: 6.5, searchZoom: 8, regionOffset: 3, defaultType: 'landmark' }
};

// flying to a place lands this many zoom levels past where its icon first shows, for a closer look
const PLACE_ZOOM_IN = 2;

// letter height in world pixels
const drawnSize = ({ kind, size }: MapLabel) => size * LABEL_SCALE[kind];
const screenPx = (label: MapLabel, zoom: number) => drawnSize(label) * 2 ** (zoom - NATIVE_ZOOM);

export function snapZoom(zoom: number, maxZoom = WORLD_MAX_ZOOM): number {
  return Math.min(maxZoom, Math.round(zoom / ZOOM_SNAP) * ZOOM_SNAP);
}

// the zoom at which a painted label reads comfortably
export function labelZoom(label: MapLabel, maxZoom = WORLD_MAX_ZOOM): number {
  return snapZoom(NATIVE_ZOOM + Math.log2(LABEL_SEARCH_PX / drawnSize(label)), maxZoom);
}

// the zoom a search/link lands at for a place
export function placeZoom(kind: PlaceKind, region: MapRegion | undefined, maxZoom = WORLD_MAX_ZOOM): number {
  const { searchZoom, regionOffset } = PLACE_TIERS[kind];
  const shownZoom =
    region?.minZoom !== undefined ? Math.min(maxZoom, Math.max(searchZoom, region.minZoom + regionOffset)) : searchZoom;
  return snapZoom(shownZoom + PLACE_ZOOM_IN, maxZoom);
}

export function labelCenter({ path }: MapLabel): [number, number] {
  return path[Math.floor(path.length / 2)];
}

export function paintedLabel(label: MapLabel, index: number): PaintedLabel {
  const { name, kind, path } = label;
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

  if (scaled.length === 1) {
    const [x, y] = scaled[0];
    const lines = name.split('\n');
    lines.forEach((line, i) => {
      const tspan = svgElement('tspan', { x, y: y + (i - (lines.length - 1) / 2) * size * SVG_SCALE * 1.1 });
      tspan.textContent = line;
      text.append(tspan);
    });
  } else {
    const id = `map-label-path-${index}`;
    const defs = svgElement('defs');
    defs.append(svgElement('path', { id, d: smoothPath(extendEnds(scaled)) }));
    const textPath = svgElement('textPath', { href: `#${id}`, startOffset: '50%' });
    textPath.textContent = name;
    text.append(textPath);
    svg.append(defs);
  }

  svg.append(text);
  const layer = L.svgOverlay(svg, toLatLngBounds([[left, top], [right, bottom]]), { interactive: false });
  return { label, layer };
}

export function clearLabelBoxes(labels: PaintedLabel[]): void {
  for (const entry of labels) {
    entry.box = undefined;
  }
}

// fades painted labels in or out for the zoom the map is at or heading to
export function showPaintedLabels(labels: PaintedLabel[], zoom: number): void {
  const fits = (label: MapLabel) => {
    const px = screenPx(label, zoom);
    return px >= LABEL_MIN_PX && px <= LABEL_MAX_PX[label.kind];
  };
  // text boxes are in world pixels (scaled), so whether two labels overlap doesn't depend on the zoom
  const continents = labels
    .filter(({ label }) => label.kind === 'continent' && fits(label))
    .map(textBox)
    .filter(box => box !== undefined);
  for (const entry of labels) {
    const { label, layer } = entry;
    let visible = fits(label);
    if (visible && label.kind === 'country') {
      const box = textBox(entry);
      visible = !box || !continents.some(continent => overlaps(box, continent));
    }
    layer.getElement()?.classList.toggle('map-label-hidden', !visible);
  }
}

function textBox(entry: PaintedLabel): DOMRect | undefined {
  const text: SVGTextElement | null | undefined = entry.layer.getElement()?.querySelector('text');
  if (!text?.isConnected) {
    return undefined;
  }
  if (!entry.box) {
    const { x, y, width, height } = text.getBBox();
    entry.box = new DOMRect(x, y, width, height);
  }
  return entry.box;
}

export function placeType(entry: Pick<MapPlace, 'kind' | 'type'>): MapPlaceType {
  return entry.type ?? PLACE_TIERS[entry.kind].defaultType;
}

export function place(entry: MapPlace): Place {
  const { name, x, y, kind } = entry;
  const type = placeType(entry);
  const content = document.createElement('div');
  const pin = document.createElement('span');
  pin.className = `map-place-pin map-place-type-${type}`;
  pin.append(iconSvg(PLACE_TYPES[type].icon));
  const label = document.createElement('span');
  label.className = 'map-place-name';
  label.textContent = name;
  content.append(pin, label);
  //the pin is centred on the point and the name sits to its right
  // starts hidden so the first declutterPlaces only ever fades places in
  const icon = L.divIcon({ className: `map-place map-place-${kind} map-place-hidden`, html: content, iconSize: null });
  return { kind, marker: L.marker(toLatLng(x, y), { icon, interactive: false, keyboard: false }) };
}

// continent and country names 'override' smaller map stuff underneath
const PLACES_YIELD_TO: MapLabelKind[] = ['continent', 'country'];

// shows each place that's 'visible' at the map's zoom and doesn't overlap one higher in the list.
// Boxes are worked out from map coordinates rather than read off the page, since at zoomend the page
// can still report where things were before the zoom.
export function declutterPlaces(places: Place[], labels: PaintedLabel[], map: L.Map): void {
  const zoom = map.getZoom();
  const shown = labels
    .filter(({ label, layer }) => PLACES_YIELD_TO.includes(label.kind) && !layer.getElement()?.classList.contains('map-label-hidden'))
    .map(entry => labelScreenBox(entry, map))
    .filter(box => box !== undefined);
  // measure every place that needs it before toggling any, so the page isn't laid out again for each one
  const candidates: { element: HTMLElement; box: DOMRect | null }[] = [];
  for (const place of places) {
    const element: HTMLElement | undefined = place.marker.getElement();
    if (!element?.isConnected) {
      continue;
    }
    let box: DOMRect | null = null;
    if (zoom >= PLACE_TIERS[place.kind].minZoom) {
      place.extent ??= extent(element);
      const { x, y } = map.latLngToContainerPoint(place.marker.getLatLng());
      box = new DOMRect(x + place.extent.x, y + place.extent.y, place.extent.width, place.extent.height);
    }
    candidates.push({ element, box });
  }
  for (const { element, box } of candidates) {
    let visible = false;
    if (box && !shown.some(other => overlaps(box, other))) {
      visible = true;
      shown.push(box);
    }
    element.classList.toggle('map-place-hidden', !visible);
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
