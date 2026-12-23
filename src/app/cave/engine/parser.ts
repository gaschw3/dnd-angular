import { closest } from './spelling';
import { DIRECTIONS, Direction, VerbName } from './types';
import { VERB_WORDS } from './verbs';
import { splitPair, stripArticle, stripLead } from './words';

const DIRECTION_WORDS: ReadonlyMap<string, Direction> = new Map(DIRECTIONS.flatMap(name => [[name, name], [name[0], name]] as const));

const ALL_AROUND = /^(around|about|here)\b|^(up|down)$/;

const ALONG = /^(across|over|along) \S/;

// "5 gp", "gold", "5", or the end of "the goblin 5 gold pieces"
const MONEY = /(?:^| )(?:\d+|(?:\d+ )?(?:gold|gp|coins?|money)(?: pieces?| coins?)?)$/;

const PUT_DOWN = /^(?:put|set|lay) (?:the |my )?(.+) down$/;
const PUT_ON = /^put (?:the |my )?(.+) on$/;
const TAKEN_OFF = /^take (?:the |my )?(.+) off$/;
const QUIETLY = /^(say|answer) nothing$|^(be|keep|stay|remain) (quiet|silent|still)$/;

export interface Typed {
  verb: VerbName;
  words: string; // everything after the verb, without a leading "at the" or "up the" unless it's a way to go
}
export interface Unknown {
  unknown: string;
  suggestion?: string;
}

// "n. take pole then look" is three commands, and so is "n.n.e"
export function splitCommands(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[.;]+|,? then /)
    .map(tidy)
    .filter(Boolean);
}

function tidy(text: string): string {
  const spaced = text.trim().replace(/\s+/g, ' ');
  // "look!" is still look, but "?" on its own is a call for help
  return spaced.length > 1 ? spaced.replace(/[!?.,]+$/, '').trim() : spaced;
}

// climbing is the way "climb the rope" goes when it doesn't say, unless it's something you can get into, or a way out of the room
export function readCommand(text: string, climbing: Direction = 'up', climbs: (words: string) => 'thing' | 'way' | undefined = () => undefined): Typed | Unknown {
  const [first, ...rest] = text.split(' ');
  if (readDirection(first) && !rest.length) {
    return { verb: 'go', words: first };
  }
  // "push the skeleton over"
  const said = rest.join(' ').replace(/ (across|over)$/, '');
  // "walk across the bridge"
  if (/^(go|enter)$/.test(VERB_WORDS.get(first) ?? '') && ALONG.test(said)) {
    return { verb: 'cross', words: stripLead(said) };
  }
  if (first === 'climb' && !/^(in|into)$/.test(rest[0])) {
    const target = climbs(stripLead(said));
    const direction = rest.find(readDirection);
    if (target !== 'thing' && (direction || !target)) {
      return { verb: 'go', words: direction ?? climbing };
    }
  }
  // "hold the mirror up" is showing it
  if (first === 'hold' && rest.includes('up')) {
    return { verb: 'apply', words: stripArticle(rest.filter(word => word !== 'up').join(' ')) };
  }
  const phrase = readPhrase(text, first, rest);
  if (phrase) {
    return phrase;
  }
  const verb = VERB_WORDS.get(first);
  if (!verb) {
    return { unknown: text, suggestion: closest(first, [...DIRECTIONS, ...VERB_WORDS.keys()]) };
  }
  const words = stripLead(verb === 'talk' || verb === 'pay' ? withoutReason(said) : said);
  // a game, rather than a formula like "2d6"
  if (verb === 'roll' && /^dice\b/.test(words)) {
    return { verb: 'play', words };
  }
  const paid = payee(verb, words);
  if (paid !== undefined) {
    return { verb: 'pay', words: paid };
  }
  // the "up" in "go up the stairs" is the part that matters
  if (verb === 'go' || verb === 'leave') {
    return { verb, words: said };
  }
  // "crawl north"
  if (verb === 'enter' && readDirection(words)) {
    return { verb: 'go', words };
  }
  // "look at the chest" is examining it, but "look around" is only looking
  return { verb: verb === 'look' && words && !ALL_AROUND.test(words) ? 'examine' : verb, words };
}

// where it takes more than the first word to tell what's meant
function readPhrase(text: string, first: string, [next, ...rest]: string[]): Typed | undefined {
  if (QUIETLY.test(text)) {
    return { verb: 'wait', words: '' };
  }
  const [, worn] = TAKEN_OFF.exec(text) ?? [];
  if (worn) {
    return { verb: 'take', words: worn };
  }
  const [, dropped] = PUT_DOWN.exec(text) ?? [];
  if (dropped) {
    return { verb: 'drop', words: dropped };
  }
  const [, donned] = PUT_ON.exec(text) ?? [];
  if (donned) {
    return { verb: 'wear', words: donned };
  }
  const after = stripArticle(rest.join(' '));
  if (!after) {
    return undefined;
  }
  switch (first) {
    case 'get':
      return /^(in|into|on)$/.test(next) ? { verb: 'enter', words: after } : undefined;
    case 'put':
      return next === 'on' ? { verb: 'wear', words: after } : undefined;
    // "knock" on its own is a spell
    case 'knock':
      return /^(on|at)$/.test(next) ? { verb: 'talk', words: after } : undefined;
    case 'set':
      return next === 'fire' && rest[0] === 'to' && rest.length > 1 ? { verb: 'light', words: stripLead(after) } : undefined;
    // "say hello to the goblin"
    case 'say': {
      const [, whom] = / to (.+)$/.exec(`${next} ${after}`) ?? [];
      return whom ? { verb: 'talk', words: stripArticle(whom) } : undefined;
    }
  }
  return undefined;
}

// "ask the goblin about the door" and "pay the goblin to open it" are both just the goblin
function withoutReason(words: string): string {
  return words.replace(/(?:^| )(?:about|for) .*$/, '').replace(/(?:^| )to (\S+).*$/, (reason, word) => (VERB_WORDS.has(word) ? '' : reason));
}

// "put 5 gp in the bowl" and "pay the goblin 5 gp" only come down to who gets it
function payee(verb: VerbName, words: string): string | undefined {
  const paying = verb === 'give' || verb === 'pay' || verb === 'leave';
  if (!words || !(paying || verb === 'drop' || verb === 'throw')) {
    return undefined;
  }
  const [first, second] = splitPair(words);
  if (!first.replace(MONEY, '')) {
    return second || paying ? second : undefined;
  }
  const named = words.replace(MONEY, '');
  return paying && named !== words ? named : undefined;
}

export function readDirection(word: string): Direction | undefined {
  return DIRECTION_WORDS.get(word);
}
