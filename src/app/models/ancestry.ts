import { slugify } from '../shared/helpers/slug';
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
}

export function normalizeAncestry(raw: RawAncestry): Ancestry {
  return {
    ...raw,
    id: raw.id || slugify(raw.name)
  };
}
