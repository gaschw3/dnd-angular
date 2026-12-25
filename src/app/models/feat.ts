import { buildSearchText, capitalize, extractEntryText, joinWithOr, ordinal, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { slugify } from 'src/app/shared/helpers/text';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

type RawAbilityBonus = Partial<Record<AbilityKey, number>> & { choose?: { from: string[]; amount?: number } };

type RawPrerequisite = NonNullable<RawFeat['prerequisite']>[number];

// a feat or epic boon from 2026/feats.json or 2026/epic-boons.json
export interface RawFeat {
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  category?: string;
  entries?: Entry[];
  change?: string;
  changeNote?: string;
  ability?: RawAbilityBonus[];
  prerequisite?: {
    level?: number;
    spellcasting?: boolean;
    race?: { name: string }[];
    class?: string | { name?: string } | (string | { name?: string })[];
    ability?: Partial<Record<AbilityKey, number>>[];
    feat?: string[];
    feature?: string[];
  }[];
}

export interface Feat {
  id: string;
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  category: string; // key into featCategory
  asi?: string; // e.g. 'Int/Wis/Cha +1'
  asiAbilities: string[]; // ability keys for filtering; ['any'] when any ability works
  prerequisite?: string;
  entries: Entry[];
  change?: ChangeType;
  changeNote?: string;
  searchText: string;
}

export const featCategory: Record<string, string> = {
  O: 'Origin',
  G: 'General',
  FS: 'Fighting Style',
  EB: 'Epic Boon'
};

const ABILITY_KEYS = new Set<string>(['str', 'dex', 'con', 'int', 'wis', 'cha']);

export function normalizeFeat(raw: RawFeat): Feat {
  const category = raw.category || 'G';
  const { asi, asiAbilities } = formatAbilityBonus(raw.ability?.[0]);
  const prerequisite = formatPrerequisite(raw.prerequisite?.[0]);
  const entries = raw.entries ?? [];

  return {
    id: slugify(raw.name),
    name: raw.name,
    aliases: raw.aliases,
    source: raw.source,
    category,
    asi,
    asiAbilities,
    prerequisite,
    entries,
    change: normalizeChangeType(raw.change),
    changeNote: raw.changeNote,
    searchText: buildSearchText([
      raw.name,
      raw.source,
      featCategory[category] ?? category,
      asi ?? '',
      toPlainSearchText(prerequisite ?? ''),
      toPlainSearchText(raw.changeNote ?? ''),
      extractEntryText(entries)
    ])
  };
}

function formatAbilityBonus(ability?: RawAbilityBonus): Pick<Feat, 'asi' | 'asiAbilities'> {
  if (!ability) {
    return { asiAbilities: [] };
  }

  const choose = ability.choose;
  if (choose) {
    const from = Array.isArray(choose.from) ? choose.from.map(key => String(key).toLowerCase()) : [];
    if (from.length === ABILITY_KEYS.size) {
      return { asi: choose.amount === 2 ? 'Any +1, Any +1' : 'Any +1', asiAbilities: ['any'] };
    }
    return { asi: `${from.join('/')} +${choose.amount ?? 1}`, asiAbilities: from.filter(key => ABILITY_KEYS.has(key)) };
  }

  const [first] = Object.entries(ability);
  return {
    asi: first ? `${first[0]} +${first[1]}` : undefined,
    asiAbilities: Object.keys(ability)
      .map(key => key.toLowerCase())
      .filter(key => ABILITY_KEYS.has(key))
  };
}

function formatPrerequisite(prereq?: RawPrerequisite): string | undefined {
  if (!prereq) {
    return undefined;
  }

  const parts: string[] = [];
  if (prereq.level) {
    parts.push(`${ordinal(prereq.level)} level`);
  }
  if (prereq.spellcasting === true) {
    parts.push('Spellcasting or pact magic feature');
  }
  if (prereq.race) {
    parts.push(joinWithOr(prereq.race.map(ancestry => ancestry.name)));
  }
  if (prereq.class) {
    const rawClasses = Array.isArray(prereq.class) ? prereq.class : [prereq.class];
    const classLinks = rawClasses
      .map(entry => (typeof entry === 'string' ? entry : entry?.name)?.trim())
      .filter((name): name is string => !!name)
      .map(name => `{@class ${capitalize(name)}}`);
    if (classLinks.length) {
      parts.push(joinWithOr(classLinks));
    }
  }
  if (prereq.ability) {
    parts.push(
      joinWithOr(
        prereq.ability.map(entry =>
          Object.entries(entry)
            .map(([stat, score]) => `${stat.toUpperCase()} ${score}+`)
            .join(' and ')
        )
      )
    );
  }
  if (prereq.feat) {
    parts.push(`{@feat ${capitalize(prereq.feat[0])}} feat`);
  }
  if (prereq.feature) {
    parts.push(`${capitalize(prereq.feature[0])} feature`);
  }
  return capitalize(parts.join('; '));
}
