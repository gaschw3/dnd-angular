import { describe, it, expect } from 'vitest';

import { decodeRollSpec, encodeRollSpec, isD20Roll, parseRoll, rollDice } from './dice';

// a fake Math.random that makes each roll come up as the next listed face (aims at the middle of each face's range)
function fixedDice(sides: number, ...faces: number[]): () => number {
  let i = 0;
  return () => (faces[i++] - 0.5) / sides;
}

describe('parseRoll', () => {
  it('reads dice, modifiers and multipliers', () => {
    expect(parseRoll('2d6')).toEqual({ dice: [{ count: 2, sides: 6, sign: 1 }], modifier: 0, multiplier: 1, unrolled: [] });
    expect(parseRoll('1d20+5')?.modifier).toBe(5);
    expect(parseRoll('1d8 - 1')?.modifier).toBe(-1);
    expect(parseRoll('1d4 × 10')?.multiplier).toBe(10);
  });

  it('treats a bare dN or DN as one die', () => {
    expect(parseRoll('d20')?.dice).toEqual([{ count: 1, sides: 20, sign: 1 }]);
    expect(parseRoll('D10')?.dice).toEqual([{ count: 1, sides: 10, sign: 1 }]);
  });

  it('keeps non-numeric terms aside instead of failing', () => {
    const parsed = parseRoll('1d10 + 4 + summonSpellLevel');
    expect(parsed?.modifier).toBe(4);
    expect(parsed?.unrolled).toEqual(['+ summonSpellLevel']);
  });

  it('rejects formulas with no dice or absurd sizes', () => {
    expect(parseRoll('5')).toBeNull();
    expect(parseRoll('summonSpellLevel')).toBeNull();
    expect(parseRoll('1000d6')).toBeNull();
  });

  it('spots a lone d20', () => {
    expect(isD20Roll(parseRoll('1d20+3')!)).toBe(true);
    expect(isD20Roll(parseRoll('2d20')!)).toBe(false);
    expect(isD20Roll(parseRoll('1d6')!)).toBe(false);
  });
});

describe('roll specs', () => {
  it('round-trip a formula and its check', () => {
    for (const [formula, check] of [
      ['2d6 + 3', undefined],
      ['1d6', { atLeast: 5 }],
      ['1d100', { atMost: 25 }]
    ] as const) {
      expect(decodeRollSpec(encodeRollSpec(formula, check))).toEqual(check ? { formula, check } : { formula });
    }
  });
});

describe('rollDice', () => {
  it('totals dice and modifier', () => {
    const result = rollDice('2d6+3', 'normal', undefined, fixedDice(6, 2, 5));
    expect(result?.dice.map(die => die.value)).toEqual([2, 5]);
    expect(result?.total).toBe(10);
  });

  it('applies the multiplier to the whole total', () => {
    expect(rollDice('1d4 × 10', 'normal', undefined, fixedDice(4, 3))?.total).toBe(30);
  });

  it('keeps the higher d20 with advantage and the lower with disadvantage', () => {
    const adv = rollDice('1d20+2', 'advantage', undefined, fixedDice(20, 7, 15));
    expect(adv?.total).toBe(17);
    expect(adv?.dice.map(die => die.dropped)).toEqual([true, false]);

    const dis = rollDice('1d20+2', 'disadvantage', undefined, fixedDice(20, 7, 15));
    expect(dis?.total).toBe(9);
  });

  it('ignores advantage on rolls that are not a single d20', () => {
    const result = rollDice('2d6', 'advantage', undefined, fixedDice(6, 1, 1));
    expect(result?.mode).toBe('normal');
    expect(result?.dice.length).toBe(2);
  });

  it('doubles the dice but not the modifier on a critical', () => {
    const result = rollDice('2d6+3', 'critical', undefined, fixedDice(6, 1, 2, 3, 4));
    expect(result?.dice.length).toBe(4);
    expect(result?.total).toBe(13);
  });

  it('flags natural 1s and 20s', () => {
    expect(rollDice('1d20+5', 'normal', undefined, fixedDice(20, 20))?.natural).toBe(20);
    expect(rollDice('1d20+5', 'normal', undefined, fixedDice(20, 1))?.natural).toBe(1);
    expect(rollDice('1d20+5', 'normal', undefined, fixedDice(20, 10))?.natural).toBeUndefined();
  });

  it('reports success for recharge and percent-chance checks', () => {
    expect(rollDice('1d6', 'normal', { atLeast: 5 }, fixedDice(6, 5))?.success).toBe(true);
    expect(rollDice('1d6', 'normal', { atLeast: 5 }, fixedDice(6, 4))?.success).toBe(false);
    expect(rollDice('1d100', 'normal', { atMost: 50 }, fixedDice(100, 50))?.success).toBe(true);
  });
});
