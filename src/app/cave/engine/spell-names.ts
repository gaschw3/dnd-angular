import { slugify } from 'src/app/shared/helpers/text';
import { Spellbook } from './types';
import { stripArticle } from './words';

const AIMED = /^(?:at|on|onto|to|into|toward|towards|against) (?=\S)/;
const REASON = /^for .*/; // "wish for gold"

export interface NamedSpell {
  id: string;
  aim: string; // what it's cast at, or '' if that wasn't said
}

// "fire bolt at the goblin", "firebolt goblin", or only "fire bolt"
export function readSpell(text: string, spells: Spellbook): NamedSpell | undefined {
  const words = text.split(' ');
  // the longest name first, for spells with an "on" or "to" of their own
  for (let length = words.length; length; length--) {
    const id = findSpell(words.slice(0, length).join(' '), spells);
    if (id) {
      return { id, aim: stripArticle(words.slice(length).join(' ').replace(AIMED, '').replace(REASON, '')) };
    }
  }
  return undefined;
}

function findSpell(name: string, spells: Spellbook): string | undefined {
  const id = slugify(name);
  if (!id || spells.has(id)) {
    return id || undefined;
  }
  const joined = runTogether(id);
  return [...spells.keys()].find(other => runTogether(other) === joined);
}

function runTogether(id: string): string {
  return id.replaceAll('-', '');
}
