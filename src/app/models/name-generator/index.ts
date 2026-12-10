// Name generation from curated sample lists: letter chains (Markov) with backoff, compound and pick pools,
// cultures that inherit from or blend other cultures, and naming templates. The packs live in brew/names.
// Pure, so it runs the same in the browser, in tests and in scripts/preview-names.mjs.
//
//   types     the pack file format
//   random    seeded random numbers
//   words     comparing, capitalizing and seed-letter matching
//   markov    letter chains: training, blending, sampling
//   pools     the word lists templates draw from
//   culture   compiling a pack with its bases
//   generate  filling templates into a batch of names
//
// The app uses only what's exported here; tests reach into the modules directly.

export { NAME_GENDERS, NAME_KINDS } from './types';
export type {
  BlendMode,
  MarkovOptions,
  NameBaseRef,
  NameCultureFile,
  NameCultureIndexEntry,
  NameGender,
  NameGenderFilter,
  NameKind,
  NamePoolMode,
  NamePoolSpec,
  NameTemplate
} from './types';
export { mulberry32, randomSeed } from './random';
export type { Rng } from './random';
export { LETTER_MODES } from './words';
export type { LetterMode, LetterSeed } from './words';
export { CREATIVITY_LABELS, CREATIVITY_LEVELS } from './markov';
export type { Creativity } from './markov';
export { availableGenders, compileCulture } from './culture';
export type { CompiledCulture } from './culture';
export { availableKinds, generateNames, usesMarkov } from './generate';
export type { GenerateOptions, GeneratedName } from './generate';
