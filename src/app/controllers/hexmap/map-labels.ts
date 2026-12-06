import * as L from 'leaflet';

import { MapCoordEntry, MapLabel, MapLabelKind } from 'src/app/shared/services/dnd-data.service';
import { NATIVE_ZOOM, WORLD_MAX_ZOOM } from './map-config';
import { toLatLng, toLatLngBounds } from './map-geo';

// The map has two kinds of labels
// - painted labels (continents, countries, regions, water, mountains, forests) are SVG, so
//   they grow and shrink with the map, and can follow a curve
// - places (cities, towns) are a pin + name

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

export type PlaceKind = 'city' | 'town' | 'shizomi';

export interface Place {
  kind: PlaceKind;
  marker: L.Marker;
}

// zoom from which each kind of place shows, if there's room
const PLACE_MIN_ZOOM: Record<PlaceKind, number> = { city: 4.5, town: 6, shizomi: 6.5 };

// letter height in world pixels
const drawnSize = ({ kind, size }: MapLabel) => size * LABEL_SCALE[kind];
const screenPx = (label: MapLabel, zoom: number) => drawnSize(label) * 2 ** (zoom - NATIVE_ZOOM);

// the zoom at which a painted label reads comfortably
export function labelZoom(label: MapLabel, maxZoom = WORLD_MAX_ZOOM): number {
  return Math.min(maxZoom, NATIVE_ZOOM + Math.log2(LABEL_SEARCH_PX / drawnSize(label)));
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
  svg.classList.add('map-label', `map-label-${kind}`);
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

export function place([name, x, y]: MapCoordEntry, kind: PlaceKind): Place {
  const content = document.createElement('div');
  const pin = document.createElement('span');
  pin.className = 'map-place-pin';
  const label = document.createElement('span');
  label.className = 'map-place-name';
  label.textContent = name;
  content.append(pin, label);
  //the pin is centred on the point and the name sits to its right
  const icon = L.divIcon({ className: `map-place map-place-${kind}`, html: content, iconSize: null });
  return { kind, marker: L.marker(toLatLng(x, y), { icon, interactive: false, keyboard: false }) };
}

// continent and country names 'override' smaller map stuff underneath
const PLACES_YIELD_TO: MapLabelKind[] = ['continent', 'country'];

// shows each place that 'visible' at current zoom and doesn't overlap one higher in the list
export function declutterPlaces(places: Place[], labels: PaintedLabel[], zoom: number): void {
  const shown = labels
    .filter(({ label, layer }) => PLACES_YIELD_TO.includes(label.kind) && !layer.getElement()?.classList.contains('map-label-hidden'))
    .map(({ layer }) => layer.getElement()?.querySelector('text'))
    .filter((text): text is SVGTextElement => !!text?.isConnected)
    .map(text => text.getBoundingClientRect());
  // measure all candidate places before toggling visibility to avoid thrashing
  const candidates: { element: HTMLElement; box: DOMRect | null }[] = [];
  for (const { kind, marker } of places) {
    const element: HTMLElement | undefined = marker.getElement();
    if (!element?.isConnected) {
      continue;
    }
    candidates.push({ element, box: zoom >= PLACE_MIN_ZOOM[kind] ? outline(element) : null });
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

// the box around a place's pin and name (the name's line height already leaves a little room)
function outline(element: HTMLElement): DOMRect {
  const boxes = [...element.querySelectorAll('span')].map(span => span.getBoundingClientRect());
  const left = Math.min(...boxes.map(box => box.left));
  const top = Math.min(...boxes.map(box => box.top));
  const right = Math.max(...boxes.map(box => box.right));
  const bottom = Math.max(...boxes.map(box => box.bottom));
  return new DOMRect(left, top, right - left, bottom - top);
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
