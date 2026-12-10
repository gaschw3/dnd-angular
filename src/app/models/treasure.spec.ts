import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  TROVE_STYLES,
  TROVE_TIERS,
  TreasureNames,
  VALUABLE_KINDS,
  VALUABLE_RARITIES,
  appraisalsFor,
  describeValuable,
  formatAppraisalsLine,
  formatCoinWorking,
  formatFormula,
  formatMoney,
  formatMoneyRange,
  formatTierLevels,
  formatTroveDice,
  formatValueWorking,
  moneyPart,
  moneyRangeSegments,
  pickTreasureName,
  readValuationTables,
  rerollValuableValue,
  rollCoins,
  rollTrove,
  rollValuable,
  troveTotal
} from './treasure';

const readData = (relativePath: string): any =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'src/assets/data', relativePath), 'utf8'));

const items = readData('2024/items.json');
const tables = readValuationTables(items);
const names: TreasureNames = readData('brew/treasures.json');

// money is in copper pieces
const gp = (amount: number) => amount * 100;
const sp = (amount: number) => amount * 10;

// a fake Math.random fed a script of d6 faces; a null entry stands for a non-dice pick (e.g. a name) and returns 0
function script(...faces: (number | null)[]): () => number {
  let i = 0;
  return () => {
    if (i >= faces.length) {
      throw new Error('ran out of scripted rolls');
    }
    const face = faces[i++];
    return face === null ? 0 : (face - 0.5) / 6;
  };
}

const tier = (id: string) => TROVE_TIERS.find(candidate => candidate.id === id)!;
const style = (id: string) => TROVE_STYLES.find(candidate => candidate.id === id)!;

// a copy of the items with one cell of a valuation table changed
function withCell(caption: string, row: number, column: number, text: string): any[] {
  const copy = structuredClone(items);
  const table = copy.flatMap((item: any) => item.entries ?? []).find((entry: any) => entry.caption === caption);
  table.rows[row][column] = text;
  return copy;
}

describe('valuation tables', () => {
  it('reads every kind and rarity from the item entries with exact averages', () => {
    for (const kind of VALUABLE_KINDS) {
      for (const rarity of VALUABLE_RARITIES) {
        expect(tables[kind][rarity]).toBeDefined();
      }
    }
    expect(tables.gemstones.rare).toEqual({
      formula: '2d6 * 5',
      multiplier: 5,
      unit: 'gp',
      average: gp(35),
      tight: { min: gp(25), max: gp(45) },
      loose: { min: gp(10), max: gp(60) }
    });
    expect(tables.tradeGoods.common).toMatchObject({ formula: '1d6', multiplier: 1, unit: 'sp', average: sp(3) + 5 });
    expect(tables.tradeGoods.uncommon.average).toBe(sp(17) + 5);
    expect(tables.artObjects.common.average).toBe(gp(10) + sp(5));
    expect(tables.artObjects.uncommon.average).toBe(gp(52) + sp(5));
    expect(tables.artObjects.legendary).toMatchObject({ formula: '3d6 * 100', multiplier: 100, average: gp(1050) });
  });

  it('reads mixed coins, decimals, ranges across coins, and × or x multipliers', () => {
    expect(tables.tradeGoods.rare.average).toBe(gp(3) + sp(5));
    const mixed = readValuationTables(withCell('Trade Good Valuation', 0, 3, '5 sp - 1 gp 5 sp'));
    expect(mixed.tradeGoods.common.tight).toEqual({ min: sp(5), max: gp(1) + sp(5) });

    const decimalAvg = readValuationTables(withCell('Trade Good Valuation', 2, 2, '3.5 gp'));
    expect(decimalAvg.tradeGoods.rare.average).toBe(gp(3) + sp(5));

    const decimalRange = readValuationTables(withCell('Trade Good Valuation', 2, 3, '1.5 - 3.5 gp'));
    expect(decimalRange.tradeGoods.rare.tight).toEqual({ min: gp(1) + sp(5), max: gp(3) + sp(5) });

    const unicodeTimes = readValuationTables(withCell('Gemstone Valuation', 2, 1, '2d6 × 5 gp'));
    expect(unicodeTimes.gemstones.rare).toMatchObject({ formula: '2d6 × 5', multiplier: 5, unit: 'gp' });

    const letterTimes = readValuationTables(withCell('Gemstone Valuation', 2, 1, '2d6 x 5 gp'));
    expect(letterTimes.gemstones.rare).toMatchObject({ formula: '2d6 x 5', multiplier: 5, unit: 'gp' });
  });

  it('throws on a missing or malformed table rather than rolling bad treasure', () => {
    expect(() => readValuationTables([])).toThrow(/Trade Goods/);
    expect(() => readValuationTables(withCell('Gemstone Valuation', 1, 1, 'lots of gp'))).toThrow(/Gemstones valuation row/);
    expect(() => readValuationTables(withCell('Gemstone Valuation', 1, 1, '2d6 + foo gp'))).toThrow(/Gemstones valuation row/);
    expect(() => readValuationTables(withCell('Gemstone Valuation', 1, 2, '7 doubloons'))).toThrow(/Gemstones valuation row/);
  });
});

