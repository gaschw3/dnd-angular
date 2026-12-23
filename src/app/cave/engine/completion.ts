import { readSpell } from './spell-names';
import { Spellbook, VerbName } from './types';
import { VERBS, VERB_WORDS } from './verbs';

// what there is to complete a command with, right now
export interface Completions {
  spells: Spellbook;
  // everything each thing in reach goes by, the best name first. isFirst is right after the verb: "give", not "give bottle to"
  things(verb: VerbName | undefined, isFirst: boolean): string[][];
  ways(): string[];
}

// everything up to the last command on the line, and then that one
const LAST_COMMAND = /^((?:.*(?:[.;]| then ))?\s*)(.*)$/;
// where a thing comes next, even with none of it typed: "take", "give the bottle to"
const WANTS_THING = /^\S+$| (?:at|behind|from|in|into|on|onto|to|under|using|with|and|the|my|an?)$/;
const TO_SOMEWHERE: ReadonlySet<VerbName> = new Set(['go', 'enter', 'cross', 'leave']);
const FREE_TEXT: ReadonlySet<VerbName> = new Set(['say', 'roll']);

// the plainest word for each verb comes first
const TYPED_VERBS = [...new Set([...Object.values(VERBS).map(({ words }) => words[0]), ...VERB_WORDS.keys()])].filter(word => word.length > 1);

// every way the line could go on from here, as whole lines
export function complete(input: string, known: Completions): string[] {
  const [, before, typed] = LAST_COMMAND.exec(input)!;
  if (!typed) {
    return [];
  }
  const words = typed.toLowerCase().split(/ +/);
  // as much of it as fits something, so "greater r" comes before "r"
  for (let at = 0; at < words.length; at++) {
    const head = words.slice(0, at).join(' ');
    const tail = words.slice(at).join(' ');
    const fits = (options: readonly string[]) => options.filter(option => option.startsWith(tail) && option !== tail);
    const found = head ? fits(whatFollows(head, tail, known)) : either(fits(TYPED_VERBS), () => fits(spellNames(known)));
    if (found.length) {
      return [...new Set(found)].map(option => `${before}${head && `${head} `}${option}`);
    }
  }
  return [];
}

function whatFollows(head: string, tail: string, known: Completions): string[] {
  const [first] = head.split(' ');
  const verb = VERB_WORDS.get(first);
  if (head === 'cast') {
    return tail ? spellNames(known) : [];
  }
  const spell = readSpell(head.replace(/^cast /, ''), known.spells);
  if (!(tail || WANTS_THING.test(head) || spell?.aim === '')) {
    return [];
  }
  const named = (isFirst = false) => known.things(verb, isFirst).flatMap(names => (tail ? names : names.slice(0, 1)));
  if (!verb || verb === 'cast') {
    return spell ? named() : [];
  }
  if (FREE_TEXT.has(verb) || (VERBS[verb].takes === 'nothing' && verb !== 'look')) {
    return [];
  }
  const ways = TO_SOMEWHERE.has(verb) ? known.ways() : [];
  return verb === 'go' ? ways : [...ways, ...named(head === first)];
}

function spellNames({ spells }: Completions): string[] {
  return [...spells.values()].filter(({ hidden }) => !hidden).map(({ name }) => name.toLowerCase());
}

function either(options: string[], fallback: () => string[]): string[] {
  return options.length ? options : fallback();
}
