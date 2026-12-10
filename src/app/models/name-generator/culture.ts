// Cultures: a pack compiled with everything it inherits from its bases, ready to generate from.

import { compilePoolSpec, finishPool, scalePool, type CompiledPool, type PoolComponent } from './pools';
import { NAME_GENDERS, type BlendMode, type MarkovOptions, type NameCultureFile, type NameGender, type NameGenderFilter, type NameKind, type NameTemplate } from './types';

export interface CompiledTemplate {
  weight: number;
  pattern: string;
  gender: NameGenderFilter;
  kind: NameKind;
}

export interface CompiledCulture {
  id: string;
  pools: ReadonlyMap<string, CompiledPool>;
  templates: readonly CompiledTemplate[];
  // every pack it was built from, itself first
  sources: readonly string[];
  // this pack's own markov defaults over its primary base's, handed to packs built on it
  markov?: MarkovOptions;
}

export const TOKEN_PATTERN = /\{(\w+)\}/g;

export function templateTokens(pattern: string): string[] {
  return [...pattern.matchAll(TOKEN_PATTERN)].map(match => match[1]);
}

function capitalizeWord(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

// the pool a token draws from: a gendered variant when there is one ('given' -> 'givenFeminine'), else the token's own
export function poolForToken(pools: ReadonlyMap<string, CompiledPool>, token: string, gender: NameGender | undefined): CompiledPool | undefined {
  if (gender) {
    const gendered = pools.get(token + capitalizeWord(gender));
    if (gendered) {
      return gendered;
    }
  }
  return pools.get(token);
}

// genders with their own given-name pool
export function availableGenders(culture: CompiledCulture): NameGender[] {
  return NAME_GENDERS.filter(gender => culture.pools.has('given' + capitalizeWord(gender)));
}

// templates per kind scaled to sum to `total`, so bases blend by their weights however many templates each has
function scaleTemplatesByKind(templates: readonly CompiledTemplate[], total: number): CompiledTemplate[] {
  const sums = new Map<NameKind, number>();
  for (const template of templates) {
    sums.set(template.kind, (sums.get(template.kind) ?? 0) + template.weight);
  }
  return templates.map(template => ({ ...template, weight: (template.weight / (sums.get(template.kind) || 1)) * total }));
}

function compileTemplate(template: NameTemplate): CompiledTemplate {
  return {
    weight: template.weight > 0 ? template.weight : 0,
    pattern: template.pattern,
    gender: template.gender ?? 'any',
    kind: template.kind ?? 'full'
  };
}

// fills in a given or surname template for a kind that has none but has a pool for it
function withImplicitTemplates(pools: ReadonlyMap<string, CompiledPool>, templates: CompiledTemplate[]): CompiledTemplate[] {
  const out = [...templates];
  const has = (kind: NameKind) => out.some(template => template.kind === kind);
  const hasGiven = pools.has('given') || NAME_GENDERS.some(gender => pools.has('given' + capitalizeWord(gender)));
  if (!has('given') && hasGiven) {
    out.push({ weight: 1, pattern: '{given}', gender: 'any', kind: 'given' });
  }
  if (!has('surname') && pools.has('surname')) {
    out.push({ weight: 1, pattern: '{surname}', gender: 'any', kind: 'surname' });
  }
  if (!has('full') && hasGiven) {
    out.push({ weight: 1, pattern: pools.has('surname') ? '{given} {surname}' : '{given}', gender: 'any', kind: 'full' });
  }
  return out;
}

// 'givenFeminine' -> 'given'
function withoutGender(key: string): string | undefined {
  for (const gender of NAME_GENDERS) {
    const suffix = capitalizeWord(gender);
    if (key.endsWith(suffix) && key.length > suffix.length) {
      return key.slice(0, -suffix.length);
    }
  }
  return undefined;
}

interface WeightedCulture {
  culture: CompiledCulture;
  weight: number;
}

// Mixes a pack's bases by weight: pools with the same name become weighted parts, so each word comes whole
// from one culture ('chain' instead merges their markov tables by probability), and templates of each kind
// count by their culture's weight. A culture with only a plain pool (e.g. 'given') still feeds the other's
// gendered one ('givenFeminine').
function blendCultures(parts: readonly WeightedCulture[], mode: BlendMode = 'pick'): CompiledCulture {
  const live = parts.filter(part => part.weight > 0);
  if (!live.length) {
    throw new Error('Nothing to blend');
  }
  const totalWeight = live.reduce((sum, part) => sum + part.weight, 0);
  const shares = live.map(part => ({ culture: part.culture, share: part.weight / totalWeight }));

  const keys = new Set(shares.flatMap(part => [...part.culture.pools.keys()]));
  const pools = new Map<string, CompiledPool>();
  for (const key of keys) {
    const components: PoolComponent[] = [];
    const plainKey = withoutGender(key);
    for (const { culture, share } of shares) {
      const pool = culture.pools.get(key) ?? (plainKey ? culture.pools.get(plainKey) : undefined);
      if (pool) {
        components.push(...scalePool(pool, share));
      }
    }
    pools.set(key, finishPool(components, mode));
  }

  const templates = shares.flatMap(({ culture, share }) => scaleTemplatesByKind(culture.templates, share));
  const sources = [...new Set(shares.flatMap(part => part.culture.sources))];
  const primary = [...shares].sort((a, b) => b.share - a.share)[0].culture;
  return {
    id: shares.map(part => part.culture.id).join('+'),
    pools,
    templates,
    sources,
    markov: primary.markov
  };
}

const DEFAULT_BASE_WEIGHT = 10;

// Builds a culture from its file and its bases (compiled first, recursively; `memo` shares work between calls).
// Throws on a missing base or a cycle.
export function compileCulture(
  id: string,
  files: ReadonlyMap<string, NameCultureFile>,
  memo = new Map<string, CompiledCulture>(),
  stack: readonly string[] = []
): CompiledCulture {
  const done = memo.get(id);
  if (done) {
    return done;
  }
  if (stack.includes(id)) {
    throw new Error(`Name pack bases form a cycle: ${[...stack, id].join(' -> ')}`);
  }
  const file = files.get(id);
  if (!file) {
    throw new Error(`Unknown name pack "${id}"${stack.length ? ` (a base of ${stack[stack.length - 1]})` : ''}`);
  }

  const bases = (file.bases ?? []).map(ref => ({
    culture: compileCulture(ref.id, files, memo, [...stack, id]),
    weight: ref.weight ?? 1
  }));
  const inherited = bases.length ? blendCultures(bases, file.blendMode) : undefined;
  const fileMarkov = inherited?.markov || file.markov ? { ...inherited?.markov, ...file.markov } : undefined;

  const pools = new Map(inherited?.pools ?? []);
  for (const [name, spec] of Object.entries(file.pools ?? {})) {
    if (spec === null) {
      pools.delete(name);
      continue;
    }
    const own = compilePoolSpec(name, spec, fileMarkov);
    const base = pools.get(name);
    if (spec.extend && base) {
      // sized like one sample list: the inherited pool keeps its share by its samples, this adds its own
      const baseSize = base.components.reduce((sum, component) => sum + component.size, 0) || 1;
      const total = baseSize + own.size;
      pools.set(name, finishPool([...scalePool(base, baseSize / total), { ...own, weight: own.size / total }], 'chain'));
    } else {
      pools.set(name, finishPool([own]));
    }
  }

  const ownTemplates = (file.templates ?? []).map(compileTemplate);
  const inheritedTemplates = inherited?.templates ?? [];
  const ownKinds = new Set(ownTemplates.map(template => template.kind));
  const templates =
    file.templateMode === 'append'
      ? [...scaleTemplatesByKind(inheritedTemplates, file.baseWeight ?? DEFAULT_BASE_WEIGHT), ...ownTemplates]
      : [...inheritedTemplates.filter(template => !ownKinds.has(template.kind)), ...ownTemplates];

  const culture: CompiledCulture = {
    id: file.id,
    pools,
    templates: withImplicitTemplates(pools, templates),
    sources: [file.id, ...(inherited?.sources ?? []).filter(source => source !== file.id)],
    markov: fileMarkov
  };
  memo.set(id, culture);
  return culture;
}
