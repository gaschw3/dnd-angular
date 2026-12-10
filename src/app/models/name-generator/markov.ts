// Letter chains (Markov models) trained on sample names, with backoff to shorter contexts: they make new
// words that sound like the samples. Digraphs ('th', "'") count as one letter.

import { pickIndex, pickOne, type Rng } from './random';
import type { MarkovOptions } from './types';
import { activeSeed, capitalizeName, matchesSeed, normalizeForCompare, seedKey, type LetterSeed } from './words';

const START = '^';
const STOP = '$';
const CONTEXT_JOIN = '\u0001';

// ---- tokenizer ----

// lowercased, then split into letters with the given digraphs (longest first) kept whole
export function tokenizeName(word: string, digraphs: readonly string[] = []): string[] {
  const text = word.normalize('NFC').toLowerCase().trim();
  const multi = [...new Set(digraphs.map(digraph => digraph.normalize('NFC').toLowerCase()))]
    .filter(digraph => digraph.length > 0)
    .sort((a, b) => b.length - a.length);
  const chars = Array.from(text);
  const tokens: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const match = multi.find(digraph => {
      const parts = Array.from(digraph);
      return parts.every((part, offset) => chars[i + offset] === part);
    });
    if (match) {
      tokens.push(match);
      i += Array.from(match).length;
    } else {
      tokens.push(chars[i]);
      i++;
    }
  }
  return tokens;
}

// ---- models ----

interface ResolvedMarkovOptions {
  order: number;
  fallbackOrder: number;
  minLength: number;
  maxLength: number;
  digraphs: string[];
  requireVowel: boolean;
  allowTrainingRate: number;
}

const DEFAULT_MARKOV: ResolvedMarkovOptions = {
  order: 3,
  fallbackOrder: 2,
  minLength: 4,
  maxLength: 11,
  digraphs: [],
  requireVowel: true,
  allowTrainingRate: 0.1
};

// next-token probabilities by context, one table per context length (index 1..maxOrder)
type TransitionTable = Map<string, Map<string, number>>;

interface Chains {
  tables: TransitionTable[];
  // the same counts over each name read backwards, for growing a word leftward from given letters
  reverse: TransitionTable[];
}

interface WeightedChains<T extends Chains = Chains> {
  model: T;
  weight: number;
}

export interface MarkovModel extends Chains {
  maxOrder: number;
  training: ReadonlySet<string>; // normalized samples, for the novelty check
  samples: readonly string[]; // fallback when nothing new turns up
  options: ResolvedMarkovOptions;
  // one set of ban patterns per sample list the model was trained on; a word passes when it clears every
  // pattern in at least one set, so a blend isn't held to the strictest pack's rules alone
  banSets: readonly (readonly RegExp[])[];
  // the sample lists behind the chains and each one's share, so a blend can re-read them with shared digraphs
  parts: readonly { samples: readonly string[]; weight: number }[];
}

function resolveMarkovOptions(options: MarkovOptions): { options: ResolvedMarkovOptions; bans: RegExp[] } {
  const { banPatterns = [], ...rest } = options;
  const resolved = { ...DEFAULT_MARKOV };
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined) {
      (resolved as Record<string, unknown>)[key] = value;
    }
  }
  resolved.order = Math.max(1, resolved.order);
  resolved.fallbackOrder = Math.min(Math.max(1, resolved.fallbackOrder), resolved.order);
  return { options: resolved, bans: banPatterns.map(pattern => new RegExp(pattern, 'i')) };
}

export function trainMarkov(samples: readonly string[], options: MarkovOptions = {}): MarkovModel {
  const { options: resolved, bans } = resolveMarkovOptions(options);
  const clean = samples.map(sample => sample.trim()).filter(sample => sample.length > 0);
  return {
    maxOrder: resolved.order,
    ...buildChains(clean, resolved.digraphs, resolved.order),
    training: new Set(clean.map(normalizeForCompare)),
    samples: clean,
    options: resolved,
    banSets: [bans],
    parts: [{ samples: clean, weight: 1 }]
  };
}

function buildChains(samples: readonly string[], digraphs: readonly string[], maxOrder: number): Chains {
  const words = samples.map(sample => tokenizeName(sample, digraphs));
  return {
    tables: countTransitions(words, maxOrder),
    reverse: countTransitions(
      words.map(tokens => [...tokens].reverse()),
      maxOrder
    )
  };
}

