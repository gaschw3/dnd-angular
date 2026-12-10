// The shape of the name pack files in brew/names: index.json and one .jsonc file per pack.

// brew/names/index.json entry; the index holds a pack's display name, its file only the id
export interface NameCultureIndexEntry {
  id: string;
  name: string;
  group: string; // optgroup label in the picker
  description: string;
  file: string; // relative to brew/names/
  hidden?: boolean; // only used as a base for other packs
}

export const NAME_GENDERS = ['masculine', 'feminine', 'neutral'] as const;
export type NameGender = (typeof NAME_GENDERS)[number];
export type NameGenderFilter = NameGender | 'any';

export const NAME_KINDS = ['full', 'given', 'surname'] as const;
export type NameKind = (typeof NAME_KINDS)[number];

export type NamePoolMode = 'markov' | 'compound' | 'pick';

// how bases' generated pools combine: 'pick' takes each word whole from one base, chosen by weight;
// 'chain' mixes the bases' letter chains so a single word can blend their sounds
export type BlendMode = 'pick' | 'chain';

export interface NameBaseRef {
  id: string;
  weight?: number; // relative share when blending several bases, default 1
}

export interface MarkovOptions {
  order?: number; // longest context, default 3
  fallbackOrder?: number; // shortest context Grounded and Balanced back off to, default 2
  minLength?: number; // letters, default 4
  maxLength?: number; // default 11
  digraphs?: string[]; // kept together as one token, e.g. 'th', "'"
  // regexes (case-insensitive), one rule each; a generated word that matches any of them is rejected
  banPatterns?: string[];
  requireVowel?: boolean; // default true
  allowTrainingRate?: number; // 0..1 chance an exact sample is let through, default 0.1
}

export interface NamePoolSpec {
  mode: NamePoolMode;
  extend?: boolean; // add to the inherited pool rather than replacing it
  samples?: string[]; // markov and pick
  prefixes?: string[]; // compound
  middles?: string[]; // compound, optional; include '' to make the middle optional
  suffixes?: string[]; // compound
  // compound, optional: whole names used as they are, each as likely as any one prefix + suffix pair
  wholes?: string[];
  // over the file's markov options; its banPatterns apply as well as the file's
  markov?: MarkovOptions;
}

export interface NameTemplate {
  weight: number;
  pattern: string; // e.g. '{given} {surname}', '{surname} {given}', '{given} di {place}'
  gender?: NameGenderFilter;
  kind?: NameKind; // default 'full'
}

export interface NameCultureFile {
  id: string;
  bases?: NameBaseRef[];
  // how this file's templates combine with its bases', per kind; 'replace' by default
  templateMode?: 'replace' | 'append';
  // with 'append', the weight the inherited templates of each kind share between them, beside this file's
  // own template weights; default 10
  baseWeight?: number;
  blendMode?: BlendMode; // default 'pick'
  markov?: MarkovOptions; // defaults for this file's markov pools (over its primary base's)
  templates?: NameTemplate[];
  // null drops a pool inherited from a base (and with it any template that needs it)
  pools?: Record<string, NamePoolSpec | null>;
}
