import { slugify } from 'src/app/shared/helpers/text';
import { buildSearchText, capitalize, extractEntryText, titleCase, titlecaseExcept } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

export const ITEM_KINDS = ['weapons', 'armor', 'potions', 'wands', 'rings', 'wondrous', 'gear', 'mounts', 'treasure'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const ITEM_RARITIES = ['none', 'common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'] as const;

export function raritySlug(rarity: string): string {
  const normalized = rarity.trim().toLowerCase();
  return normalized !== 'none' && (ITEM_RARITIES as readonly string[]).includes(normalized)
    ? normalized.replace(/\s+/g, '-')
    : 'other';
}

export interface MountSpeed {
  walk?: number;
  fly?: number;
  swim?: number;
}

// shape of 2024/items.json
export interface RawItem {
  name: string;
  aliases?: string[]; // other names global search finds it by
  id?: string;
  type?: string;
  entries?: Entry[];
  source: string;
  value?: number;
  weight?: number;
  reqAttune?: boolean | string;
  dmg1?: string;
  dmgType?: string;
  dmg2?: string;
  ac?: string | number;
  speed?: number | MountSpeed; // mounts
  carryingCapacity?: number; //mounts, in lbs.
  vehSpeed?: number; // mph
  vehAc?: number;
  vehHp?: number;
  vehDmgThresh?: number;
  crew?: number;
  crewMin?: number;
  crewMax?: number;
  capPassenger?: number;
  capCargo?: number; // tons
  rarity?: string;
  consumable?: boolean; // used up for good, whether in one go or a few
  hidden?: boolean; // hidden from table and search; only reachable by link
  items?: string[]; // names of the items in a group, like Artisan's Tools
  wondrous?: boolean;
  staff?: boolean;
  charges?: number;
  recharge?: string; // when charges come back, like 'dawn'
  // like '+1'; only bonuses that always apply while the item is in use
  bonusWeapon?: string; // attack and damage
  bonusWeaponAttack?: string;
  bonusWeaponDamage?: string;
  bonusAc?: string;
  bonusSpellAttack?: string;
  bonusSpellSaveDc?: string;
  bonusSavingThrow?: string;
  strength?: string; // needed to wear the armor at full speed
  stealth?: boolean; // the armor gives disadvantage
  poison?: boolean;
  poisonTypes?: string[];
  weaponCategory?: string;
  baseItem?: string;
  property?: string[];
  range?: string;
  change?: string;
  changeNote?: string;
}

export interface Item extends Omit<RawItem, 'change'> {
  id: string;
  rarity: string;
  consumable: boolean;
  hidden: boolean;
  change?: ChangeType;

  // display fields filled in by normalizeItem()
  plainName: string;
  hasHtmlName: boolean;
  kind: ItemKind;
  isMagic: boolean; // has a rarity; gems and art, whose rarity varies, don't count
  typeLabel: string;
  tableType: string; // shorter, for the item table
  rarityLabel: string; // empty for mundane items
  raritySlug: string; // empty for mundane items; drives the rarity colour classes
  subtitleText: string; // "Wondrous Item, Rare (requires attunement)" or "Potion, Common, Consumable"
  acText: string;
  damageText: string;
  bonusText: string;
  chargesText: string;
  poisonText: string;
  speedText: string; // empty except mount
  vehicleStats: { label: string; value: string }[]; // empty except ship or skyship
  valueAmount: number;
  valueUnit: 'op' | 'gp' | 'sp' | 'cp' | '';
  valueFormatted: string; // 'Varies' for groups and treasure, empty for anything else without a price
  valueClass: string; // coin color, or a dull text for 'Varies'
  valueSort: number; // no price, then 'Varies', then by gp
  raritySort: number;
  searchText: string;
}

// weapons and armor that can name the item they're based on
const BASE_ITEM_TYPES = new Set(['M', 'R', 'LA', 'MA', 'HA', 'S']);

// scrolls, and anything eaten, drunk or thrown; the mundane ones are gear
const POTION_TYPES = new Set(['P', 'SC', 'EXP', 'FD']);

const KIND_BY_TYPE: Record<string, ItemKind> = {
  M: 'weapons',
  R: 'weapons',
  A: 'weapons',
  WEN: 'weapons',
  LA: 'armor',
  MA: 'armor',
  HA: 'armor',
  S: 'armor',
  AEN: 'armor',
  WD: 'wands',
  RD: 'wands',
  RG: 'rings',
  MNT: 'mounts',
  TAH: 'mounts',
  AIR: 'mounts',
  VEH: 'mounts',
  SHP: 'mounts',
  $: 'treasure'
};

const BONUS_LABELS = [
  ['bonusWeapon', 'attack and damage'],
  ['bonusWeaponAttack', 'attack'],
  ['bonusWeaponDamage', 'damage'],
  ['bonusAc', 'AC'],
  ['bonusSpellAttack', 'spell attack'],
  ['bonusSpellSaveDc', 'spell save DC'],
  ['bonusSavingThrow', 'saves']
] as const;

const POTION_NAME = /^(potion|elixir|philter|oil) of /i;

const DAMAGE_TYPE: Record<string, string> = {
  B: 'bludgeoning',
  P: 'piercing',
  S: 'slashing',
  Y: 'psychic'
};

const ITEM_PROPS: Record<string, string> = {
  A: 'ammunition',
  F: 'finesse',
  '2H': 'two-handed',
  L: 'light',
  H: 'heavy',
  R: 'reach',
  S: 'special',
  LD: 'loading',
  V: 'versatile'
};

// items.json opens with the price scale, which has no name and isn't an item
export function isItem(entry: Partial<RawItem>): entry is RawItem {
  return !!entry.name;
}

export function normalizeItem(raw: RawItem): Item {
  const plainName = String(raw.name || '').replace(/<[^>]+>/g, '').trim();
  const rarity = String(raw.rarity || 'none').toLowerCase().trim() || 'none';
  const isMundane = rarity === 'none';
  const typeLabel = formatItemType(raw);
  const { valueAmount, valueUnit, valueFormatted: price } = formatItemValue(raw.value);
  const priceVaries = !price && (rarity === 'varies' || !!raw.items?.length);
  const valueFormatted = priceVaries ? 'Varies' : price;

  const rarityLabel = isMundane ? '' : titleCase(rarity);
  const subtitleText = formatItemSubtitle(raw, typeLabel, rarityLabel);
  const damageText = formatItemDamage(raw);
  const poisonText = capitalize((raw.poisonTypes ?? []).join(', '));

  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    change: normalizeChangeType(raw.change),
    changeNote: raw.changeNote,
    plainName,
    hasHtmlName: String(raw.name || '').includes('<'),
    rarity,
    consumable: !!raw.consumable,
    hidden: !!raw.hidden,
    kind: classifyItem(raw, isMundane),
    isMagic: !isMundane && rarity !== 'varies',
    typeLabel,
    tableType: formatTableType(raw, typeLabel),
    rarityLabel,
    raritySlug: isMundane ? '' : raritySlug(rarity),
    subtitleText,
    acText: formatArmorClass(raw),
    damageText,
    bonusText: formatBonuses(raw),
    chargesText: raw.charges ? `${raw.charges}${raw.recharge ? `, regains at ${raw.recharge}` : ''}` : '',
    poisonText,
    speedText: formatMountSpeed(raw.speed),
    vehicleStats: formatVehicleStats(raw),
    valueAmount,
    valueUnit,
    valueFormatted,
    valueClass: priceVaries ? 'text--varies' : valueUnit && `text--${valueUnit}`,
    valueSort: raw.value || (priceVaries ? 0 : -1),
    raritySort: getRaritySort(rarity),
    searchText: buildSearchText([
      plainName,
      raw.source || '',
      rarity !== 'none' ? rarity : '',
      subtitleText,
      damageText,
      poisonText,
      valueFormatted,
      raw.ac ? `AC ${raw.ac}` : '',
      extractEntryText(raw.entries)
    ])
  };
}

