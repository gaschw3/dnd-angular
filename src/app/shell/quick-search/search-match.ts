import { stripDiacritics } from 'src/app/shared/helpers/text';

// what one entry is searched by, prepared once when the index is built
export interface SearchKeys {
  names: string[]; // normalized name, plus any short name
  nameWords: string[];
  text: string; // normalized name, subtitle and extra text
  textWords: string[];
}

// lower ranks first
const RANK = {
  exactName: 0,
  nameStart: 1,
  inName: 2, // from the start of a word
  nameWords: 3, // every word starts a word of the name, in any order ('healing potion')
  insideWord: 4, // 'elf' in 'Melf'
  joinedName: 5, // spaces ignored ('firebolt')
  textPhrase: 6, // whole words in the subtitle or extra text ('fighter 5')
  textWords: 7
} as const;

// shorter run-together searches match across word breaks by accident
const JOINED_MIN_LENGTH = 5;

// 'Melf’s Acid Arrow' -> 'melfs acid arrow'; a slash only stays inside a fraction, so 'CR 1/4' isn't found by 'cr 4'
export function normalizeSearch(value: string): string {
  return stripDiacritics(value.replace(/['’‘]/g, ''))
    .replace(/⁄/g, '/') // NFKD writes ¼ with a fraction slash
    .toLowerCase()
    .replace(/(?<!\d)\/|\/(?!\d)/g, ' ')
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();
}

export function buildSearchKeys(name: string, text: string, shortName = ''): SearchKeys {
  const names = [normalizeSearch(name), normalizeSearch(shortName)].filter(Boolean);
  const normalizedText = normalizeSearch(`${name} ${shortName} ${text}`);
  return {
    names,
    nameWords: [...new Set(names.flatMap(words))],
    text: normalizedText,
    textWords: [...new Set(words(normalizedText))]
  };
}

// best matches first, otherwise in the order given; typos are only forgiven when nothing matches as typed
export function searchEntries<T extends { keys: SearchKeys }>(entries: readonly T[], query: string): T[] {
  const normalized = normalizeSearch(query);
  if (!normalized) {
    return query.trim() ? [] : [...entries];
  }
  const queryWords = words(normalized);
  const matches = ranked(entries, entry => matchRank(entry.keys, normalized, queryWords));
  return matches.length ? matches : ranked(entries, entry => typoDistance(entry.keys, queryWords));
}

function ranked<T>(entries: readonly T[], rankOf: (entry: T) => number | null): T[] {
  return entries
    .map(entry => ({ entry, rank: rankOf(entry) }))
    .filter((match): match is { entry: T; rank: number } => match.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map(match => match.entry);
}

function matchRank(keys: SearchKeys, query: string, queryWords: string[]): number | null {
  if (keys.names.includes(query)) {
    return RANK.exactName;
  }
  if (keys.names.some(name => name.startsWith(query))) {
    return RANK.nameStart;
  }
  if (keys.names.some(name => name.includes(` ${query}`))) {
    return RANK.inName;
  }
  if (queryWords.every(word => startsAnyWord(keys.nameWords, word))) {
    return RANK.nameWords + extraWords(keys, queryWords);
  }
  if (keys.names.some(name => name.includes(query))) {
    return RANK.insideWord;
  }
  const joined = query.replaceAll(' ', '');
  if (joined.length >= JOINED_MIN_LENGTH && keys.names.some(name => name.replaceAll(' ', '').includes(joined))) {
    return RANK.joinedName;
  }
  if (` ${keys.text} `.includes(` ${query} `)) {
    return RANK.textPhrase;
  }
  return queryWords.every(word => startsAnyWord(keys.textWords, word)) ? RANK.textWords : null;
}

// numbers have to match whole, so 'cr 1' doesn't bring up CR 10
function startsAnyWord(candidates: string[], word: string): boolean {
  return /^\d/.test(word) ? candidates.includes(word) : candidates.some(candidate => candidate.startsWith(word));
}

// total typos needed for every query word to start a word of the name; null when any word is too far off
function typoDistance(keys: SearchKeys, queryWords: string[]): number | null {
  let total = 0;
  for (const word of queryWords) {
    const allowed = allowedTypos(word);
    let best = startsAnyWord(keys.nameWords, word) ? 0 : Infinity;
    for (const candidate of allowed ? keys.nameWords : []) {
      // people rarely miss the first letter, and requiring it keeps unrelated words out
      if (best > 0 && candidate[0] === word[0]) {
        best = Math.min(best, prefixDistance(word, candidate));
      }
    }
    if (best > allowed) {
      return null;
    }
    total += best;
  }
  return total + extraWords(keys, queryWords);
}

// a fraction that breaks ties towards the closest name: 'firball' is Fireball before Delayed Blast Fireball
function extraWords(keys: SearchKeys, queryWords: string[]): number {
  return Math.max(0, keys.nameWords.length - queryWords.length) / 100;
}

function allowedTypos(word: string): number {
  if (word.length < 4 || /\d/.test(word)) {
    return 0;
  }
  return word.length < 8 ? 1 : 2;
}

// fewest edits (add, drop, change or swap neighbouring letters) turning word into the start of candidate
export function prefixDistance(word: string, candidate: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: candidate.length + 1 }, (_, i) => i);
  for (let i = 1; i <= word.length; i++) {
    const row = [i];
    for (let j = 1; j <= candidate.length; j++) {
      const changed = word[i - 1] === candidate[j - 1] ? 0 : 1;
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + changed);
      if (i > 1 && j > 1 && word[i - 1] === candidate[j - 2] && word[i - 2] === candidate[j - 1]) {
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
      }
    }
    beforeLast = last;
    last = row;
  }
  return Math.min(...last);
}

function words(normalized: string): string[] {
  return normalized.split(' ').filter(Boolean);
}
