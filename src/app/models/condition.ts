import { slugify } from 'src/app/shared/helpers/text';
import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

export type ConditionKind = 'condition' | 'status' | 'disease';

export const conditionKindLabel: Readonly<Record<ConditionKind, string>> = {
  condition: 'Condition',
  status: 'Status',
  disease: 'Disease'
};

// shape of 2026/conditions.json
export interface RawCondition {
  id?: string;
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  page?: number;
  type: ConditionKind;
  subtype?: string;
  edition?: string;
  entries?: Entry[];
  change?: string;
  changeNote?: string;
}

export interface Condition extends Omit<RawCondition, 'change'> {
  id: string;
  change?: ChangeType;

  // Normalized display fields populated by normalizeCondition()
  typeLabel: string;
  searchText: string;
}

export function normalizeCondition(raw: RawCondition): Condition {
  const typeLabel = conditionKindLabel[raw.type];
  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    change: normalizeChangeType(raw.change),
    typeLabel,
    searchText: buildSearchText([
      raw.name,
      raw.source,
      typeLabel,
      raw.subtype || '',
      toPlainSearchText(raw.changeNote || ''),
      extractEntryText(raw.entries)
    ])
  };
}
