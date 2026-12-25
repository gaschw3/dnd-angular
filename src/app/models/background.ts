import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { slugify } from 'src/app/shared/helpers/text';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

// shape of 2026/backgrounds.json
export interface RawBackground {
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  image?: string;
  skill?: string;
  tool?: string;
  feat?: string;
  info?: string;
  entries?: Entry[];
  change?: string;
  changeNote?: string;
}

export interface Background extends Omit<RawBackground, 'change'> {
  id: string;
  entries: Entry[];
  change?: ChangeType;
  searchText: string;
}

export function normalizeBackground(raw: RawBackground): Background {
  const entries = raw.entries ?? [];
  return {
    ...raw,
    id: slugify(raw.name),
    entries,
    change: normalizeChangeType(raw.change),
    searchText: buildSearchText([
      raw.name,
      raw.source,
      raw.skill ?? '',
      toPlainSearchText(raw.tool ?? ''),
      toPlainSearchText(raw.feat ?? ''),
      extractEntryText(entries)
    ])
  };
}
