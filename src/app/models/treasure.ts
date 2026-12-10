// Valuables (trade goods, gemstones, art objects) and the treasure trove rules for rolling a hoard of them.
// Each valuable's value and appraisal ranges come from its item entry's "Valuation" table in 2024/items.json,
// flavour names from brew/treasures.json; the trove tables below aren't in the data anywhere else.

import { parseRoll, rollDice } from 'src/app/shared/dice/dice';
import { capitalize } from 'src/app/shared/helpers/format.utils';
import { Entry, EntryObject } from './entry';

export const VALUABLE_KINDS = ['tradeGoods', 'gemstones', 'artObjects'] as const;
export type ValuableKind = (typeof VALUABLE_KINDS)[number];

export const VALUABLE_RARITIES = ['common', 'uncommon', 'rare', 'veryRare', 'legendary'] as const;
export type ValuableRarity = (typeof VALUABLE_RARITIES)[number];

export type ValuableQuality = 'inferior' | 'normal' | 'superior';

export interface ValuableKindInfo {
  itemName: string; // the item entry holding its valuation table
  singular: string;
}

export const VALUABLE_KIND_INFO: Record<ValuableKind, ValuableKindInfo> = {
  tradeGoods: { itemName: 'Trade Goods', singular: 'Trade Good' },
  gemstones: { itemName: 'Gemstones', singular: 'Gemstone' },
  artObjects: { itemName: 'Art Objects', singular: 'Art Object' }
};

export const RARITY_LABELS: Record<ValuableRarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  veryRare: 'Very Rare',
  legendary: 'Legendary'
};

// matches the item rarity colour classes, e.g. item-rarity-very-rare
export const RARITY_SLUGS: Record<ValuableRarity, string> = {
  common: 'common',
  uncommon: 'uncommon',
  rare: 'rare',
  veryRare: 'very-rare',
  legendary: 'legendary'
};

export const QUALITY_FACTORS: Record<ValuableQuality, number> = {
  inferior: 0.5,
  normal: 1,
  superior: 2
};

// Money is counted in copper pieces throughout, so halving a value never leaves a fraction
export type Coin = 'gp' | 'sp' | 'cp';
export const COIN_CP: Record<Coin, number> = { gp: 100, sp: 10, cp: 1 };

export interface MoneyRange {
  min: number; // cp
  max: number; // cp
}

export interface Valuation {
  formula: string; // the dice, e.g. '2d6 * 5'
  multiplier: number; // parsed from the formula's trailing multiplier, 1 when none
  unit: Coin; // what the dice count in
  average: number; // cp
  tight: MoneyRange;
  loose: MoneyRange;
}

export type ValuationTables = Record<ValuableKind, Record<ValuableRarity, Valuation>>;
export type TreasureNames = Record<ValuableKind, Record<ValuableRarity, string[]>>;

// what players are told about an item's worth, by how well they know it
export interface Appraisals {
  loose: MoneyRange; // they don't know the object
  average: number; // cp; they know it but have no relevant skill
  tight: MoneyRange; // they have a relevant skill
}

export interface TroveTier {
  id: string;
  name: string;
  minLevel: number;
  maxLevel?: number; // open-ended for the top tier
  troveDice: number;
  coinMultiplier: number; // coins are the coin dice × this many coinUnit
  coinUnit: Coin;
  rarities: readonly ValuableRarity[]; // indexed by a d6 roll minus one
}

