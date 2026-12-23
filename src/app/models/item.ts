import { slugify } from 'src/app/shared/helpers/text';
import { buildSearchText, capitalize, extractEntryText, titleCase } from 'src/app/shared/helpers/format.utils';
import { ChangeType, normalizeChangeType } from './change';
import { Entry } from './entry';

export type ItemCategory = 'magic' | 'weapons' | 'armor' | 'normal' | 'treasure';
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
  hidden?: boolean; // hidden from table and search; only reachable by link
  items?: string[]; // names of the items in a group, like Artisan's Tools
  wondrous?: boolean;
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
  hidden: boolean;
  change?: ChangeType;

  // display fields filled in by normalizeItem()
  plainName: string;
  hasHtmlName: boolean;
  category: ItemCategory;
  typeLabel: string;
  rarityLabel: string; // empty for mundane items
  raritySlug: string; // empty for mundane items; drives the rarity colour classes
  attunementLabel: string; // empty when attunement isn't needed
  damageText: string;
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

const ARMOR_TYPES = new Set(['LA', 'MA', 'HA', 'S']);
const WEAPON_TYPES = new Set(['M', 'R']);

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

  const subtitleText = [typeLabel, formatItemRarity(rarity, raw.reqAttune)].filter(Boolean).join(', ');
  const damageText = formatItemDamage(raw);

  return {
    ...raw,
    id: raw.id || slugify(raw.name),
    change: normalizeChangeType(raw.change),
    changeNote: raw.changeNote,
    plainName,
    hasHtmlName: String(raw.name || '').includes('<'),
    rarity,
    hidden: !!raw.hidden,
    category: classifyItemCategory(raw.type, rarity),
    typeLabel,
    rarityLabel: isMundane ? '' : titleCase(rarity),
    raritySlug: isMundane ? '' : raritySlug(rarity),
    attunementLabel: formatAttunement(raw.reqAttune),
    damageText,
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
      valueFormatted,
      raw.ac ? `AC ${raw.ac}` : '',
      extractEntryText(raw.entries)
    ])
  };
}

function classifyItemCategory(type: string | undefined, rarity: string): ItemCategory {
  const isTreasure = type ? type.includes('$') : false;
  if (isTreasure) {
    return 'treasure';
  }
  const isNoneRarity = !rarity || rarity.includes('none');
  if (!isNoneRarity) {
    return 'magic';
  }
  if (type && WEAPON_TYPES.has(type)) {
    return 'weapons';
  }
  if (type && ARMOR_TYPES.has(type)) {
    return 'armor';
  }
  return 'normal';
}

function formatItemType(item: RawItem): string {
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

function formatItemRarity(rarity: string, reqAttune: RawItem['reqAttune']): string {
  let text = rarity && rarity !== 'none' ? rarity : '';
  if (reqAttune) {
    if (reqAttune === true || reqAttune === 'true') {
      text += ' (requires attunement)';
    } else {
      text += ` (requires attunement ${reqAttune})`;
    }
  }
  return text.trim();
}

function formatAttunement(reqAttune: RawItem['reqAttune']): string {
  if (!reqAttune) {
    return '';
  }
  return reqAttune === true || reqAttune === 'true' ? 'Required' : capitalize(String(reqAttune));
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
  P: 'consumable',
  SC: 'consumable',
  EXP: 'consumable',
  WON: 'wondrous item',
  OTH: 'other',
  SB: 'spellbook'
};
