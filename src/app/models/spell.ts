import { buildSearchText, capitalize, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { slugify } from 'src/app/shared/helpers/text';
import { ChangeType, normalizeChangeType } from './change';
import { Entry, EntryObject, isEntryObject } from './entry';

export interface SpellSchool {
  name: string;
  abbrev: string;
}

// shape of 2024/spells.json
export interface RawSpell {
  name: string;
  source: string;
  level: string | number;
  school: string;
  replaced?: string;
  time: { number: number; unit: string; condition?: string }[];
  range: { type: string; distance: { type: string; amount?: number } };
  components: Record<string, boolean | string | { text: string }>;
  duration: {
    type: string;
    concentration?: boolean;
    duration?: { type: string; amount: number };
    ends?: string[];
  }[];
  entries: Entry[];
  entriesHigherLevel?: EntryObject[];
  meta?: { ritual?: boolean };
  change?: string;
  changeNote?: string;
}

// class/subclass lists from 2024/spellSource.json, keyed by source book
export interface RawSpellSource {
  class?: Record<string, Record<string, unknown>>;
  subclass?: Record<string, Record<string, Record<string, Record<string, unknown>>>>;
}

export interface Spell {
  id: string;
  name: string;
  source: string;
  level: string;
  school?: SpellSchool;
  time: string; // full casting time, e.g. '1 reaction, which you take when...'
  tableTime: string; // short form for the table, e.g. 'reaction'
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: string[];
  subclasses: string[];
  entries: Entry[];
  higher?: EntryObject;
  replaced?: string;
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

const ACTION_UNITS = new Set(['action', 'bonus', 'reaction']);

export function normalizeSpell(raw: RawSpell, sources?: RawSpellSource): Spell {
  const duration = raw.duration[0];
  const spell: Omit<Spell, 'searchText'> = {
    id: slugify(raw.name),
    name: raw.name,
    source: raw.source,
    level: String(raw.level),
    school: spellSchool[raw.school],
    ...formatCastingTime(raw.time[0]),
    range: formatRange(raw.range),
    components: formatComponents(raw.components),
    duration: formatDuration(duration),
    concentration: !!duration.concentration,
    ritual: !!raw.meta?.ritual,
    classes: spellClasses(sources),
    subclasses: spellSubclasses(sources),
    entries: raw.entries,
    higher: raw.entriesHigherLevel?.[0],
    replaced: raw.replaced,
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

function formatCastingTime(time: RawSpell['time'][number]): Pick<Spell, 'time' | 'tableTime'> {
  const unitLabel = time.unit === 'bonus' ? 'bonus action' : time.unit;
  return {
    time: `${time.number} ${unitLabel}${time.condition ? `, ${time.condition}` : ''}`,
    tableTime: ACTION_UNITS.has(time.unit) ? time.unit : `${time.number} ${time.unit}`
  };
}

function formatRange(range: RawSpell['range']): string {
  if (range.type === 'special') {
    return 'Special';
  }
  if (range.distance.amount) {
    return `${range.distance.amount} ${range.distance.type}`;
  }
  return capitalize(range.distance.type);
}

function formatComponents(components: RawSpell['components']): string {
  const letters = Object.keys(components).join(', ').toUpperCase();
  const material = components['m'];
  if (!material) {
    return letters;
  }
  return `${letters} (${typeof material === 'object' ? material.text : material})`;
}

function formatDuration(duration: RawSpell['duration'][number]): string {
  const prefix = duration.concentration ? 'Concentration, up to ' : '';
  let text: string;
  if (duration.type === 'timed' && duration.duration) {
    const { amount, type } = duration.duration;
    text = `${amount} ${type}${amount === 1 ? '' : 's'}`;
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
