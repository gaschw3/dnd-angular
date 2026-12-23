import { Direction, Line } from './engine/types';

export type Emphasis = 'speech' | 'written' | 'gold' | 'exit' | 'command' | 'loud';

export interface Span {
  text: string;
  emphasis?: Emphasis;
}

const EVERYWHERE: Partial<Record<Emphasis, RegExp>> = {
  // capitals, with or without quotes: signs, tombs and scrawls on the wall. quoted text ending in a comma is dialogue
  written: /"[A-Z][^a-z"]*[^a-z",]"|\b[A-Z][A-Z']+(?:,? [A-Z][A-Z',]*)+\b|\b[A-Z]{3,}\b(?!!)/,
  speech: /"[^"]*"/,
  gold: /\b\d+ gp\b/,
  loud: /\b[A-Z]{3,}!+/
};

// stone pillars can go up, and a tomb takes up the floor, so these two only count after certain words
const UP_OR_DOWN = '(?<=\\b(?:leads?|steps go|going|climb|back|away) |(?:Ways on:|,) )(?:up|down)';
const COMMAND = /(?<!\w)'[A-Za-z ]+'/;

// notes from the game itself, and drawings
const PLAIN = new Set<string | undefined>(['system', 'map', 'title', 'input']);

// picks out the parts of a line that look different from the rest of it
export function highlight({ text, kind, exits }: Omit<Line, 'kind'> & { kind?: string }): Span[] {
  if (PLAIN.has(kind)) {
    return [{ text }];
  }
  const patterns = Object.entries({
    ...EVERYWHERE,
    ...(exits?.length && { exit: exitPattern(exits) }),
    ...(kind === 'help' && { command: COMMAND })
  });
  const either = new RegExp(patterns.map(([emphasis, pattern]) => `(?<${emphasis}>${pattern.source})`).join('|'), 'g');
  const spans: Span[] = [];
  let end = 0;
  for (const match of text.matchAll(either)) {
    const emphasis = patterns.map(([name]) => name as Emphasis).find(name => match.groups?.[name] !== undefined);
    spans.push({ text: text.slice(end, match.index) }, { text: match[0], emphasis });
    end = match.index + match[0].length;
  }
  return [...spans, { text: text.slice(end) }].filter(span => span.text);
}

function exitPattern(exits: Direction[]): RegExp {
  const compass = exits.filter(exit => exit !== 'up' && exit !== 'down');
  return new RegExp(`\\b(?:${[...compass, ...(compass.length < exits.length ? [UP_OR_DOWN] : [])].join('|')})\\b`);
}
