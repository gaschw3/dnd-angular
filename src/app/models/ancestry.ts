import { slugify } from 'src/app/shared/helpers/slug';
import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { EntryObject } from './entry';
import { Trait } from './trait';

// shape of 2024/ancestry.json
export interface RawAncestry {
  name: string;
  id?: string;
  speed: string;
  extraspeed?: string;
  size: string;
  ability: string;
  source: string;
  proficiency: string;
  traits: Trait[];
  entries: EntryObject[];
}

export interface Ancestry extends RawAncestry {
  id: string;
  searchText: string;
}

export function normalizeAncestry(raw: RawAncestry): Ancestry {
  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    searchText: buildSearchText([
      raw.name,
      raw.source,
      raw.size,
      raw.ability,
      raw.proficiency,
      ...(raw.traits ?? []).flatMap(trait => [trait.name, ...(trait.text ?? []).map(toPlainSearchText)]),
      extractEntryText(raw.entries)
    ])
  };
}
