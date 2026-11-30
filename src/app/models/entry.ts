// 5etools-style rich text: a string (may hold {@tag} links) or a typed block; see EntryRendererComponent
export type Entry = string | EntryObject;

export interface EntryObject {
  type?: string;
  name?: string;
  entry?: string; // one-line body of an item entry
  caption?: string;
  entries?: Entry[];
  items?: Entry[];
  column?: Entry[];
  column2?: Entry[];
  colLabels?: string[];
  colStyles?: string[];
  rows?: (string | TableCell)[][];
}

// non-string table cell, e.g. a roll table row ({ type: 'cell', roll: { exact: 1, entry: 'Ace of hearts' } })
export interface TableCell {
  type: 'cell';
  entry?: string;
  roll?: { exact?: number; min?: number; max?: number; entry?: string };
}

export function isEntryObject(entry: unknown): entry is EntryObject {
  return typeof entry === 'object' && entry !== null && !Array.isArray(entry);
}
