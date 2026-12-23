const ARTICLES = /^(the|a|an|my|your|some) /;
const LEADING_PREPOSITION = /^(at|in|into|on|onto|through|across|over|along|up|to|for|open|out|off|behind|under|inside|down) /;
const FILLER = new Set(['the', 'a', 'an', 'my', 'your', 'some', 'of', 'here']);
const BETWEEN = / (?:with|using|at|on|onto|in|into|to|from|against|down|across|over) /;

export function stripArticle(text: string): string {
  return text.replace(ARTICLES, '');
}

// "up the pole" (after "pick") is just the pole, and "open the door" (after "pry") the door
export function stripLead(text: string): string {
  return stripArticle(text.replace(LEADING_PREPOSITION, ''));
}

// "chest with the pole" is a chest and a pole
export function splitPair(words: string): [first: string, second: string] {
  const [first, ...rest] = words.split(BETWEEN);
  return [first, stripArticle(rest.join(' '))];
}

// "rope and pole, chalk"
export function splitList(words: string): string[] {
  return words
    .split(/,? and |, ?/)
    .map(part => stripArticle(part.trim()))
    .filter(Boolean);
}

// "a rope", "a rope and a pole", "a rope, a pole, and a mirror"
export function joinList(names: readonly string[]): string {
  return names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}

// the things a phrase could mean. every word has to fit, so "iron dragon" is never an iron spike. a thing's
// name counts as well as its words, but not on its own: "rock" isn't "a chimney in the rock"
export function matchThings<T>(phrase: string, among: readonly T[], thing: (id: T) => { name: string; words: readonly string[] }): T[] {
  const wanted = split(phrase);
  return among.filter(id => {
    const { name, words } = thing(id);
    const own = new Set(words.flatMap(split));
    const known = new Set([...own, ...split(name)]);
    return wanted.some(word => own.has(word)) && wanted.every(word => known.has(word));
  });
}

// whether a description has every word of a phrase in it. one barrel out of "burst barrels" will do
export function mentions(description: string, phrase: string): boolean {
  const singular = (word: string) => word.replace(/s$/, '');
  const said = new Set(split(description).map(singular));
  const wanted = split(phrase).map(singular);
  return !!wanted.length && wanted.every(word => said.has(word));
}

export function split(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word && !FILLER.has(word));
}