export const TROVE_TIERS: readonly TroveTier[] = [
  { id: 'apprentice', name: 'Apprentice', minLevel: 1, maxLevel: 2, troveDice: 2, coinMultiplier: 25, coinUnit: 'sp',
    rarities: ['common', 'common', 'common', 'common', 'common', 'uncommon'] },
  { id: 'journeyman', name: 'Journeyman', minLevel: 3, maxLevel: 5, troveDice: 3, coinMultiplier: 5, coinUnit: 'gp',
    rarities: ['common', 'common', 'uncommon', 'uncommon', 'uncommon', 'rare'] },
  { id: 'adventurer', name: 'Adventurer', minLevel: 6, maxLevel: 8, troveDice: 3, coinMultiplier: 10, coinUnit: 'gp',
    rarities: ['common', 'common', 'uncommon', 'uncommon', 'rare', 'rare'] },
  { id: 'veteran', name: 'Veteran', minLevel: 9, maxLevel: 11, troveDice: 4, coinMultiplier: 25, coinUnit: 'gp',
    rarities: ['common', 'uncommon', 'rare', 'rare', 'rare', 'veryRare'] },
  { id: 'champion', name: 'Champion', minLevel: 12, maxLevel: 14, troveDice: 4, coinMultiplier: 100, coinUnit: 'gp',
    rarities: ['uncommon', 'rare', 'rare', 'veryRare', 'veryRare', 'veryRare'] },
  { id: 'heroic', name: 'Hero', minLevel: 15, maxLevel: 17, troveDice: 5, coinMultiplier: 250, coinUnit: 'gp',
    rarities: ['rare', 'rare', 'veryRare', 'veryRare', 'veryRare', 'legendary'] },
  { id: 'legendary', name: 'Legend', minLevel: 18, troveDice: 5, coinMultiplier: 500, coinUnit: 'gp',
    rarities: ['rare', 'veryRare', 'veryRare', 'legendary', 'legendary', 'legendary'] }
];

export interface TroveStyle {
  id: string;
  name: string;
  shortName: string; // for the mix chips
  kinds: readonly ValuableKind[]; // indexed by a d6 roll minus one
}

export const TROVE_STYLES: readonly TroveStyle[] = [
  { id: 'balanced', name: 'Balanced', shortName: 'Balanced',
    kinds: ['tradeGoods', 'tradeGoods', 'gemstones', 'gemstones', 'artObjects', 'artObjects'] },
  { id: 'trade-goods', name: 'More Trade Goods', shortName: 'More Goods',
    kinds: ['tradeGoods', 'tradeGoods', 'tradeGoods', 'gemstones', 'gemstones', 'artObjects'] },
  { id: 'gemstones', name: 'More Gemstones', shortName: 'More Gems',
    kinds: ['tradeGoods', 'gemstones', 'gemstones', 'gemstones', 'artObjects', 'artObjects'] },
  { id: 'art-objects', name: 'More Art Objects', shortName: 'More Art',
    kinds: ['tradeGoods', 'gemstones', 'gemstones', 'artObjects', 'artObjects', 'artObjects'] }
];

// the dice behind a hoard item, so the DM can see how it came out
export interface TroveItemDice {
  quality: number[]; // one die, or two when the first came up 1
  kind: number;
  rarity: number;
}

export interface TreasureItem {
  kind: ValuableKind;
  rarity: ValuableRarity;
  quality: ValuableQuality;
  name: string; // flavour name; empty when there's no list for the kind and rarity
  formula: string;
  multiplier: number;
  unit: Coin;
  valueDice: number[];
  baseValue: number; // cp, as rolled before quality
  value: number; // cp
  troveDice?: TroveItemDice;
}

export interface TroveCoins {
  dice: number[];
  multiplier: number;
  unit: Coin;
  total: number; // cp
}

export interface Trove {
  tier: TroveTier;
  style: TroveStyle;
  coins?: TroveCoins; // absent when no dice went to coins
  itemDice: number[];
  items: TreasureItem[];
}

export interface TroveOptions {
  tier: TroveTier;
  style: TroveStyle;
  coinDice: number; // the rest of the tier's trove dice go to items
}

export type Random = () => number;

const d6 = (random: Random) => Math.floor(random() * 6) + 1;

export function rollCoins(diceCount: number, multiplier: number, unit: Coin, random: Random = Math.random): TroveCoins {
  const dice = Array.from({ length: diceCount }, () => d6(random));
  const total = sum(dice) * multiplier * COIN_CP[unit];
  return { dice, multiplier, unit, total };
}