function classifyItem(item: RawItem, isMundane: boolean): ItemKind {
  const type = item.type ?? '';
  // the mundane staves are spellcasting focuses
  if (item.staff && type !== 'SCF') {
    return 'wands';
  }
  if (KIND_BY_TYPE[type]) {
    return KIND_BY_TYPE[type];
  }
  if (item.wondrous) {
    return 'wondrous';
  }
  return !isMundane && POTION_TYPES.has(type) ? 'potions' : 'gear';
}

function formatItemType(item: RawItem): string {
  if (item.staff && item.type !== 'SCF') {
    return 'Staff';
  }
  // P is mostly potions, plus poisons, herbs, grenades and feather tokens
  if (item.type === 'P') {
    return item.wondrous ? 'Wondrous item' : !item.poison && POTION_NAME.test(item.name) ? 'Potion' : 'Consumable';
  }

  let info = '';
  if (item.wondrous && item.type) {
    info += 'Wondrous item, ';
  } else if (item.wondrous) {
    return 'Wondrous item';
  }

  switch (item.type) {
    case 'M': {
      if (item.weaponCategory && item.baseItem) {
        info += `${item.weaponCategory} melee weapon (${item.baseItem})`;
      } else if (item.weaponCategory) {
        info += `${item.weaponCategory} melee weapon`;
      } else if (item.baseItem) {
        info += `melee weapon (${item.baseItem})`;
      }
      break;
    }
    case 'R': {
      if (item.weaponCategory && item.baseItem) {
        info += `${item.weaponCategory} ranged weapon (${item.baseItem})`;
      } else if (item.weaponCategory) {
        info += `${item.weaponCategory} ranged weapon`;
      } else if (item.baseItem) {
        info += `ranged weapon (${item.baseItem})`;
      }
      break;
    }
    case 'HA':
    case 'MA':
    case 'LA': {
      info += item.baseItem ? `${typeTable[item.type]} (${item.baseItem})` : typeTable[item.type];
      break;
    }
    default: {
      info += (item.type && typeTable[item.type]) || '';
      break;
    }
  }

  return capitalize(info);
}