// next-token probabilities for every context of length 1..maxOrder, START-padded and STOP-ended
function countTransitions(words: readonly (readonly string[])[], maxOrder: number): TransitionTable[] {
  const counts: TransitionTable[] = Array.from({ length: maxOrder + 1 }, () => new Map());
  for (const word of words) {
    const tokens = [...Array(maxOrder).fill(START), ...word, STOP];
    for (let i = maxOrder; i < tokens.length; i++) {
      for (let order = 1; order <= maxOrder; order++) {
        const context = tokens.slice(i - order, i).join(CONTEXT_JOIN);
        const table = counts[order];
        let next = table.get(context);
        if (!next) {
          next = new Map();
          table.set(context, next);
        }
        next.set(tokens[i], (next.get(tokens[i]) ?? 0) + 1);
      }
    }
  }
  return counts.map(normalizeTable);
}

function normalizeTable(table: TransitionTable): TransitionTable {
  const out: TransitionTable = new Map();
  for (const [context, next] of table) {
    let total = 0;
    for (const count of next.values()) {
      total += count;
    }
    out.set(context, new Map([...next].map(([token, count]) => [token, count / total])));
  }
  return out;
}

// Mixes models by probability: within every context each model's next-token distribution counts by its weight,
// so a long sample list doesn't drown out a short one. Every model is first re-read with all of their
// digraphs, so 'th' means the same token in each. Other options come from the heaviest model.
export function mergeMarkovModels(parts: readonly WeightedChains<MarkovModel>[]): MarkovModel {
  const live = parts.filter(part => part.weight > 0);
  if (live.length === 1) {
    return live[0].model;
  }
  const total = live.reduce((sum, part) => sum + part.weight, 0);
  const digraphs = [...new Set(live.flatMap(part => part.model.options.digraphs))];
  const aligned = live.map(part => ({ model: withDigraphs(part.model, digraphs), weight: part.weight / total }));
  const heaviest = [...live].sort((a, b) => b.weight - a.weight)[0].model;
  const maxOrder = Math.max(...live.map(part => part.model.maxOrder));
  return {
    maxOrder,
    tables: mergeTables(aligned, maxOrder, chains => chains.tables),
    reverse: mergeTables(aligned, maxOrder, chains => chains.reverse),
    training: new Set(live.flatMap(part => [...part.model.training])),
    samples: live.flatMap(part => part.model.samples),
    options: {
      ...heaviest.options,
      digraphs,
      // weighted by share, so a light blend doesn't drop the main pack's floor to the smallest one
      minLength: Math.round(aligned.reduce((sum, part) => sum + part.model.options.minLength * part.weight, 0)),
      maxLength: Math.max(...live.map(part => part.model.options.maxLength))
    },
    banSets: live.flatMap(part => part.model.banSets),
    parts: aligned.flatMap(({ model, weight }) => model.parts.map(part => ({ samples: part.samples, weight: part.weight * weight })))
  };
}

// the model's chains rebuilt from its samples with these digraphs (itself if it already uses them)
function withDigraphs(model: MarkovModel, digraphs: readonly string[]): MarkovModel {
  const current = new Set(model.options.digraphs);
  if (current.size === digraphs.length && digraphs.every(digraph => current.has(digraph))) {
    return model;
  }
  const rebuilt = model.parts.map(part => ({ model: buildChains(part.samples, digraphs, model.maxOrder), weight: part.weight }));
  return {
    ...model,
    tables: mergeTables(rebuilt, model.maxOrder, chains => chains.tables),
    reverse: mergeTables(rebuilt, model.maxOrder, chains => chains.reverse),
    options: { ...model.options, digraphs: [...digraphs] }
  };
}

function mergeTables(live: readonly WeightedChains[], maxOrder: number, select: (chains: Chains) => TransitionTable[]): TransitionTable[] {
  const tables: TransitionTable[] = [];
  for (let order = 0; order <= maxOrder; order++) {
    const merged: TransitionTable = new Map();
    // per context, weights of the models that have it (so a context only one model knows stays that model's)
    const contextWeight = new Map<string, number>();
    for (const { model, weight } of live) {
      for (const context of select(model)[order]?.keys() ?? []) {
        contextWeight.set(context, (contextWeight.get(context) ?? 0) + weight);
      }
    }
    for (const { model, weight } of live) {
      for (const [context, next] of select(model)[order] ?? []) {
        const share = weight / contextWeight.get(context)!;
        let target = merged.get(context);
        if (!target) {
          target = new Map();
          merged.set(context, target);
        }
        for (const [token, probability] of next) {
          target.set(token, (target.get(token) ?? 0) + probability * share);
        }
      }
    }
    tables.push(merged);
  }
  return tables;
}