export function rollTrove(
  options: TroveOptions,
  tables: ValuationTables,
  names: TreasureNames,
  random: Random = Math.random,
  usedNames: Set<string> = new Set<string>()
): Trove {
  const { tier, style } = options;
  const coinDice = Math.min(Math.max(0, Math.floor(options.coinDice)), tier.troveDice);
  const trove: Trove = { tier, style, itemDice: [], items: [] };

  if (coinDice > 0) {
    trove.coins = rollCoins(coinDice, tier.coinMultiplier, tier.coinUnit, random);
  }

  trove.itemDice = Array.from({ length: tier.troveDice - coinDice }, () => d6(random));
  for (let i = 0; i < sum(trove.itemDice); i++) {
    // a 1 on the quality die makes the item inferior or superior; a second die says which
    const quality = [d6(random)];
    if (quality[0] === 1) {
      quality.push(d6(random));
    }
    const kindDie = d6(random);
    const rarityDie = d6(random);
    const item = rollValuable(
      style.kinds[kindDie - 1],
      tier.rarities[rarityDie - 1],
      quality.length === 1 ? 'normal' : quality[1] <= 3 ? 'inferior' : 'superior',
      tables,
      names,
      random,
      usedNames
    );
    item.troveDice = { quality, kind: kindDie, rarity: rarityDie };
    trove.items.push(item);
  }
  return trove;
}

// usedNames steers the name away from ones already given in the same batch, while the list lasts
export function rollValuable(
  kind: ValuableKind,
  rarity: ValuableRarity,
  quality: ValuableQuality,
  tables: ValuationTables,
  names: TreasureNames,
  random: Random = Math.random,
  usedNames?: Set<string>
): TreasureItem {
  const rolled = rollValuableValue(kind, rarity, quality, tables, random);
  const name = pickTreasureName(names, kind, rarity, random, usedNames);
  return { kind, rarity, quality, name, ...rolled };
}

// rerolls only the dice/value while preserving the item's flavour name and trove dice
export function rerollValuableValue(
  item: TreasureItem,
  tables: ValuationTables,
  random: Random = Math.random
): TreasureItem {
  return { ...item, ...rollValuableValue(item.kind, item.rarity, item.quality, tables, random) };
}

function rollValuableValue(
  kind: ValuableKind,
  rarity: ValuableRarity,
  quality: ValuableQuality,
  tables: ValuationTables,
  random: Random
): Pick<TreasureItem, 'formula' | 'multiplier' | 'unit' | 'valueDice' | 'baseValue' | 'value'> {
  const { formula, multiplier, unit } = tables[kind][rarity];
  const roll = rollDice(formula, 'normal', undefined, random);
  const baseValue = (roll?.total ?? 0) * COIN_CP[unit];
  return {
    formula,
    multiplier: roll?.multiplier ?? multiplier,
    unit,
    valueDice: roll?.dice.map(die => die.value) ?? [],
    baseValue,
    value: baseValue * QUALITY_FACTORS[quality]
  };
}

export function pickTreasureName(
  names: TreasureNames,
  kind: ValuableKind,
  rarity: ValuableRarity,
  random: Random = Math.random,
  usedNames?: Set<string>
): string {
  const list = names[kind]?.[rarity] ?? [];
  const fresh = usedNames ? list.filter(name => !usedNames.has(name)) : list;
  const pool = fresh.length ? fresh : list;
  const name = pool.length ? pool[Math.floor(random() * pool.length)] : '';
  usedNames?.add(name);
  return name;
}

export function appraisalsFor(valuation: Valuation, quality: ValuableQuality): Appraisals {
  const factor = QUALITY_FACTORS[quality];
  const scale = (range: MoneyRange): MoneyRange => ({ min: range.min * factor, max: range.max * factor });
  return { loose: scale(valuation.loose), average: valuation.average * factor, tight: scale(valuation.tight) };
}

export function troveTotal(trove: { coins?: TroveCoins | readonly TroveCoins[]; items: readonly Pick<TreasureItem, 'value'>[] }): number {
  const coinsTotal = Array.isArray(trove.coins)
    ? sum(trove.coins.map(coin => coin.total))
    : ((trove.coins as TroveCoins | undefined)?.total ?? 0);
  return coinsTotal + sum(trove.items.map(item => item.value));
}

// a formatted money value paired with its coin colour class (text--gp, text--sp, text--cp)
export interface MoneyPart {
  text: string;
  coin: Coin;
}

// a run of money range text; plain separators like ' - ' carry no coin
export interface MoneySegment {
  text: string;
  coin?: Coin;
}

// cp → { text: '1,250 gp', coin: 'gp' } (or '1.55 gp', '1.5 sp', '5 cp')
export function moneyPart(cp: number): MoneyPart {
  const [amount, coin] = largestCoin(cp);
  return { text: `${formatAmount(amount, coin)} ${coin}`, coin };
}