// magic weapons and armor go by their base item, like 'Longsword'; other weapons are just 'Martial Melee'
function formatTableType(item: RawItem, typeLabel: string): string {
  const base = !item.staff && BASE_ITEM_TYPES.has(item.type ?? '') ? item.baseItem : '';
  return titleCase(base || typeLabel.replace(/^Wondrous item, | weapon$/g, ''));
}

function formatItemSubtitle(item: RawItem, typeLabel: string, rarityLabel: string): string {
  const base = titlecaseExcept([typeLabel, rarityLabel].filter(Boolean).join(', '));
  const consumable = item.consumable && typeLabel !== 'Consumable' ? 'Consumable' : '';
  return [[base, formatAttunement(item.reqAttune)].filter(Boolean).join(' '), consumable].filter(Boolean).join(', ');
}

function formatAttunement(reqAttune: RawItem['reqAttune']): string {
  if (!reqAttune) {
    return '';
  }
  return reqAttune === true || reqAttune === 'true' ? '(requires attunement)' : `(requires attunement ${reqAttune})`;
}

function formatArmorClass(item: RawItem): string {
  if (!item.ac) {
    return '';
  }
  switch (item.type) {
    case 'LA':
      return `${item.ac} + Dex`;
    case 'MA':
      return `${item.ac} + Dex (max 2)`;
    case 'S':
      return `+${item.ac}`;
    default:
      return String(item.ac);
  }
}

// '+2 attack and damage, AC'; anything with a different bonus follows after a semicolon
function formatBonuses(item: RawItem): string {
  const byAmount = new Map<string, string[]>();
  for (const [key, label] of BONUS_LABELS) {
    const amount = item[key];
    if (amount) {
      byAmount.set(amount, [...(byAmount.get(amount) ?? []), label]);
    }
  }
  return [...byAmount].map(([amount, labels]) => `${amount} ${labels.join(', ')}`).join('; ');
}

