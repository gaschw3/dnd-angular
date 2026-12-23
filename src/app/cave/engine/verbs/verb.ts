import { Ctx, Ids, Quality } from '../types';

export interface Verb {
  words: readonly string[]; // every way to type it
  takes: 'nothing' | 'direction' | 'thing' | 'words';
  ask?: string; // said when the thing (or the words) are left out
  guess?: boolean; // with nothing named, assume the only thing here that reacts to this verb
  many?: boolean; // understands "all" and "x and y"
  free?: boolean; // costs no time
  dark?: string; // said instead of the usual line when it's too dark to find the thing
  needs?: Quality; // done with something of this kind, which is found in your pack if you don't name it
  lacking?: string; // said when you have no such thing
  // what happens when neither the thing nor the room has its own answer
  run<I extends Ids>(ctx: Ctx<I>): string | null;
}
