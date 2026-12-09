import { IconDefinition } from '@fortawesome/free-solid-svg-icons';

import { MapLocationsData, MapPlaceEffect, mapEntryId, mapKindLabel } from 'src/app/models/map-location';
import { MapLocal, MapRegion, WORLD_MAX_ZOOM } from './map-config';
import { isHiddenPlace, labelCenter, labelZoom, placeMinZoom, placeType, placeZoom, snapZoom } from './map-labels';
import { LABEL_ICONS, PLACE_ICONS } from './place-icons';

// every label and place, flattened for the search box, the place card and /map/:place links
export interface SearchableLocation {
  id: string;
  name: string;
  category: string;
  region: string;
  mapId?: string;
  isPlace: boolean;
  // offered in the search box and in other places' cards
  searchable: boolean;
  icon: IconDefinition;
  toneClass: string;
  x: number;
  y: number;
  // where a search or link lands
  zoom: number;
  // optional ambient effect at this place (map-effects.ts)
  effect?: MapPlaceEffect;
}

const SEARCH_LIMIT = 12;

// smallest placed region covering (x, y), so sub-regions take precedence over the region they sit in
export function containingRegion(x: number, y: number, regions: MapRegion[]): MapRegion | undefined {
  let best: MapRegion | undefined;
  let bestArea = Infinity;
  for (const region of regions) {
    if (!region.bounds) {
      continue;
    }
    const [[left, top], [right, bottom]] = region.bounds;
    if (x >= left && x <= right && y >= top && y <= bottom) {
      const area = (right - left) * (bottom - top);
      if (area < bestArea) {
        best = region;
        bestArea = area;
      }
    }
  }
  return best;
}

// deepest zoom a world point can be shown at: past WORLD_MAX_ZOOM only inside a more detailed region
export function worldMaxZoom(x: number, y: number, regions: MapRegion[]): { region?: MapRegion; maxZoom: number } {
  const region = containingRegion(x, y, regions);
  return { region, maxZoom: Math.max(WORLD_MAX_ZOOM, region?.nativeZoom ?? WORLD_MAX_ZOOM) };
}

export function buildSearchIndex(
  data: MapLocationsData,
  regions: MapRegion[],
  locals: ReadonlyMap<string, MapLocal>
): SearchableLocation[] {
  const labels = data.labels.map((label): SearchableLocation => {
    const [x, y] = labelCenter(label);
    const local = label.mapId ? locals.get(label.mapId) : undefined;
    const zoom = local
      ? labelZoom(label, local.nativeZoom + 2, local.nativeZoom)
      : labelZoom(label, worldMaxZoom(x, y, regions).maxZoom);
    return {
      id: mapEntryId(label.name),
      name: label.name.replace(/\n/g, ' '),
      category: mapKindLabel(label.kind),
      region: label.region,
      mapId: label.mapId,
      isPlace: false,
      searchable: label.kind !== 'continent',
      icon: LABEL_ICONS[label.kind],
      toneClass: `map-label-tone-${label.kind}`,
      x,
      y,
      zoom
    };
  });
  const places = data.places.map((entry): SearchableLocation => {
    const type = placeType(entry);
    const local = entry.mapId ? locals.get(entry.mapId) : undefined;
    let zoom: number;
    if (local) {
      zoom = snapZoom(Math.max(local.nativeZoom - 1, 2), local.nativeZoom + 2);
    } else {
      const { region, maxZoom } = worldMaxZoom(entry.x, entry.y, regions);
      // close enough to see its pin, for places that only show up close
      zoom = Math.max(placeZoom(entry.kind, region, maxZoom), snapZoom(placeMinZoom(entry) + 0.5, maxZoom));
    }
    return {
      id: mapEntryId(entry.name),
      name: entry.name.replace(/\n/g, ' '),
      category: mapKindLabel(type),
      region: entry.region,
      mapId: entry.mapId,
      isPlace: true,
      searchable: !isHiddenPlace(entry),
      icon: PLACE_ICONS[type],
      toneClass: `map-place-type-${type}`,
      x: entry.x,
      y: entry.y,
      zoom,
      effect: entry.effect
    };
  });
  return [...labels, ...places];
}

// name prefix matches first, then names containing the query, then category or region matches
export function searchLocations(locations: SearchableLocation[], query: string): SearchableLocation[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }
  const prefix: SearchableLocation[] = [];
  const nameMatch: SearchableLocation[] = [];
  const metaMatch: SearchableLocation[] = [];
  for (const loc of locations) {
    if (!loc.searchable) {
      continue;
    }
    const name = loc.name.toLowerCase();
    if (name.startsWith(q)) {
      prefix.push(loc);
    } else if (name.includes(q)) {
      nameMatch.push(loc);
    } else if (loc.category.toLowerCase().includes(q) || loc.region.toLowerCase().includes(q)) {
      metaMatch.push(loc);
    }
  }
  return [...prefix, ...nameMatch, ...metaMatch].slice(0, SEARCH_LIMIT);
}
