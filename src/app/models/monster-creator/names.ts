import { Entry } from 'src/app/models/entry';
import { mapEntryText } from './entry-text';
import { MonsterChoices, SELF } from './types';

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 'Auril (First Form)' -> 'Auril'
const withoutForm = (name: string): string => name.replace(/\s*\(.*\)$/, '');
const countThe = (text: string, noun: string): number =>
  text.match(new RegExp(`\\bthe ${escapeRegex(noun)}(?![\\w-])`, 'gi'))?.length ?? 0;

// what a stat block calls its monster: 'bandit captain', or just part of it
export function nounFor(name: string, text: string): string {
  const full = withoutForm(name.toLowerCase());
  const words = full.split(/\s+/);
  const shorter = words.flatMap((_word, i) => (i ? [words.slice(i).join(' '), words.slice(0, i).join(' '), words[i]] : []));
  return [full, ...shorter].reduce((best, noun) => (countThe(text, noun) > countThe(text, best) ? noun : best));
}

export function replaceNoun(text: string, noun: string): string {
  return text
    .replace(new RegExp(`\\b(the) ${escapeRegex(noun)}(?![\\w-])`, 'gi'), `$1 ${SELF}`)
    .replaceAll(`${SELF}' `, `${SELF}'s `); // "the octopus' turn"
}

// generic titles and adjectives that shouldn't be mistaken for a character's first name
const TITLE_WORDS = new Set([
  'a', 'an', 'the', 'adult', 'ancient', 'arch', 'baron', 'baroness', 'black', 'blue', 'brass', 'bronze', 'captain', 'chief', 'commander',
  'copper', 'count', 'countess', 'dark', 'deep', 'dire', 'dread', 'duchess', 'duke', 'elder', 'emperor', 'empress', 'giant', 'gold', 'grand', 'great', 'greater', 'green', 'high', 'iron', 'king',
  'knight', 'lady', 'lesser', 'little', 'lord', 'madam', 'master', 'mighty', 'old', 'prince', 'princess', 'queen', 'red', 'royal', 'shadow',
  'silver', 'sir', 'small', 'swamp', 'white', 'young'
]);

// a named monster goes by its name alone, without "the"; skip {@tags} so links like {@item Wand of Orcus} stay intact
export function replaceProperName(text: string, name: string): string {
  const pattern = new RegExp(`\\{@[^}]+\\}|(?<![\\w-])(${escapeRegex(name)})(?![\\w-])`, 'g');
  return text.replace(pattern, (match, found: string | undefined, offset: number) => {
    if (!found) {
      return match;
    }
    const startsSentence = offset === 0 || /[.:}]\s$/.test(text.slice(0, offset));
    return `${startsSentence ? 'The' : 'the'} ${SELF}`;
  });
}

// for multi-word proper names like "Ivana Boritsi" where the stat block says "Ivana"
function firstNameOf(name: string): string | undefined {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) {
    return undefined;
  }
  const first = words[0];
  return /^[A-Z][a-zA-Z'-]{2,}$/.test(first) && !TITLE_WORDS.has(first.toLowerCase()) ? first : undefined;
}

export const selfName = (name: string): string => name.trim().toLowerCase() || 'monster';

// the names a named monster's text can use, with the usual one last
export function properNames(name: string): string[] {
  const full = withoutForm(name).trim();
  const first = firstNameOf(full);
  return [full, ...(first ? [first] : [])].filter(Boolean);
}

// puts the monster's name in place of SELF, and of the "the" before it when it's a named one
export function fillName(text: string, { name, named }: Pick<MonsterChoices, 'name' | 'named'>): string {
  const proper = named ? properNames(name).at(-1) : undefined;
  return proper ? text.replace(new RegExp(`(?:\\bthe )?${SELF}`, 'gi'), () => proper) : text.replaceAll(SELF, selfName(name));
}

export const fillSelf = (entries: Entry[], choices: Pick<MonsterChoices, 'name' | 'named'>): Entry[] =>
  entries.map(entry => mapEntryText(entry, text => fillName(text, choices)));

// whether its text calls it 'Strahd' instead of 'the vampire'
export function isNamed(name: string, allText: string): boolean {
  return countThe(allText, nounFor(name, allText)) === 0 && selfReplacer(name, allText)(allText) !== allText;
}

// replaces a monster's own name (or first name for named NPCs) with SELF across its ability text
export function selfReplacer(name: string, allText: string): (text: string) => string {
  const noun = nounFor(name, allText);
  if (countThe(allText, noun) > 0) {
    return text => replaceNoun(text, noun);
  }
  const shortName = withoutForm(name);
  const firstName = firstNameOf(shortName);
  const usesFirst = firstName && countThe(allText, firstName.toLowerCase()) === 0;
  return text => {
    const replaced = replaceProperName(text, shortName);
    return usesFirst ? replaceProperName(replaced, firstName) : replaced;
  };
}