// '2 - 5 sp' when both ends are in the same coin, else '5 cp - 3 sp'
export function moneyRangeSegments(range: MoneyRange): MoneySegment[] {
  const [[min, minCoin], [max, maxCoin]] = [largestCoin(range.min), largestCoin(range.max)];
  if (minCoin === maxCoin) {
    return [{ text: `${formatAmount(min, minCoin)} - ${formatAmount(max, maxCoin)} ${maxCoin}`, coin: maxCoin }];
  }
  return [moneyPart(range.min), { text: ' - ' }, moneyPart(range.max)];
}

export function formatMoney(cp: number): string {
  return moneyPart(cp).text;
}

export function formatMoneyRange(range: MoneyRange): string {
  return moneyRangeSegments(range).map(segment => segment.text).join('');
}

// the amount in the biggest coin it reaches, with the smaller coins as its decimal part
function largestCoin(cp: number): [number, Coin] {
  const whole = Math.round(cp);
  const coin: Coin = whole >= COIN_CP.gp || whole === 0 ? 'gp' : whole >= COIN_CP.sp ? 'sp' : 'cp';
  return [whole / COIN_CP[coin], coin];
}

// gp keeps two decimals (copper), sp one
function formatAmount(amount: number, coin: Coin): string {
  return amount.toLocaleString('en-US', { maximumFractionDigits: Math.log10(COIN_CP[coin]) });
}

// '2d6 * 5', 'sp' → '2d6 × 5 sp' for display (normalizes *, x and ×)
export function formatFormula(formula: string, unit: Coin): string {
  return `${formula.replace(/\s*[*x×]\s*/i, ' × ')} ${unit}`;
}

// '(3 + 4) × 5 gp', with the quality step when there is one
export function formatValueWorking(
  item: Pick<TreasureItem, 'valueDice' | 'multiplier' | 'unit' | 'baseValue' | 'quality'>
): string {
  const diceTotal = sum(item.valueDice);
  const hasMultiplier = item.multiplier !== 1;
  let text: string;
  if (hasMultiplier) {
    const diceExpr = item.valueDice.length > 1 ? `(${item.valueDice.join(' + ')})` : `${diceTotal}`;
    text = `${diceExpr} × ${item.multiplier.toLocaleString('en-US')} ${item.unit}`;
  } else {
    text = item.valueDice.length > 1 ? `${item.valueDice.join(' + ')} = ${diceTotal} ${item.unit}` : `${diceTotal} ${item.unit}`;
  }
  if (item.quality !== 'normal') {
    // the dice already read as the base value when there's no multiplier
    text += `${hasMultiplier ? ` = ${formatMoney(item.baseValue)}` : ''}, ${item.quality === 'superior' ? 'doubled' : 'halved'}`;
  }
  return text;
}

// '2d6 → (3 + 4) × 25 sp' or '1d6 → 4 × 5 gp'
export function formatCoinWorking(coins: TroveCoins): string {
  const diceExpr = coins.dice.length > 1 ? `(${coins.dice.join(' + ')})` : `${coins.dice[0] ?? 0}`;
  return `${coins.dice.length}d6 → ${diceExpr} × ${coins.multiplier.toLocaleString('en-US')} ${coins.unit}`;
}

export function formatTroveDice(dice?: TroveItemDice): string {
  return dice ? `quality ${dice.quality.join('→')} · type ${dice.kind} · rarity ${dice.rarity}` : '';
}

export function formatTierLevels(tier: TroveTier): string {
  return tier.maxLevel ? `${tier.minLevel}-${tier.maxLevel}` : `${tier.minLevel}+`;
}

// 'Superior rare gemstone (topaz)'
export function describeValuable(item: Pick<TreasureItem, 'kind' | 'rarity' | 'quality' | 'name'>): string {
  const parts = [
    item.quality !== 'normal' ? item.quality : '',
    RARITY_LABELS[item.rarity].toLowerCase(),
    VALUABLE_KIND_INFO[item.kind].singular.toLowerCase()
  ];
  const label = capitalize(parts.filter(Boolean).join(' '));
  return item.name ? `${label} (${item.name})` : label;
}

// 'Loose 20 - 120 gp · Avg 70 gp · Tight 50 - 90 gp'
export function formatAppraisalsLine(appraisals: Appraisals): string {
  return `Loose ${formatMoneyRange(appraisals.loose)} · Avg ${formatMoney(appraisals.average)} · Tight ${formatMoneyRange(appraisals.tight)}`;
}

