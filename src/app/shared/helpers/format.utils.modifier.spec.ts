import { describe, expect, it } from 'vitest';

import { formatAbilityModifier } from './format.utils';

describe('formatAbilityModifier', () => {
  it('calculates signed D&D modifiers', () => {
    expect(formatAbilityModifier('1')).toBe('-5');
    expect(formatAbilityModifier('8')).toBe('-1');
    expect(formatAbilityModifier('9')).toBe('-1');
    expect(formatAbilityModifier('10')).toBe('0');
    expect(formatAbilityModifier('11')).toBe('0');
    expect(formatAbilityModifier(12)).toBe('+1');
    expect(formatAbilityModifier('15')).toBe('+2');
    expect(formatAbilityModifier(20)).toBe('+5');
  });
});
