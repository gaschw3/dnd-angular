import { closest } from './spelling';
import { DIRECTIONS, Direction, VerbName } from './types';
import { VERB_WORDS } from './verbs';
import { stripLead } from './words';

const DIRECTION_WORDS: ReadonlyMap<string, Direction> = new Map(DIRECTIONS.flatMap(name => [[name, name], [name[0], name]] as const));

export interface Typed {
  verb: VerbName;
  words: string; // everything after the verb, without a leading "at the" or "up the"
}
export interface Unknown {
  unknown: string;
  suggestion?: string;
}

// "n. take pole then look" is three commands
export function splitCommands(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[.;](?:\s|$)|,? then /)
    .map(tidy)
    .filter(Boolean);
}

function tidy(text: string): string {
  const spaced = text.trim().replace(/\s+/g, ' ');
  // "look!" is still look, but "?" on its own is a call for help
  return spaced.length > 1 ? spaced.replace(/[!?.,]+$/, '').trim() : spaced;
}

export function readCommand(text: string): Typed | Unknown {
  const [first, ...rest] = text.split(' ');
  if (readDirection(first) && !rest.length) {
    return { verb: 'go', words: first };
  }
  if (first === 'climb') {
    return { verb: 'go', words: rest.find(readDirection) ?? 'up' };
  }
  const verb = VERB_WORDS.get(first);
  if (!verb) {
    return { unknown: text, suggestion: closest(first, VERB_WORDS.keys()) };
  }
  const words = stripLead(rest.join(' '));
  // "look at the chest" is examining it
  return { verb: verb === 'look' && words ? 'examine' : verb, words };
}

export function readDirection(word: string): Direction | undefined {
  return DIRECTION_WORDS.get(word);
}