describe('treasures.json', () => {
  it('has a good-sized list of unique names for every kind and rarity', () => {
    for (const kind of VALUABLE_KINDS) {
      for (const rarity of VALUABLE_RARITIES) {
        const list = names[kind][rarity];
        expect(list.length, `${kind}.${rarity}`).toBeGreaterThanOrEqual(15);
        expect(new Set(list).size, `${kind}.${rarity} duplicates`).toBe(list.length);
        for (const name of list) {
          expect(name.trim()).toBe(name);
          expect(name.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('rollTrove', () => {
  it('follows the trove procedure: coins, item count, then quality, kind, rarity and value per item', () => {
    const trove = rollTrove(
      { tier: tier('journeyman'), style: style('balanced'), coinDice: 1 },
      tables,
      names,
      script(
        4, // coins: 4 × 5 gp
        1, 1, // two item dice: two items
        1, 5, 3, 6, 3, 4, null, // superior (1 then 5), gemstone (3), rare (6), 2d6 → 7 × 5 gp
        4, 6, 1, 2, 2, 2, null // normal, art object (6), common (1), 3d6 → 6 gp
      )
    );

    expect(trove.coins).toEqual({ dice: [4], multiplier: 5, unit: 'gp', total: gp(20) });
    expect(trove.itemDice).toEqual([1, 1]);
    expect(trove.items).toHaveLength(2);

    const [gem, art] = trove.items;
    expect(gem).toMatchObject({
      kind: 'gemstones',
      rarity: 'rare',
      quality: 'superior',
      multiplier: 5,
      baseValue: gp(35),
      value: gp(70),
      valueDice: [3, 4]
    });
    expect(gem.troveDice).toEqual({ quality: [1, 5], kind: 3, rarity: 6 });
    expect(gem.name).toBe(names.gemstones.rare[0]);

    expect(art).toMatchObject({ kind: 'artObjects', rarity: 'common', quality: 'normal', multiplier: 1, unit: 'gp', baseValue: gp(6), value: gp(6) });
    expect(art.troveDice).toEqual({ quality: [4], kind: 6, rarity: 1 });

    expect(troveTotal(trove)).toBe(gp(96));
    expect(troveTotal({ coins: [trove.coins!, rollCoins(1, 10, 'gp', script(2))], items: trove.items })).toBe(gp(116));
  });

  it('counts apprentice coins in silver', () => {
    const trove = rollTrove({ tier: tier('apprentice'), style: style('balanced'), coinDice: 2 }, tables, names, script(3, 5));
    expect(trove.coins).toEqual({ dice: [3, 5], multiplier: 25, unit: 'sp', total: sp(200) });
    expect(trove.items).toEqual([]);
  });

  it('can put every die into items', () => {
    const trove = rollTrove(
      { tier: tier('apprentice'), style: style('balanced'), coinDice: 0 },
      tables,
      names,
      script(
        1, 1, // two item dice: two items
        2, 1, 1, 4, null, // normal common trade good worth 4 sp
        2, 1, 1, 5, null // normal common trade good worth 5 sp
      )
    );
    expect(trove.coins).toBeUndefined();
    expect(trove.itemDice).toEqual([1, 1]);
    expect(trove.items.map(item => item.value)).toEqual([sp(4), sp(5)]);
  });

  it('clamps the coin dice to what the tier has', () => {
    const trove = rollTrove({ tier: tier('apprentice'), style: style('balanced'), coinDice: 9 }, tables, names, script(2, 2));
    expect(trove.coins?.dice).toEqual([2, 2]);
    expect(trove.itemDice).toEqual([]);
  });
});

describe('rollValuable and rerollValuableValue', () => {
  it('halves an inferior item and doubles a superior one, down to copper', () => {
    const inferior = rollValuable('tradeGoods', 'common', 'inferior', tables, names, script(3, null));
    expect(inferior.baseValue).toBe(sp(3));
    expect(inferior.value).toBe(15);

    const superior = rollValuable('gemstones', 'legendary', 'superior', tables, names, script(6, 6, null));
    expect(superior.value).toBe(gp(1200));
  });

  it('rerolls only the value while preserving name, quality, and trove dice', () => {
    const original = rollValuable('gemstones', 'rare', 'superior', tables, names, script(2, 3, null));
    original.troveDice = { quality: [1, 5], kind: 3, rarity: 6 };

    const rerolled = rerollValuableValue(original, tables, script(5, 6));
    expect(rerolled.name).toBe(original.name);
    expect(rerolled.troveDice).toEqual(original.troveDice);
    expect(rerolled.valueDice).toEqual([5, 6]);
    expect(rerolled.baseValue).toBe(gp(55));
    expect(rerolled.value).toBe(gp(110));
  });
});

describe('pickTreasureName', () => {
  it('avoids names already given in the batch until the list runs out', () => {
    const list = { ...names, gemstones: { ...names.gemstones, common: ['agate', 'jasper'] } };
    const used = new Set<string>();
    expect(pickTreasureName(list, 'gemstones', 'common', () => 0, used)).toBe('agate');
    expect(pickTreasureName(list, 'gemstones', 'common', () => 0, used)).toBe('jasper');
    expect(pickTreasureName(list, 'gemstones', 'common', () => 0, used)).toBe('agate');
  });

  it('gives an empty name when there is no list', () => {
    const list = { ...names, artObjects: { ...names.artObjects, rare: [] } };
    expect(pickTreasureName(list, 'artObjects', 'rare')).toBe('');
  });
});

describe('appraisals and formatting', () => {
  it('scales the appraisal figures with quality', () => {
    const appraisals = appraisalsFor(tables.gemstones.uncommon, 'superior');
    expect(appraisals).toEqual({
      loose: { min: gp(4), max: gp(24) },
      average: gp(14),
      tight: { min: gp(10), max: gp(18) }
    });
    expect(formatAppraisalsLine(appraisals)).toBe('Loose 4 - 24 gp · Avg 14 gp · Tight 10 - 18 gp');
    expect(appraisalsFor(tables.tradeGoods.common, 'inferior').tight).toEqual({ min: sp(1), max: 25 });
  });

  it('writes money in the largest coin it reaches, with smaller coins as decimals', () => {
    expect(formatMoney(gp(1200))).toBe('1,200 gp');
    expect(formatMoney(gp(3) + sp(5))).toBe('3.5 gp');
    expect(formatMoney(15)).toBe('1.5 sp');
    expect(formatMoney(gp(1) + 55)).toBe('1.55 gp');
    expect(formatMoney(gp(48) + sp(2))).toBe('48.2 gp');
    expect(formatMoney(5)).toBe('5 cp');
    expect(formatMoney(0)).toBe('0 gp');
    expect(formatMoneyRange({ min: sp(2), max: sp(5) })).toBe('2 - 5 sp');
    expect(formatMoneyRange({ min: sp(1), max: 25 })).toBe('1 - 2.5 sp');
    expect(formatMoneyRange({ min: 5, max: sp(3) })).toBe('5 cp - 3 sp');
    expect(formatFormula('3d6 * 100', 'gp')).toBe('3d6 × 100 gp');
    expect(formatFormula('2d6 x 5', 'gp')).toBe('2d6 × 5 gp');
    expect(formatFormula('2d6 × 5', 'gp')).toBe('2d6 × 5 gp');
    expect(formatFormula('1d6', 'sp')).toBe('1d6 sp');
  });

  it('tags each coin so the page can colour it', () => {
    expect(moneyPart(gp(3) + sp(5))).toEqual({ text: '3.5 gp', coin: 'gp' });
    expect(moneyRangeSegments({ min: 5, max: sp(3) })).toEqual([{ text: '5 cp', coin: 'cp' }, { text: ' - ' }, { text: '3 sp', coin: 'sp' }]);
    expect(moneyRangeSegments({ min: gp(25), max: gp(45) })).toEqual([{ text: '25 - 45 gp', coin: 'gp' }]);
  });

  it('formats roll workings, trove dice, descriptions, and tier levels', () => {
    expect(
      formatValueWorking({ valueDice: [3, 4], multiplier: 5, unit: 'gp', baseValue: gp(35), quality: 'superior' })
    ).toBe('(3 + 4) × 5 gp = 35 gp, doubled');
    expect(
      formatValueWorking({ valueDice: [4], multiplier: 5, unit: 'sp', baseValue: sp(20), quality: 'normal' })
    ).toBe('4 × 5 sp');
    expect(
      formatValueWorking({ valueDice: [2, 3, 4], multiplier: 1, unit: 'gp', baseValue: gp(9), quality: 'inferior' })
    ).toBe('2 + 3 + 4 = 9 gp, halved');
    expect(
      formatValueWorking({ valueDice: [3], multiplier: 1, unit: 'sp', baseValue: sp(3), quality: 'normal' })
    ).toBe('3 sp');

    expect(formatCoinWorking({ dice: [3, 4], multiplier: 25, unit: 'sp', total: sp(175) })).toBe('2d6 → (3 + 4) × 25 sp');
    expect(formatCoinWorking({ dice: [4], multiplier: 5, unit: 'gp', total: gp(20) })).toBe('1d6 → 4 × 5 gp');
    expect(formatTroveDice({ quality: [1, 5], kind: 3, rarity: 6 })).toBe('quality 1→5 · type 3 · rarity 6');
    expect(formatTroveDice(undefined)).toBe('');
    expect(describeValuable({ kind: 'gemstones', rarity: 'rare', quality: 'superior', name: 'topaz' })).toBe(
      'Superior rare gemstone (topaz)'
    );
    expect(describeValuable({ kind: 'artObjects', rarity: 'common', quality: 'normal', name: '' })).toBe('Common art object');
    expect(formatTierLevels(tier('journeyman'))).toBe('3-5');
    expect(formatTierLevels(tier('legendary'))).toBe('18+');
  });
});
