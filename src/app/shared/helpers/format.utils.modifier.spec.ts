import { describe, expect, it } from 'vitest';

import { capitalize, formatAbilityModifier, joinWithOr, titleCase, titlecaseExcept } from './format.utils';

describe('format.utils', () => {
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

  it('capitalizes only the first character', () => {
    expect(capitalize('wizard')).toBe('Wizard');
    expect(capitalize('spellcasting or pact magic')).toBe('Spellcasting or pact magic');
    expect(capitalize('')).toBe('');
    expect(capitalize(undefined)).toBe('');
  });

  it('title-cases words while preserving apostrophes and optional minor-word exceptions', () => {
    expect(titleCase("artisan's tools")).toBe("Artisan's Tools");
    expect(titleCase('str/dex +1')).toBe('Str/Dex +1');
    expect(titleCase(null)).toBe('');

    expect(titlecaseExcept('the sword of fire and ice')).toBe('The Sword of Fire and Ice');
    expect(titlecaseExcept('humanoid (elf)')).toBe('Humanoid (Elf)');
    expect(titlecaseExcept('chaotic evil (75%) or neutral evil (25%)')).toBe('Chaotic Evil (75%) or Neutral Evil (25%)');
  });

  it('joins lists with commas and a final "or"', () => {
    expect(joinWithOr([])).toBe('');
    expect(joinWithOr(['Wizard'])).toBe('Wizard');
    expect(joinWithOr(['Sorcerer', 'Wizard'])).toBe('Sorcerer or Wizard');
    expect(joinWithOr(['Bard', 'Sorcerer', 'Wizard'])).toBe('Bard, Sorcerer or Wizard');
  });
});
