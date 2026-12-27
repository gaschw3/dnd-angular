import { ODD_FEATURE_IDS } from './odd-features';
import { ROLES, styleOf } from './roles';
import { SIGNATURES, SIGNATURE_IDS, SignatureId } from './signatures';
import { hasNamesake, usualLegendary, usualSignatures } from './starters';
import { castsSpells } from './stats';
import { fromTemplate } from './templates';
import { TRAIT_IDS } from './traits';
import { DraftAbility, MonsterDraft, NewAbility } from './types';

export interface SignatureGroup {
  label: string;
  options: NewAbility[];
}

// a copied monster can have one of these without it coming from the list
const without = (options: NewAbility[], abilities: readonly DraftAbility[]): NewAbility[] =>
  options.filter(option => !hasNamesake(abilities, option) && !abilities.some(ability => ability.templateId !== undefined && ability.templateId === option.templateId));

export const newTraits = (abilities: readonly DraftAbility[]): NewAbility[] =>
  without(TRAIT_IDS.map(id => fromTemplate('trait', id, true)), abilities);
export const newOddFeatures = (abilities: readonly DraftAbility[]): NewAbility[] =>
  without(ODD_FEATURE_IDS.map(id => fromTemplate('odd', id)), abilities);

// current style's signatures first, then the rest grouped by role without repeats
export function newSignatures({ choices, abilities }: Pick<MonsterDraft, 'choices' | 'abilities'>): SignatureGroup[] {
  const seen = new Set<SignatureId>();
  const fits = (id: SignatureId) => !SIGNATURES[id].needsSpells || castsSpells(choices);
  const take = (ids: readonly SignatureId[]): NewAbility[] => {
    const fresh = [...new Set(ids)].filter(id => !seen.has(id) && fits(id));
    fresh.forEach(id => seen.add(id));
    return without(fresh.map(id => fromTemplate('signature', id, true)), abilities);
  };
  const groups: SignatureGroup[] = [
    { label: styleOf(choices).name, options: take(usualSignatures(choices)) },
    ...ROLES.map(role => ({ label: role.name, options: take(role.styles.flatMap(style => style.signatures)) }))
  ];
  return groups.filter(group => group.options.length > 0);
}

// what could take an ability's place, itself included; empty when nothing else could
export function swapOptions(ability: DraftAbility, { choices, abilities }: MonsterDraft): NewAbility[] {
  const { slot, text } = ability;
  if (text) {
    return [];
  }
  const others = abilities.filter(other => other.id !== ability.id);
  const optionsFor = (): NewAbility[] => {
    switch (slot) {
      case 'signature':
      case 'extra': {
        const ids = ability.picked
          ? SIGNATURE_IDS.filter(id => !SIGNATURES[id].needsSpells || castsSpells(choices))
          : usualSignatures(choices);
        return without(ids.map(id => fromTemplate(slot, id, ability.picked)), others);
      }
      case 'legendary':
        return without(usualLegendary(choices).map(id => fromTemplate('legendary', id)), others);
      case 'trait':
        return newTraits(others);
      case 'odd':
        return newOddFeatures(others);
      default:
        return [];
    }
  };
  const options = optionsFor();
  const at = options.findIndex(option => option.templateId !== undefined && option.templateId === ability.templateId);
  const all = at < 0 ? [ability, ...options] : options.map((option, i) => (i === at ? ability : option)); // it may be renamed
  return all.length > 1 ? all : [];
}
