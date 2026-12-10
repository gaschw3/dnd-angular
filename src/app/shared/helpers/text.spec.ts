import { describe, expect, it } from 'vitest';

import { slugify } from './text';

describe('slugify', () => {
  it('lowercases and hyphenates words', () => {
    expect(slugify('Fireball')).toBe('fireball');
    expect(slugify('Cure  Wounds')).toBe('cure-wounds');
  });

  it('joins apostrophes instead of splitting on them', () => {
    expect(slugify("Mordenkainen's Sword")).toBe('mordenkainens-sword');
    expect(slugify('Tasha’s Mind Whip')).toBe('tashas-mind-whip');
  });

  it('collapses punctuation runs and trims edges', () => {
    expect(slugify('Blindness/Deafness')).toBe('blindness-deafness');
    expect(slugify('Half-Elf / Wood')).toBe('half-elf-wood');
    expect(slugify('Potion of Healing (Greater)')).toBe('potion-of-healing-greater');
    expect(slugify('  Arcane Focus, Wand ')).toBe('arcane-focus-wand');
  });

  it('keeps digits and strips markup and accents', () => {
    expect(slugify('+1 Weapon')).toBe('1-weapon');
    expect(slugify('Arrows (20)')).toBe('arrows-20');
    expect(slugify('<span class="x">Occultum</span> OP')).toBe('occultum-op');
    expect(slugify('Ogrémoch')).toBe('ogremoch');
  });

  it('handles empty input', () => {
    expect(slugify('')).toBe('');
    expect(slugify(undefined)).toBe('');
  });
});
