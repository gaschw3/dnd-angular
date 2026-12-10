// Pools: the word lists a template draws from. Each is a weighted mix of parts: letter chains (markov),
// fixed lists (pick) and prefix + suffix compounds.

import { TRIPLE, mergeMarkovModels, sampleMarkov, trainMarkov, type Creativity, type MarkovModel } from './markov';
import { pickIndex, pickOne, type Rng } from './random';
import type { BlendMode, MarkovOptions, NamePoolSpec } from './types';
import { activeSeed, capitalizeName, matchesSeed, normalizeForCompare, type LetterSeed } from './words';

interface PoolComponentBase {
  weight: number;
  size: number; // samples or items behind it, for sizing extensions
}

export type PoolComponent = PoolComponentBase &
  (
    | { mode: 'markov'; model: MarkovModel }
    | { mode: 'pick'; items: readonly string[] }
    | {
        mode: 'compound';
        prefixes: readonly string[];
        middles: readonly string[];
        suffixes: readonly string[];
        wholes: readonly string[];
      }
  );

// a weighted mix of generators; a sample draws one component by weight
export interface CompiledPool {
  components: PoolComponent[];
}

export function scalePool(pool: CompiledPool, factor: number): PoolComponent[] {
  const total = pool.components.reduce((sum, component) => sum + component.weight, 0) || 1;
  return pool.components.map(component => ({ ...component, weight: (component.weight / total) * factor }));
}

// rescales so the weights sum to 1; 'chain' also merges the markov components into one model
export function finishPool(components: PoolComponent[], mode: BlendMode = 'pick'): CompiledPool {
  const markov = components.filter((component): component is PoolComponent & { mode: 'markov' } => component.mode === 'markov');
  const others = components.filter(component => (mode === 'pick' || component.mode !== 'markov') && component.weight > 0);
  const merged: PoolComponent[] = [...others];
  if (mode === 'chain' && markov.length) {
    const weight = markov.reduce((sum, component) => sum + component.weight, 0);
    merged.unshift({
      mode: 'markov',
      weight,
      size: markov.reduce((sum, component) => sum + component.size, 0),
      model: mergeMarkovModels(markov.map(component => ({ model: component.model, weight: component.weight })))
    });
  }
  const total = merged.reduce((sum, component) => sum + component.weight, 0) || 1;
  return { components: merged.map(component => ({ ...component, weight: component.weight / total })) };
}

export function compilePoolSpec(name: string, spec: NamePoolSpec, fileOptions: MarkovOptions | undefined): PoolComponent {
  switch (spec.mode) {
    case 'markov': {
      const samples = spec.samples ?? [];
      if (!samples.length) {
        throw new Error(`Markov pool "${name}" has no samples`);
      }
      return { mode: 'markov', weight: 1, size: samples.length, model: trainMarkov(samples, poolMarkovOptions(fileOptions, spec.markov)) };
    }
    case 'pick': {
      const items = spec.samples ?? [];
      if (!items.length) {
        throw new Error(`Pick pool "${name}" has no samples`);
      }
      return { mode: 'pick', weight: 1, size: items.length, items };
    }
    case 'compound': {
      const prefixes = spec.prefixes ?? [];
      const suffixes = spec.suffixes ?? [];
      const wholes = spec.wholes ?? [];
      if (!prefixes.length !== !suffixes.length || (!prefixes.length && !wholes.length)) {
        throw new Error(`Compound pool "${name}" needs prefixes and suffixes, or wholes`);
      }
      const middles = spec.middles?.length ? spec.middles : [''];
      const pairs = prefixes.length * suffixes.length;
      return { mode: 'compound', weight: 1, size: pairs + wholes.length, prefixes, middles, suffixes, wholes };
    }
  }
}

// a pool's markov options over its file's; ban rules add up rather than the pool's replacing the file's
function poolMarkovOptions(file: MarkovOptions | undefined, pool: MarkovOptions | undefined): MarkovOptions {
  return { ...file, ...pool, banPatterns: [...(file?.banPatterns ?? []), ...(pool?.banPatterns ?? [])] };
}

const COMPOUND_ATTEMPTS = 12;

// every name a compound pool can make, by seed (a few hundred at most), so a seed can pick among the ones that fit
const compoundNames = new WeakMap<PoolComponent, string[]>();

function allCompoundNames(component: PoolComponent & { mode: 'compound' }): string[] {
  let names = compoundNames.get(component);
  if (!names) {
    names = [...component.wholes];
    for (const prefix of component.prefixes) {
      for (const suffix of component.suffixes) {
        if (normalizeForCompare(prefix) === normalizeForCompare(suffix)) {
          continue;
        }
        for (const middle of component.middles) {
          const word = (prefix + middle + suffix).toLowerCase();
          if (!TRIPLE.test(word)) {
            names.push(capitalizeName(word));
          }
        }
      }
    }
    compoundNames.set(component, names);
  }
  return names;
}

// one word from a pool part; with a seed only words that fit it, or '' when there are none
function sampleComponent(component: PoolComponent, creativity: Creativity, rng: Rng, seed?: LetterSeed): string {
  const seeded = activeSeed(seed);
  switch (component.mode) {
    case 'markov':
      return sampleMarkov(component.model, creativity, rng, seeded);
    case 'pick': {
      const items = seeded ? component.items.filter(item => matchesSeed(item, seeded)) : component.items;
      return items.length ? pickOne(items, rng) : '';
    }
    case 'compound': {
      if (seeded) {
        const fits = allCompoundNames(component).filter(name => matchesSeed(name, seeded));
        return fits.length ? pickOne(fits, rng) : '';
      }
      // each whole name counts as one more pair, so the two lists share by how many names they can make
      const { prefixes, suffixes, wholes } = component;
      if (rng() * (prefixes.length * suffixes.length + wholes.length) < wholes.length) {
        return pickOne(wholes, rng);
      }
      let word = '';
      for (let attempt = 0; attempt < COMPOUND_ATTEMPTS; attempt++) {
        const prefix = pickOne(prefixes, rng);
        const suffix = pickOne(suffixes, rng);
        word = (prefix + pickOne(component.middles, rng) + suffix).toLowerCase();
        if (!TRIPLE.test(word) && normalizeForCompare(prefix) !== normalizeForCompare(suffix)) {
          break;
        }
      }
      return capitalizeName(word);
    }
  }
}

// a word and the part it came from; with a seed, parts that can't fit it give way to ones that can
export function drawFromPool(
  pool: CompiledPool,
  creativity: Creativity,
  rng: Rng,
  seed?: LetterSeed
): { word: string; component: PoolComponent } | undefined {
  const remaining = [...pool.components];
  while (remaining.length) {
    const index = pickIndex(remaining.map(part => part.weight), rng);
    const component = remaining[index];
    const word = sampleComponent(component, creativity, rng, seed);
    if (word) {
      return { word, component };
    }
    remaining.splice(index, 1);
  }
  return undefined;
}
