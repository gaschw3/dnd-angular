import { buildSearchText, capitalize, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { slugify } from 'src/app/shared/helpers/text';
import { ChangeType, normalizeChangeType } from './change';
import { Entry, EntryObject, isEntryObject } from './entry';

export interface SpellSchool {
  name: string;
  abbrev: string;
}

interface RawMaterial {
  text: string;
  cost?: number; // in cp
  consume?: boolean;
}

// shape of 2024/spells.json
export interface RawSpell {
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  level: string | number;
  school: string;
  replaced?: string;
  hidden?: boolean; // kept out of the spell table and quick search; only reachable by its link
  time: { number: number; unit: string; condition?: string; note?: string }[];
  range: { type: string; distance: { type: string; amount?: number } };
  components: Record<string, boolean | string | RawMaterial>;
  duration: {
    type: string;
    concentration?: boolean;
    duration?: { type: string; amount: number };
    ends?: string[];
  }[];
  entries: Entry[];
  entriesHigherLevel?: EntryObject[];
  damageInflict?: string[];
  savingThrow?: string[];
  spellAttack?: string[];
  conditionInflict?: string[];
  meta?: { ritual?: boolean };
  change?: string;
  changeNote?: string;
}

// class/subclass lists from 2024/spellSource.json, keyed by source book
export interface RawSpellSource {
  class?: Record<string, Record<string, unknown>>;
  subclass?: Record<string, Record<string, Record<string, Record<string, unknown>>>>;
}

export const SAVE_ABILITIES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;
export type SaveAbility = (typeof SAVE_ABILITIES)[number];

export const ATTACK_KINDS = ['Melee', 'Ranged'] as const;
export type AttackKind = (typeof ATTACK_KINDS)[number];

// 'long' is anything of 1 minute or more
export const CASTING_KINDS = ['action', 'bonus', 'reaction', 'long'] as const;
export type CastingKind = (typeof CASTING_KINDS)[number];

export interface MaterialCost {
  costly: boolean; // a focus or pouch can't replace a material with a real price
  consumed: boolean;
}

export interface Spell {
  id: string;
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  level: string;
  school?: SpellSchool;
  time: string; // full casting time, e.g. '1 reaction, which you take when...'
  tableTime: string; // short form for the table, e.g. 'reaction' or '10 min.', with a * when there are other casting times
  timeSortValue: number;
  castingKinds: CastingKind[];
  range: string;
  components: string;
  material: MaterialCost;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: string[];
  subclasses: string[]; // e.g. 'Cleric (Life)'
  damageTypes: string[];
  saves: SaveAbility[];
  attacks: AttackKind[];
  conditions: string[];
  entries: Entry[];
  higher?: EntryObject;
  replaced?: string;
  hidden: boolean;
  change?: ChangeType;
  changeNote?: string;
  hasCaiusNotes: boolean;
  searchText: string;
}

export const spellSchool: Record<string, SpellSchool> = {
  A: { name: 'Abjuration', abbrev: 'Abj' },
  T: { name: 'Transmutation', abbrev: 'Trans' },
  I: { name: 'Illusion', abbrev: 'Ill' },
  N: { name: 'Necromancy', abbrev: 'Necro' },
  V: { name: 'Evocation', abbrev: 'Evo' },
  C: { name: 'Conjuration', abbrev: 'Conj' },
  E: { name: 'Enchantment', abbrev: 'Ench' },
  D: { name: 'Divination', abbrev: 'Div' }
};

// class lists only come from this book
const CLASS_LIST_SOURCE = 'XPHB';

const ACTION_UNITS = ['action', 'bonus', 'reaction'] as const;

const MINUTES_PER_UNIT: Readonly<Record<string, number>> = { minute: 1, hour: 60 };

const SHORT_UNITS: Readonly<Record<string, string>> = { minute: 'min.', hour: 'hr.' };

const CP_PER_GP = 100;

export function normalizeSpell(raw: RawSpell, sources?: RawSpellSource): Spell {
  const duration = raw.duration[0];
  const spell: Omit<Spell, 'searchText'> = {
    id: slugify(raw.name),
    name: raw.name,
    aliases: raw.aliases,
    source: raw.source,
    level: String(raw.level),
    school: spellSchool[raw.school],
    ...normalizeCastingTime(raw.time),
    range: formatRange(raw.range),
    components: formatComponents(raw.components),
    material: materialCost(raw.components),
    duration: formatDuration(duration),
    concentration: !!duration.concentration,
    ritual: !!raw.meta?.ritual,
    classes: spellClasses(sources),
    subclasses: spellSubclasses(sources),
    damageTypes: (raw.damageInflict ?? []).map(capitalize).sort(),
    saves: SAVE_ABILITIES.filter(ability => raw.savingThrow?.some(save => save.toUpperCase().startsWith(ability))),
    attacks: ATTACK_KINDS.filter(kind => raw.spellAttack?.includes(kind.charAt(0))),
    conditions: (raw.conditionInflict ?? []).map(capitalize).sort(),
    entries: raw.entries,
    higher: raw.entriesHigherLevel?.[0],
    replaced: raw.replaced,
    hidden: !!raw.hidden,
    change: normalizeChangeType(raw.change),
    changeNote: raw.changeNote,
    hasCaiusNotes: hasCaiusNotes(raw.entries)
  };

  return {
    ...spell,
    searchText: buildSearchText([
      spell.name,
      spell.source,
      spell.school?.name ?? '',
      spell.school?.abbrev ?? '',
      spell.time,
      spell.tableTime,
      spell.range,
      spell.components,
      spell.duration,
      ...spell.classes,
      ...spell.subclasses,
      toPlainSearchText(spell.changeNote ?? ''),
      extractEntryText(spell.entries),
      extractEntryText(spell.higher)
    ])
  };
}

function normalizeCastingTime(times: RawSpell['time']): Pick<Spell, 'time' | 'tableTime' | 'timeSortValue' | 'castingKinds'> {
  const first = times[0];
  return {
    time: times.map(formatCastingTime).join(' or '),
    tableTime: `${actionUnit(first.unit) ?? `${first.number} ${SHORT_UNITS[first.unit] ?? first.unit}`}${times.length > 1 ? '*' : ''}`,
    timeSortValue: castingTimeSortValue(first),
    castingKinds: [...new Set(times.map(time => actionUnit(time.unit) ?? 'long'))]
  };
}

function formatCastingTime(time: RawSpell['time'][number]): string {
  const amount = formatAmount(time.number, time.unit === 'bonus' ? 'bonus action' : time.unit);
  return `${amount}${time.note ? ` (${time.note})` : ''}${time.condition ? `, ${time.condition}` : ''}`;
}

function actionUnit(unit: string): (typeof ACTION_UNITS)[number] | undefined {
  return ACTION_UNITS.find(actionName => actionName === unit);
}

// action, bonus action and reaction come first, then timed castings by length
function castingTimeSortValue(time: RawSpell['time'][number]): number {
  const unit = actionUnit(time.unit);
  return unit ? ACTION_UNITS.indexOf(unit) : ACTION_UNITS.length + time.number * (MINUTES_PER_UNIT[time.unit] ?? 1);
}

function formatAmount(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`;
}

function formatRange(range: RawSpell['range']): string {
  if (range.type === 'special') {
    return 'Special';
  }
  const { amount, type: unit } = range.distance;
  if (!amount) {
    return capitalize(unit);
  }
  const singularUnit = unit === 'feet' ? 'foot' : unit.replace(/s$/, '');
  // any other type is an area that starts from the caster
  if (range.type !== 'point') {
    return `Self (${amount}-${singularUnit} ${range.type})`;
  }
  return `${amount} ${amount === 1 ? singularUnit : unit}`;
}

function formatComponents(components: RawSpell['components']): string {
  const letters = Object.keys(components).join(', ').toUpperCase();
  const material = components['m'];
  if (!material) {
    return letters;
  }
  return `${letters} (${typeof material === 'object' ? material.text : material})`;
}

function materialCost(components: RawSpell['components']): MaterialCost {
  const material = components['m'];
  const priced = typeof material === 'object' ? material : undefined;
  return {
    costly: (priced?.cost ?? 0) >= CP_PER_GP,
    consumed: !!priced?.consume
  };
}

function formatDuration(duration: RawSpell['duration'][number]): string {
  const prefix = duration.concentration ? 'Concentration, up to ' : '';
  let text: string;
  if (duration.type === 'timed' && duration.duration) {
    text = formatAmount(duration.duration.amount, duration.duration.type);
  } else if (duration.type === 'permanent') {
    text = duration.ends?.[0] === 'dispel' ? 'Until dispelled' : 'Permanent';
    if (duration.ends?.[1] === 'trigger') {
      text += ' or triggered';
    }
  } else {
    text = duration.type;
  }
  return capitalize(prefix + text);
}

function spellClasses(sources?: RawSpellSource): string[] {
  const classList = sources?.class?.[CLASS_LIST_SOURCE];
  if (!classList) {
    return [];
  }
  const byKey = new Map<string, string>();
  for (const rawName of Object.keys(classList)) {
    const trimmed = rawName.trim();
    if (trimmed && !byKey.has(trimmed.toLowerCase())) {
      byKey.set(trimmed.toLowerCase(), capitalize(trimmed));
    }
  }
  return [...byKey.values()];
}

function spellSubclasses(sources?: RawSpellSource): string[] {
  const byClass = sources?.subclass?.[CLASS_LIST_SOURCE] ?? {};
  return Object.entries(byClass).flatMap(([className, books]) =>
    Object.keys(books[CLASS_LIST_SOURCE] ?? {}).map(subclassName => `${className} (${subclassName})`)
  );
}

// Caius' notes are insets named after him
function hasCaiusNotes(entries: Entry[]): boolean {
  return (
    Array.isArray(entries) &&
    entries.some(
      entry =>
        isEntryObject(entry) &&
        entry.type === 'inset' &&
        typeof entry.name === 'string' &&
        entry.name.toLowerCase().includes('caius')
    )
  );
}