// ---- sampling ----

export const CREATIVITY_LEVELS = ['grounded', 'balanced', 'inventive'] as const;
export type Creativity = (typeof CREATIVITY_LEVELS)[number];

export const CREATIVITY_LABELS: Record<Creativity, string> = {
  grounded: 'Grounded',
  balanced: 'Balanced',
  inventive: 'Inventive'
};

interface SampleSettings {
  maxOrder: number;
  minOrder: number;
  // a context needs at least this many continuations to be used before backing off to a shorter one
  branching: number;
}

function sampleSettings(model: MarkovModel, creativity: Creativity): SampleSettings {
  const { order, fallbackOrder } = model.options;
  const maxOrder = Math.min(order, model.maxOrder);
  switch (creativity) {
    case 'grounded':
      return { maxOrder, minOrder: Math.min(fallbackOrder, maxOrder), branching: 1 };
    case 'balanced':
      return { maxOrder, minOrder: Math.min(fallbackOrder, maxOrder), branching: 2 };
    // one step looser than the pack's fallback, so a pack that needs a long memory (Aerth Common) never drops
    // to single-letter context and splices names at random letters
    case 'inventive':
      return { maxOrder: Math.max(1, maxOrder - 1), minOrder: Math.max(1, fallbackOrder - 1), branching: 2 };
  }
}

const VOWELS = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿāēīōū]/i;
export const TRIPLE = /(.)\1\1/i;

// One raw word, lowercase, or undefined when it ran too long or found no way on. Seed letters go in first:
// for 'contain' the reversed chain grows letters leftward until it reaches a word start, then the word
// carries on rightward from there as usual.
function drawMarkovWord(model: MarkovModel, settings: SampleSettings, rng: Rng, seed?: LetterSeed): string | undefined {
  const { minLength, maxLength } = model.options;
  const key = seed ? seedKey(seed) : '';
  const seedTokens = key ? resolveSeedTokens(model, settings, key, seed?.mode === 'start', rng) : [];
  if (!seedTokens) {
    return undefined;
  }
  const prefix: string[] = [];
  if (seed?.mode === 'contain' && seedTokens.length) {
    // no START padding: in the reversed chain START means the word's end, which would pin short seeds there
    const backward: string[] = [...seedTokens].reverse();
    for (let step = 0; ; step++) {
      const next = chooseNext(model.reverse, settings, backward, false, rng);
      if (next === undefined || step > maxLength) {
        return undefined;
      }
      if (next === STOP) {
        break;
      }
      prefix.unshift(next);
      backward.push(next);
    }
  }
  const history: string[] = [...Array(model.maxOrder).fill(START), ...prefix, ...seedTokens];
  let word = [...prefix, ...seedTokens].join('');
  if (Array.from(word).length > maxLength) {
    return undefined;
  }
  for (let step = 0; step < maxLength * 2 + 4; step++) {
    const next = chooseNext(model.tables, settings, history, word.length < minLength, rng);
    if (next === undefined) {
      return undefined;
    }
    if (next === STOP) {
      return word;
    }
    word += next;
    history.push(next);
    if (Array.from(word).length > maxLength) {
      return undefined;
    }
  }
  return undefined;
}

// The seed's letters as chain tokens, matched loosely the way matchesSeed compares them: 'al' can come out
// as 'Ál' or 'Al', 'ob' as "O'B", and a digraph counts for its letters. Each token is drawn from the chain
// among those that fit, so the accents and spellings the samples use win; `anchored` starts at a word start
// ('start' mode), else anywhere ('contain'). A letter the chain never offers there is taken from anywhere
// in the samples, and one they never use goes in plain. Undefined when it runs past maxLength.
function resolveSeedTokens(model: MarkovModel, settings: SampleSettings, key: string, anchored: boolean, rng: Rng): string[] | undefined {
  const history: string[] = anchored ? Array(model.maxOrder).fill(START) : [];
  // the longest context with any fitting token, since only a few tokens fit each step
  const walk: SampleSettings = { ...settings, branching: 1 };
  const tokens: string[] = [];
  let rest = key;
  while (rest) {
    if (tokens.length > model.options.maxLength) {
      return undefined;
    }
    const left = rest;
    const started = tokens.length > 0;
    const fits = (token: string) => fitsSeed(token, left, started);
    const next = chooseNext(model.tables, walk, history, false, rng, fits) ?? drawFitting(tokenFrequencies(model), fits, rng) ?? rest[0];
    tokens.push(next);
    history.push(next);
    rest = rest.slice(normalizeForCompare(next).length);
  }
  return tokens;
}

