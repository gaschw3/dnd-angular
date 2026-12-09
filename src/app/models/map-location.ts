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
  'ship',
  'caravan',
  'landmark'
] as const;
export type MapPlaceType = (typeof MAP_PLACE_TYPES)[number];

// [name, x, y, type?] in world-image pixels (or local-map pixels when its group sets `map`)
export type MapCoordEntry = [string, number, number, MapPlaceType?];

// which list a place is in, which sets when it shows and which places win when they overlap
export const MAP_PLACE_KINDS = ['city', 'town', 'poi'] as const;
export type MapPlaceKind = (typeof MAP_PLACE_KINDS)[number];

export const DEFAULT_PLACE_TYPE: Record<MapPlaceKind, MapPlaceType> = {
  city: 'city',
  town: 'town',
  poi: 'landmark'
};

// ambient world-map visual effects, keyed by place name in its group's `effects` (map-effects.ts)
export const MAP_PLACE_EFFECTS = ['cyclone', 'lightning', 'spectral-night', 'radiant-pulse'] as const;
export type MapPlaceEffect = (typeof MAP_PLACE_EFFECTS)[number];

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
  // left out of search and nearby cards; pin only appears when zoomed in close
  hidden?: boolean;
  // set for a world place that doesn't stay put; its own x and y then aren't used
  movement?: MapMovement;
  // optional ambient effect drawn at this world place
  effect?: MapPlaceEffect;
}

// a world place that doesn't stay put, keyed by its name in its group's `moving` (map-movers.ts moves it)
// - a wanderer hops to another of its spots at random every so often (seconds: [shortest, longest] wait),
//   starting from a random one, and holds still while it's selected
// - a voyager (a ship or caravan) travels its route and back to the start every `days`, so everyone sees it in the same place
export interface MapWander {
  spots: [number, number][];
  seconds: [number, number];
  // an image in assets/map-art drawn on the map under its pin, `size` world pixels across
  art?: { file: string; size: number };
  // zoom from which its pin shows, so it can only be found by looking closely (until then only its art shows);
  // it's also left out of the map search and other places' cards
  pinZoom?: number;
}
export interface MapVoyage {
  route: [number, number][];
  days: number;
}
export type MapMovement = MapWander | MapVoyage;

export const MAP_LABEL_KINDS = ['continent', 'country', 'region', 'water', 'mountains', 'forest'] as const;
export type MapLabelKind = (typeof MAP_LABEL_KINDS)[number];

// display name for a place type or map label kind (single lowercase word -> capitalized)
export function mapKindLabel(kind: MapPlaceType | MapLabelKind): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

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
  // POIs left out of search and nearby cards whose pins only show when zoomed in close
  hidden?: MapCoordEntry[];
  moving?: Record<string, MapMovement>;
  effects?: Record<string, MapPlaceEffect>;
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

const PLACE_BUCKETS: [keyof Pick<MapLocationsGroup, 'cities' | 'towns' | 'places' | 'hidden'>, MapPlaceKind, boolean][] = [
  ['cities', 'city', false],
  ['towns', 'town', false],
  ['places', 'poi', false],
  ['hidden', 'poi', true]
];

export function flattenMapLocations(file: MapLocationsFile): MapLocationsData {
  const entries = Object.entries(file);
  const labels = entries.flatMap(([region, group]) =>
    (group.labels ?? []).map(label => ({ ...label, region, ...(group.map ? { mapId: group.map } : {}) }))
  );
  const places = PLACE_BUCKETS.flatMap(([bucket, kind, hidden]) =>
    entries.flatMap(([region, group]) =>
      (group[bucket] ?? []).map(([name, x, y, type]) => ({
        name,
        x,
        y,
        kind,
        type,
        region,
        ...(group.map ? { mapId: group.map } : {}),
        ...(hidden ? { hidden: true } : {}),
        ...(group.moving?.[name] ? { movement: group.moving[name] } : {}),
        ...(group.effects?.[name] ? { effect: group.effects[name] } : {})
      }))
    )
  );
  return { labels, places };
}
