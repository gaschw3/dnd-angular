import { slugify } from 'src/app/shared/helpers/slug';
import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from 'src/app/shared/change-badge/change-badge.component';
import { Entry } from './entry';

// shape of 2026/backgrounds.json
export interface RawBackground {
  name: string;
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

export class Background {
  name: string;
  id: string;
  source: string;
  image?: string;
  skill?: string;
  tool?: string;
  feat?: string;
  info?: string;
  entries: Entry[];
  change?: ChangeType;
  changeNote?: string;
  searchText: string;

  constructor(bgJson: RawBackground) {
    this.name = bgJson.name;
    this.id = slugify(bgJson.name);
    this.source = bgJson.source;
    this.image = bgJson.image;
    this.skill = bgJson.skill;
    this.tool = bgJson.tool;
    this.feat = bgJson.feat;
    this.info = bgJson.info;
    this.entries = bgJson.entries ?? [];
    this.change = normalizeChangeType(bgJson.change);
    this.changeNote = bgJson.changeNote;
    this.searchText = buildSearchText([
      this.name,
      this.source,
      this.skill ?? '',
      toPlainSearchText(this.tool ?? ''),
      toPlainSearchText(this.feat ?? ''),
      extractEntryText(this.entries)
    ]);
  }
}