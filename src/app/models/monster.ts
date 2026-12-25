import { slugify } from 'src/app/shared/helpers/text';
import { buildSearchText, capitalize, extractEntryText, titlecaseExcept, toPlainSearchText } from 'src/app/shared/helpers/format.utils';
import { Entry } from './entry';

export type MonsterType = string | { type: string | { choose: string[] }; tags?: string[]; swarmSize?: string };
export type MonsterAlignment = string | { alignment?: string[]; chance?: number; special?: string };
export type MonsterAc = number | AC;
export type MonsterSpeed = Record<string, number | { number: number; condition?: string }>;
export type DamageEntry =
  | string
  | { resist?: string[]; immune?: string[]; vulnerable?: string[]; conditionImmune?: string[]; note?: string; special?: string };

// one entry of a 2026/bestiary/<book>.json file, written by scripts/convert-bestiary.mjs
export interface RawMonster {
  name: string;
  aliases?: string[]; // other names global search finds it by
  source: string;
  cr: string;
  crNote?: string; // "24 in lair", when it has a second rating
  xpLair?: number;
  size: string[];
  type?: MonsterType; // missing for forms that keep PC type
  notes?: string[]; // for forms that keep PC statistics
  alignment?: MonsterAlignment[];
  ac: MonsterAc[];
  hp: HP;
  speed: MonsterSpeed;
  initiative?: number; // if something besides DEX is added
  str?: number; // forms that use PC scores have none
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  cha?: number;
  save?: Record<string, string>;
  skill?: Record<string, string>;
  senses?: string[];
  passive?: number;
  languages?: string[];
  gear?: string[];
  conditionImmune?: DamageEntry[];
  immune?: DamageEntry[];
  resist?: DamageEntry[];
  vulnerable?: DamageEntry[];
  trait?: Action[];
  spellcasting?: Spellcasting[];
  action?: Action[];
  bonus?: Action[];
  reaction?: Action[];
  legendary?: Action[];
  legendaryHeader?: string[]; // only when it isn't the usual text
  legendaryUses?: string; // "3, or 4 in lair"
  mythic?: Action[];
  mythicHeader?: string[];
  variant?: Entry[];
  hasToken: boolean;
  hasLore?: boolean; // has an entry in the lore JSONs
}

export interface Monster extends RawMonster {
  id: string;
  crLabel: string; // "23 (24 in lair)"
  baseTypes: string[]; // more than one when the summoner picks

