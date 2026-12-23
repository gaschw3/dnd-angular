import { VerbName } from '../types';
import { ASIDES } from './asides';
import { FIGHTING } from './fighting';
import { MAGIC } from './magic';
import { MOVEMENT } from './movement';
import { THINGS } from './things';
import { Verb } from './verb';

export const VERBS: Readonly<Record<VerbName, Verb>> = { ...MOVEMENT, ...THINGS, ...FIGHTING, ...MAGIC, ...ASIDES };

export const VERB_WORDS: ReadonlyMap<string, VerbName> = new Map(
  (Object.keys(VERBS) as VerbName[]).flatMap(name => VERBS[name].words.map(word => [word, name] as const))
);
