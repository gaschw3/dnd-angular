import { Entry } from 'src/app/models/entry';
import { Action, RawMonster } from 'src/app/models/monster';
import { extractEntryText, titleCase } from 'src/app/shared/helpers/format.utils';
import { getSortCr } from 'src/app/shared/helpers/monster/monster.utils';
import { isBaselineCr, usualBasis } from './baseline';
import { mapEntryText } from './entry-text';
import { countThe, firstNameOf, nounFor, replaceNoun, replaceProperName } from './rescale';
import { ABILITY_KINDS, AbilityKind, DraftAbility, SELF } from './types';

// the parts of a monster that abilities are borrowed from; the local Conflux file holds only these
export type AbilitySource = Pick<RawMonster, 'name' | 'source' | 'cr' | 'type' | 'trait' | 'action' | 'bonus' | 'reaction' | 'legendary'>;

export interface BorrowableAbility {
  id: string;
  kind: AbilityKind;
  name: string;
  entries: Entry[]; // the monster's name is replaced with SELF
  cr: string;
  crValues: number[]; // every CR this exact wording appears at, for filtering and sorting
  source: string;
  sources: string[]; // every book that has it
  monsters: string[]; // everything that has it word for word
  types: string[];
  searchText: string;
}

// these follow from the monster having them, so there's nothing to borrow
const LEFT_OUT = /^(?:multiattack|legendary resistances?)\b/i;

function typesOf({ type }: AbilitySource): string[] {
  const base = type && typeof type === 'object' ? type.type : (type ?? '');
  return (typeof base === 'string' ? [base] : (base?.choose ?? [])).filter(Boolean).map(name => titleCase(name));
}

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
  const shortName = name.replace(/\s*\(.*\)$/, '');
  const firstName = firstNameOf(shortName);
  const usesFirst = firstName && countThe(allText, firstName.toLowerCase()) === 0;
  return text => {
    const replaced = replaceProperName(text, shortName);
    return usesFirst ? replaceProperName(replaced, firstName) : replaced;
  };
}

export function collectAbilities(monsters: readonly AbilitySource[]): BorrowableAbility[] {
  const found = new Map<string, BorrowableAbility>();
  for (const monster of monsters) {
    if (!isBaselineCr(monster.cr)) {
      continue;
    }
    const lists = ABILITY_KINDS.map(kind => [kind, monster[kind] ?? []] as [AbilityKind, Action[]]);
    const generic = selfReplacer(monster.name, JSON.stringify(lists));
    const types = typesOf(monster);
    const crValue = getSortCr(monster.cr);

    for (const [kind, abilities] of lists) {
      for (const ability of abilities) {
        if (!ability.name || LEFT_OUT.test(ability.name)) {
          continue;
        }
        const entries = ability.entries.map(entry => mapEntryText(entry, generic));
        const key = `${kind}|${ability.name}|${JSON.stringify(entries)}`;
        const same = found.get(key);
        if (same) {
          if (!same.monsters.includes(monster.name)) {
            same.monsters.push(monster.name);
          }
          if (!same.sources.includes(monster.source)) {
            same.sources.push(monster.source);
          }
          if (!same.crValues.includes(crValue)) {
            same.crValues.push(crValue);
          }
          for (const type of types) {
            if (!same.types.includes(type)) {
              same.types.push(type);
            }
          }
          continue;
        }
        found.set(key, {
          id: String(found.size),
          kind,
          name: ability.name,
          entries,
          cr: monster.cr,
          crValues: [crValue],
          source: monster.source,
          sources: [monster.source],
          monsters: [monster.name],
          types: [...types],
          searchText: extractEntryText(entries).replaceAll(SELF, 'monster').replace(/\s+/g, ' ').toLowerCase()
        });
      }
    }
  }
  return [...found.values()];
}

export function borrow(ability: BorrowableAbility, id: number): DraftAbility {
  return {
    id,
    kind: ability.kind,
    name: ability.name,
    text: { entries: ability.entries, basis: usualBasis(ability.cr) },
    borrowedFrom: ability.monsters[0]
  };
}