  // Normalized display fields populated by normalizeMonster()
  hpText: string;
  acText: string;
  speedText: string;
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

export interface Action {
  name: string;
  entries: Entry[];
}

// summons and forms spell theirs out, since it depends on you
type HP = { average: number; formula: string } | { special: string };

type AC = { ac: number; from?: string[]; condition?: string } | { special: string };

export interface Spellcasting {
  name: string;
  headerEntries?: string[];
  footerEntries?: string[];
  rows: SpellRow[];
}

// "At will", "2/day each", "3rd level (3 slots)"...
export interface SpellRow {
  label: string;
  spells: string[];
}

export function normalizeMonster(raw: RawMonster): Monster {
  const crLabel = raw.crNote ? `${raw.cr} (${raw.crNote})` : raw.cr;
  const baseTypes = extractMonsterBaseTypes(raw.type);
  const hpText = formatMonsterHp(raw.hp);
  const acText = formatMonsterAc(raw.ac);
  const speedText = formatMonsterSpeed(raw.speed);
  const skillsText = formatKeyValueMap(raw.skill);
  const passiveText = raw.passive === undefined ? [] : [`Passive Perception ${raw.passive}`];
  const sensesText = [...(raw.senses?.length ? [raw.senses.map(capitalize).join(', ')] : []), ...passiveText].join('; ');
  const resistText = formatMonsterDamageList(raw.resist);
  const immuneText = formatMonsterDamageList(raw.immune);
  const vulnerableText = formatMonsterDamageList(raw.vulnerable);
  const conditionImmuneText = formatConditionImmunities(raw.conditionImmune);
  const typeTags = typeof raw.type === 'object' ? (raw.type.tags ?? []).join(' ') : '';

  return {
    ...raw,
    id: slugify(raw.name),
    crLabel,
    baseTypes,
    hpText,
    acText,
    speedText,
    skillsText,
    sensesText,
    resistText,
    immuneText,
    conditionImmuneText,
    vulnerableText,
    isLegendary: Boolean(raw.legendary?.length),
    isSpellcaster: Boolean(raw.spellcasting?.length),
    searchText: buildSearchText([
      raw.name,
      raw.source,
      `cr ${crLabel}`,
      baseTypes.join(' '),
      typeTags,
      // these can hold {@tag}s, e.g. AC from '{@item plate armor|plate}'
      toPlainSearchText(acText),
      hpText,
      speedText,
      formatKeyValueMap(raw.save),
      skillsText,
      toPlainSearchText(resistText),
      toPlainSearchText(immuneText),
      toPlainSearchText(vulnerableText),
      toPlainSearchText((raw.languages ?? []).join(' ')),
      (raw.senses ?? []).join(' '),
      toPlainSearchText(conditionImmuneText),
      toPlainSearchText((raw.gear ?? []).join(' ')),
      extractEntryText(raw.trait),
      extractEntryText(raw.spellcasting),
      extractEntryText(raw.action),
      extractEntryText(raw.bonus),
      extractEntryText(raw.reaction),
      extractEntryText(raw.legendary),
      extractEntryText(raw.mythic),
      extractEntryText(raw.variant)
    ])
  };
}

function extractMonsterBaseTypes(type: MonsterType | undefined): string[] {
  if (!type) {
    return [];
  }
  const base = typeof type === 'string' ? type : type.type;
  return (typeof base === 'string' ? [base] : base.choose).map(name => name.toLowerCase());
}

function formatMonsterHp(hp: HP): string {
  return 'special' in hp ? hp.special : `${hp.average} (${hp.formula})`;
}

function formatMonsterAc(acList: MonsterAc[]): string {
  return acList
    .map(entry => {
      if (typeof entry === 'number') {
        return String(entry);
      }
      if ('special' in entry) {
        return entry.special;
      }
      const details = [entry.from?.join(', '), entry.condition].filter(Boolean).join(' ');
      return details ? `${entry.ac} (${details})` : String(entry.ac);
    })
    .join(', ');
}

function formatMonsterSpeed(speed: MonsterSpeed): string {
  return Object.entries(speed)
    .map(([key, val]) => {
      const kind = key === 'walk' ? '' : `${capitalize(key)} `;
      if (typeof val === 'object') {
        return `${kind}${val.number} ft.${val.condition ? ' ' + val.condition : ''}`;
      }
      return `${kind}${val} ft.`;
    })
    .join(', ');
}

function formatKeyValueMap(map: Record<string, string> = {}): string {
  return Object.entries(map)
    .map(([k, v]) => `${titlecaseExcept(k)} ${v}`)
    .join(', ');
}

// "Cold, Fire; Bludgeoning, Piercing, Slashing from nonmagical attacks"
function formatMonsterDamageList(list: DamageEntry[] = []): string {
  const plain = list.filter(entry => typeof entry === 'string').map(capitalize).join(', ');
  const qualified = list
    .filter(entry => typeof entry !== 'string')
    .map(entry => {
      const types = (entry.resist ?? entry.immune ?? entry.vulnerable ?? []).map(capitalize).join(', ');
      return entry.special ?? [types, entry.note].filter(Boolean).join(' ');
    });
  return [plain, ...qualified].filter(Boolean).join('; ');
}

// "charmed", or { conditionImmune: ['charmed'], note: '(with Mind Blank)' }
function formatConditionImmunities(list: DamageEntry[] = []): string {
  const link = (name: string) => `{@condition ${capitalize(name)}}`;
  return list
    .map(entry =>
      typeof entry === 'string' ? link(entry) : [(entry.conditionImmune ?? []).map(link).join(', '), entry.note].filter(Boolean).join(' ')
    )
    .join(', ');
}