// a token that carries on the seed's remaining letters; apostrophes and hyphens may sit between them
function fitsSeed(token: string, rest: string, started: boolean): boolean {
  if (token === STOP) {
    return false;
  }
  const plain = normalizeForCompare(token);
  return plain ? rest.startsWith(plain) || plain.startsWith(rest) : started;
}

// how often each token follows anything, for a seed letter with no context to go on
const frequencies = new WeakMap<MarkovModel, Map<string, number>>();

function tokenFrequencies(model: MarkovModel): Map<string, number> {
  let counts = frequencies.get(model);
  if (!counts) {
    counts = new Map();
    for (const next of model.tables[1]?.values() ?? []) {
      for (const [token, probability] of next) {
        if (token !== STOP) {
          counts.set(token, (counts.get(token) ?? 0) + probability);
        }
      }
    }
    frequencies.set(model, counts);
  }
  return counts;
}

function onlyFitting(next: Map<string, number>, fits: (token: string) => boolean): Map<string, number> {
  return new Map([...next].filter(([token]) => fits(token)));
}

function drawFitting(next: Map<string, number>, fits: (token: string) => boolean, rng: Rng): string | undefined {
  const fitting = onlyFitting(next, fits);
  return fitting.size ? drawToken(fitting, false, rng) : undefined;
}

// `fits` limits the tokens it may choose; contexts longer than the history are skipped
function chooseNext(
  tables: readonly TransitionTable[],
  settings: SampleSettings,
  history: readonly string[],
  tooShort: boolean,
  rng: Rng,
  fits?: (token: string) => boolean
): string | undefined {
  // longest usable context first; below minOrder only as a last resort so a word never dead-ends
  let fallback: Map<string, number> | undefined;
  for (let order = Math.min(settings.maxOrder, history.length); order >= 1; order--) {
    const context = history.slice(history.length - order).join(CONTEXT_JOIN);
    const found = tables[order]?.get(context);
    const next = found && fits ? onlyFitting(found, fits) : found;
    if (!next?.size) {
      continue;
    }
    fallback ??= next;
    if (order <= settings.minOrder || next.size >= settings.branching) {
      return drawToken(next, tooShort, rng);
    }
  }
  return fallback ? drawToken(fallback, tooShort, rng) : undefined;
}

function drawToken(next: Map<string, number>, avoidStop: boolean, rng: Rng): string {
  let entries = [...next];
  if (avoidStop && entries.length > 1) {
    entries = entries.filter(([token]) => token !== STOP);
  }
  return entries[pickIndex(entries.map(([, weight]) => weight), rng)][0];
}

export function isAcceptableWord(word: string, model: MarkovModel, rng: Rng): boolean {
  const { minLength, maxLength, requireVowel, allowTrainingRate } = model.options;
  // a sample that comes out unchanged is a real name, so the shape rules (meant for new words) don't apply
  if (model.training.has(normalizeForCompare(word))) {
    return rng() < allowTrainingRate;
  }
  const length = Array.from(word).length;
  if (length < minLength || length > maxLength) {
    return false;
  }
  if (TRIPLE.test(word) || /^[-' ]|[-' ]$|[-']{2}/.test(word)) {
    return false;
  }
  if (requireVowel && !VOWELS.test(word)) {
    return false;
  }
  if (model.banSets.length && !model.banSets.some(set => set.every(ban => !ban.test(word)))) {
    return false;
  }
  return true;
}

const MARKOV_ATTEMPTS = 60;

// A new word from the model; after enough misses it settles for one of the samples so it can never hang.
// With a seed, '' when neither a new word nor a sample fits it.
export function sampleMarkov(model: MarkovModel, creativity: Creativity, rng: Rng, seed?: LetterSeed): string {
  const settings = sampleSettings(model, creativity);
  const seeded = activeSeed(seed);
  for (let attempt = 0; attempt < MARKOV_ATTEMPTS; attempt++) {
    const word = drawMarkovWord(model, settings, rng, seeded);
    if (word !== undefined && matchesSeed(word, seeded) && isAcceptableWord(word, model, rng)) {
      return capitalizeName(word);
    }
  }
  const fallback = model.samples.filter(sample => matchesSeed(sample, seeded));
  return fallback.length ? pickOne(fallback, rng) : '';
}