// Reads the "<Kind> Valuation" tables out of the valuables' item entries.
// Each row is [rarity, value formula, average, tight range, loose range], e.g.
// ['Common', '2d6 * 5 sp', '3 gp 5 sp', '25 - 45 sp', '1 - 6 gp']. Throws when a table is missing or malformed,
// so a data typo shows up as an error rather than as quietly wrong treasure.
export function readValuationTables(items: readonly { name: string; entries?: Entry[] }[]): ValuationTables {
  const tables = {} as ValuationTables;
  for (const kind of VALUABLE_KINDS) {
    const { itemName } = VALUABLE_KIND_INFO[kind];
    const item = items.find(candidate => candidate.name === itemName);
    const table = item?.entries?.find(
      (entry): entry is EntryObject => typeof entry === 'object' && entry.type === 'table' && /valuation$/i.test(entry.caption ?? '')
    );
    if (!table?.rows) {
      throw new Error(`No valuation table on the ${itemName} item`);
    }

    const byRarity: Partial<Record<ValuableRarity, Valuation>> = {};
    for (const row of table.rows) {
      const cells = row.map(cell => (typeof cell === 'string' ? cell : ''));
      const rarity = VALUABLE_RARITIES.find(id => RARITY_LABELS[id].toLowerCase() === cells[0]?.trim().toLowerCase());
      const value = parseValueFormula(cells[1] ?? '');
      const average = parseMoney(cells[2] ?? '');
      const tight = parseMoneyRange(cells[3] ?? '');
      const loose = parseMoneyRange(cells[4] ?? '');
      if (!rarity || !value || average === null || !tight || !loose) {
        throw new Error(`Can't read the ${itemName} valuation row: ${cells.join(' | ')}`);
      }
      byRarity[rarity] = { ...value, average, tight, loose };
    }

    const missing = VALUABLE_RARITIES.filter(rarity => !byRarity[rarity]);
    if (missing.length) {
      throw new Error(`The ${itemName} valuation table has no ${missing.map(id => RARITY_LABELS[id]).join(', ')} row`);
    }
    tables[kind] = byRarity as Record<ValuableRarity, Valuation>;
  }
  return tables;
}

// '2d6 * 5 sp' or '2d6 × 5 sp' → { formula: '2d6 * 5', multiplier: 5, unit: 'sp' }
function parseValueFormula(text: string): { formula: string; multiplier: number; unit: Coin } | null {
  const match = /^(.+?)\s*(gp|sp|cp)\s*$/i.exec(text.replace(/,/g, '').trim());
  const parsed = match ? parseRoll(match[1]) : null;
  if (!match || !parsed || parsed.unrolled.length) {
    return null;
  }
  return { formula: match[1], multiplier: parsed.multiplier, unit: match[2].toLowerCase() as Coin };
}

// '35 gp', '3 gp 5 sp', '3.5 gp' or '1,000 gp' → cp
function parseMoney(text: string): number | null {
  const clean = text.replace(/,/g, '').trim();
  if (!/^(\d+(?:\.\d+)?\s*(gp|sp|cp)\s*)+$/i.test(clean)) {
    return null;
  }
  let cp = 0;
  for (const [, amount, coin] of clean.matchAll(/(\d+(?:\.\d+)?)\s*(gp|sp|cp)/gi)) {
    cp += Math.round(Number(amount) * COIN_CP[coin.toLowerCase() as Coin]);
  }
  return cp;
}

// '2 - 5 sp' (the coin covers both ends), '1.5 - 3.5 gp', or '5 sp - 1 gp 5 sp' → cp
function parseMoneyRange(text: string): MoneyRange | null {
  const [low, high, ...rest] = text.split(/\s*[-–]\s*/);
  const max = parseMoney(high ?? '');
  if (rest.length || max === null) {
    return null;
  }
  const highCoin = /(gp|sp|cp)\s*$/i.exec(high)?.[1];
  const min = /^\s*\d[\d,]*(?:\.\d+)?\s*$/.test(low) && highCoin ? parseMoney(`${low} ${highCoin}`) : parseMoney(low);
  return min === null ? null : { min, max };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
