// Filling a culture's templates to make a batch of different names.

import { stripDiacritics } from 'src/app/shared/helpers/text';

import { TOKEN_PATTERN, availableGenders, poolForToken, templateTokens, type CompiledCulture, type CompiledTemplate } from './culture';
import type { Creativity } from './markov';
import { drawFromPool } from './pools';
import { mulberry32, pickIndex, pickOne, randomSeed, type Rng } from './random';
import { NAME_KINDS, type NameGender, type NameGenderFilter, type NameKind } from './types';
import { activeSeed, normalizeForCompare, type LetterSeed } from './words';

export interface GenerateOptions {
  count: number;
  gender?: NameGenderFilter;
  kind?: NameKind;
  creativity?: Creativity;
  rng?: Rng;
  // letters the given name (the family name for surnames) should start with or contain
  letters?: LetterSeed;
}

export interface GeneratedName {
  name: string;
  gender?: NameGender;
  kind: NameKind;
}

// the genders a template could be filled for when asking for `gender`
function fillGenders(culture: CompiledCulture, template: CompiledTemplate, gender: NameGenderFilter): (NameGender | undefined)[] {
  if (gender !== 'any') {
    return [gender];
  }
  if (template.gender !== 'any') {
    return [template.gender];
  }
  const genders = availableGenders(culture);
  return genders.length ? genders : [undefined];
}

// the templates that can be filled for this kind and gender with the pools at hand
export function usableTemplates(culture: CompiledCulture, kind: NameKind, gender: NameGenderFilter): CompiledTemplate[] {
  return culture.templates.filter(template => {
    if (template.kind !== kind || template.weight <= 0) {
      return false;
    }
    if (gender !== 'any' && template.gender !== 'any' && template.gender !== gender) {
      return false;
    }
    const genders = fillGenders(culture, template, gender);
    return templateTokens(template.pattern).every(token => genders.some(candidate => !!poolForToken(culture.pools, token, candidate)));
  });
}

// whether names of this kind and gender can draw on a markov pool, the only kind creativity changes
export function usesMarkov(culture: CompiledCulture, kind: NameKind, gender: NameGenderFilter): boolean {
  return usableTemplates(culture, kind, gender).some(template => {
    const genders = fillGenders(culture, template, gender);
    return templateTokens(template.pattern).some(token =>
      genders.some(candidate => poolForToken(culture.pools, token, candidate)?.components.some(component => component.mode === 'markov'))
    );
  });
}

// kinds this culture can make at all
export function availableKinds(culture: CompiledCulture): NameKind[] {
  return NAME_KINDS.filter(kind => usableTemplates(culture, kind, 'any').length > 0);
}

interface FilledTemplate {
  text: string;
  // every word drawn into it, for catching the same word twice in one name
  words: string[];
  // words drawn from markov or compound pools, which shouldn't turn up twice in a batch
  generated: string[];
}

// which token a letter seed steers: the given name, else the template's first part (a surname, or a name
// like Infernal's {virtue} that stands in for the given name)
function seedTokenIndex(template: CompiledTemplate): number {
  const tokens = templateTokens(template.pattern);
  if (!tokens.length) {
    return -1;
  }
  const given = template.kind === 'surname' ? -1 : tokens.findIndex(token => token.startsWith('given'));
  return given >= 0 ? given : 0;
}

function fillTemplate(
  culture: CompiledCulture,
  template: CompiledTemplate,
  gender: NameGender | undefined,
  creativity: Creativity,
  rng: Rng,
  seed?: LetterSeed
): FilledTemplate | undefined {
  const seedAt = seed ? seedTokenIndex(template) : -1;
  if (seed && seedAt < 0) {
    return undefined;
  }
  let failed = false;
  let tokenIndex = 0;
  const words: string[] = [];
  const generated: string[] = [];
  const text = template.pattern.replace(TOKEN_PATTERN, (_, token: string) => {
    const pool = poolForToken(culture.pools, token, gender);
    const drawn = pool ? drawFromPool(pool, creativity, rng, tokenIndex++ === seedAt ? seed : undefined) : undefined;
    if (!drawn) {
      failed = true;
      return '';
    }
    const word = normalizeForCompare(drawn.word);
    words.push(word);
    if (drawn.component.mode !== 'pick') {
      generated.push(word);
    }
    return drawn.word;
  });
  return failed ? undefined : { text: text.replace(/\s+/g, ' ').trim(), words, generated };
}

// the same word twice in one name reads as a mistake, whatever joins them: 'Marin Marin', 'Marco di Marco',
// 'Hartwell-Hartwell', 'Dion, son of Dion'
function hasRepeatedWord(filled: FilledTemplate): boolean {
  return new Set(filled.words).size < filled.words.length;
}

const SEED_GIVE_UP = 40;

// `count` different names (fewer only if the culture really can't make that many)
export function generateNames(culture: CompiledCulture, options: GenerateOptions): GeneratedName[] {
  const rng = options.rng ?? mulberry32(randomSeed());
  const kind = options.kind ?? 'full';
  const requested = options.gender ?? 'any';
  const creativity = options.creativity ?? 'balanced';
  const seed = activeSeed(options.letters);
  const templates = usableTemplates(culture, kind, requested);
  if (!templates.length) {
    return [];
  }
  const genders = availableGenders(culture);
  const weights = templates.map(template => template.weight);

  const seen = new Set<string>();
  const usedWords = new Set<string>();
  const out: GeneratedName[] = [];
  const maxAttempts = options.count * 30 + 30;
  // for the first half of the attempts a generated word can't repeat within the batch; after that it can,
  // so a small pool still fills the batch
  const strictAttempts = maxAttempts / 2;
  for (let attempt = 0; attempt < maxAttempts && out.length < options.count; attempt++) {
    // letters nothing here can make: give up early rather than grind through every attempt
    if (seed && !out.length && attempt >= SEED_GIVE_UP) {
      break;
    }
    const template = templates[pickIndex(weights, rng)];
    const gender =
      requested !== 'any' ? requested : template.gender !== 'any' ? template.gender : genders.length ? pickOne(genders, rng) : undefined;
    const filled = fillTemplate(culture, template, gender, creativity, rng, seed);
    if (!filled || hasRepeatedWord(filled)) {
      continue;
    }
    if (attempt < strictAttempts && filled.generated.some(word => usedWords.has(word))) {
      continue;
    }
    const key = stripDiacritics(filled.text).toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    filled.generated.forEach(word => usedWords.add(word));
    out.push({ name: filled.text, gender, kind });
  }
  return out;
}
