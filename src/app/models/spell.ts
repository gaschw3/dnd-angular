import { slugify } from '../shared/helpers/slug';
import { buildSearchText, extractEntryText } from '../shared/helpers/format.utils';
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
    amount?: number;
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

export class Spell {
  name:       string;
  id:         string;
  source:     string;
  level:      string;
  school?:    SpellSchool;
  tableTime:  string;
  time:       string;
  range:      string;
  components: string;
  duration:   string;
  concentration: boolean;
  classes:    string[] = [];
  subclasses: string[] = [];
  entries:    Entry[];
  change?:    string;
  changeNote?: string;
  replaced?:  string;
  higher?:    EntryObject;
  ritual?:    boolean;
  hasCaiusNotes: boolean;
  searchText: string;

  constructor(spellJson: RawSpell, spellSource?: RawSpellSource) {
    this.name = spellJson.name;
    this.id = slugify(spellJson.name);
    this.source = spellJson.source;
    this.level = String(spellJson.level);
    this.replaced = spellJson.replaced;
    this.school = spellSchool[spellJson.school];
    const time = spellJson.time[0];

    this.time = `${time.number} ${time.unit == 'bonus' ? 'bonus action' : time.unit} ${time.condition ? ', ' + time.condition : ''}`;
    if (time.unit !== 'bonus' && time.unit !== 'action' && time.unit !== 'reaction') {
      this.tableTime = `${time.number} ${time.unit}`;
    } else {
      this.tableTime = `${time.unit}`;
    }

    if (spellJson.range.type === 'special') {
      this.range = 'Special';
    } else if (spellJson.range.distance.amount) {
      this.range = `${spellJson.range.distance.amount} ${spellJson.range.distance.type}`;
    } else {
      this.range = spellJson.range.distance.type.charAt(0).toUpperCase() + spellJson.range.distance.type.slice(1);
    }

    this.components = Object.keys(spellJson.components).join(', ').toUpperCase();
    const material = spellJson.components['m'];
    if (material) {
      this.components += ` (${typeof material === 'object' ? material.text : material})`;
    }

    const duration = spellJson.duration[0];
    this.duration = '';
    this.concentration = false;
    if (duration.concentration) {
      this.duration += 'Concentration, up to ';
      this.concentration = true;
    }
    if (duration.type == 'timed' && duration.duration) {
      this.duration += `${duration.duration.amount} ${duration.duration.type}`;
      if (duration.duration.amount !== 1) {
        this.duration += 's'; //pluralize units when it's not 1 minute/hour/day
      }
    } else if (duration.type == 'permanent') {
      this.duration += `${duration.ends?.[0] == 'dispel' ? 'Until dispelled' : 'Permanent'}`;
      this.duration += `${duration.ends?.[1] == 'trigger' ? ' or triggered' : ''}`;
    } else {
      this.duration += duration.type;
    }
    if (duration.amount) {
      this.duration += `${duration.amount} `;
    }
    this.duration = this.duration.charAt(0).toUpperCase() + this.duration.slice(1);

    const classList = spellSource?.class?.['XPHB'];
    if (classList) {
      const seen = new Set<string>();
      for (const rawName in classList) {
        const trimmed = rawName.trim();
        const key = trimmed.toLowerCase();
        if (trimmed && !seen.has(key)) {
          seen.add(key);
          this.classes.push(trimmed.charAt(0).toUpperCase() + trimmed.slice(1));
        }
      }
    }
    const subclassList = spellSource?.subclass?.['XPHB'];
    if (subclassList) {
      for (const className in subclassList) {
        const subclasses = subclassList[className]['XPHB'];
        if (subclasses) {
          for (const subclassName in subclasses) {
            this.subclasses.push(`${className} (${subclassName})`);
          }
        }
      }
    }
    this.entries = spellJson.entries;
    this.change = spellJson.change;
    this.changeNote = spellJson.changeNote;
    this.higher = spellJson.entriesHigherLevel?.[0];
    this.ritual = spellJson.meta?.ritual;
    this.hasCaiusNotes =
      Array.isArray(spellJson.entries) &&
      spellJson.entries.some(
        entry =>
          isEntryObject(entry) &&
          entry.type === 'inset' &&
          typeof entry.name === 'string' &&
          entry.name.toLowerCase().includes('caius')
      );
    this.searchText = buildSpellSearchText(this);
  }
}

function buildSpellSearchText(spell: Spell): string {
  return buildSearchText([
    spell.name,
    spell.source || '',
    spell.school?.name || '',
    spell.school?.abbrev || '',
    spell.time || '',
    spell.tableTime || '',
    spell.range || '',
    spell.components || '',
    spell.duration || '',
    ...spell.classes,
    ...spell.subclasses,
    extractEntryText(spell.entries),
    extractEntryText(spell.higher)
  ]);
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
