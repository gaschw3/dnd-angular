import { slugify } from 'src/app/shared/helpers/text';
import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

export type RuleTypeCode = 'C' | 'A' | 'SK' | 'SE' | 'WM' | 'V';

export const ruleTypeLabel: Readonly<Record<RuleTypeCode, string>> = {
  C: 'Core',
  A: 'Action',
  SK: 'Skill',
  SE: 'Sense',
  WM: 'Weapon Mastery',
  V: 'Variant'
};

// shape of 2026/rules.json, skills.json, senses.json and weaponMasteries.json
export interface RawRule {
  id?: string;
  name: string;
  source: string;
  page?: number;
  ruleType: RuleTypeCode;
  ability?: string; // skills only
  aliases?: string[]; // other names global search finds it by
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
  subtitle: string; // 'Core Rule', 'Dexterity Skill'
  searchText: string;
}

export function normalizeRule(raw: RawRule): Rule {
  const typeLabel = ruleTypeLabel[raw.ruleType];
  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    change: normalizeChangeType(raw.change),
    ruleTypeLabel: typeLabel,
    subtitle: ruleSubtitle(raw, typeLabel),
    searchText: buildSearchText([
      raw.name,
      raw.source,
      typeLabel,
      raw.ability ?? '',
      toPlainSearchText(raw.changeNote || ''),
      extractEntryText(raw.entries)
    ])
  };
}

function ruleSubtitle(raw: RawRule, typeLabel: string): string {
  if (raw.ruleType === 'C' || raw.ruleType === 'V') {
    return `${typeLabel} Rule`;
  }
  return raw.ability ? `${raw.ability} ${typeLabel}` : typeLabel;
}
