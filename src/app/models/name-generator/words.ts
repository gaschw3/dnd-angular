// Comparing, capitalizing and matching single words.

import { stripDiacritics } from 'src/app/shared/helpers/text';

// for telling names apart: no accents, case or punctuation
export function normalizeForCompare(name: string): string {
  return stripDiacritics(name)
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

// capital first letter and after spaces and hyphens: 'ana-lise' -> 'Ana-Lise'
export function capitalizeName(word: string): string {
  return word.replace(/(^|[\s-])(\p{L})/gu, (_, lead: string, letter: string) => lead + letter.toUpperCase());
}

export const LETTER_MODES = ['start', 'contain'] as const;
export type LetterMode = (typeof LETTER_MODES)[number];

// letters a name should start with or contain
export interface LetterSeed {
  letters: string;
  mode: LetterMode;
}

// the seed's letters as they're compared: no accents, case or punctuation
export function seedKey(seed: LetterSeed): string {
  return normalizeForCompare(seed.letters);
}

// the seed if it has any letters to match, else undefined
export function activeSeed(seed: LetterSeed | undefined): LetterSeed | undefined {
  return seed && seedKey(seed) ? seed : undefined;
}

export function matchesSeed(word: string, seed: LetterSeed | undefined): boolean {
  const key = seed ? seedKey(seed) : '';
  if (!seed || !key) {
    return true;
  }
  const plain = normalizeForCompare(word);
  return seed.mode === 'start' ? plain.startsWith(key) : plain.includes(key);
}
