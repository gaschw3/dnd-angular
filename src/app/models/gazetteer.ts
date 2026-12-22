import { Entry } from './entry';
import { mapEntryId } from './map-location';

// lore for a map label or place; every part is optional, so an entry can start as just a summary
export interface GazetteerEntry {
  // one line for the place card (and hover previews); may hold {@tag} links
  summary?: string;
  // a few at-a-glance details, eg. { "Ruler": "..", "Population": "..." }, in the order written
  facts?: Record<string, string>;
  // the full write-up, in the same format as spells and rules
  entries?: Entry[];
}

// brew/gazetteer/index.json entry
export interface GazetteerIndexEntry {
  region: string;
  file: string;
}

// brew/gazetteer/<region>.json: keyed by exact label or place name from mapLocations.json
export type GazetteerRegionFile = Record<string, GazetteerEntry>;

export const GAZETTEER_FIELDS: readonly (keyof GazetteerEntry)[] = ['summary', 'facts', 'entries'];

// keyed by map entry id, so lookups match /map/:place and the search index
export function gazetteerById(files: readonly GazetteerRegionFile[]): ReadonlyMap<string, GazetteerEntry> {
  const entries = files.flatMap(file =>
    Object.entries(file).map(([name, entry]): [string, GazetteerEntry] => [mapEntryId(name), entry])
  );
  return new Map(entries);
}

// facts shown in the brief view (place card, previews); the rest wait for the full entry
export const BRIEF_FACTS = 3;

// whether the brief view has anything to display (summary or at least one fact)
export function hasBriefLore(entry: GazetteerEntry | undefined): boolean {
  return !!entry && (Boolean(entry.summary) || Object.keys(entry.facts ?? {}).length > 0);
}

// whether the full entry shows more than the brief one
export function hasMoreToRead(entry: GazetteerEntry | undefined): boolean {
  return !!entry && ((entry.entries?.length ?? 0) > 0 || Object.keys(entry.facts ?? {}).length > BRIEF_FACTS);
}
