import { slugify } from 'src/app/shared/helpers/slug';

// what a place is, which picks its icon; cities default to 'city', towns to 'town' and local POIs to 'landmark'
export const MAP_PLACE_TYPES = [
  'capital',
  'city',
  'town',
  'village',
  'fort',
  'manor',
  'temple',
  'monastery',
  'ruins',
  'dungeon',
  'camp',
  'lair',
  'tower',
  'dam',
  'mountain',
  'forest',
  'landmark'
] as const;
export type MapPlaceType = (typeof MAP_PLACE_TYPES)[number];

// [name, x, y, type?] in world-image pixels (or local-map pixels when its group sets `map`)
export type MapCoordEntry = [string, number, number, MapPlaceType?];

// which list a place is in, which sets when it shows and which places win when they overlap
export const MAP_PLACE_KINDS = ['city', 'town', 'poi'] as const;
export type MapPlaceKind = (typeof MAP_PLACE_KINDS)[number];

export interface MapPlace {
  name: string;
  x: number;
  y: number;
  kind: MapPlaceKind;
  type?: MapPlaceType;
  // campaign region group from mapLocations.json
  region: string;
  // set when coordinates belong to a standalone local map (locals.json) instead of the world map
  mapId?: string;
}

export const MAP_LABEL_KINDS = ['continent', 'country', 'region', 'water', 'mountains', 'forest'] as const;
export type MapLabelKind = (typeof MAP_LABEL_KINDS)[number];

// a name drawn onto the map itself that scales (vs. a city/town which doesn't)
export interface MapLabel {
  name: string;
  kind: MapLabelKind;
  // letter height in map-image pixels
  size: number;
  // one point centers the label there; multiple points make a line or curve for the word to follow
  path: [number, number][];
  // campaign region group from mapLocations.json (set when flattened)
  region?: string;
  // set when coordinates belong to a standalone local map (locals.json) instead of the world map
  mapId?: string;
}

export interface MapLocationsGroup {
  // when set, entries in this group use pixel coordinates on that standalone local map
  map?: string;
  labels?: MapLabel[];
  cities?: MapCoordEntry[];
  towns?: MapCoordEntry[];
  places?: MapCoordEntry[];
}

export interface MapLocationsData {
  labels: (MapLabel & { region: string })[];
  // ordered by importance (cities, then towns, then POIs) for decluttering
  places: MapPlace[];
}

// a label's or place's id, from its name like the rest of the data (so renaming it renames the id, and the link
// checker catches anything still pointing at the old one); ids are unique across labels and places
export function mapEntryId(name: string): string {
  return slugify(name);
}

// brew/mapLocations.json groups everything by campaign region or local map for easier editing
// so this flattens them into lists to draw while keeping each entry's region name and optional local map id
export type MapLocationsFile = Record<string, MapLocationsGroup>;

const PLACE_BUCKETS: [keyof Pick<MapLocationsGroup, 'cities' | 'towns' | 'places'>, MapPlaceKind][] = [
  ['cities', 'city'],
  ['towns', 'town'],
  ['places', 'poi']
];

export function flattenMapLocations(file: MapLocationsFile): MapLocationsData {
  const entries = Object.entries(file);
  const labels = entries.flatMap(([region, group]) =>
    (group.labels ?? []).map(label => ({ ...label, region, ...(group.map ? { mapId: group.map } : {}) }))
  );
  const places = PLACE_BUCKETS.flatMap(([bucket, kind]) =>
    entries.flatMap(([region, group]) =>
      (group[bucket] ?? []).map(([name, x, y, type]) => ({
        name,
        x,
        y,
        kind,
        type,
        region,
        ...(group.map ? { mapId: group.map } : {})
      }))
    )
  );
  return { labels, places };
}
