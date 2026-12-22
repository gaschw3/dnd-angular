import { slugify } from 'src/app/shared/helpers/text';
import { buildSearchText, extractEntryText, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { Entry } from './entry';
import { Trait } from './trait';

export type MonsterType = string | { type: string | { choose: string[] }; tags?: string[]; swarmSize?: string };
export type MonsterAlignment = string | { alignment?: string[]; chance?: number; special?: string };
export type MonsterAc = number | AC;
export type MonsterSpeed = Record<string, number | boolean | { number: number; condition?: string }>;
export type DamageEntry =
  | string
  | { resist?: string[]; immune?: string[]; vulnerable?: string[]; note?: string; special?: string };

// shape of 2023/bestiary.json (fields the app reads)
export interface RawMonster {
  name: string;
  id?: string;
  source: string;
  cr: string;
  size: string | string[];
  type: MonsterType;
  alignment?: MonsterAlignment[];
  ac?: MonsterAc[];
  hp?: HP;
  speed?: MonsterSpeed;
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
  save?: Record<string, string>;
  skill?: Record<string, string>;
  senses?: string[];
  passive: number | string; // some monsters (like companions/summons) have a string like '10 + (PB × 2)'
  languages?: string[];
  conditionImmune?: string[];
  immune?: DamageEntry[];
  resist?: DamageEntry[];
  vulnerable?: DamageEntry[];
  trait?: Trait[];
  spellcasting?: Spellcasting[];
  action?: Action[];
  bonus?: Action[];
  reaction?: Action[];
  legendary?: Action[];
  other?: string;
  hasToken?: boolean;
  token?: { name: string; source: string };
}

export interface Monster extends Omit<RawMonster, 'size'> {
  id: string;
  size: string;
  baseType: string;

  // Normalized display fields populated by normalizeMonster()
  hpText: string;
  acText: string;
  speedText: string;
  savesText: string;
  skillsText: string;
  sensesText: string;
  resistText: string;
  immuneText: string;
  conditionImmuneText: string;
  vulnerableText: string;
  isLegendary: boolean;
  isSpellcaster: boolean;
  searchText: string;
}

interface Action {
  name: string;
  entries: Entry[];
}

interface HP {
  average?: number;
  formula?: string;
  special?: string; // specific hack to work with TCE summons
}

interface AC {
  ac?: number;
  from?: string[];
  condition?: string;
  braces?: boolean;
  special?: string;
}

export interface Spellcasting {
  name: string;
  headerEntries?: string[];
  footerEntries?: string[];
  spells?: Record<string, SpellLevelGroup>; // keyed by name ("first") or number ("1")
  will?: string[];
  daily?: Daily;
}

interface Daily {
  once?: string[];
  twice?: string[];
  thrice?: string[];
}

export interface SpellLevelGroup {
  spells: string[];
  slots?: number;
}

export function normalizeMonster(raw: RawMonster): Monster {
  const size = Array.isArray(raw.size) ? raw.size.join(',') : String(raw.size || 'M');
  const baseType = extractMonsterBaseType(raw.type);
  const hpText = formatMonsterHp(raw.hp);
  const acText = formatMonsterAc(raw.ac);
  const speedText = formatMonsterSpeed(raw.speed);
  const savesText = formatKeyValueMap(raw.save);
  const skillsText = formatKeyValueMap(raw.skill);
  const sensesText = [...(raw.senses ?? []), `passive Perception ${raw.passive}`].join(', ');
  const resistText = formatMonsterDamageList(raw.resist);
  const immuneText = formatMonsterDamageList(raw.immune);
  const vulnerableText = formatMonsterDamageList(raw.vulnerable);
  const conditionImmuneText = (raw.conditionImmune ?? []).map(name => `{@condition ${name}}`).join(', ');
  const typeTags = typeof raw.type !== 'object'
    ? ''
    : Array.isArray(raw.type.tags)
      ? raw.type.tags.join(' ')
      : typeof raw.type.type === 'object' && Array.isArray(raw.type.type.choose)
        ? raw.type.type.choose.join(' ')
        : '';

  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    size,
    baseType,
    hpText,
    acText,
    speedText,
    savesText,
    skillsText,
    sensesText,
    resistText,
    immuneText,
    conditionImmuneText,
    vulnerableText,
    isLegendary: Array.isArray(raw.legendary) && raw.legendary.length > 0,
    isSpellcaster: Array.isArray(raw.spellcasting) && raw.spellcasting.length > 0,
    searchText: buildSearchText([
      raw.name || '',
      raw.source || '',
      raw.cr ? `cr ${raw.cr}` : '',
      baseType,
      typeTags,
      raw.other || '',
      // these can hold {@tag}s, e.g. AC from '{@item plate armor|plate}'
      toPlainSearchText(acText),
      hpText,
      speedText,
      savesText,
      skillsText,
      toPlainSearchText(resistText),
      toPlainSearchText(immuneText),
      toPlainSearchText(vulnerableText),
      Array.isArray(raw.languages) ? toPlainSearchText(raw.languages.join(' ')) : '',
      Array.isArray(raw.senses) ? raw.senses.join(' ') : '',
      Array.isArray(raw.conditionImmune) ? raw.conditionImmune.join(' ') : '',
      extractEntryText(raw.trait),
      extractEntryText(raw.spellcasting),
      extractEntryText(raw.action),
      extractEntryText(raw.bonus),
      extractEntryText(raw.reaction),
      extractEntryText(raw.legendary)
    ])
  };
}

