const ARTICLES = /^(the|a|an|my|your|some) /;
const LEADING_PREPOSITION = /^(at|in|into|on|up|to|for) /;
const FILLER = new Set(['the', 'a', 'an', 'my', 'your', 'some', 'of']);
const BETWEEN = / (?:with|using|at|on|onto|in|into|to|from|against) /;

export function stripArticle(text: string): string {
  return text.replace(ARTICLES, '');
}

// "up the pole" (after "pick") is just the pole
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

function split(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word && !FILLER.has(word));
}