function formatItemDamage(item: RawItem): string {
  if (!item.dmg1) {
    return '';
  }
  let dmgString = `${item.dmg1} ${(item.dmgType && DAMAGE_TYPE[item.dmgType]) || item.dmgType || ''}`.trim();
  if (Array.isArray(item.property) && item.property.length) {
    const properties: string[] = item.property
      .map(element => {
        switch (element) {
          case 'A':
            return `ammunition (${item.range})`;
          case 'T':
            return `thrown (${item.range})`;
          case 'V':
            return `versatile (${item.dmg2})`;
          default:
            return ITEM_PROPS[element] || '';
        }
      })
      .filter(Boolean);
    if (properties.length) {
      dmgString += ` — ${properties.join(', ')}`;
    }
  }
  return dmgString;
}

function formatMountSpeed(speed: RawItem['speed']): string {
  if (!speed) {
    return '';
  }
  const { walk, fly, swim } = typeof speed === 'number' ? { walk: speed } as MountSpeed : speed;
  return [
    walk ? `${walk} ft.` : '',
    fly ? `fly ${fly} ft.` : '',
    swim ? `swim ${swim} ft.` : ''
  ].filter(Boolean).join(', ');
}

function formatVehicleStats(item: RawItem): { label: string; value: string }[] {
  const crew = item.crewMin && item.crewMax ? `${item.crewMin}–${item.crewMax}` : item.crew;
  return [
    { label: 'Speed', value: item.vehSpeed ? `${item.vehSpeed} mph` : '' },
    { label: 'AC', value: String(item.vehAc ?? '') },
    { label: 'HP', value: String(item.vehHp ?? '') },
    { label: 'Damage Threshold', value: String(item.vehDmgThresh ?? '') },
    { label: 'Crew', value: String(crew ?? '') },
    { label: 'Passengers', value: String(item.capPassenger ?? '') },
    { label: 'Cargo', value: item.capCargo ? `${item.capCargo} ${item.capCargo === 1 ? 'ton' : 'tons'}` : '' }
  ].filter(stat => stat.value);
}

function formatItemValue(value?: number): {
  valueAmount: number;
  valueUnit: 'op' | 'gp' | 'sp' | 'cp' | '';
  valueFormatted: string;
} {
  if (!value) {
    return { valueAmount: 0, valueUnit: '', valueFormatted: '' };
  }
  if (value / 1000000000 >= 1) {
    const amt = Math.max(1, Math.round(value / 100000000000));
    return { valueAmount: amt, valueUnit: 'op', valueFormatted: `${amt.toLocaleString('en-US')} op` };
  }
  if (value / 100 >= 1) {
    const amt = value / 100;
    return { valueAmount: amt, valueUnit: 'gp', valueFormatted: `${amt.toLocaleString('en-US')} gp` };
  }
  if (value / 10 >= 1) {
    const amt = value / 10;
    return { valueAmount: amt, valueUnit: 'sp', valueFormatted: `${amt.toLocaleString('en-US')} sp` };
  }
  return { valueAmount: value, valueUnit: 'cp', valueFormatted: `${value.toLocaleString('en-US')} cp` };
}

function getRaritySort(rarity: string): number {
  const index = (ITEM_RARITIES as readonly string[]).indexOf(rarity);
  return index >= 0 ? index : 0.5; // 'varies' goes between none and common
}

// translation table used to create item types
const typeTable: Record<string, string> = {
  G: 'adventuring gear',
  TG: 'trade good',
  FD: 'food & drink',
  TAH: 'tack & harness',
  AT: "artisan's tools",
  GS: 'gaming set',
  T: 'tool',
  INS: 'musical instrument',
  MNT: 'mount',
  AIR: 'vehicle (air)',
  VEH: 'vehicle (land)',
  SHP: 'vehicle (water)',
  $: 'treasure',
  M: 'melee weapon',
  R: 'ranged weapon',
  A: 'ammunition',
  LA: 'light armor',
  MA: 'medium armor',
  HA: 'heavy armor',
  RG: 'ring',
  RD: 'rod',
  WD: 'wand',
  S: 'shield',
  SCF: 'spellcasting focus',
  AEN: 'armor enchantment',
  WEN: 'weapon enchantment',
  SC: 'scroll',
  EXP: 'explosive',
  WON: 'wondrous item',
  OTH: 'other',
  SB: 'spellbook'
};