function extractMonsterBaseType(type: MonsterType | undefined): string {
  if (!type) {
    return '';
  }
  if (typeof type === 'string') {
    return type.toLowerCase();
  }
  if (typeof type.type === 'string') {
    return type.type.toLowerCase();
  }
  return '';
}

function formatMonsterHp(hp: HP | undefined): string {
  if (!hp) {
    return '';
  }
  if (hp.average) {
    return hp.formula ? `${hp.average} (${hp.formula})` : String(hp.average);
  }
  return hp.special || '';
}

function formatMonsterAc(acList: MonsterAc[] | undefined): string {
  if (!Array.isArray(acList) || acList.length === 0) {
    return '';
  }
  return acList
    .map(entry => {
      if (typeof entry === 'object' && entry !== null) {
        // special case for spell summons from TCE, working this in as a backwards compatible patch because of how the source JSON did it
        if (entry.special) {
          return entry.special;
        }
        const details = [
          Array.isArray(entry.from) ? entry.from.join(', ') : entry.from,
          entry.condition
        ]
          .filter(Boolean)
          .join(' ');
        return details ? `${entry.ac} (${details})` : String(entry.ac ?? '');
      }
      return String(entry);
    })
    .filter(Boolean)
    .join(', ');
}

function formatMonsterSpeed(speed: MonsterSpeed | undefined): string {
  if (!speed || typeof speed !== 'object') {
    return '';
  }
  return Object.entries(speed)
    .map(([key, val]) => {
      if (typeof val === 'object' && val !== null) {
        return `${key} ${val.number} ft.${val.condition ? ' ' + val.condition : ''}`;
      }
      return `${key} ${val} ft.`;
    })
    .join(', ');
}

function formatKeyValueMap(map: Record<string, string> | undefined): string {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    return '';
  }
  return Object.entries(map)
    .map(([k, v]) => `${capitalizeWords(k)} ${v}`)
    .join(', ');
}

function formatMonsterDamageList(list?: DamageEntry[]): string {
  if (!Array.isArray(list) || list.length === 0) {
    return '';
  }
  return list
    .map(entry => {
      if (typeof entry === 'string') {
        return entry;
      }
      if (entry && typeof entry === 'object') {
        if (entry.special) {
          return entry.special;
        }
        const vals = (entry.resist ?? entry.immune ?? entry.vulnerable ?? []).join(', ');
        return entry.note ? `${vals} ${entry.note}`.trim() : vals;
      }
      return '';
    })
    .filter(Boolean)
    .join('; ');
}

function capitalizeWords(text: string): string {
  return text.replace(/\b[a-z]/g, ch => ch.toUpperCase());
}
