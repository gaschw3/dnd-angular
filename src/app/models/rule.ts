import { slugify } from 'src/app/shared/helpers/slug';
import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from 'src/app/shared/change-badge/change-badge.component';
import { Entry } from './entry';

export type RuleTypeCode = 'C' | 'O' | 'V' | 'VO';

export const ruleTypeLabel: Readonly<Record<RuleTypeCode, string>> = {
  C: 'Core',
  O: 'Optional',
  V: 'Variant',
  VO: 'Variant Optional'
};

// shape of 2026/rules.json
export interface RawRule {
  id?: string;
  name: string;
  source: string;
  page?: number;
  ruleType: RuleTypeCode;
  edition?: string;
  entries?: Entry[];
  change?: string;
  changeNote?: string;
}

export interface Rule extends Omit<RawRule, 'change'> {
  id: string;
  change?: ChangeType;

  // Normalized display fields populated by normalizeRule()
  ruleTypeLabel: string;
  searchText: string;
}

export function normalizeRule(raw: RawRule): Rule {
  const typeLabel = ruleTypeLabel[raw.ruleType];
  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    change: normalizeChangeType(raw.change),
    ruleTypeLabel: typeLabel,
    searchText: buildSearchText([
      raw.name,
      raw.source,
      typeLabel,
      toPlainSearchText(raw.changeNote || ''),
      extractEntryText(raw.entries)
    ])
  };
}
